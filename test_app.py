import io
import os
import tempfile
import unittest
from pathlib import Path

from PIL import Image

# Use a separate in-memory database even if a developer has configured MySQL.
os.environ["RENTAL_DATABASE_URL"] = "sqlite:///:memory:"
from app import app, db, User, Vehicle, Trip, init_db


class RentalTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        app.config.update(TESTING=True, UPLOAD_FOLDER=Path(self.folder.name))
        with app.app_context():
            db.create_all()

    def tearDown(self):
        with app.app_context():
            db.drop_all()

    def post(self, client, path, **data):
        with client.session_transaction() as session:
            data["csrf"] = session["csrf"]
        return client.post(path, data=data, follow_redirects=True)

    def account(self, name):
        client = app.test_client()
        self.assertEqual(client.get("/", follow_redirects=True).status_code, 200)
        fields = dict(username=name + "@gmail.com", password="Example1234")
        self.assertIn(b"Account created", self.post(client, "/register", **fields).data)
        self.assertIn(b"List a vehicle", self.post(client, "/login", **fields).data)
        return client

    def test_round_trip_and_ownership(self):
        owner = self.account("owner")
        renter = self.account("renter")
        other = self.account("other")
        self.post(owner, "/add", name="City", type="Car", price="900")
        self.assertIn(b"unavailable", self.post(owner, "/rent/1").data)
        self.assertIn(b"Rental started", self.post(renter, "/rent/1").data)
        self.post(other, "/rent/1")
        self.post(other, "/return/1")
        self.post(owner, "/delete/1")
        with app.app_context():
            self.assertEqual(db.session.get(Vehicle, 1).rented_by, 2)
        self.post(renter, "/return/1")
        self.post(other, "/delete/1")
        with app.app_context():
            self.assertIsNone(db.session.get(Vehicle, 1).rent_time)
        self.post(owner, "/delete/1")
        with app.app_context():
            self.assertEqual(Vehicle.query.count(), 0)

    def test_auth_and_form_protection(self):
        client = self.account("driver")
        with app.app_context():
            self.assertNotEqual(User.query.one().password, "Example1234")
        self.assertEqual(client.get("/delete/1").status_code, 405)
        self.assertEqual(client.post("/add").status_code, 400)
        self.post(client, "/logout")
        self.assertEqual(client.get("/dashboard").status_code, 302)

    def test_optional_photos_and_validation(self):
        owner = self.account("photographer")
        self.post(owner, "/add", name="Bike", type="Bike", price="-5")
        self.post(owner, "/add", name="Bike", type="Bike", price="50",
                  image=(io.BytesIO(b"invalid"), "bad.jpg"))
        file = io.BytesIO()
        Image.new("RGB", (16, 16)).save(file, "PNG")
        file.seek(0)
        self.post(owner, "/add", name="Bike", type="Bike", price="50",
                  image=(file, "bike.png"))
        with app.app_context():
            name = Vehicle.query.one().image
        with owner.get("/photos/" + name) as response:
            self.assertEqual(response.mimetype, "image/jpeg")
        self.post(owner, "/delete/1")
        self.assertFalse((Path(self.folder.name) / name).exists())

    def test_estimate_return_and_receipt_privacy(self):
        owner = self.account("host")
        renter = self.account("guest")
        self.post(owner, "/add", name="Monsoon", type="Bike", price="650")
        for days in ["0", "-1", "31", "1.5", "999999999999", ""]:
            self.assertIn(b"1 and 30", self.post(renter, "/rent/1", days=days).data)
        result = self.post(renter, "/rent/1", days="3", price="1")
        self.assertIn("₹1,950".encode(), result.data)
        self.assertIn(b"Due", result.data)
        self.post(owner, "/return/1")
        self.post(renter, "/rent/1", days="30")
        with app.app_context():
            trip = Trip.query.one()
            self.assertEqual((trip.rate, trip.days, trip.active_vehicle), (650, 3, 1))
            self.assertEqual((trip.due - trip.started).days, 3)
        self.post(renter, "/return/1")
        self.post(renter, "/rent/1", days="30")
        self.post(renter, "/return/1")
        self.post(owner, "/delete/1")
        self.assertNotIn(b"Monsoon", owner.get("/history").data)
        receipts = renter.get("/history").get_data(as_text=True)
        self.assertEqual(receipts.count("Monsoon"), 2)
        self.assertIn("₹19,500 total", receipts)
        with app.app_context():
            self.assertEqual(Trip.query.filter(Trip.returned.is_not(None)).count(), 2)

    def test_search_sort_budget_and_scopes(self):
        owner = self.account("owner")
        guest = self.account("guest")
        for name, kind, price in [("Sea %", "Car", 350), ("Seaside", "Bike", 350),
                                  ("Sea breeze", "Bike", 90), ("Sea trail", "Bike", 600)]:
            self.post(owner, "/add", name=name, type=kind, price=str(price))
        result = guest.get("/dashboard?q=SEA&kind=Bike&budget=350&sort=low&days=3").data
        self.assertLess(result.index(b"Sea breeze"), result.index(b"Seaside"))
        self.assertNotIn(b"Sea trail", result)
        self.assertNotIn(b"Sea %", result)
        self.assertIn("₹270 total".encode(), result)
        self.assertNotIn(b"Seaside", guest.get("/dashboard?q=%25").data)
        self.assertNotIn(b"Seaside", owner.get("/dashboard?view=available").data)
        self.assertNotIn(b"Seaside", guest.get("/dashboard?view=mine").data)
        self.post(guest, "/rent/2")
        self.assertNotIn(b"Seaside", guest.get("/dashboard?view=available").data)
        self.assertIn(b"Seaside", guest.get("/dashboard?view=active").data)
        self.assertNotIn(b"Sea trail", guest.get("/dashboard?view=active").data)
        self.assertIn(b"Seaside", owner.get("/dashboard?view=mine").data)

    def test_paging_and_bounded_queries(self):
        from sqlalchemy import event
        guest = self.account("visitor")
        with app.app_context():
            db.session.add(User(id=2, username="host@example.com", password="!"))
            db.session.flush()
            db.session.add_all(Vehicle(user_id=2, name=f"Car {i:02}", type="Car", price=200)
                               for i in range(25))
            db.session.commit()
            engine = db.engine
        selects = []

        def record(conn, cursor, statement, parameters, context, many):
            if statement.lstrip().upper().startswith("SELECT"):
                selects.append(statement)

        event.listen(engine, "before_cursor_execute", record)
        self.addCleanup(event.remove, engine, "before_cursor_execute", record)
        route = "/dashboard?kind=Car&sort=low&days=5"
        first = guest.get(route).data
        self.assertEqual(first.count(b"<article"), 12)
        self.assertEqual(len(selects), 2)
        self.assertIn("LIMIT", selects[-1])
        self.assertIn(b"days=5", first)
        self.assertIn(b"Car 11", first)
        self.assertNotIn(b"Car 12", first)
        self.assertIn(b"Car 12", guest.get(route+"&page=2").data)
        last = guest.get(route+"&page=3").data
        self.assertEqual(last.count(b"<article"), 1)
        self.assertNotIn(b"Next ", last)
        self.assertEqual(guest.get(route+"&page="+"9"*60).status_code, 200)

    def test_upgrade_and_legacy_return(self):
        guest = self.account("legacy")
        with app.app_context():
            Trip.__table__.drop(db.engine)
            for index in Vehicle.__table__.indexes:
                index.drop(db.engine)
            db.session.add(User(id=2, username="owner@example.com", password="!"))
            db.session.flush()
            db.session.add(Vehicle(user_id=2, name="Old rental", type="Car",
                                   price=80, rented_by=1, is_rented=True))
            db.session.commit()
            init_db()
            init_db()
            self.assertTrue(db.session.get(Vehicle, 1).is_rented)
            self.assertEqual(len(db.inspect(db.engine).get_indexes("vehicles")), 5)
        self.assertIn(b"Vehicle returned", self.post(guest, "/return/1").data)
        self.assertIn(b"Rental started", self.post(guest, "/rent/1").data)
        self.assertIn(b"Old rental", guest.get("/history").data)
        for asset in ("car.svg", "bike.svg", "style.css", "road.svg"):
            with guest.get("/assets/" + asset) as response:
                self.assertEqual(response.status_code, 200)
        self.assertEqual(guest.get("/assets/app.py").status_code, 404)
