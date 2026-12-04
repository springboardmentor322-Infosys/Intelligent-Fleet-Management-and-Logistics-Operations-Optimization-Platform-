# FleetFlow – Fleet and Logistics Management System

**A Full-Stack Fleet and Logistics Management Platform**

FleetFlow is a full-stack web application designed to simplify and centralize fleet and logistics operations through a unified platform. It provides vehicle management, driver management, trip assignments, shipment tracking, maintenance scheduling, fuel monitoring, and simulated GPS vehicle tracking.

The platform offers role-based dashboards for administrators, fleet managers, dispatchers, and drivers, helping streamline transportation workflows and improve operational visibility.

## 🚀 Key Features

### 1. Role-Based Dashboards
- **Admin Dashboard:** Centralized management of users, vehicles, drivers, and system operations.
- **Fleet Manager Dashboard:** Monitor fleet performance, vehicle availability, maintenance, and fuel records.
- **Dispatcher Dashboard:** Manage trips, assign vehicles and drivers, and coordinate shipments.
- **Driver Dashboard:** View assigned trips and access relevant transportation information.

### 2. Fleet Management
- Vehicle registration and management.
- Vehicle availability monitoring.
- Driver information management.
- Fleet status monitoring.

### 3. Trip Management
- Create and manage transportation trips.
- Assign drivers and vehicles.
- Monitor trip progress.
- Manage transportation schedules.

### 4. Shipment Management
- Organize shipment information.
- Manage shipment assignments.
- Track shipment progress and delivery status.

### 5. GPS Vehicle Tracking
- Simulated GPS-based vehicle tracking.
- Map-based vehicle visualization.
- Location monitoring using Leaflet and OpenStreetMap.

### 6. Maintenance Management
- Schedule vehicle maintenance.
- Maintain maintenance records.
- Monitor vehicle service requirements.

### 7. Fuel Management
- Record fuel consumption.
- Maintain fuel logs.
- Monitor fuel-related operational information.

### 8. Analytics and Reports
- Dashboard-based operational insights.
- Data visualization using charts.
- Fleet and logistics performance monitoring.

## 🛠️ Technology Stack

### Frontend
- React.js
- Vite
- JavaScript
- Axios
- React Router
- Recharts
- Leaflet
- OpenStreetMap

### Backend
- Python
- FastAPI
- Uvicorn
- SQLAlchemy
- REST APIs
- WebSockets
- JWT Authentication
- Role-Based Access Control (RBAC)

### Database and Caching
- PostgreSQL
- Redis
- Alembic Database Migrations

### Tools and Testing
- Visual Studio Code
- Git and GitHub
- Docker Compose
- Pytest
- Swagger / OpenAPI

## 🏗️ System Architecture

FleetFlow follows a layered full-stack architecture.

1. **User Interface Layer:** Role-based React dashboards.
2. **Frontend Layer:** Handles navigation, user interactions, API communication, and data visualization.
3. **API Layer:** FastAPI provides REST APIs and WebSocket communication.
4. **Business Logic Layer:** Processes fleet, trip, shipment, driver, maintenance, and fuel operations.
5. **Database Layer:** PostgreSQL stores application data, while Redis supports caching.
6. **External Services:** OpenStreetMap, OSRM, and simulated GPS data support mapping and tracking functionality.

## 📂 Project Structure

```text
FleetFlow/
│
├── backend/
│   ├── app/
│   ├── tests/
│   ├── alembic/
│   ├── requirements.txt
│   ├── alembic.ini
│   ├── ADMIN_SETUP.md
│   └── MILESTONE2.md
│
├── frontend/
│   └── React Application
│
├── .env.example
├── .gitignore
├── compose.yaml
├── README.md
└── LICENSE
```

## ⚙️ Installation and Setup

### Prerequisites

Ensure the following tools are available:
- Python
- Node.js and npm
- PostgreSQL
- Redis
- Docker Desktop (for Docker-based setup)
- Git

### 1. Clone the Repository

```bash
git clone <YOUR_REPOSITORY_URL>
cd <YOUR_REPOSITORY_FOLDER>
```

### 2. Configure Environment Variables

Refer to `.env.example` and configure the required environment variables for your local environment.

Do not upload actual `.env` files or credentials to GitHub.

### 3. Backend Setup

Navigate to the backend directory:

```bash
cd backend
```

Create and activate a Python virtual environment, then install the dependencies:

```bash
python -m venv .venv
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Follow the backend configuration and database migration instructions provided in the project documentation.

### 4. Frontend Setup

Navigate to the frontend directory:

```bash
cd frontend
```

Install dependencies:

```bash
npm install
```

Use the frontend development script defined in `package.json` to start the application.

### 5. Docker Setup

The project includes a `compose.yaml` file for container-based configuration. Refer to the configured services and environment requirements before starting the containers.

## 🔐 Security

- JWT-based authentication.
- Role-Based Access Control (RBAC).
- Environment-based configuration.
- Sensitive credentials excluded from version control.
- Protected application routes and role-specific access.

## 🧪 Testing

The backend includes a Pytest testing suite to validate application functionality and backend operations.

## 🎯 Project Objectives

- Centralize fleet and logistics operations.
- Improve transportation and trip coordination.
- Simplify vehicle and driver management.
- Provide shipment and vehicle tracking visibility.
- Organize maintenance and fuel records.
- Support data-driven operational decisions.

## 🔮 Future Enhancements

- Integration with real-time GPS hardware.
- Advanced route optimization.
- Predictive vehicle maintenance.
- Advanced logistics analytics.
- Enhanced automated reporting.
- Integration with additional third-party logistics services.

## 👩‍💻 Project Information

**Project Name:** FleetFlow

**Project Category:** Full-Stack Web Development

**Domain:** Fleet Management and Logistics Optimization

**Repository:** Intelligent Fleet Management and Logistics Operations Optimization Platform

**Student Branch:** `kasturi-sharanya-fleetflow`

---

**FleetFlow – Making Fleet and Logistics Operations Smarter, Simpler, and More Efficient.**
