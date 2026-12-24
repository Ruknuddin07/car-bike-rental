<h1 align="center"><img src="docs/logo.svg" width="34" alt=""> Roadbook</h1>

<p align="center">
  <strong>Car and bike rentals in Karnataka</strong><br>
  Compare nine vehicles across five cities, reserve dates and track every payment and refund.
</p>

<p align="center">
  <a href="https://ruknuddin07.github.io/car-bike-rental/"><strong>Open live demo</strong></a> ·
  <a href="https://ruknuddin07.github.io/car-bike-rental/#dashboard">Dashboard</a> ·
  <a href="https://ruknuddin07.github.io/car-bike-rental/#payments">Payment history</a> ·
  <a href="#run-locally">Run locally</a>
</p>

[![A white SUV on a coastal road at sunset. Open the Roadbook demo.](docs/coast.jpg)](https://ruknuddin07.github.io/car-bike-rental/)

> [!NOTE]
> Roadbook is a portfolio project. The fleet and pickup points are illustrative. The UPI and card simulators never ask for payment details or move money.

## Try a three-day rental

Choose **Bengaluru**, set pickup to tomorrow and return three days after pickup. Select **Bikes** and open the **Royal Enfield Classic 350**. At ₹850 per day, the quote comes to **₹2,550**.

| What to do | What changes |
| --- | --- |
| Select **Pay later** and confirm | [My bookings](https://ruknuddin07.github.io/car-bike-rental/#bookings) shows **Payment due**. The bike disappears from searches for overlapping dates in Bengaluru. |
| Choose **Pay now** and try the UPI simulator | The [dashboard](https://ruknuddin07.github.io/car-bike-rental/#dashboard) shows one upcoming trip and ₹2,550 net paid. |
| Cancel before pickup | The bike becomes available again. [Payments](https://ruknuddin07.github.io/car-bike-rental/#payments) keeps the original ₹2,550 payment and a separate −₹2,550 refund. Net paid returns to ₹0. |

Download a text receipt for the booking or export the transaction history as CSV. To try an early return, book a ride starting today, pay at checkout and select **Return vehicle**. The original price stays the same.

## Explore the fleet

- **Pickup locations** include Bengaluru, Bhatkal, Mangaluru, Mysuru and Udupi. Each city has a designated pickup and return point.
- **Search and compare** by name, category, vehicle type, daily budget, transmission or minimum seats. Sort by price and save favourites with the heart button.
- **Manage trips** from the dashboard and filter bookings by status. Unpaid reservations expire on the return date.

## Choose a version

| | [GitHub Pages demo](https://ruknuddin07.github.io/car-bike-rental/) | Flask app |
| --- | --- | --- |
| Access | Open in a browser | Browse as a guest, sign in to book |
| Bookings and payment history | Stored in this browser on this device | Private to each account in SQLite by default |
| Availability | Based on this browser’s bookings | Shared across accounts on the same server |
| Saved vehicles | Stored in the browser | Stored in the browser per account |
| Community listings | Unavailable | Add a vehicle, upload a photo or rent from another account |

The two versions use the same [fleet and rates](docs/fleet.json). Bookings do not transfer between them. To clear the public demo, choose **Profile → Reset demo data**. This removes local bookings, test transactions and saved vehicles.

## How Roadbook prevents double bookings

Rentals last **1–30 days** and can start up to 365 days ahead. Dates follow Indian Standard Time. A booking from the 10th to the 12th reserves the 10th and 11th, leaving the 12th free for another pickup.

In [`reservations.py`](reservations.py), Flask stores the booking and all reserved days in one database transaction. A composite primary key allows only one row per **city, vehicle and day**. If two renters request the same dates at once, the conflicting reservation rolls back in full and the server returns HTTP 409.

Flask takes the daily rate from the fleet catalogue and saves it with the booking. A payment can be recorded only once. Cancelling an unpaid reservation releases the dates without creating a refund. [`docs/data.js`](docs/data.js) calculates the payment history from the stored charge and cancellation timestamps.

## Run locally

Tested with **Python 3.13**. Node.js 22 is only needed for the JavaScript tests.

```sh
git clone https://github.com/Ruknuddin07/car-bike-rental.git
cd car-bike-rental
python -m venv .venv
```

Activate the environment with `.\.venv\Scripts\Activate.ps1` in Windows PowerShell or `source .venv/bin/activate` on macOS or Linux. If your system uses `python3`, use it to create the environment.

```sh
python -m pip install -r requirements.txt
python app.py
```

Open [Roadbook on localhost](http://127.0.0.1:5000/roadbook/). Register with a fictional Gmail address and a unique test password of 8–128 characters containing an uppercase letter and a digit.

To preview just the GitHub Pages version, run `python -m http.server 8000 --directory docs` from the repository root and open [localhost:8000](http://localhost:8000/).

<details>
<summary><strong>Community listings, storage and upgrades</strong></summary>

The Flask app also includes a separate **Profile → Community listings** board. List a vehicle with one account and rent it immediately with another. This board has its own history, uses UTC and shows estimates without checkout. Optional JPEG, PNG and WebP photos have a 16-megapixel limit. The entire upload request must fit within 5 MiB.

| Setting | Default or purpose |
| --- | --- |
| `instance/rentals.sqlite3` | Local database created on first run |
| `instance/photos/` | Uploaded community vehicle photos |
| `RENTAL_SECRET_KEY` | Set a persistent random secret to keep sessions valid across restarts. Otherwise the app generates a fresh key at startup. |
| `RENTAL_DATABASE_URL` | Override the SQLite connection. For a new MySQL database, install PyMySQL and supply its SQLAlchemy connection URL. |

Back up `instance/` before upgrading. Starting the app creates missing tables and vehicle indexes. The older root-level database is unused. Existing active community rentals can still be returned, but earlier rentals lack the duration needed to reconstruct their history. Older schemas without hashed passwords require a separate migration and password resets.

</details>

## Tests and performance

```sh
python -m unittest discover -v
node --test test_demo.cjs
python benchmark.py
```

The 12 Python tests and 3 JavaScript tests cover competing bookings, adjacent dates, account privacy, payment and refund rules, early returns, uploads and community listings.

[The benchmark](benchmark.py) loads 5,000 synthetic listings into an isolated in-memory SQLite database. On one local run with Python 3.13, the **community dashboard** returned 12 cards in 11,943 bytes of HTML, with a median response time of **2.41 ms** across nine warm requests. This measures Flask response generation only. Network time, images and browser rendering are excluded.

---

Built by [Khuzaima Ruknuddin](https://github.com/Ruknuddin07) with Python, Flask, SQLAlchemy, SQLite and vanilla JavaScript.
