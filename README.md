# FleetFlow

**Intelligent Fleet Management and Logistics Operations Optimization Platform**

FleetFlow helps a logistics company run its fleet from one place. Dispatchers create shipments and plan trips, drivers are assigned to vehicles, vehicles are tracked live on a map, maintenance and fuel are recorded, and managers see performance dashboards and reports.

Built with **FastAPI**, **Next.js**, **PostgreSQL**, **Redis** and **Celery**.

---

## Contents
1. [Features](#features)
2. [Tech stack](#tech-stack)
3. [How it fits together](#how-it-fits-together)
4. [Roles and access](#roles-and-access)
5. [Getting started](#getting-started)
6. [Configuration](#configuration)
7. [Database migrations](#database-migrations)
8. [Background jobs (Celery)](#background-jobs-celery)
9. [Live tracking and GPS trackers](#live-tracking-and-gps-trackers)
10. [Project structure](#project-structure)
11. [API overview](#api-overview)
12. [How key numbers are worked out](#how-key-numbers-are-worked-out)
13. [Deploying on Render](#deploying-on-render)
14. [Known limitations](#known-limitations)

---

## Features

**Accounts and security**
- Sign up and sign in with JWT tokens. Passwords are hashed with bcrypt.
- Four roles: administrator, fleet manager, dispatcher and driver. Every request checks the role and the account state again.
- Fleet manager sign-ups wait for an administrator to approve or reject them.
- Profile page for every user, and a Settings page for staff (notification preferences, start page, password).

**Vehicles and drivers**
- Vehicle register with search, filters and status (Active, Idle, Maintenance). Only fleet managers add, edit and delete vehicles.
- Driver profiles with license details and verification, photo, off-duty switch, vehicle assignment, activate or deactivate, and messaging.
- Driver assignment page: assign an available driver and vehicle to a shipment or change them on a scheduled trip. It refuses drivers who are off duty, vehicles under maintenance, vehicles already on another trip and vehicles too small for the load. Assignment history is kept.

**Shipments, trips and routes**
- Shipments with status history (Created, In Transit, Delayed, Delivered and more), with rules for which status can follow which.
- Trips can carry several shipments with the same origin and destination.
- Route planning over 12 Indian cities with four modes: shortest, fastest, traffic avoidance and fuel efficient, using a time-of-day traffic model. Re-routing a running trip and recalculating its ETA are supported.
- Delay detection: a shipment is marked Delayed when its ETA slips past a set share of the planned trip time.

**Live tracking**
- Map with truck icons that rotate with the heading, speed and ETA, updated live over a WebSocket.
- Three position sources: a built-in simulator for demos, the driver's phone GPS, and real vehicle GPS trackers (direct or through Traccar).

**Maintenance**
- Schedule servicing in six categories (Engine Servicing, Oil Change, Tyre Replacement, Brake Inspection, General Servicing, Unexpected Repairs) with statuses Scheduled, In Progress, Completed and Cancelled.
- Starting a service puts the vehicle under maintenance so it cannot be given trips. It returns to service when the service is completed and confirmed.
- Service history per vehicle with costs and replaced parts.
- Alerts for upcoming (within 7 days) and overdue servicing, which can be resolved once the work is done.

**Fuel**
- Record fuel by vehicle, with the total worked out from quantity and price.
- Consumption, expense and efficiency per vehicle, high-expense flags, charts and PDF or Excel export.

**Analytics and reports**
- Operational analytics: fleet utilisation, trip and delivery performance, driver performance, distance, maintenance and fuel totals, and insights (vehicles needing frequent maintenance, drivers with repeated delays, poorly performing routes).
- Fleet performance dashboard with charts and filters by date, vehicle, driver and trip status.
- Maintenance report with filters and PDF or Excel export.

**Notifications and background work**
- In-app notification bell and a notifications page. Each user can switch alert types on or off.
- Celery jobs check maintenance daily, update analytics hourly and create reports on a schedule.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 (App Router), React, Tailwind CSS, Axios, Leaflet with OpenStreetMap, Recharts |
| Backend | FastAPI, SQLAlchemy 2, Pydantic, Alembic, PyJWT, bcrypt |
| Database | PostgreSQL 16 |
| Cache and queue | Redis 7 |
| Background jobs | Celery with Celery Beat |
| Exports | openpyxl (Excel), reportlab (PDF) |
| Local services | Docker Compose |

---

## How it fits together

```
 Browser (Next.js)
     |  HTTPS (REST)           WebSocket (live positions)
     v                              v
 FastAPI  --------------------------+
   |        \  runs the trip simulator and the WebSocket hub
   |         \
   |          +--> Redis <--- Celery worker and Celery Beat (scheduled jobs)
   v
 PostgreSQL
     ^
     |  POST /gps/ingest, /gps/traccar
 GPS trackers or Traccar
```

The vehicle simulator runs inside the FastAPI process. Celery handles only the scheduled jobs, so live tracking works without a worker.

---

## Roles and access

| Role | What they can do |
|---|---|
| **Administrator** | Approve fleet manager sign-ups. View vehicles. Manage drivers, driver logins and GPS trackers. Assign drivers. Use maintenance, fuel, analytics and reports. Create shipments and trips. |
| **Fleet manager** | Add, edit and delete vehicles. Manage drivers and GPS trackers. Assign drivers. Use maintenance, fuel, analytics and reports. Create shipments and trips. |
| **Dispatcher** | Create shipments, schedule and re-route trips, confirm deliveries, message drivers, watch the live map and see driver and vehicle availability. |
| **Driver** | See their assigned trips, share live location from their phone, and keep their own profile. |

---

## Getting started

### Requirements
- Docker Desktop (for PostgreSQL and Redis)
- Python 3.10 or newer (developed on 3.13)
- Node.js 20 or newer

### 1. Start the database and Redis
```bash
docker compose up -d
```
This starts PostgreSQL on port 5432 and Redis on port 6379.

### 2. Backend
```bash
cd backend
python -m venv .venv
# Windows PowerShell:  .venv\Scripts\Activate.ps1
# macOS or Linux:      source .venv/bin/activate
pip install -r requirements.txt

# create your settings file, then edit it (see Configuration)
cp .env.example .env            # Windows PowerShell: Copy-Item .env.example .env

alembic upgrade head            # builds every table
python -m app.seed              # demo accounts, vehicles and drivers
python -m app.seed_m2           # optional: sample shipments
uvicorn app.main:app --reload
```
The API runs at http://localhost:8000 and its interactive documentation is at http://localhost:8000/docs.

### 3. Frontend
```bash
cd frontend
cp .env.local.example .env.local     # Windows PowerShell: Copy-Item .env.local.example .env.local
npm install
npm run dev
```
Open http://localhost:3000.

### Demo accounts
No password is stored in the code. `python -m app.seed` uses the passwords you set in `backend/.env`, or creates random ones and prints them once.

| Email | Role |
|---|---|
| admin@fleetflow.com | Administrator |
| manager@fleetflow.com | Fleet manager |
| dispatcher@fleetflow.com | Dispatcher |
| driver@fleetflow.com | Driver |

Change these passwords in **Settings** after the first sign-in.

---

## Configuration

Settings are read from environment variables. For local work, put them in `backend/.env` (copy `backend/.env.example`). **Never commit `.env`.**

| Variable | Purpose | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL address | local Docker database |
| `REDIS_URL` | Redis address | `redis://localhost:6379/0` |
| `JWT_SECRET` | Signs login tokens. Set a long random value. | an unsafe development value |
| `CORS_ORIGINS` | Website addresses allowed to call the API, comma separated | `http://localhost:3000` |
| `SEED_PASSWORD` | One password for all demo accounts. Per-account `SEED_ADMIN_PASSWORD`, `SEED_MANAGER_PASSWORD`, `SEED_DISPATCHER_PASSWORD` and `SEED_DRIVER_PASSWORD` also work. | random, printed once |
| `SIM_SPEED` | Demo clock for simulated trips. `300` makes a long trip take minutes; `1` is real time. | `300` |
| `DELAY_THRESHOLD` | How far an ETA may slip, as a share of planned trip time, before a shipment is Delayed | `0.10` |
| `ORS_API_KEY` | Optional OpenRouteService key for real road geometry | none |
| `TRACCAR_WEBHOOK_KEY` | Shared secret for the Traccar integration | none |
| `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND` | Celery Redis addresses | `REDIS_URL` |
| `CELERY_BEAT_FAST` | Set to `1` to run every scheduled job each minute while testing | off |
| `NEXT_PUBLIC_API_URL` (frontend) | Address of the API. It is read when the website is built. | `http://localhost:8000` |

Generate a secret with: `python -c "import secrets; print(secrets.token_urlsafe(48))"`

---

## Database migrations

The migration files are committed in `backend/alembic/versions/`. To build or update a database, run:

```bash
cd backend
alembic upgrade head
```

If you change `app/models.py`, create and apply a new migration:

```bash
alembic revision --autogenerate -m "describe the change"
alembic upgrade head
alembic check        # prints "No new upgrade operations detected" when models and migrations agree
```

---

## Background jobs (Celery)

Celery is optional for local use. Without it the app works fully; alerts refresh when someone opens the Maintenance page and reports can be created from the Reports page.

Start both from `backend/` in two terminals (Redis must be running):

```bash
celery -A app.celery_app worker --loglevel=info --pool=solo     # --pool=solo is for Windows
celery -A app.celery_app beat --loglevel=info
```

On Linux you can run one process that includes the scheduler: `celery -A app.celery_app worker --beat --loglevel=info --concurrency=1`.

| Job | When (India time) |
|---|---|
| Maintenance check: creates alerts and notifies staff | Every day, 06:00 |
| Maintenance report | Every day, 06:30 |
| Analytics snapshot | Every hour |
| Fuel report | Mondays, 06:45 |

Failed jobs retry up to five times with growing delays when the database is briefly unavailable.

---

## Live tracking and GPS trackers

A trip can use one of three tracking modes.

**Simulated (demo).** The server moves the vehicle along the route on the `SIM_SPEED` clock. No hardware is needed.

**Driver phone GPS.** The driver's phone sends its position. Browsers need HTTPS for this (localhost is exempt). To try it on a laptop, use Chrome DevTools, Sensors, to fake a location.

**Vehicle GPS tracker.** Register a tracker for each vehicle on the **GPS devices** page. The device key is shown once, so save it. A tracker usually reports to its maker's cloud or to a server such as Traccar, which forwards positions to FleetFlow:

- `POST /gps/ingest` with the header `X-Device-Key`. JSON body: `lat`, `lng`, `speed_kmh`, `timestamp`.
- `POST /gps/traccar` for Traccar's JSON forwarding. Set `TRACCAR_WEBHOOK_KEY` on the server and send it as the header `X-Integration-Key`. The Traccar device identifier must equal the device ID registered in FleetFlow.

A trip set to use a vehicle tracker is refused if that vehicle has no active tracker. Trackers and Traccar must be able to reach the API over the internet, so the API needs a public HTTPS address.

**Testing without hardware.** Register a *test device*. The server then simulates it. You can also drive it from a script:

```bash
cd backend
python -m tools.simulate_tracker --key <device key> --origin Hyderabad --destination Bangalore
```

---

## Project structure

```
fleetflow/
├── docker-compose.yml          PostgreSQL and Redis for local work
├── README.md
├── backend/
│   ├── alembic/                database migrations
│   ├── requirements.txt
│   ├── .env.example            settings template
│   ├── tools/simulate_tracker.py
│   └── app/
│       ├── main.py             app start, CORS, simulator, WebSocket
│       ├── models.py           database tables
│       ├── schemas.py, schemas_m3.py   input rules
│       ├── security.py         JWT, passwords, role checks
│       ├── routes.py           auth, vehicles, drivers list, dashboard, approvals
│       ├── routes_m2.py        shipments, trips, notifications
│       ├── routes_drivers.py   driver profiles and overview
│       ├── routes_gps.py       tracker devices and GPS intake
│       ├── routes_maintenance.py, routes_assign.py, routes_fuel.py
│       ├── routes_analytics.py, routes_settings.py
│       ├── routing.py, ors.py  route planning
│       ├── tracking.py         status rules, ETA, simulator
│       ├── maintenance_logic.py, fuel_logic.py, analytics.py
│       ├── reportgen.py        Excel and PDF files
│       ├── celery_app.py, tasks.py, jobs.py   background jobs
│       └── seed.py, seed_m2.py demo data
└── frontend/
    ├── lib/                    API client, downloads
    └── app/
        ├── dashboard, shipments, trips, tracking, drivers, devices
        ├── maintenance, assignments, fuel, analytics, fleet-performance, reports
        ├── notifications, profile, settings, my-trips, login
        └── _components/        shared parts (shell, charts, map, forms)
```

---

## API overview

The full, interactive list is at `/docs` when the API is running. Main groups:

| Prefix | What it covers |
|---|---|
| `/auth` | Sign up, sign in, profile, preferences, password change |
| `/admin/managers` | Fleet manager approval |
| `/vehicles` | Vehicle register |
| `/drivers`, `/me/driver` | Driver profiles, overview, a driver's own data |
| `/shipments`, `/trips` | Shipments, trips, status changes, routes, positions |
| `/assignments` | Driver and vehicle assignment and its history |
| `/maintenance` | Records, status changes, alerts, history, report and export |
| `/fuel` | Fuel records, summary and export |
| `/analytics`, `/reports` | Operational analytics, generated report files |
| `/gps` | Tracker intake (`/gps/ingest`, `/gps/traccar`) and device management |
| `/dashboard` | Dashboard numbers and live operations |
| `/settings` | System information for administrators |
| `/ws/tracking` | WebSocket for live positions |
| `/health` | Health check |

---

## How key numbers are worked out

| Number | Rule |
|---|---|
| Delayed shipment | The ETA is later than the original plan by more than `DELAY_THRESHOLD` of the planned trip time |
| On-time delivery | Delivered within 10 minutes of the original ETA |
| Fleet utilisation | Vehicles on a trip divided by vehicles not under maintenance |
| Maintenance alert | Upcoming when a scheduled service is due within 7 days, Overdue when its date has passed |
| Fuel total | Quantity multiplied by price per unit, calculated by the server |
| Fuel efficiency | Distance on completed trips divided by fuel used, for vehicles that use one fuel type |
| High fuel expense | A vehicle spending well above the fleet average |
| Frequent maintenance | Three or more services within 90 days |
| Repeated delays | A driver with two or more delayed deliveries |
| Poor route | Half or more of a route's trips were delayed (at least two trips) |

Analytics are calculated with plain Python rather than Pandas.

---

## Deploying on Render

The website is a dynamic Next.js app, so it runs as a **Web Service**, not a static site. In one region, create:

1. **PostgreSQL** and **Key Value (Redis)**. Copy their internal addresses.
2. **API web service.** Root directory `backend`, runtime Python.
   - Build: `pip install -r requirements.txt`
   - Start: `alembic upgrade head && python -m app.seed && python -m app.seed_m2 && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - Health check path: `/health`
   - Settings: `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `SEED_PASSWORD`, `CORS_ORIGINS`
3. **Website web service.** Root directory `frontend`, runtime Node.
   - Build: `npm install && npm run build`
   - Start: `npm start`
   - Setting: `NEXT_PUBLIC_API_URL`
4. Set `CORS_ORIGINS` to the website address and `NEXT_PUBLIC_API_URL` to the API address (with `https://`, no slash at the end), then redeploy the website. It must be rebuilt because Next.js writes that address into the pages when it builds.
5. Optional: a paid Background Worker with `celery -A app.celery_app worker --beat --loglevel=info --concurrency=1` for the scheduled jobs.

On Render's free plan, web services sleep after about 15 minutes without visitors (which pauses the simulator and live tracking), and the free database expires after 30 days.

---

## Known limitations

- Routing uses the app's own road model over 12 Indian cities with a time-of-day traffic pattern. It does not use live traffic. Setting `ORS_API_KEY` adds real road geometry.
- The map uses OpenStreetMap tiles. There is no satellite layer or Google Maps.
- Simulated trips only move while the API is running.
- Reports created by the scheduled jobs are written to the server's disk (`generated_reports/`). On hosts with temporary disks they disappear when the service restarts. Reports downloaded from the Reports page are not affected.
- There is no automated test suite yet. The app was checked by hand and with small scripts.
