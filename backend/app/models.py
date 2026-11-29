from datetime import date, datetime
from typing import Optional
from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, String, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .db import Base


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120))
    hashed_password: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default="driver")
    phone: Mapped[Optional[str]] = mapped_column(String(20))
    # pending / approved / rejected. Existing and non-manager accounts are "approved".
    approval_status: Mapped[str] = mapped_column(String(20), default="approved", server_default="approved", index=True)
    reviewed_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    rejection_reason: Mapped[Optional[str]] = mapped_column(String(500))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))  # false = deactivated by an admin
    photo: Mapped[Optional[str]] = mapped_column(Text)  # profile picture for staff accounts, a small data URL
    prefs: Mapped[dict] = mapped_column(JSON, default=dict, server_default=text("'{}'"))  # notification and start-page preferences
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Driver(Base):
    __tablename__ = "drivers"
    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(120))
    license_number: Mapped[str] = mapped_column(String(50), unique=True)
    license_expiry: Mapped[Optional[date]] = mapped_column(Date)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), unique=True)  # login account of this driver
    phone: Mapped[Optional[str]] = mapped_column(String(20))
    address: Mapped[Optional[str]] = mapped_column(String(200))
    emergency_contact: Mapped[Optional[str]] = mapped_column(String(120))
    license_type: Mapped[Optional[str]] = mapped_column(String(40))
    license_issue_date: Mapped[Optional[date]] = mapped_column(Date)
    license_doc: Mapped[Optional[str]] = mapped_column(Text)  # scanned license as a data URL (image or PDF, up to about 1 MB)
    license_verified: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    license_verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    photo: Mapped[Optional[str]] = mapped_column(Text)  # small profile picture as a data URL; blank until the driver adds one
    off_duty: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Vehicle(Base):
    __tablename__ = "vehicles"
    id: Mapped[int] = mapped_column(primary_key=True)
    registration_number: Mapped[str] = mapped_column(String(30), unique=True, index=True)
    vehicle_type: Mapped[str] = mapped_column(String(20))
    capacity_kg: Mapped[int]
    fuel_type: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), default="Idle", index=True)
    driver_id: Mapped[Optional[int]] = mapped_column(ForeignKey("drivers.id", ondelete="SET NULL"), unique=True)
    driver: Mapped[Optional["Driver"]] = relationship()
    gps_device: Mapped[Optional["GpsDevice"]] = relationship("GpsDevice", viewonly=True, uselist=False, foreign_keys="GpsDevice.vehicle_id")


class Shipment(Base):
    __tablename__ = "shipments"
    id: Mapped[int] = mapped_column(primary_key=True)
    tracking_code: Mapped[Optional[str]] = mapped_column(String(20), unique=True, index=True)
    origin: Mapped[str] = mapped_column(String(60))
    destination: Mapped[str] = mapped_column(String(60))
    cargo: Mapped[str] = mapped_column(String(200))
    weight_kg: Mapped[int]
    status: Mapped[str] = mapped_column(String(20), default="Created", index=True)
    vehicle_id: Mapped[Optional[int]] = mapped_column(ForeignKey("vehicles.id", ondelete="SET NULL"))
    created_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    eta: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    delivered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    trip_id: Mapped[Optional[int]] = mapped_column(ForeignKey("trips.id", ondelete="SET NULL", use_alter=True, name="fk_shipments_trip_id"), index=True)
    vehicle: Mapped[Optional["Vehicle"]] = relationship()
    # Read-only view of the trip. The app writes Shipment.trip_id directly, so this must not take part in saving.
    trip: Mapped[Optional["Trip"]] = relationship(foreign_keys="Shipment.trip_id", viewonly=True)


class ShipmentEvent(Base):
    __tablename__ = "shipment_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    shipment_id: Mapped[int] = mapped_column(ForeignKey("shipments.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(20))
    note: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Trip(Base):
    __tablename__ = "trips"
    id: Mapped[int] = mapped_column(primary_key=True)
    shipment_id: Mapped[int] = mapped_column(ForeignKey("shipments.id", ondelete="CASCADE"), index=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"))
    driver_id: Mapped[int] = mapped_column(ForeignKey("drivers.id"))
    route_mode: Mapped[str] = mapped_column(String(20))
    route: Mapped[dict] = mapped_column(JSON)  # path, points and segment lengths from routing.plan
    distance_km: Mapped[float] = mapped_column(Float)
    duration_min: Mapped[float] = mapped_column(Float)
    scheduled_start: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    planned_eta: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    eta: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(20), default="Scheduled", index=True)
    progress: Mapped[float] = mapped_column(Float, default=0.0)
    current_lat: Mapped[Optional[float]] = mapped_column(Float)
    current_lng: Mapped[Optional[float]] = mapped_column(Float)
    speed_kmh: Mapped[float] = mapped_column(Float, default=0.0)
    last_tick_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    tracking_mode: Mapped[str] = mapped_column(String(10), default="simulated", server_default="simulated")  # simulated | gps
    original_eta: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))  # first estimate, never changed: used to judge delivery
    eta_logged: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))  # ETA last written to shipment history
    created_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    shipment: Mapped["Shipment"] = relationship(foreign_keys="Trip.shipment_id")  # the first (primary) shipment
    # Every shipment on the trip. Read-only: membership is changed by setting Shipment.trip_id, and a writable one-to-many here
    # would form a save-order cycle with Trip.shipment above (the "CircularDependencyError").
    shipments: Mapped[list["Shipment"]] = relationship(foreign_keys="Shipment.trip_id", viewonly=True, order_by="Shipment.id")
    vehicle: Mapped["Vehicle"] = relationship()
    driver: Mapped["Driver"] = relationship()


class LocationPing(Base):
    __tablename__ = "location_pings"
    id: Mapped[int] = mapped_column(primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id", ondelete="CASCADE"), index=True)
    trip_id: Mapped[Optional[int]] = mapped_column(ForeignKey("trips.id", ondelete="SET NULL"), index=True)
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    speed_kmh: Mapped[float] = mapped_column(Float, default=0.0)
    source: Mapped[str] = mapped_column(String(10), default="simulated")  # simulated test data or real phone gps
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class RouteChange(Base):
    __tablename__ = "route_changes"
    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="CASCADE"), index=True)
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    reason: Mapped[str] = mapped_column(String(120))
    from_route: Mapped[Optional[str]] = mapped_column(String(300))
    to_route: Mapped[str] = mapped_column(String(300))
    to_mode: Mapped[str] = mapped_column(String(20))
    distance_km: Mapped[float] = mapped_column(Float)
    duration_min: Mapped[float] = mapped_column(Float)
    changed_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(String(300))
    link: Mapped[Optional[str]] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    read_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class GpsDevice(Base):
    """A hardware GPS tracker fitted to one vehicle. It reports through a tracking server or gateway, never through the driver's phone."""
    __tablename__ = "gps_devices"
    id: Mapped[int] = mapped_column(primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id", ondelete="CASCADE"), unique=True)
    device_uid: Mapped[str] = mapped_column(String(64), unique=True, index=True)  # the tracker's IMEI or unique id
    name: Mapped[str] = mapped_column(String(80))
    key_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)  # SHA-256 of the device key; the key itself is never stored
    is_test: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))  # a simulated device used for development
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_seen_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))  # last message received from the device
    last_fix_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))  # time of the newest GPS fix accepted
    vehicle: Mapped["Vehicle"] = relationship()


# ---------------- Milestone 3: maintenance, fuel, assignments, reports ----------------
class Maintenance(Base):
    __tablename__ = "maintenance_records"
    id: Mapped[int] = mapped_column(primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(30))
    description: Mapped[str] = mapped_column(String(500))
    scheduled_date: Mapped[date] = mapped_column(Date, index=True)
    service_centre: Mapped[str] = mapped_column(String(120))
    estimated_cost: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(20), default="Scheduled", index=True)  # Scheduled | In Progress | Completed | Cancelled
    started_on: Mapped[Optional[date]] = mapped_column(Date)
    completed_on: Mapped[Optional[date]] = mapped_column(Date)
    actual_cost: Mapped[Optional[float]] = mapped_column(Float)
    repair_description: Mapped[Optional[str]] = mapped_column(String(500))
    replaced_parts: Mapped[Optional[str]] = mapped_column(String(300))
    created_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    vehicle: Mapped["Vehicle"] = relationship()


class MaintenanceAlert(Base):
    __tablename__ = "maintenance_alerts"
    id: Mapped[int] = mapped_column(primary_key=True)
    maintenance_id: Mapped[int] = mapped_column(ForeignKey("maintenance_records.id", ondelete="CASCADE"), unique=True)
    kind: Mapped[str] = mapped_column(String(10))  # Upcoming | Overdue
    status: Mapped[str] = mapped_column(String(10), default="Open")  # Open | Resolved
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    resolved_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    maintenance: Mapped["Maintenance"] = relationship()


class FuelRecord(Base):
    __tablename__ = "fuel_records"
    id: Mapped[int] = mapped_column(primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id", ondelete="CASCADE"), index=True)
    fuel_type: Mapped[str] = mapped_column(String(20))
    quantity: Mapped[float] = mapped_column(Float)  # litres (kg for CNG, kWh for electric)
    price_per_unit: Mapped[float] = mapped_column(Float)
    total_cost: Mapped[float] = mapped_column(Float)  # always quantity x price, worked out by the server
    filled_on: Mapped[date] = mapped_column(Date, index=True)
    created_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    vehicle: Mapped["Vehicle"] = relationship()


class TripAssignment(Base):
    """Which driver and vehicle a trip was given to, and when. A new row is added on every reassignment."""
    __tablename__ = "trip_assignments"
    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="CASCADE"), index=True)
    driver_id: Mapped[int] = mapped_column(ForeignKey("drivers.id"))
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"))
    assigned_on: Mapped[date] = mapped_column(Date)
    assigned_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    trip: Mapped["Trip"] = relationship()
    driver: Mapped["Driver"] = relationship()
    vehicle: Mapped["Vehicle"] = relationship()


class GeneratedReport(Base):
    __tablename__ = "generated_reports"
    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(30))
    filename: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AnalyticsSnapshot(Base):
    __tablename__ = "analytics_snapshots"
    id: Mapped[int] = mapped_column(primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    data: Mapped[dict] = mapped_column(JSON)
