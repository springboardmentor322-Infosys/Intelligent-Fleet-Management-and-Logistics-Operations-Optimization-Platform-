"""
FleetFlow - System Configuration (Milestones 1, 2 & 3)
Handles environment settings, database paths, JWT secrets, WebSocket port,
delay thresholds, and role permissions.
"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

# Database configuration
DATABASE_FILE = os.getenv("FLEETFLOW_DB_PATH", str(BASE_DIR / "fleetflow.db"))
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DATABASE_FILE}")

# JWT & Security Configuration
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "fleetflow-super-secret-key-2026-secure-token-hash")
JWT_ALGORITHM = "HS256"
JWT_EXPIRATION_HOURS = int(os.getenv("JWT_EXPIRATION_HOURS", 24))

# Redis / Celery Configuration (for Docker / Render production setup)
REDIS_HOST = os.getenv("REDIS_HOST", "localhost")
REDIS_PORT = int(os.getenv("REDIS_PORT", 6379))
REDIS_DB = int(os.getenv("REDIS_DB", 0))
REDIS_URL = os.getenv("REDIS_URL", f"redis://{REDIS_HOST}:{REDIS_PORT}/{REDIS_DB}")

# Google Maps API Key (Optional - system uses built-in geodesic/traffic engine when unset)
GOOGLE_MAPS_API_KEY = os.getenv("GOOGLE_MAPS_API_KEY", "")

# CORS Configuration
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "*")

# Application Roles
ROLE_ADMIN = "Administrator"
ROLE_FLEET_MANAGER = "Fleet Manager"
ROLE_DISPATCHER = "Dispatcher"
ROLE_DRIVER = "Driver"

ALL_ROLES = [ROLE_ADMIN, ROLE_FLEET_MANAGER, ROLE_DISPATCHER, ROLE_DRIVER]

# RBAC Permission mapping
WRITE_PERMITTED_ROLES = [ROLE_ADMIN, ROLE_FLEET_MANAGER]
DISPATCH_PERMITTED_ROLES = [ROLE_ADMIN, ROLE_FLEET_MANAGER, ROLE_DISPATCHER]
READ_PERMITTED_ROLES = [ROLE_ADMIN, ROLE_FLEET_MANAGER, ROLE_DISPATCHER, ROLE_DRIVER]

# Milestone 2 & 3 Operational Constants
DELAY_THRESHOLD_MINUTES = int(os.getenv("DELAY_THRESHOLD_MINUTES", 15))
MAINTENANCE_UPCOMING_DAYS = int(os.getenv("MAINTENANCE_UPCOMING_DAYS", 7))
SCHEDULER_INTERVAL_SECONDS = int(os.getenv("SCHEDULER_INTERVAL_SECONDS", 30))

# Server & WebSocket settings
SERVER_HOST = os.getenv("HOST", "0.0.0.0")
SERVER_PORT = int(os.getenv("PORT", 5000))
WS_PORT = int(os.getenv("WS_PORT", 5001))
DEBUG_MODE = os.getenv("DEBUG", "False").lower() in ("true", "1", "yes")
