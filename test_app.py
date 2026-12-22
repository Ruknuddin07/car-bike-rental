import io
import os
import tempfile
import unittest
from pathlib import Path

from PIL import Image

# Use a separate in-memory database even if a developer has configured MySQL.
os.environ["RENTAL_DATABASE_URL"] = "sqlite:///:memory:"
from app import app, db, User, Vehicle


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
