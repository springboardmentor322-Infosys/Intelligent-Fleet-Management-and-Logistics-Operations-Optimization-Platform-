import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship
from .database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(180), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(50), default="Fleet Manager")  # Administrator, Fleet Manager, Driver, Dispatcher
    phone = Column(String(30), nullable=True)
    department = Column(String(100), default="Logistics Operations")
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

class Vehicle(Base):
    __tablename__ = "vehicles"

    id = Column(Integer, primary_key=True, index=True)
    registration_number = Column(String(50), unique=True, index=True, nullable=False)
    vehicle_type = Column(String(50), nullable=False)  # Truck, Van, Mini Truck, Reefer, Cargo Express
    capacity = Column(Float, nullable=False)  # in metric tons
    fuel_type = Column(String(30), nullable=False)  # Diesel, Electric, CNG, Hybrid
    driver_name = Column(String(120), default="Unassigned")
    driver_id = Column(Integer, ForeignKey("drivers.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(40), default="Available")  # Available, On Trip, Maintenance, Inactive
    fuel_level = Column(Float, default=85.0)  # percentage
    odometer_km = Column(Float, default=12450.0)
    current_lat = Column(Float, default=17.3850)  # default Hyderabad
    current_lng = Column(Float, default=78.4867)
    speed_kmh = Column(Float, default=0.0)
    heading_deg = Column(Float, default=0.0)
    last_service_date = Column(String(50), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    maintenance_records = relationship("MaintenanceRecord", back_populates="vehicle", cascade="all, delete-orphan")
    shipments = relationship("Shipment", back_populates="vehicle")

class Driver(Base):
    __tablename__ = "drivers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(180), unique=True, nullable=True)
    phone = Column(String(30), nullable=False)
    license_number = Column(String(80), unique=True, index=True, nullable=False)
    license_type = Column(String(50), default="Heavy Transport Vehicle (HTV)")
    experience_years = Column(Integer, default=5)
    assigned_vehicle = Column(String(50), default="Unassigned")
    status = Column(String(40), default="Active")  # Active, On Trip, Off Duty, On Leave
    attendance_rate = Column(Float, default=95.0)  # percentage
    performance_score = Column(Float, default=92.0)  # percentage
    safety_rating = Column(Float, default=4.8)  # out of 5.0
    total_trips = Column(Integer, default=142)
    total_distance_km = Column(Float, default=38400.0)
    joining_date = Column(String(50), default="2023-01-15")

    # Relationships
    shipments = relationship("Shipment", back_populates="driver")

class Shipment(Base):
    __tablename__ = "shipments"

    id = Column(Integer, primary_key=True, index=True)
    tracking_code = Column(String(60), unique=True, index=True, nullable=False)
    customer_name = Column(String(120), default="Enterprise Freight Corp")
    cargo_type = Column(String(80), default="Automotive Parts")
    cargo_weight = Column(Float, default=4.5)  # in metric tons
    priority = Column(String(30), default="Standard")  # Low, Standard, Urgent, Express
    origin = Column(String(120), nullable=False)
    origin_lat = Column(Float, default=16.5062)  # Vijayawada
    origin_lng = Column(Float, default=80.6480)
    destination = Column(String(120), nullable=False)
    destination_lat = Column(Float, default=17.3850)  # Hyderabad
    destination_lng = Column(Float, default=78.4867)
    driver_name = Column(String(120), default="Unassigned")
    driver_id = Column(Integer, ForeignKey("drivers.id", ondelete="SET NULL"), nullable=True)
    vehicle_reg = Column(String(50), default="Unassigned")
    vehicle_id = Column(Integer, ForeignKey("vehicles.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(40), default="Created")  # Created, Assigned, In Transit, Delayed, Delivered, Cancelled
    progress = Column(Integer, default=0)  # 0 to 100%
    eta = Column(String(80), default="Pending Scheduling")
    distance_km = Column(Float, default=275.0)
    estimated_time_hours = Column(Float, default=5.2)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    # Relationships
    vehicle = relationship("Vehicle", back_populates="shipments")
    driver = relationship("Driver", back_populates="shipments")
    milestones = relationship("ShipmentMilestone", back_populates="shipment", cascade="all, delete-orphan", order_by="ShipmentMilestone.timestamp.asc()")

class ShipmentMilestone(Base):
    __tablename__ = "shipment_milestones"

    id = Column(Integer, primary_key=True, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False)
    status = Column(String(50), nullable=False)
    location = Column(String(120), nullable=False)
    notes = Column(Text, nullable=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)

    shipment = relationship("Shipment", back_populates="milestones")

class RoutePlan(Base):
    __tablename__ = "route_plans"

    id = Column(Integer, primary_key=True, index=True)
    route_code = Column(String(50), unique=True, index=True, nullable=False)
    name = Column(String(150), nullable=False)  # e.g. "Hyderabad to Vijayawada via NH65"
    origin = Column(String(120), nullable=False)
    destination = Column(String(120), nullable=False)
    optimization_type = Column(String(50), default="Fastest")  # Shortest, Fastest, Traffic Avoidance, Fuel Efficient
    distance_km = Column(Float, nullable=False)
    eta = Column(String(50), nullable=False)
    traffic_level = Column(String(30), default="Moderate")  # Low, Moderate, Heavy
    fuel_estimate_liters = Column(Float, default=45.0)
    cost_estimate = Column(Float, default=4200.0)
    status = Column(String(40), default="Optimized")  # Optimized, Recalculated, In Use
    waypoints_json = Column(Text, nullable=True)  # JSON encoded list of lat/lng/name
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

class MaintenanceRecord(Base):
    __tablename__ = "maintenance_records"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_reg = Column(String(50), nullable=False)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id", ondelete="CASCADE"), nullable=True)
    category = Column(String(60), nullable=False)  # Oil Change, Tire Replacement, Engine Service, Brake Service, General Inspection
    description = Column(Text, nullable=True)
    scheduled_date = Column(String(40), nullable=False)
    completed_date = Column(String(40), nullable=True)
    cost = Column(Float, default=0.0)
    status = Column(String(40), default="Scheduled")  # Scheduled, Due Soon, Overdue, Completed
    technician = Column(String(100), default="Authorized Service Center")
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    vehicle = relationship("Vehicle", back_populates="maintenance_records")

class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(150), nullable=False)
    message = Column(Text, nullable=False)
    category = Column(String(50), default="system")  # maintenance, shipment, driver, route, system
    channel = Column(String(30), default="in_app")  # in_app, email, sms, push
    severity = Column(String(30), default="info")  # info, success, warning, danger
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

class TelemetryLog(Base):
    __tablename__ = "telemetry_logs"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_reg = Column(String(50), index=True, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    speed_kmh = Column(Float, default=0.0)
    fuel_level = Column(Float, default=80.0)
    engine_temp_c = Column(Float, default=88.0)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)
