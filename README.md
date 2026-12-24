# Roadbook · Car & Bike Rental

[Try the interactive demo](https://ruknuddin07.github.io/car-bike-rental/) · [Run the Flask app](#run-locally)

![Mountain road at sunset](docs/road.svg)

Find a vehicle within a daily budget, compare trip estimates and keep a record of your rentals. In the demo, try a ₹700 daily limit and three days. Rent the Trail bike for an estimated ₹1,950, return it from **My rentals**, then open **History**.

The [GitHub Pages demo](docs/) uses six sample vehicles and keeps trips in the current browser tab when session storage is available. Reset demo clears them. The Flask app adds accounts, owner listings, photos and a shared database. Both are learning projects. Neither processes payments or makes real reservations.

## Features

- Search names, filter by car or bike, set a maximum daily rate and sort by price.
- Choose 1–30 days. The estimate is the daily rate multiplied by planned days. Rentals start immediately and remain active until returned. Due dates are advisory.
- Owners can list vehicles with optional photos and remove available listings. Renters can see active trips and their own history, including the original name and rate after a listing is removed.
- A conditional database update claims an available vehicle. The trip record and vehicle change commit together. Only the renter can return it.
- The catalogue fetches 12 cards plus one lookahead row per page. It skips the full count query. Photos load lazily, and active trip details use a single batched lookup.

## Run locally

Use Python 3.13. In the project directory, run `python -m venv .venv`. Activate it with `.venv\Scripts\Activate.ps1` on Windows or `source .venv/bin/activate` on macOS or Linux.

```sh
python -m pip install -r requirements.txt
python app.py
```

Open [the local app](http://127.0.0.1:5000). Create a test account with a fictional Gmail address and a unique test password. Add a vehicle, sign out, then use a second test account to rent and return it. The whole upload request must fit within 5 MiB. JPEG, PNG and WebP inputs are limited to 16 megapixels.

## Storage and upgrades

The default database is `instance/rentals.sqlite3`. Photos live under `instance/photos`. The older root-level database is unused. The app generates a fresh session key on startup unless you set a persistent random `RENTAL_SECRET_KEY`.

Back up your instance folder before upgrading. Running `python app.py` adds the trips table and missing indexes to the previous Flask schema without resetting listings. Existing active rentals remain returnable. History starts with new rentals because the old schema did not record the planned duration. Flask stores and displays trip times in UTC.

For a separate new MySQL database, install PyMySQL and set `RENTAL_DATABASE_URL`. Older schemas without hashed passwords require a separate migration and password resets. The test suite uses SQLite.

## Tests and performance

```sh
python -m unittest discover -v
python benchmark.py
```

The tests cover sign-in, form protection, photos, competing renters, access to receipts, legacy rentals, filters and bounded database queries. The benchmark seeds an isolated in-memory SQLite database with 5,000 vehicles and reports the median of nine warm dashboard requests. On a local Python 3.13 run, the original dashboard rendered 5,000 cards (1,630,700 bytes). The paginated dashboard returned 12 cards (about 12 KB). Times vary by machine. This measures Flask response generation, excluding the network, images and browser rendering.
