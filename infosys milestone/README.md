# FleetFlow - Fleet Management & Logistics Operations Platform (Milestones 1, 2 & 3)

FleetFlow is a full-stack fleet management, shipment tracking, route optimization, maintenance scheduling, and operational analytics web application built with Python basic libraries (Flask + Python standard library) and SQLite/PostgreSQL.

## Tech Stack
- **Backend:** Python 3, Flask, Werkzeug, Python Standard Library (`sqlite3`, `math`, `threading`, `socket`, `csv`, `hashlib`, `hmac`)
- **Real-Time Tracking:** Pure-Python RFC 6455 WebSocket Server + Server-Sent Events (SSE)
- **Frontend:** HTML5, Tailwind CSS, Vanilla JavaScript (Fetch API), Leaflet.js, Chart.js
- **Database & Tooling:** SQLite (zero-setup local), PostgreSQL DDL (`schema.sql`), Alembic migrations, Docker Compose, Render (`render.yaml`)

---

## Implemented Modules

### Milestone 1: Core Architecture, Auth & Fleet Catalog
- Normalized relational schemas for users, drivers, vehicles, and trips.
- PBKDF2 SHA-256 password hashing and HS256 JWT authentication.
- Role-Based Access Control (RBAC) across 4 roles (`Administrator`, `Fleet Manager`, `Dispatcher`, `Driver`).
- Interactive fleet dashboard with KPI cards, search, status/type filters, vehicle registration, and driver assignment.

### Milestone 2: Shipment Tracking, GPS & Route Optimization
- **Shipment Tracking Workflow:** Enforced state transitions (`Created -> Assigned -> In Transit -> Delivered`, plus `Delayed` and `Cancelled`), delayed shipment flagging, and full status change history timeline.
- **GPS & Map Integration:** `location_pings` storage, simulated GPS coordinate generator clearly tagged as test data, and interactive Leaflet map markers with vehicle ID, speed, trip, and ETA popups.
- **Route Optimization & Traffic-Aware Planning:** Evaluates four route options (`Shortest Route`, `Fastest Route`, `Traffic-Avoidance Route`, `Fuel-Efficient Route`), checks live traffic spikes, recommends alternative routes with projected time savings, and updates trip/shipment ETAs upon acceptance.
- **Trip Scheduling:** Connects one vehicle, one driver, and one route while validating against maintenance vehicles and overlapping assignments.
- **Real-Time Updates:** Authenticated RFC 6455 WebSocket server (port `5001`) and HTTP SSE stream (`/api/tracking/stream`) with automatic client reconnection.

### Milestone 3: Maintenance Management, Fuel Monitoring & Analytics
- **Maintenance Scheduling & Alerts:** Supports categories (`Engine Servicing`, `Oil Change`, `Tyre Replacement`, `Brake Inspection`, `General Servicing`, `Unexpected Repairs`), automatic vehicle availability locking (`In Maintenance`), service history per vehicle, Upcoming/Overdue alert detection, and CSV/Print-PDF report export.
- **Driver Assignment System:** Conflict-checked driver/vehicle/trip allocations with full assignment history.
- **Fuel Monitoring:** Logs refueling transactions, calculates total expenditure (`quantity * price`) and fuel efficiency (`km/L`), and exports CSV reports.
- **Operational Analytics & Performance Dashboard:** Computes fleet utilisation %, on-time delivery %, driver performance, distance travelled, and automated operational insights with interactive charts.
- **Background Job Scheduler:** Pure-Python threaded scheduler (`backend/services/scheduler_service.py`) running periodic maintenance schedule checks, report snapshots, and optional GPS ticks (with `backend/celery_config.py` included for Celery/Redis deployments).

---

## Running Locally

1. Start the application:
   ```bash
   python run.py
   ```
   This initializes the database (`fleetflow.db`), seeds realistic demonstration records for Milestones 1-3, starts the WebSocket server (port `5001`) and background scheduler, and launches the web server at `http://127.0.0.1:5000`.

2. Open in browser:
   ```
   http://127.0.0.1:5000
   ```

---

## Test Accounts (Pre-Seeded)

| Role | Email | Password | Permissions |
|---|---|---|---|
| **Administrator** | `admin@fleetflow.io` | `Admin@123` | Full System & Write Access |
| **Fleet Manager** | `manager@fleetflow.io` | `Manager@123` | Full Fleet, Maintenance & Write Access |
| **Dispatcher** | `dispatcher@fleetflow.io` | `Dispatcher@123` | Trip/Shipment Dispatch, Read-Only Fleet Catalog |
| **Driver** | `driver@fleetflow.io` | `Driver@123` | View Assigned Vehicles/Trips, Status Updates |

---

## Running Automated Tests

```bash
python test_milestone1.py
python test_milestones2_and_3.py
```

---

## Deployment (Render / Docker)

- **Render Blueprint:** [`render.yaml`](render.yaml) configures the Python web service (`python run.py`), PostgreSQL database, and Redis store.
- **Docker Compose:**
  ```bash
  docker compose up -d
  ```
- **Environment Variables:** See [`.env.example`](.env.example).
