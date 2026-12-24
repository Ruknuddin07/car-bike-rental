import os
import unittest
from datetime import datetime, timedelta

os.environ["RENTAL_DATABASE_URL"] = "sqlite:///:memory:"
from app import app, db, User, init_db
from reservations import IST


class FleetTests(unittest.TestCase):
    def setUp(self):
        app.config.update(TESTING=True)
        with app.app_context():
            init_db()
            db.session.add_all(User(id=i, username=f"test{i}@example.com", password="!")
                               for i in (1, 2))
            db.session.commit()
        self.a, self.b = app.test_client(), app.test_client()
        for i, client in enumerate([self.a, self.b], 1):
            with client.session_transaction() as session:
                session["_user_id"] = str(i)
                session["csrf"] = "test"
        self.now = datetime.now(IST).date()

    def tearDown(self):
        with app.app_context():
            db.drop_all()

    def change(self, client, action, **data):
        return client.post("/roadbook/bookings", data={**data, "csrf": "test", "action": action})

    def book(self, client, first=1, last=4, **kwargs):
        args = dict(vehicle="2", start=(self.now + timedelta(days=first)).isoformat(),
                    end=(self.now + timedelta(days=last)).isoformat(), city="Bengaluru")
        return self.change(client, "book", **{**args, **kwargs})

    def state(self, client):
        return client.get("/roadbook/state").get_json()

    def test_server_assets_and_access(self):
        guest = app.test_client()
        self.assertIn(b'data-mode="server"', guest.get("/", follow_redirects=True).data)
        for path in ["fleet.json", "data.js", "app.js", "roadbook.css", "coast.jpg", "fleet.jpg", "logo.svg"]:
            with guest.get("/roadbook/" + path) as r:
                self.assertEqual(r.status_code, 200)
        self.assertEqual(guest.get("/roadbook/app.py").status_code, 404)
        self.assertEqual(guest.post("/roadbook/bookings").status_code, 400)
        self.assertEqual(guest.post("/roadbook/bookings", data={"csrf": self.state(guest)["csrf"]}).status_code, 401)

    def test_overlap_atomicity_and_private_records(self):
        bid = self.book(self.a, rate=1, method="UPI").json["id"]
        self.assertEqual(self.book(self.b, 0, 2).status_code, 409)
        self.assertEqual(len(self.state(self.b)["busy"]), 3)
        self.assertEqual(self.state(self.b)["trips"], [])
        self.assertEqual(self.state(self.a)["trips"][0]["rate"], 850)
        self.assertEqual(self.change(self.b, "cancel", id=bid).status_code, 409)
        self.assertEqual(self.book(self.b, 4, 5).status_code, 200)
        self.assertEqual(self.book(self.b, city="Bhatkal").status_code, 200)
        self.assertEqual(self.change(self.a, "cancel", id=bid).status_code, 200)
        self.assertEqual(self.change(self.a, "cancel", id=bid).status_code, 409)
        item = self.state(self.a)["trips"][0]
        self.assertTrue(item["charged"] and item["closed"] and item["status"] == "cancelled")
        self.assertEqual(self.book(self.b).status_code, 200)

    def test_pay_later_and_return(self):
        bid = self.book(self.a, 0, 2).json["id"]
        self.assertEqual(self.change(self.a, "return", id=bid).status_code, 409)
        self.assertEqual(self.change(self.a, "pay", id=bid, method="Card").status_code, 200)
        self.assertEqual(self.change(self.a, "pay", id=bid, method="UPI").status_code, 409)
        self.assertEqual(self.change(self.a, "cancel", id=bid).status_code, 409)
        self.assertEqual(self.change(self.a, "return", id=bid).status_code, 200)
        data = self.state(self.a)
        self.assertEqual(data["busy"], [])
        self.assertEqual(data["trips"][0]["status"], "returned")
        self.assertEqual(data["trips"][0]["paid"], "Card")

    def test_invalid_request(self):
        for override in [dict(city="Unknown"), dict(vehicle="11"), dict(method="invalid"),
                         dict(first=-1), dict(last=1), dict(last=32), dict(start="invalid")]:
            self.assertEqual(self.book(self.a, **override).status_code, 400)
        self.assertEqual(self.state(self.a)["trips"], [])
