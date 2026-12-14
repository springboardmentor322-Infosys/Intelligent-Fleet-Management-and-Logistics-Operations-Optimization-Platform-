-- =====================================================================
-- FleetFlow - Complete PostgreSQL Database Schema (Milestones 1, 2 & 3)
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. USERS TABLE
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(100) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(50) NOT NULL CHECK (role IN ('Administrator', 'Fleet Manager', 'Dispatcher', 'Driver')),
    full_name VARCHAR(200) NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. DRIVERS TABLE
CREATE TABLE IF NOT EXISTS drivers (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(200) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    phone VARCHAR(50) NOT NULL,
    license_number VARCHAR(100) UNIQUE NOT NULL,
    license_type VARCHAR(100) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'On Duty', 'On Trip', 'Off Duty')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. VEHICLES TABLE
CREATE TABLE IF NOT EXISTS vehicles (
    id SERIAL PRIMARY KEY,
    registration_number VARCHAR(50) UNIQUE NOT NULL,
    vehicle_type VARCHAR(100) NOT NULL,
    load_capacity_kg NUMERIC(10, 2) NOT NULL CHECK (load_capacity_kg > 0),
    fuel_type VARCHAR(50) NOT NULL CHECK (fuel_type IN ('Diesel', 'Electric', 'Petrol', 'Hybrid', 'CNG')),
    assigned_driver_id INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
    operational_status VARCHAR(50) NOT NULL DEFAULT 'Idle' CHECK (operational_status IN ('Active', 'Assigned', 'Idle', 'In Maintenance')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. ROUTES TABLE (Milestone 2)
CREATE TABLE IF NOT EXISTS routes (
    id SERIAL PRIMARY KEY,
    route_code VARCHAR(80) UNIQUE NOT NULL,
    origin VARCHAR(255) NOT NULL,
    destination VARCHAR(255) NOT NULL,
    origin_lat DOUBLE PRECISION NOT NULL,
    origin_lng DOUBLE PRECISION NOT NULL,
    dest_lat DOUBLE PRECISION NOT NULL,
    dest_lng DOUBLE PRECISION NOT NULL,
    route_type VARCHAR(50) NOT NULL,
    distance_km NUMERIC(10, 2) NOT NULL,
    base_duration_min NUMERIC(10, 2) NOT NULL,
    traffic_delay_min NUMERIC(10, 2) NOT NULL DEFAULT 0,
    estimated_duration_min NUMERIC(10, 2) NOT NULL,
    estimated_fuel_liters NUMERIC(10, 2) NOT NULL DEFAULT 0,
    traffic_level VARCHAR(50) NOT NULL DEFAULT 'Low',
    waypoints_json TEXT NOT NULL DEFAULT '[]',
    is_recommended BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. TRIPS TABLE (Milestone 1 & 2)
CREATE TABLE IF NOT EXISTS trips (
    id SERIAL PRIMARY KEY,
    trip_code VARCHAR(50) UNIQUE NOT NULL,
    vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    driver_id INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
    route_id INTEGER REFERENCES routes(id) ON DELETE SET NULL,
    origin VARCHAR(255) NOT NULL,
    destination VARCHAR(255) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'In Transit', 'Delayed', 'Completed', 'Cancelled')),
    scheduled_departure TIMESTAMP WITH TIME ZONE,
    departure_time TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    arrival_time TIMESTAMP WITH TIME ZONE,
    eta TIMESTAMP WITH TIME ZONE,
    distance_km NUMERIC(10, 2) DEFAULT 0,
    estimated_duration_min NUMERIC(10, 2) DEFAULT 0,
    traffic_status VARCHAR(50) DEFAULT 'Normal',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 6. SHIPMENTS TABLE (Milestone 2)
CREATE TABLE IF NOT EXISTS shipments (
    id SERIAL PRIMARY KEY,
    shipment_code VARCHAR(60) UNIQUE NOT NULL,
    origin VARCHAR(255) NOT NULL,
    destination VARCHAR(255) NOT NULL,
    weight_kg NUMERIC(10, 2) NOT NULL DEFAULT 500,
    customer_name VARCHAR(200) NOT NULL DEFAULT 'Standard Freight Client',
    trip_id INTEGER REFERENCES trips(id) ON DELETE SET NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'Created' CHECK (status IN ('Created', 'Assigned', 'In Transit', 'Delayed', 'Delivered', 'Cancelled')),
    eta TIMESTAMP WITH TIME ZONE,
    actual_delivery_time TIMESTAMP WITH TIME ZONE,
    delay_minutes INTEGER NOT NULL DEFAULT 0,
    is_delayed BOOLEAN NOT NULL DEFAULT FALSE,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 7. SHIPMENT HISTORY TABLE (Milestone 2)
CREATE TABLE IF NOT EXISTS shipment_history (
    id SERIAL PRIMARY KEY,
    shipment_id INTEGER NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
    previous_status VARCHAR(50),
    new_status VARCHAR(50) NOT NULL,
    changed_by VARCHAR(150) NOT NULL DEFAULT 'System',
    notes TEXT,
    changed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 8. LOCATION PINGS TABLE (Milestone 2 GPS)
CREATE TABLE IF NOT EXISTS location_pings (
    id SERIAL PRIMARY KEY,
    vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    trip_id INTEGER REFERENCES trips(id) ON DELETE SET NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    speed_kmh NUMERIC(8, 2) NOT NULL DEFAULT 0,
    heading_deg NUMERIC(8, 2) NOT NULL DEFAULT 0,
    is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
    recorded_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 9. ROUTE CHANGES TABLE (Milestone 2)
CREATE TABLE IF NOT EXISTS route_changes (
    id SERIAL PRIMARY KEY,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    old_route_id INTEGER,
    new_route_id INTEGER NOT NULL,
    reason TEXT NOT NULL,
    time_saved_min NUMERIC(10, 2) NOT NULL DEFAULT 0,
    changed_by VARCHAR(150) NOT NULL DEFAULT 'Traffic Optimizer',
    changed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 10. MAINTENANCE RECORDS TABLE (Milestone 3)
CREATE TABLE IF NOT EXISTS maintenance_records (
    id SERIAL PRIMARY KEY,
    vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    category VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    scheduled_date VARCHAR(30) NOT NULL,
    completed_date VARCHAR(30),
    service_centre VARCHAR(200) NOT NULL DEFAULT 'FleetFlow Central Garage',
    estimated_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
    actual_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
    replacement_parts TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'In Progress', 'Completed', 'Cancelled')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 11. MAINTENANCE ALERTS TABLE (Milestone 3)
CREATE TABLE IF NOT EXISTS maintenance_alerts (
    id SERIAL PRIMARY KEY,
    maintenance_id INTEGER NOT NULL REFERENCES maintenance_records(id) ON DELETE CASCADE,
    vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    alert_type VARCHAR(50) NOT NULL,
    message TEXT NOT NULL,
    due_date VARCHAR(30) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'Upcoming' CHECK (status IN ('Upcoming', 'Overdue', 'Resolved')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP WITH TIME ZONE
);

-- 12. DRIVER ASSIGNMENTS TABLE (Milestone 3)
CREATE TABLE IF NOT EXISTS driver_assignments (
    id SERIAL PRIMARY KEY,
    driver_id INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
    vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    trip_id INTEGER REFERENCES trips(id) ON DELETE SET NULL,
    assigned_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    unassigned_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(50) NOT NULL DEFAULT 'Active',
    notes TEXT
);

-- 13. FUEL RECORDS TABLE (Milestone 3)
CREATE TABLE IF NOT EXISTS fuel_records (
    id SERIAL PRIMARY KEY,
    vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    fuel_type VARCHAR(50) NOT NULL,
    quantity_liters NUMERIC(10, 2) NOT NULL,
    price_per_liter NUMERIC(10, 2) NOT NULL,
    total_cost NUMERIC(12, 2) NOT NULL,
    odometer_km NUMERIC(12, 2) NOT NULL DEFAULT 0,
    distance_since_last_km NUMERIC(10, 2) NOT NULL DEFAULT 0,
    fuel_efficiency_kmpl NUMERIC(10, 2) NOT NULL DEFAULT 0,
    refuel_date VARCHAR(30) NOT NULL,
    station VARCHAR(200) NOT NULL DEFAULT 'Fleet Hub Fuel Station',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 14. BACKGROUND JOBS LOG TABLE (Milestone 3)
CREATE TABLE IF NOT EXISTS background_jobs_log (
    id SERIAL PRIMARY KEY,
    job_name VARCHAR(150) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'Success',
    details TEXT,
    records_processed INTEGER NOT NULL DEFAULT 0,
    executed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_vehicles_status ON vehicles(operational_status);
CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments(status);
CREATE INDEX IF NOT EXISTS idx_shipments_trip ON shipments(trip_id);
CREATE INDEX IF NOT EXISTS idx_pings_vehicle ON location_pings(vehicle_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_maint_vehicle ON maintenance_records(vehicle_id, status);
CREATE INDEX IF NOT EXISTS idx_fuel_vehicle ON fuel_records(vehicle_id, refuel_date);
