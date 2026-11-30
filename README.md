# FleetFlow — Smart Fleet Management & Real-Time Logistics Platform

**FleetFlow** is a full-stack, real-time fleet operations and logistics management platform built with **React**, **Python FastAPI**, **SQLAlchemy**, **WebSockets**, and **Celery + Redis**. It unifies live GPS telemetry, traffic-aware route optimization, shipment lifecycle tracking, driver & vehicle management, preventive maintenance, and executive analytics in a single operational command center.

---

## Core Capabilities

### 1. Real-Time GPS Telemetry & WebSocket Streaming
- **Hardware-Independent GPS Ingestion (`POST /api/gps/ping`, `GET /api/gps/latest`, `GET /api/gps/provider-info`)**: Supports dedicated M2M 4G LTE vehicle trackers transmitting coordinates (`vehicleId`, `deviceId`, `lat`, `lng`, `speed`, `timestamp`) directly to FastAPI via `X-Device-Key` authentication.
- **Built-in Telemetry Simulator**: Includes a local `SIMULATED_TELEMATICS` generator in the **Live GPS Tracking** workspace to test real-time map updates without physical hardware.
- **Live WebSocket Broadcast (`WS /ws/tracking`)**: Authenticated WebSocket channel with automatic reconnection and role-based filtering that streams vehicle positions, speeds, trip progress, and dynamic ETAs to the UI without page reloads.

### 2. Traffic-Aware Route Optimization & Dynamic Rerouting
- **Multi-Mode Route Scoring (`/api/routes/optimize`, `/api/trips/{id}/reroute`)**: Queries real road geometry from **OSRM** (with alternative routes and via-point detours) and geocodes hubs via **OpenStreetMap Nominatim**.
- **Four Optimization Profiles**: Evaluates candidate corridors and selects **Fastest**, **Traffic-Avoidance**, **Shortest**, and **Fuel-Efficient** routes using a speed-dependent fuel consumption curve and time-of-day (IST) congestion modeling.
- **In-Transit Rerouting & Fallback**: Reroutes active trips from the vehicle's current snapped GPS position while preserving the traveled trail. Falls back to curved estimated corridors when offline.

### 3. Shipment Lifecycle & Trip Scheduling
- **End-to-End Shipment Tracking (`/api/shipments`)**: Full state machine (`Created → Assigned → In Transit → Delivered`, plus `Delayed` and `Cancelled`), delayed-shipment alert banners, estimated vs. actual arrival comparisons, and status audit timelines.
- **Conflict-Checked Dispatch (`POST /api/trips`, `GET /api/trips/{id}`)**: Links a vehicle, driver, and optimized route while blocking double-booking (`409 Conflict`) for vehicles/drivers already on active trips, vehicles in maintenance, or off-duty drivers.

### 4. Driver, Vehicle & Maintenance Operations
- **Driver Management & Profile (`DriverProfilePage.jsx`)**: Personal details, license & document verification, assigned vehicle, live trip status, duty state (`Available`, `On Trip`, `At Stop`, `Off Duty`), performance metrics, and admin controls.
- **Preventive Maintenance & Alerts**: Service scheduling, maintenance logs, and automated alerts for upcoming or overdue inspections.

### 5. Analytics, Reports & Background Jobs
- **Fleet Performance & Fuel Analytics**: Interactive **Recharts** visualizations for on-time delivery rates, fuel consumption trends, and operational cost savings.
- **Automated Reporting & Exports**: Generate and download operational reports in **PDF** (`fpdf2`) and **Excel** (`openpyxl` / `pandas`).
- **Asynchronous Processing (`Celery` + `Redis`)**: Background workers and scheduled beat tasks handle periodic telemetry checks, report generation, and alert dispatching.

### 6. Dual Persistence & Database Migrations
- Mirrors operational records across **SQLAlchemy** (`SQLite` by default for local development, `PostgreSQL` via `DATABASE_URL` in production) with **Alembic** schema migrations and JSON state snapshots.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite 6, Recharts, Custom 3D UI & CSS Animations |
| **Backend** | Python, FastAPI, Uvicorn, Pydantic v2, WebSockets |
| **Database & ORM** | SQLAlchemy 2.0, Alembic, PostgreSQL / SQLite |
| **Async & Queue** | Celery, Redis |
| **Reporting & Data** | Pandas, OpenPyXL, FPDF2 |
| **Routing & Maps** | OSRM, OpenStreetMap Nominatim |
| **Deployment** | Docker, Docker Compose |

---

## Project Structure

```text
fleetflow-react-python/
├── backend/
│   ├── alembic/             # Database migration scripts
│   ├── data/                # Local SQLite DB & JSON data store
│   ├── main.py              # FastAPI application, REST & WebSocket endpoints
│   ├── database.py          # SQLAlchemy models & session management
│   ├── celery_app.py        # Celery worker & beat configuration
│   ├── tasks.py             # Background & scheduled tasks
│   └── requirements.txt     # Python dependencies
├── frontend/
│   ├── public/              # Static assets & brand icons
│   ├── src/
│   │   ├── components/      # Landing page, maps, modals, analytics & workspace views
│   │   ├── App.jsx          # Main workspace shell & routing state
│   │   ├── api.js           # REST client & auth token helpers
│   │   └── styles.css       # Design system, layout & animation keyframes
│   └── package.json         # Frontend scripts & dependencies
├── Dockerfile
├── docker-compose.yml       # Full stack (PostgreSQL, Redis, FastAPI, Celery)
└── .env.example             # Environment variable template
```

---

## Getting Started

### Option 1: Local Development

#### 1. Start the Python FastAPI Backend
```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

#### 2. Start the React Frontend
```bash
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173/`** in your browser.

---

### Option 2: Docker Compose (Production-Style Stack)
Runs **PostgreSQL**, **Redis**, **FastAPI**, **Celery Worker**, and **Celery Beat** together:

```bash
docker compose up --build
```
The API and served application will be available on **`http://localhost:8000/`**.

---

## Environment Configuration
Copy `.env.example` to `.env` and adjust values as needed:
- `DATABASE_URL` — PostgreSQL or SQLite connection string
- `REDIS_URL` / `CELERY_BROKER_URL` — Redis broker for background tasks
- `CORS_ORIGINS` — Allowed frontend origins

---

## Operational Notes
- Outbound internet access is required for live **OSRM** routing and **Nominatim** geocoding; when offline, FleetFlow automatically falls back to curved estimated corridors and marks them as approximate in the UI.
- Incoming GPS pings are snapped to the active trip's road geometry to compute live progress, remaining distance, and dynamic ETA.
