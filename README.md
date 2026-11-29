
# FleetFlow - Milestone 1
Stack: Next.js + Tailwind + Axios, FastAPI, PostgreSQL, Redis, Alembic, Docker Compose, JWT.

1. `docker compose up -d`
2. Backend: `cd backend && python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt`
3. Create migrations yourself: `alembic revision --autogenerate -m "create core tables"` then `alembic upgrade head`. After pulling the manager-approval update, run `alembic revision --autogenerate -m "add manager approval fields"` and `alembic upgrade head` again
4. `python -m app.seed` then `uvicorn app.main:app --reload` (docs at http://localhost:8000/docs)
5. Frontend: `cd frontend && cp .env.local.example .env.local && npm install && npm run dev` (http://localhost:3000)

Seeded logins: admin@fleetflow.com, manager@fleetflow.com, dispatcher@fleetflow.com, driver@fleetflow.com. No password is stored in the code: `python -m app.seed` uses `SEED_PASSWORD` (or `SEED_ADMIN_PASSWORD` and so on) from `backend/.env`, or creates random passwords and prints them once. Change them in Settings after signing in.
Copy `backend/.env.example` to `backend/.env` and set `JWT_SECRET` before any real use. Never commit `.env`.

## Milestone 2 additions
- New tables (shipments, shipment_events, trips): `alembic revision --autogenerate -m "add milestone 2 tables"` then `alembic upgrade head`
- Optional sample shipments: `python -m app.seed_m2`
- GPS is simulated by a background task started with the API. `SIM_SPEED` (default 300) compresses time so a long trip takes minutes; set `SIM_SPEED=1` for real time.
- Pages: /shipments, /trips, /tracking. Live updates use the WebSocket at /ws/tracking.

## Milestone 2 follow-ups
- New columns: `drivers.user_id` and `trips.tracking_mode` (plus `trips.last_tick_at`). Run `alembic revision --autogenerate -m "driver links and tracking mode"` then `alembic upgrade head`
- `cd frontend && npm install` (adds Leaflet), then run `python -m app.seed_m2` again to link the demo driver login
- Optional real road geometry: set `ORS_API_KEY` (free OpenRouteService key) before starting uvicorn. Without it, the modelled routes are used
- Phone GPS needs HTTPS (localhost is exempt). For a quick test on a laptop, use Chrome DevTools > Sensors to fake a location

## Milestone 2 completion
- New tables and columns: `location_pings`, `route_changes`, `shipments.trip_id`, `trips.original_eta`, `trips.eta_logged`. Run `alembic revision --autogenerate -m "milestone 2 completion"` then `alembic upgrade head`
- Optional: link shipments of trips created earlier: `UPDATE shipments s SET trip_id = t.id FROM trips t WHERE t.shipment_id = s.id AND s.trip_id IS NULL;`
- Several shipments can share one trip (same origin and destination). The driver is chosen separately from the vehicle.
- `DELAY_THRESHOLD` (default 0.10) sets how far an ETA may slip, as a share of the planned trip time, before a shipment is Delayed.
- Routing uses the app's own road model with time-of-day traffic (no live traffic). Leaflet with OpenStreetMap tiles is the map.

## Drivers, notifications and the live dashboard
- New table `notifications`: `alembic revision --autogenerate -m "notifications"` then `alembic upgrade head`
- Drivers now give their license number when they sign up, and a driver record is created with the account, so they appear in the Drivers list at once. Existing driver logins without a record can fill in their license on the My trips page, or an admin can use "Add driver" (and link the login) on the dashboard.
- Drivers get in-app notifications when a trip is assigned, cancelled or re-routed. Admins, fleet managers and dispatchers are notified when a shipment becomes delayed or is delivered.
- The dashboard refreshes every 4 seconds and has a Live operations panel.

## GPS trackers (vehicle hardware)
- New table `gps_devices`: `alembic revision --autogenerate -m "gps devices"` then `alembic upgrade head`
- Register a tracker per vehicle on the **GPS devices** page (admin and fleet manager). The device key is shown once.
- A tracker normally reports to its maker's cloud or to a tracking server such as Traccar, which forwards positions to FleetFlow:
  - `POST /gps/ingest` with header `X-Device-Key` (JSON: `lat`, `lng`, `speed_kmh`, `timestamp`)
  - `POST /gps/traccar` for Traccar's JSON position forwarding. Set `TRACCAR_WEBHOOK_KEY` on the server and send it in `forward.header` as `X-Integration-Key: <value>`. The Traccar device identifier must equal the device ID registered here.
- Schedule trips with tracking "Vehicle GPS tracker". A trip on a vehicle without an active tracker is refused.
- Development without hardware: register a **test device**, then `python -m tools.simulate_tracker --key <key> --origin Hyderabad --destination Bangalore` from `backend/`. Its positions are labelled "Test tracker (simulated device)".
- Public deployment: trackers and Traccar must reach the API over the internet, so the API needs a public HTTPS address.

## Driver profiles
- New columns on `users` (`is_active`) and `drivers` (phone, address, emergency contact, license type and issue date, license document, verified flag, photo, off-duty flag, created date). Run `alembic revision --autogenerate -m "driver profiles"` then `alembic upgrade head`.
- Admin pages: **Drivers** (live overview, map, table, filters, export) and **Drivers > profile** (edit, assign vehicle, verify license, activate or deactivate the account, message the driver).
- Drivers get a **Profile** page where they add their photo, details and license document. Nothing is filled in for them: blank fields show "Not provided yet" until the driver adds them.
- Photos are resized in the browser to 256 px and stored in the database; license documents (PDF or image, under 1 MB) are stored the same way.

## Touch-ups
- Only Fleet Managers add, edit and delete vehicles (administrators can view them). Drivers who are off duty or deactivated cannot be assigned to a trip, and the Schedule Trip form hides them. A driver cannot go off duty while they have a scheduled or running trip.
- The dashboard has a live banner, animated stat cards, and an analytics section (deliveries per day, shipments by status, fleet utilization, on-time rate, distance, busiest routes, top drivers). No database change is needed for this update.

## Test trackers and dialogs
- A tracker registered as a **test device** is simulated by the server: it shows online within seconds, parks on the map, and drives the route when a trip uses "Vehicle GPS tracker" (such trips also start on time without a driver). It runs on the demo clock (`SIM_SPEED`). Real trackers are never simulated and stay "never connected" until their first message arrives.
- Every dialog now has a close button (x), closes with Esc or a click outside, and the shipment status dialog has a Back button. Trip details has "Mark delivered" for dispatchers, fleet managers and administrators.

## Milestone 3
Pages: Maintenance (records, vehicle list, alerts and history tabs), Driver assignment, Fuel management, Operational analytics, Fleet performance (Recharts), Reports (PDF/Excel export and generated files), Notifications.
- New tables: `alembic revision --autogenerate -m "milestone 3"` then `alembic upgrade head`.
- Frontend: `npm install` (adds Recharts). Backend: `pip install -r requirements.txt` (adds celery, openpyxl, reportlab).
- Background jobs, from `backend/` in two terminals (Redis must be running, `docker compose up -d`):
  `celery -A app.celery_app worker --loglevel=info --pool=solo`
  `celery -A app.celery_app beat --loglevel=info`
  Daily: maintenance check (06:00 IST), maintenance report (06:30 IST); hourly: analytics snapshot; Mondays: fuel report.
  To test quickly, set `CELERY_BEAT_FAST=1` before starting beat so each job runs every minute.

## Profile and settings
- Profile page for administrators, fleet managers and dispatchers (photo, name, phone, role and what it allows). Drivers keep their own profile page.
- Settings page (staff): notification preferences, start page after sign-in, change password, sign out. Administrators also see read-only system information.
- New columns on `users`: `photo` and `prefs`. Run `alembic revision --autogenerate -m "user profile and preferences"` then `alembic upgrade head`.

