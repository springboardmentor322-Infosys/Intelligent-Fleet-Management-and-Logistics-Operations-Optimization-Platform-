import os
from pathlib import Path
from sqlalchemy import Boolean, Column, Float, Integer, String, Text, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{DATA_DIR / 'fleetflow.db'}")
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class VehicleORM(Base):
    __tablename__ = "vehicles"
    id = Column(String(32), primary_key=True, index=True)
    name = Column(String(120))
    plate = Column(String(32), index=True)
    type = Column(String(40))
    capacity = Column(String(40))
    fuel_type = Column(String(32), default="Diesel")
    driver = Column(String(80), default="Unassigned")
    status = Column(String(32), default="Available")
    fuel = Column(Float, default=100.0)
    mileage = Column(Float, default=0.0)
    location = Column(String(120), default="Depot, Bengaluru")
    lat = Column(Float, default=12.9716)
    lng = Column(Float, default=77.5946)
    speed = Column(Float, default=0.0)
    service_due = Column(String(32), nullable=True)


class DriverORM(Base):
    __tablename__ = "drivers"
    id = Column(String(32), primary_key=True, index=True)
    name = Column(String(80), index=True)
    phone = Column(String(40))
    email = Column(String(120))
    license = Column(String(64))
    license_type = Column(String(64))
    vehicle_id = Column(String(32), nullable=True)
    status = Column(String(32), default="Available")
    account_active = Column(Boolean, default=True)
    completed_trips = Column(Integer, default=0)
    successful_deliveries = Column(Integer, default=0)
    delayed_deliveries = Column(Integer, default=0)
    total_distance_km = Column(Float, default=0.0)


class ShipmentORM(Base):
    __tablename__ = "shipments"
    id = Column(String(32), primary_key=True, index=True)
    cargo = Column(String(120))
    origin = Column(String(100))
    destination = Column(String(100))
    trip_id = Column(String(32), nullable=True)
    status = Column(String(32), default="Created")
    eta = Column(String(64), nullable=True)
    estimated_arrival = Column(String(64), nullable=True)
    actual_arrival = Column(String(64), nullable=True)


class LocationPingORM(Base):
    __tablename__ = "location_pings"
    id = Column(String(32), primary_key=True, index=True)
    vehicle_id = Column(String(32), index=True)
    device_id = Column(String(64))
    lat = Column(Float)
    lng = Column(Float)
    speed = Column(Float)
    source = Column(String(48))
    timestamp = Column(String(64))


class TripORM(Base):
    __tablename__ = "trips"
    id = Column(String(32), primary_key=True, index=True)
    vehicle_id = Column(String(32))
    driver_name = Column(String(80))
    route_id = Column(String(48))
    origin = Column(String(100))
    destination = Column(String(100))
    distance_km = Column(Float, default=0.0)
    scheduled_departure = Column(String(64))
    eta = Column(String(64))
    actual_arrival = Column(String(64), nullable=True)
    status = Column(String(32))


class MaintenanceORM(Base):
    __tablename__ = "maintenance_records"
    id = Column(String(32), primary_key=True, index=True)
    vehicle_id = Column(String(32), index=True)
    vehicle_name = Column(String(120))
    vehicle_plate = Column(String(32))
    category = Column(String(64))
    description = Column(Text, default="")
    scheduled_date = Column(String(32))
    completed_date = Column(String(32), nullable=True)
    service_centre = Column(String(120), default="")
    estimated_cost = Column(Float, default=0.0)
    actual_cost = Column(Float, default=0.0)
    replacement_parts = Column(Text, default="")
    status = Column(String(32), default="Scheduled")


class DriverAssignmentORM(Base):
    __tablename__ = "driver_assignments"
    id = Column(String(32), primary_key=True, index=True)
    driver_id = Column(String(32), index=True)
    driver_name = Column(String(80))
    vehicle_id = Column(String(32), index=True)
    vehicle_plate = Column(String(32))
    trip_id = Column(String(32), index=True)
    assignment_date = Column(String(64))
    status = Column(String(32), default="Active")
    notes = Column(Text, default="")


class MaintenanceAlertORM(Base):
    __tablename__ = "maintenance_alerts"
    id = Column(String(32), primary_key=True, index=True)
    maintenance_id = Column(String(32), index=True)
    vehicle_id = Column(String(32), index=True)
    vehicle_plate = Column(String(32))
    category = Column(String(64))
    scheduled_date = Column(String(32))
    alert_category = Column(String(32))  # Upcoming | Overdue
    status = Column(String(32), default="Upcoming")  # Upcoming | Overdue | Resolved
    created_at = Column(String(64))
    resolved_at = Column(String(64), nullable=True)


class FuelTransactionORM(Base):
    __tablename__ = "fuel_transactions"
    id = Column(String(32), primary_key=True, index=True)
    vehicle_id = Column(String(32), index=True)
    vehicle_plate = Column(String(32))
    fuel_type = Column(String(32), default="Diesel")
    quantity_liters = Column(Float, default=0.0)
    price_per_litre = Column(Float, default=0.0)
    total_expenditure = Column(Float, default=0.0)
    refuelling_date = Column(String(32))
    odometer_km = Column(Float, default=0.0)
    notes = Column(Text, default="")


class AnalyticsSnapshotORM(Base):
    __tablename__ = "analytics_snapshots"
    id = Column(String(32), primary_key=True, index=True)
    generated_at = Column(String(64))
    fleet_utilisation_pct = Column(Float, default=0.0)
    on_time_delivery_pct = Column(Float, default=0.0)
    total_maintenance_cost = Column(Float, default=0.0)
    total_fuel_cost = Column(Float, default=0.0)
    payload_json = Column(Text, default="{}")


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
