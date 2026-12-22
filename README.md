# Car & Bike Rental

A local Flask app for listing cars and bikes, renting another user's vehicle and returning it. Owners can remove available listings. Prices are in rupees per day. No payments or emails are sent.

## Run locally

Use Python 3.13. In this folder, run `python -m venv .venv`. Activate it with `.venv\Scripts\Activate.ps1` in PowerShell or `source .venv/bin/activate` on macOS or Linux.

```sh
python -m pip install -r requirements.txt
python app.py
```

Open [localhost](http://127.0.0.1:5000). Create a test account using a fictional Gmail address and a unique test password. Add a vehicle, then sign out and create a second test account to rent it. A photo is optional. The whole upload request must fit within 5 MiB.

## Storage and testing

The app creates a fresh SQLite database in `instance/rentals.sqlite3` and stores optional photos in `instance/photos`. The old empty root-level database is unused. Sessions expire on restart unless you provide a persistent random `RENTAL_SECRET_KEY` through your environment.

Run `python -m unittest discover -v` to test sign-in, form protection, listings, images, ownership, rentals and returns using an isolated in-memory database.

For a separate **new** MySQL database, install PyMySQL and set `RENTAL_DATABASE_URL` in the environment. Existing databases require a migration for password hashes and password resets. Never reuse credentials from previous versions. Use this as a local learning project only.
