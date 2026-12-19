# FleetFlow Execution & Operations Guide

Follow these instructions to run the FleetFlow platform on your machine.

---

## Method 1: Docker Compose (All-in-One Deployment)

Docker Compose starts PostgreSQL 16, Redis 7, the FastAPI backend, and the React Vite frontend together with one single command.

```bash
# 1. Open Terminal or PowerShell in the project directory:
cd FleetFlow_Professional

# 2. Start all services:
docker compose up --build
```

### Access URLs:
- **Frontend Web Dashboard**: [http://localhost:5173](http://localhost:5173)
- **FastAPI Backend**: [http://localhost:8000](http://localhost:8000)
- **Interactive API Documentation (Swagger)**: [http://localhost:8000/docs](http://localhost:8000/docs)

---

## Method 2: Local Development (Bare-Metal)

If running without Docker, FleetFlow works out-of-the-box using standard Python and Node.js with built-in SQLite database support (no database setup required!).

### Terminal 1 — Backend (FastAPI):
```bash
cd FleetFlow_Professional/backend

# Create and activate Python virtual environment
python -m venv venv
# Windows:
.\venv\Scripts\activate
# Linux/macOS:
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Start backend server
uvicorn app.main:app --reload --port 8000
```
*The database `fleetflow.db` will be automatically initialized and pre-seeded with enterprise accounts, vehicles, drivers, shipments, and maintenance records.*

### Terminal 2 — Frontend (React + Vite):
```bash
cd FleetFlow_Professional/frontend

# Install dependencies
npm install

# Start development server
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

---

## 🔑 Login Credentials

Use any of the following accounts:

- **Administrator**: `admin@fleetflow.com` / `admin123`
- **Fleet Manager**: `manager@fleetflow.com` / `manager123`
- **Dispatcher**: `dispatcher@fleetflow.com` / `dispatcher123`
- **Driver**: `driver@fleetflow.com` / `driver123`
