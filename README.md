# Roadbook · Car & Bike Rental

[Open Roadbook](https://ruknuddin07.github.io/car-bike-rental/) · [Run with Flask](#run-locally)

![Roadbook on the coastal highway](docs/coast.jpg)

Choose a city and rental dates, compare cars and bikes, and manage bookings from a personal dashboard. The sample fleet has nine vehicles at five pickup locations in Karnataka. The availability calendar uses Indian Standard Time. Vehicle images are illustrative.

**This is a portfolio project.** All bookings, pickup points and payments are simulated. No card number, UPI ID, PIN or real transfer is required.

## Try a complete trip

1. Choose Bengaluru and a three-day rental starting tomorrow. Filter by bikes and select the Classic 350.
2. Review the pickup point, dates and ₹2,550 total. Select **Pay later** and confirm the booking.
3. Under **My bookings**, select **Pay now** and try the UPI or card simulator. The dashboard updates after each change.
4. Cancel before pickup. Open **Payments** to see both transactions, download the booking receipt or export the ledger as CSV.
5. For an immediate rental, choose today and pay at checkout. Use **Return vehicle** to finish early. Early returns keep the original price.

## How it works

| Feature | GitHub Pages | Flask |
| --- | --- | --- |
| Search, filters, date picker, shortlist | In browser | In browser |
| Bookings and simulated payments | Local storage in this browser | Private per account in SQLite |
| Availability | Current browser | Shared across signed-in accounts |
| Photo uploads and owner listings | Not available | Separate community board under Profile |

Bookings last 1–30 days and can start up to a year ahead. A return date is available for a subsequent pickup. The server reserves each vehicle-day at a location using a unique database key in one transaction. Overlaps roll back the entire reservation. Test charges use server-side rates. Cancelling an unpaid trip releases dates without a refund. A paid cancellation before pickup records a full test refund. The payment ledger is derived from stored charge and cancellation timestamps.

The public demo stores data locally until **Profile → Reset demo data** or browser storage is cleared. It does not sync across devices. Use a local HTTP server such as `python -m http.server 8000 --directory docs` to preview the static site.

## Run locally

Use Python 3.13 and run `python -m venv .venv`. Activate it with `.venv\Scripts\Activate.ps1` on Windows or `source .venv/bin/activate` on macOS or Linux.

```sh
python -m pip install -r requirements.txt
python app.py
```

Open [the local app](http://127.0.0.1:5000). Browse as a guest or sign in to book. For testing, use fictional Gmail addresses and unique test passwords. For the separate **Community listings** board, list a vehicle with one account and rent it immediately from another. Photos are optional, with a 5 MiB request limit and 16-megapixel limit for JPEG, PNG and WebP files. The community board uses estimates, keeps its own history and has no checkout.

## Storage and upgrades

The default database is `instance/rentals.sqlite3`. Photos live under `instance/photos`. The older root-level database is unused. The app generates a fresh session key on startup unless you set a persistent random `RENTAL_SECRET_KEY`.

Back up your instance folder before upgrading. Running `python app.py` adds the trips, fleet bookings and inventory slots tables and missing indexes to the previous Flask schema without resetting listings. Existing active rentals remain returnable. History starts with new rentals because the old schema did not record the planned duration. The community board displays times in UTC.

For a separate new MySQL database, install PyMySQL and set `RENTAL_DATABASE_URL`. Older schemas without hashed passwords require a separate migration and password resets. The test suite uses SQLite.

## Tests and performance

```sh
python -m unittest discover -v
node --test test_demo.cjs
python benchmark.py
```

Use Node.js 22 for the JavaScript tests. The tests cover scheduled booking conflicts, payments, refunds, sign-in, form protection, photos, competing renters, access to receipts, legacy rentals, filters and bounded database queries. The benchmark seeds an isolated in-memory SQLite database with 5,000 community listings and reports the median of nine warm dashboard requests. On a local Python 3.13 run, the original dashboard rendered 5,000 cards (1,630,700 bytes). The paginated dashboard returned 12 cards (about 12 KB). Times vary by machine. This measures Flask response generation, excluding the network, images and browser rendering.
