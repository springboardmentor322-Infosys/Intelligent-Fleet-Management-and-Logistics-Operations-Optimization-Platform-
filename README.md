# FleetFlow - Fleet Management System (Milestone 1)

FleetFlow is a web-based fleet monitoring and logistics platform developed for Milestone 1. It provides vehicle tracking, driver assignment, authentication with role-based access control (RBAC), and operational fleet statistics.

## Tech Stack
- **Backend:** Python (Flask), SQLite / PostgreSQL
- **Frontend:** HTML5, Tailwind CSS, JavaScript (Fetch API)
- **Security:** PBKDF2 SHA-256 password hashing, HS256 JWT authentication
- **DevOps / Database Tooling:** Docker Compose (PostgreSQL 16, Redis 7), Alembic migrations

---

## Features Implemented in Milestone 1

### 1. Authentication & Role-Based Access Control (RBAC)
- User registration and login with JWT access tokens.
- Four distinct system roles with enforced backend permissions:
  - **Administrator:** Full system access (create, edit, delete vehicles, assign drivers).
  - **Fleet Manager:** Full fleet operational access (create, edit, delete vehicles, assign drivers).
  - **Dispatcher:** Restricted access (view fleet availability and trips; vehicle modifications return `403 Forbidden`).
  - **Driver:** Restricted access (view assigned vehicles and delivery statuses; modifications return `403 Forbidden`).

### 2. Vehicle Registration & Asset Management
- Form and REST endpoints to register vehicles with attributes:
  - Registration Plate / Number
  - Vehicle Type (`Heavy Truck`, `Delivery Van`, `Electric Cargo Van`, `Box Truck`, etc.)
  - Payload Capacity (kg)
  - Fuel Type (`Diesel`, `Electric`, `Petrol`, `Hybrid`, `CNG`)
  - Operational Status (`Active`, `Idle`, `In Maintenance`)
  - Driver Assignment
- Full CRUD support (Create, Read, Update, Delete) protected by RBAC.

### 3. Fleet Monitoring Dashboard
- Top-level overview cards:
  - Total Fleet Count
  - Active Vehicles
  - Vehicles in Maintenance
  - Idle Vehicles
  - Total Drivers & Unassigned Drivers
- Interactive vehicle data table with real-time text search and status/type filters.
- Driver roster modal displaying license details and current vehicle assignments.

### 4. Database Design & Migration Setup
- Normalized relational tables: `users`, `vehicles`, `drivers`, `trips`.
- Alembic migration scripts and PostgreSQL DDL (`schema.sql`).
- Docker Compose configuration for running PostgreSQL and Redis simultaneously.

---

## Getting Started

### Prerequisites
- Python 3.10+
- (Optional) Docker & Docker Compose for containerized PostgreSQL/Redis

### Installation & Execution

1. Clone the repository:
   ```bash
   git clone <your-repo-url>
   cd "infosys milestone_1"
   ```

2. Run the application:
   ```bash
   python run.py
   ```
   *Note: This automatically initializes the local database, creates the required tables, seeds sample data, and starts the web server.*

3. Open your browser and navigate to:
   ```
   http://127.0.0.1:5000
   ```

---

## Test Accounts (Pre-Seeded)

The database includes sample accounts to test different role permissions:

| Role | Email | Password | Permissions |
|---|---|---|---|
| **Administrator** | `admin@fleetflow.io` | `Admin@123` | Full Write Access |
| **Fleet Manager** | `manager@fleetflow.io` | `Manager@123` | Full Write Access |
| **Dispatcher** | `dispatcher@fleetflow.io` | `Dispatcher@123` | Read-Only (403 on write) |
| **Driver** | `driver@fleetflow.io` | `Driver@123` | Read-Only (403 on write) |

---

## Running Automated Tests

Run the test suite to verify authentication, RBAC restrictions, CRUD operations, and dashboard stats:

```bash
python test_milestone1.py
```

All 11 unit tests verify:
- Health check and database setup
- User registration and duplicate email rejection
- Login with password hash verification and JWT issuance
- RBAC enforcement (Admin/Manager allowed; Dispatcher/Driver blocked with 403)
- Vehicle creation, editing, deletion, and driver assignment workflows
- Filter and search queries

---

## Project Structure

```
.
├── backend/
│   ├── app.py              # Main Flask app & route registration
│   ├── auth.py             # JWT token handling, hashing, and RBAC decorators
│   ├── config.py           # App configuration and constants
│   ├── database.py         # Database connection helper and table initialization
│   ├── seed_data.py        # Seed script for users, drivers, and vehicles
│   └── routes/
│       ├── auth_routes.py  # User authentication endpoints
│       ├── vehicle_routes.py # Vehicle CRUD and assignment endpoints
│       ├── driver_routes.py  # Driver listing and details
│       └── stats_routes.py   # Aggregated fleet KPI stats
├── frontend/
│   ├── static/             # CSS and JavaScript client files
│   └── templates/
│       └── index.html      # Fleet monitoring dashboard UI
├── alembic/                # Alembic database migrations
├── schema.sql              # PostgreSQL DDL table definitions
├── docker-compose.yml      # Docker configuration for PostgreSQL & Redis
├── Dockerfile              # Container definition
├── requirements.txt        # Python dependencies
├── run.py                  # Main entry point script
└── test_milestone1.py      # Automated unit test suite
```
