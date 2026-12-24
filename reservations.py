"""Scheduled sample fleet. All amounts are INR. No payment credentials or live charges."""
import json
import secrets
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from flask import abort, jsonify, request, send_from_directory, session
from flask_login import current_user
from sqlalchemy.exc import IntegrityError

IST = timezone(timedelta(hours=5, minutes=30))
PUBLIC = Path(__file__).resolve().parent / "docs"
FLEET = json.loads((PUBLIC / "fleet.json").read_text(encoding="utf-8"))
RATES = {str(v["id"]): v["price"] for v in FLEET["vehicles"]}


def register_fleet(app, db):
    class Booking(db.Model):
        __tablename__ = "fleet_bookings"
        id = db.Column(db.String(20), primary_key=True)
        user_id = db.Column(db.Integer, db.ForeignKey("users.id"), index=True, nullable=False)
        vehicle = db.Column(db.Integer, nullable=False)
        city = db.Column(db.String(40), nullable=False)
        start = db.Column(db.Date, nullable=False)
        end = db.Column(db.Date, nullable=False)
        rate = db.Column(db.Integer, nullable=False)
        status = db.Column(db.String(12), default="booked", nullable=False)
        paid = db.Column(db.String(12), default="", nullable=False)
        created = db.Column(db.String(40), nullable=False)
        charged = db.Column(db.String(40))
        closed = db.Column(db.String(40))

        def public(self):
            return dict(id=self.id, vehicle=self.vehicle, city=self.city, rate=self.rate,
                        start=self.start.isoformat(), end=self.end.isoformat(),
                        paid=self.paid, status=self.status, created=self.created,
                        charged=self.charged, closed=self.closed)

    class Slot(db.Model):
        # Date range is [pickup, drop-off). The composite key arbitrates concurrent writes.
        __tablename__ = "fleet_slots"
        city = db.Column(db.String(40), primary_key=True)
        vehicle = db.Column(db.Integer, primary_key=True)
        day = db.Column(db.Date, primary_key=True)
        booking_id = db.Column(db.String(20), db.ForeignKey("fleet_bookings.id"),
                               index=True, nullable=False)

    @app.get("/roadbook/")
    def roadbook():
        page = (PUBLIC / "index.html").read_text(encoding="utf-8")
        return page.replace('data-mode="local"', 'data-mode="server"', 1)

    @app.get("/roadbook/<filename>")
    def roadbook_asset(filename):
        if filename not in {"fleet.json", "data.js", "app.js", "roadbook.css",
                            "coast.jpg", "fleet.jpg", "logo.svg"}:
            abort(404)
        return send_from_directory(PUBLIC, filename)

    @app.get("/roadbook/state")
    def fleet_state():
        today = datetime.now(IST).date()
        busy = [[s.vehicle, s.city, s.day.isoformat()]
                for s in Slot.query.filter(Slot.day >= today)]
        user, trips = None, []
        if current_user.is_authenticated:
            user = current_user.username
            trips = [b.public() for b in Booking.query.filter_by(user_id=current_user.id)
                     .order_by(Booking.created.desc())]
        result = jsonify(user=user, trips=trips, busy=busy, csrf=session["csrf"])
        result.headers["Cache-Control"] = "private, no-store"
        return result

    @app.post("/roadbook/bookings")
    def change_booking():
        if not current_user.is_authenticated:
            return jsonify(error="Sign in to manage bookings."), 401
        form = request.form
        action = form.get("action")
        method = form.get("method", "")
        if method not in {"", "UPI", "Card"} or (action == "pay" and not method):
            return jsonify(error="Choose a test payment method."), 400
        now = datetime.now(IST)
        stamp, today = now.isoformat(), now.date()
        if action == "book":
            city, vid = form.get("city"), form.get("vehicle")
            if city not in FLEET["locations"] or vid not in RATES:
                return jsonify(error="Unknown pickup or vehicle."), 400
            try:
                start, end = date.fromisoformat(form.get("start", "")), date.fromisoformat(form.get("end", ""))
            except ValueError:
                return jsonify(error="Check your dates."), 400
            days = (end - start).days
            if not today <= start <= today + timedelta(days=365) or not 1 <= days <= 30:
                return jsonify(error="Choose 1–30 days with pickup in the next year."), 400
            bid = "RB-" + secrets.token_hex(6).upper()
            booking = Booking(id=bid, user_id=current_user.id, vehicle=int(vid), city=city,
                              start=start, end=end, rate=RATES[vid], created=stamp,
                              paid=method, charged=stamp if method else None)
            try:
                db.session.add(booking)
                db.session.flush()
                db.session.add_all(Slot(city=city, vehicle=int(vid), day=start + timedelta(days=i),
                                        booking_id=bid) for i in range(days))
                db.session.commit()
            except IntegrityError:
                db.session.rollback()
                return jsonify(error="Those dates are taken. Choose another ride or dates."), 409
        else:
            bid = form.get("id")
            eligible = Booking.query.filter_by(id=bid, user_id=current_user.id, status="booked")
            if action == "pay":
                eligible = eligible.filter(Booking.paid == "", Booking.end > today)
                changes = dict(paid=method, charged=stamp)
            elif action == "return":
                eligible = eligible.filter(Booking.paid != "", Booking.start <= today)
                changes = dict(status="returned", closed=stamp)
            elif action == "cancel":
                eligible = eligible.filter(db.or_(Booking.start > today, Booking.paid == ""))
                changes = dict(status="cancelled", closed=stamp)
            else:
                return jsonify(error="Unknown booking operation."), 400
            if not eligible.update(changes, synchronize_session=False):
                db.session.rollback()
                return jsonify(error="Booking unavailable or already updated."), 409
            if action != "pay":
                Slot.query.filter_by(booking_id=bid).delete()
            db.session.commit()
        return jsonify(id=bid)
