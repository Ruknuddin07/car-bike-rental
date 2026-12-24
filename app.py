"""Local car and bike rental demo. Run with python app.py."""

import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path

from flask import (Flask, abort, flash, redirect, render_template, request,
                   send_from_directory, session, url_for)
from flask_login import (LoginManager, UserMixin, current_user, login_required,
                         login_user, logout_user)
from flask_sqlalchemy import SQLAlchemy
from PIL import Image, ImageOps
from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

app = Flask(__name__)
app.config.update(
    SECRET_KEY=os.environ.get("RENTAL_SECRET_KEY") or secrets.token_hex(32),
    SQLALCHEMY_DATABASE_URI=os.environ.get("RENTAL_DATABASE_URL") or "sqlite:///rentals.sqlite3",
    UPLOAD_FOLDER=Path(app.instance_path) / "photos",
    MAX_CONTENT_LENGTH=5 * 1024 * 1024,
    SESSION_COOKIE_SAMESITE="Lax",
)

db = SQLAlchemy(app)
login_manager = LoginManager(app)
login_manager.login_view = "login"


class User(UserMixin, db.Model):
    __tablename__ = 'users'
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    password = db.Column(db.String(255), nullable=False)


class Vehicle(db.Model):
    __tablename__ = 'vehicles'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    name = db.Column(db.String(100))
    type = db.Column(db.String(10))
    image = db.Column(db.String(200))
    is_rented = db.Column(db.Boolean, default=False)
    rented_by = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True)
    price = db.Column(db.Integer)
    rent_time = db.Column(db.DateTime, nullable=True)

    __table_args__ = (
        db.Index("ix_owner_id", "user_id", "id"),
        db.Index("ix_renter_id", "rented_by", "id"),
        db.Index("ix_available_id", "is_rented", "id"),
        db.Index("ix_type_id", "type", "id"),
        db.Index("ix_price_id", "price", "id"),
    )


class Trip(db.Model):
    """Only open trips reference a listing. Receipts survive its removal."""
    __tablename__ = "trips"
    id = db.Column(db.Integer, primary_key=True)
    renter_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    active_vehicle = db.Column(db.Integer, db.ForeignKey("vehicles.id"), unique=True)
    name = db.Column(db.String(100), nullable=False)
    rate = db.Column(db.Integer, nullable=False)
    days = db.Column(db.Integer, nullable=False)
    started = db.Column(db.DateTime, nullable=False)
    returned = db.Column(db.DateTime)
    __table_args__ = (db.Index("ix_trips_renter_id", "renter_id", "id"),)

    @property
    def due(self):
        return self.started + timedelta(days=self.days)


def init_db():
    db.create_all()
    # create_all skips indexes on pre-existing tables.
    for index in Vehicle.__table__.indexes:
        index.create(bind=db.engine, checkfirst=True)


@app.get("/assets/<filename>")
def asset(filename):
    if filename not in {"style.css", "road.svg", "car.svg", "bike.svg"}:
        abort(404)
    return send_from_directory(Path(app.root_path) / "docs", filename)


@app.template_filter("money")
def money(value):
    digits = str(value)
    if len(digits) <= 3:
        return "₹" + digits
    groups = [digits[-3:]]
    rest = digits[:-3]
    while rest:
        groups.append(rest[-2:])
        rest = rest[:-2]
    return "₹" + ",".join(reversed(groups))


@login_manager.user_loader
def load_user(user_id):
    return db.session.get(User, int(user_id))


@app.before_request
def protect_forms():
    if "csrf" not in session:
        session["csrf"] = secrets.token_hex(24)
    if request.method == "POST" and not secrets.compare_digest(
        request.form.get("csrf", "").encode(), session["csrf"].encode()
    ):
        abort(400, "This form has expired. Refresh the page and try again.")


@app.get("/")
def home():
    return redirect(url_for("roadbook"))


@app.route("/register", methods=["GET", "POST"])
def register():
    if request.method == "POST":
        email = request.form.get("username", "").strip().lower()
        password = request.form.get("password", "")
        if len(email) > 80 or not re.fullmatch(r"[a-z0-9._+%-]+@gmail\.com", email):
            flash("Please use a Gmail address.")
        elif not (8 <= len(password) <= 128 and re.search("[A-Z]", password)
                  and re.search("[0-9]", password)):
            flash("Use 8 to 128 characters with an uppercase letter and a digit.")
        else:
            db.session.add(User(username=email, password=generate_password_hash(password)))
            try:
                db.session.commit()
            except IntegrityError:
                db.session.rollback()
                flash("This address already has an account.")
            else:
                flash("Account created. Sign in to continue.")
                return redirect(url_for("login", fleet=request.args.get("fleet")))
    return render_template("auth.html", signup=True)


@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        email = request.form.get("username", "").strip().lower()
        user = User.query.filter_by(username=email).first()
        if user and check_password_hash(user.password, request.form.get("password", "")):
            session.clear()
            login_user(user)
            if request.args.get("fleet") == "1":
                return redirect(url_for("roadbook"))
            return redirect(url_for("dashboard"))
        flash("Incorrect email or password.")
    return render_template("auth.html", signup=False)


@app.post("/logout")
@login_required
def logout():
    logout_user()
    session.clear()
    return redirect(url_for("login"))


@app.get("/dashboard")
@login_required
def dashboard():
    args = request.args
    view = args.get("view", "all")
    if view not in {"all", "available", "mine", "active"}:
        view = "all"
    search = args.get("q", "").strip()[:100]
    kind = args.get("kind", "")
    sort = args.get("sort", "")
    budget = args.get("budget", "")
    days = args.get("days", 1, type=int)
    if not 1 <= days <= 30:
        days = 1
    query = Vehicle.query
    if view == "available":
        query = query.filter(Vehicle.is_rented.is_(False), Vehicle.user_id != current_user.id)
    elif view == "mine":
        query = query.filter_by(user_id=current_user.id)
    elif view == "active":
        query = query.filter_by(rented_by=current_user.id, is_rented=True)
    if search:
        query = query.filter(Vehicle.name.icontains(search, autoescape=True))
    if kind in ("Car", "Bike"):
        query = query.filter_by(type=kind)
    if re.fullmatch(r"[1-9][0-9]{0,6}", budget):
        query = query.filter(Vehicle.price <= int(budget))
    elif budget:
        flash("Enter a daily budget between ₹1 and ₹99,99,999.")
        budget = ""
    orders = {"low": (Vehicle.price, Vehicle.id),
              "high": (Vehicle.price.desc(), Vehicle.id.desc())}
    query = query.order_by(*orders.get(sort, (Vehicle.id.desc(),)))
    vehicles, page, more = window(query)
    ids = [v.id for v in vehicles if v.rented_by == current_user.id]
    trips = {t.active_vehicle: t for t in Trip.query.filter(
        Trip.active_vehicle.in_(ids), Trip.renter_id == current_user.id
    )} if ids else {}
    filters = dict(view=view, q=search, kind=kind, budget=budget, sort=sort, days=days)
    return render_template("dashboard.html", vehicles=vehicles, trips=trips,
                           page=page, more=more, filters=filters, **filters)


def window(query):
    """One extra row determines Next without counting the entire result set."""
    size = 12
    page = max(1, min(request.args.get("page", 1, type=int), 1_000_000))
    rows = query.offset((page - 1) * size).limit(size + 1).all()
    return rows[:size], page, len(rows) > size


@app.get("/history")
@login_required
def history():
    query = Trip.query.filter_by(renter_id=current_user.id).order_by(Trip.id.desc())
    trips, page, more = window(query)
    return render_template("history.html", trips=trips, page=page, more=more, filters={})


@app.get("/photos/<filename>")
@login_required
def photo(filename):
    response = send_from_directory(app.config["UPLOAD_FOLDER"], filename, max_age=3600)
    response.cache_control.public = False
    response.cache_control.private = True
    return response


def save_photo(upload):
    if not upload:
        return None
    folder = Path(app.config["UPLOAD_FOLDER"])
    folder.mkdir(parents=True, exist_ok=True)
    name = secrets.token_hex(16) + ".jpg"
    with Image.open(upload.stream, formats=["PNG", "JPEG", "WEBP"]) as image:
        if image.width * image.height > 16000000:
            raise ValueError("Image is too large.")
        image.thumbnail((1000, 750))
        ImageOps.exif_transpose(image).convert("RGB").save(folder / name, quality=85)
    return name


@app.post("/add")
@login_required
def add():
    name = request.form.get("name", "").strip()
    kind = request.form.get("type")
    price = request.form.get("price", "")
    if not 1 <= len(name) <= 100 or kind not in ("Car", "Bike") or not re.fullmatch(r"[1-9][0-9]{0,6}", price):
        flash("Enter a vehicle name, type and positive daily price up to 9,999,999.")
    else:
        try:
            image = save_photo(request.files.get("image"))
        except (OSError, ValueError, Image.DecompressionBombError):
            flash("Choose a valid JPEG, PNG or WebP image up to 16 megapixels.")
        else:
            db.session.add(Vehicle(user_id=current_user.id, name=name, type=kind,
                                   price=int(price), image=image))
            db.session.commit()
            flash("Vehicle listed.")
    return redirect(url_for("dashboard"))


@app.post("/delete/<int:vid>")
@login_required
def delete(vid):
    vehicle = db.get_or_404(Vehicle, vid)
    filename = vehicle.image
    removed = Vehicle.query.filter_by(id=vid, user_id=current_user.id, is_rented=False).delete()
    db.session.commit()
    if removed and filename and re.fullmatch(r"[0-9a-f]{32}\.jpg", filename):
        (Path(app.config["UPLOAD_FOLDER"]) / filename).unlink(missing_ok=True)
    flash("Listing removed." if removed else "Only your available vehicles can be removed.")
    return redirect(url_for("dashboard"))


@app.post("/rent/<int:vid>")
@login_required
def rent(vid):
    raw_days = request.form.get("days", "1")
    if not re.fullmatch(r"(?:[1-9]|[12][0-9]|30)", raw_days):
        flash("Choose between 1 and 30 days.")
        return redirect(url_for("dashboard"))
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    updated = Vehicle.query.filter(Vehicle.id == vid, Vehicle.user_id != current_user.id,
                                   Vehicle.is_rented.is_(False)).update(dict(
        is_rented=True, rented_by=current_user.id, rent_time=now
    ))
    if updated:
        vehicle = db.session.get(Vehicle, vid)
        trip = Trip(renter_id=current_user.id, active_vehicle=vid, name=vehicle.name,
                    rate=vehicle.price, days=int(raw_days), started=now)
        db.session.add(trip)
        flash(f"Rental started. Estimated total {money(trip.rate * trip.days)}.")
    else:
        flash("This vehicle is unavailable to rent.")
    db.session.commit()
    return redirect(url_for("dashboard", view="active" if updated else "all"))


@app.post("/return/<int:vid>")
@login_required
def return_vehicle(vid):
    updated = Vehicle.query.filter_by(id=vid, rented_by=current_user.id, is_rented=True).update(
        dict(is_rented=False, rented_by=None, rent_time=None))
    if updated:
        Trip.query.filter_by(active_vehicle=vid, renter_id=current_user.id).update(
            dict(active_vehicle=None, returned=datetime.now(timezone.utc).replace(tzinfo=None)))
    db.session.commit()
    flash("Vehicle returned." if updated else "You have no active rental for this vehicle.")
    return redirect(url_for("dashboard"))


# Keep the scheduled fleet separate from owners' instant listings.
from reservations import register_fleet
register_fleet(app, db)


if __name__ == "__main__":
    with app.app_context():
        init_db()
    app.run()
