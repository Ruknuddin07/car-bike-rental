"""Use separate SQLite connections and independent sessions for a booking race."""
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


class ConcurrentRentalTest(unittest.TestCase):
    def test_only_one_renter_wins(self):
        with tempfile.TemporaryDirectory() as tmp:
            url = "sqlite:///" + (Path(tmp) / "race.db").as_posix()
            subprocess.run([sys.executable, __file__], check=True, timeout=30,
                           env=dict(os.environ, RENTAL_DATABASE_URL=url))


if __name__ == "__main__":
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    from app import app, db, User, Vehicle, Trip, init_db

    gate = Barrier(2, timeout=10)
    app.config.update(TESTING=True)

    def book(user_id):
        client = app.test_client()
        with client.session_transaction() as session:
            session["_user_id"] = str(user_id)
            session["csrf"] = str(user_id)
        gate.wait()
        response = client.post("/rent/1", data={"days": "2", "csrf": str(user_id)})
        assert response.status_code == 302
        with client.session_transaction() as session:
            return user_id, session["_flashes"][0][1]

    with app.app_context():
        if not db.engine.url.database or Path(db.engine.url.database).name != "race.db":
            raise SystemExit("Run via python -m unittest test_concurrency")
        init_db()
        db.session.add_all(User(id=i, username=f"user{i}@example.com", password="!")
                           for i in (1, 2, 3))
        db.session.flush()
        db.session.add(Vehicle(user_id=1, name="Bike", type="Bike", price=650))
        db.session.commit()
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(book, (2, 3)))
        winner = db.session.get(Vehicle, 1).rented_by
        assert [i for i, msg in results if "Rental started" in msg] == [winner]
        assert sum("unavailable" in msg for _, msg in results) == 1
        assert Trip.query.one().renter_id == winner
        db.session.remove()
        db.engine.dispose()
