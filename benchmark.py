"""Compare /dashboard with the same synthetic SQLite fleet, without touching user data."""
import os
import statistics
import time

os.environ["RENTAL_DATABASE_URL"] = "sqlite:///:memory:"
from app import app, db, User, Vehicle


def main():
    with app.app_context():
        db.create_all()
        db.session.add_all(User(id=i, username=f"test{i}@example.com", password="!")
                           for i in (1, 2))
        db.session.flush()
        db.session.execute(db.insert(Vehicle), [
            dict(user_id=1, name=f"Fleet {i}", price=100+i, type="Car" if i % 2 else "Bike")
            for i in range(5000)
        ])
        db.session.commit()
    client = app.test_client()
    with client.session_transaction() as session:
        session["_user_id"] = "2"
    client.get("/dashboard")
    times = []
    for _ in range(9):
        start = time.perf_counter()
        response = client.get("/dashboard")
        times.append((time.perf_counter() - start) * 1000)
        assert response.status_code == 200 and b"Fleet 4999" in response.data
    print(f"5,000 vehicles | median {statistics.median(times):.2f} ms | "
          f"{len(response.data):,} HTML bytes | {response.data.count(b'<article')} cards")


if __name__ == "__main__":
    main()
