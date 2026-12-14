"""
FleetFlow - Database Abstraction & Schema Layer (Milestones 1, 2 & 3)
Provides relational database connection handling, row-to-dictionary mapping,
and automatic schema creation & migration using Python's built-in sqlite3.
"""
import sqlite3
from contextlib import contextmanager
from backend.config import DATABASE_FILE

def get_db_connection():
    """Create and return a configured database connection with row factory."""
    conn = sqlite3.connect(DATABASE_FILE, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn

@contextmanager
def get_db():
    """Context manager for database connections ensuring proper commit/close."""
    conn = get_db_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

def _ensure_column(cursor, table_name, column_name, column_def):
    """Safely add a column to an existing SQLite table if missing."""
    cursor.execute(f"PRAGMA table_info({table_name});")
    existing_cols = {row[1] for row in cursor.fetchall()}
    if column_name not in existing_cols:
        cursor.execute(f"ALTER TABLE {table_name} ADD COLUMN {column_name} {column_def};")

def init_db():
    """
    Initialize all relational database tables across Milestones 1, 2, and 3.
    """
    with get_db() as conn:
        cursor = conn.cursor()

        # -------------------------------------------------------------
        # MILESTONE 1 TABLES
        # -------------------------------------------------------------
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL,
                full_name TEXT NOT NULL,
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS drivers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                full_name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                phone TEXT NOT NULL,
                license_number TEXT UNIQUE NOT NULL,
                license_type TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Available',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS vehicles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                registration_number TEXT UNIQUE NOT NULL,
                vehicle_type TEXT NOT NULL,
                load_capacity_kg REAL NOT NULL,
                fuel_type TEXT NOT NULL,
                assigned_driver_id INTEGER NULL,
                operational_status TEXT NOT NULL DEFAULT 'Idle',
                notes TEXT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (assigned_driver_id) REFERENCES drivers (id) ON DELETE SET NULL
            );
        """)

        # -------------------------------------------------------------
        # MILESTONE 2 TABLES (Routes, Trips, Shipments, GPS Pings)
        # -------------------------------------------------------------
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS routes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                route_code TEXT UNIQUE NOT NULL,
                origin TEXT NOT NULL,
                destination TEXT NOT NULL,
                origin_lat REAL NOT NULL,
                origin_lng REAL NOT NULL,
                dest_lat REAL NOT NULL,
                dest_lng REAL NOT NULL,
                route_type TEXT NOT NULL,
                distance_km REAL NOT NULL,
                base_duration_min REAL NOT NULL,
                traffic_delay_min REAL NOT NULL DEFAULT 0,
                estimated_duration_min REAL NOT NULL,
                estimated_fuel_liters REAL NOT NULL DEFAULT 0,
                traffic_level TEXT NOT NULL DEFAULT 'Low',
                waypoints_json TEXT NOT NULL DEFAULT '[]',
                is_recommended INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS trips (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                trip_code TEXT UNIQUE NOT NULL,
                vehicle_id INTEGER NOT NULL,
                driver_id INTEGER NOT NULL,
                route_id INTEGER NULL,
                origin TEXT NOT NULL,
                destination TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Scheduled',
                scheduled_departure TIMESTAMP NULL,
                departure_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                arrival_time TIMESTAMP NULL,
                eta TIMESTAMP NULL,
                distance_km REAL NOT NULL DEFAULT 0,
                estimated_duration_min REAL NOT NULL DEFAULT 0,
                traffic_status TEXT NOT NULL DEFAULT 'Normal',
                notes TEXT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (vehicle_id) REFERENCES vehicles (id) ON DELETE CASCADE,
                FOREIGN KEY (driver_id) REFERENCES drivers (id) ON DELETE CASCADE,
                FOREIGN KEY (route_id) REFERENCES routes (id) ON DELETE SET NULL
            );
        """)

        # Safely migrate existing Milestone 1 trips table if needed
        _ensure_column(cursor, "trips", "route_id", "INTEGER NULL")
        _ensure_column(cursor, "trips", "scheduled_departure", "TIMESTAMP NULL")
        _ensure_column(cursor, "trips", "eta", "TIMESTAMP NULL")
        _ensure_column(cursor, "trips", "distance_km", "REAL NOT NULL DEFAULT 0")
        _ensure_column(cursor, "trips", "estimated_duration_min", "REAL NOT NULL DEFAULT 0")
        _ensure_column(cursor, "trips", "traffic_status", "TEXT NOT NULL DEFAULT 'Normal'")
        _ensure_column(cursor, "trips", "notes", "TEXT NULL")
        _ensure_column(cursor, "trips", "created_at", "TIMESTAMP NULL")

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS shipments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                shipment_code TEXT UNIQUE NOT NULL,
                origin TEXT NOT NULL,
                destination TEXT NOT NULL,
                weight_kg REAL NOT NULL DEFAULT 500,
                customer_name TEXT NOT NULL DEFAULT 'Standard Freight Client',
                trip_id INTEGER NULL,
                status TEXT NOT NULL DEFAULT 'Created',
                eta TIMESTAMP NULL,
                actual_delivery_time TIMESTAMP NULL,
                delay_minutes INTEGER NOT NULL DEFAULT 0,
                is_delayed INTEGER NOT NULL DEFAULT 0,
                notes TEXT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (trip_id) REFERENCES trips (id) ON DELETE SET NULL
            );
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS shipment_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                shipment_id INTEGER NOT NULL,
                previous_status TEXT NULL,
                new_status TEXT NOT NULL,
                changed_by TEXT NOT NULL DEFAULT 'System',
                notes TEXT NULL,
                changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (shipment_id) REFERENCES shipments (id) ON DELETE CASCADE
            );
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS location_pings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                vehicle_id INTEGER NOT NULL,
                trip_id INTEGER NULL,
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                speed_kmh REAL NOT NULL DEFAULT 0,
                heading_deg REAL NOT NULL DEFAULT 0,
                is_simulated INTEGER NOT NULL DEFAULT 1,
                recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (vehicle_id) REFERENCES vehicles (id) ON DELETE CASCADE,
                FOREIGN KEY (trip_id) REFERENCES trips (id) ON DELETE SET NULL
            );
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS route_changes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                trip_id INTEGER NOT NULL,
                old_route_id INTEGER NULL,
                new_route_id INTEGER NOT NULL,
                reason TEXT NOT NULL,
                time_saved_min REAL NOT NULL DEFAULT 0,
                changed_by TEXT NOT NULL DEFAULT 'Traffic Optimizer',
                changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (trip_id) REFERENCES trips (id) ON DELETE CASCADE
            );
        """)

        # -------------------------------------------------------------
        # MILESTONE 3 TABLES (Maintenance, Alerts, Assignments, Fuel, Jobs)
        # -------------------------------------------------------------
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS maintenance_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                vehicle_id INTEGER NOT NULL,
                category TEXT NOT NULL,
                description TEXT NOT NULL,
                scheduled_date TEXT NOT NULL,
                completed_date TEXT NULL,
                service_centre TEXT NOT NULL DEFAULT 'FleetFlow Central Garage',
                estimated_cost REAL NOT NULL DEFAULT 0,
                actual_cost REAL NOT NULL DEFAULT 0,
                replacement_parts TEXT NULL,
                status TEXT NOT NULL DEFAULT 'Scheduled',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (vehicle_id) REFERENCES vehicles (id) ON DELETE CASCADE
            );
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS maintenance_alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                maintenance_id INTEGER NOT NULL,
                vehicle_id INTEGER NOT NULL,
                alert_type TEXT NOT NULL,
                message TEXT NOT NULL,
                due_date TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Upcoming',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                resolved_at TIMESTAMP NULL,
                FOREIGN KEY (maintenance_id) REFERENCES maintenance_records (id) ON DELETE CASCADE,
                FOREIGN KEY (vehicle_id) REFERENCES vehicles (id) ON DELETE CASCADE
            );
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS driver_assignments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                driver_id INTEGER NOT NULL,
                vehicle_id INTEGER NOT NULL,
                trip_id INTEGER NULL,
                assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                unassigned_at TIMESTAMP NULL,
                status TEXT NOT NULL DEFAULT 'Active',
                notes TEXT NULL,
                FOREIGN KEY (driver_id) REFERENCES drivers (id) ON DELETE CASCADE,
                FOREIGN KEY (vehicle_id) REFERENCES vehicles (id) ON DELETE CASCADE,
                FOREIGN KEY (trip_id) REFERENCES trips (id) ON DELETE SET NULL
            );
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS fuel_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                vehicle_id INTEGER NOT NULL,
                fuel_type TEXT NOT NULL,
                quantity_liters REAL NOT NULL,
                price_per_liter REAL NOT NULL,
                total_cost REAL NOT NULL,
                odometer_km REAL NOT NULL DEFAULT 0,
                distance_since_last_km REAL NOT NULL DEFAULT 0,
                fuel_efficiency_kmpl REAL NOT NULL DEFAULT 0,
                refuel_date TEXT NOT NULL,
                station TEXT NOT NULL DEFAULT 'Fleet Hub Fuel Station',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (vehicle_id) REFERENCES vehicles (id) ON DELETE CASCADE
            );
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS background_jobs_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                job_name TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Success',
                details TEXT NULL,
                records_processed INTEGER NOT NULL DEFAULT 0,
                executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        """)

        # -------------------------------------------------------------
        # INDEXES FOR PERFORMANCE
        # -------------------------------------------------------------
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_vehicles_status ON vehicles(operational_status);")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_vehicles_type ON vehicles(vehicle_type);")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_vehicles_driver ON vehicles(assigned_driver_id);")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_drivers_status ON drivers(status);")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments(status);")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_shipments_trip ON shipments(trip_id);")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_pings_vehicle ON location_pings(vehicle_id, recorded_at);")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_maint_vehicle ON maintenance_records(vehicle_id, status);")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_fuel_vehicle ON fuel_records(vehicle_id, refuel_date);")

def query_all(query, params=()):
    """Execute a read query and return list of dictionaries."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(query, params)
        rows = cursor.fetchall()
        return [dict(row) for row in rows]

def query_one(query, params=()):
    """Execute a read query and return single dictionary or None."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(query, params)
        row = cursor.fetchone()
        return dict(row) if row else None

def execute_write(query, params=()):
    """Execute insert/update/delete query and return lastrowid and affected rows."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(query, params)
        return {
            "last_row_id": cursor.lastrowid,
            "row_count": cursor.rowcount
        }
