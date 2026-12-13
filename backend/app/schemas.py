from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List
from datetime import datetime

# Auth Schemas
class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: int
    name: str
    email: str
    role: str

class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str
    role: Optional[str] = "Fleet Manager"
    phone: Optional[str] = None
    department: Optional[str] = "Logistics Operations"

class UserResponse(BaseModel):
    id: int
    name: str
    email: str
    role: str
    phone: Optional[str] = None
    department: Optional[str] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True

# Vehicle Schemas
class VehicleBase(BaseModel):
    registration_number: str
    vehicle_type: str
    capacity: float
    fuel_type: str
    driver_name: Optional[str] = "Unassigned"
    status: Optional[str] = "Available"
    fuel_level: Optional[float] = 85.0
    odometer_km: Optional[float] = 12000.0
    current_lat: Optional[float] = 17.3850
    current_lng: Optional[float] = 78.4867
    speed_kmh: Optional[float] = 0.0
    heading_deg: Optional[float] = 0.0

class VehicleCreate(VehicleBase):
    pass

class VehicleUpdate(BaseModel):
    vehicle_type: Optional[str] = None
    capacity: Optional[float] = None
    fuel_type: Optional[str] = None
    driver_name: Optional[str] = None
    driver_id: Optional[int] = None
    status: Optional[str] = None
    fuel_level: Optional[float] = None
    odometer_km: Optional[float] = None
    current_lat: Optional[float] = None
    current_lng: Optional[float] = None
    speed_kmh: Optional[float] = None

class VehicleResponse(VehicleBase):
    id: int
    driver_id: Optional[int] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True

# Driver Schemas
class DriverBase(BaseModel):
    name: str
    email: Optional[EmailStr] = None
    phone: str
    license_number: str
    license_type: Optional[str] = "Heavy Transport Vehicle (HTV)"
    experience_years: Optional[int] = 5
    assigned_vehicle: Optional[str] = "Unassigned"
    status: Optional[str] = "Active"
    attendance_rate: Optional[float] = 95.0
    performance_score: Optional[float] = 90.0
    safety_rating: Optional[float] = 4.8

class DriverCreate(DriverBase):
    pass

class DriverUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    license_number: Optional[str] = None
    assigned_vehicle: Optional[str] = None
    status: Optional[str] = None
    attendance_rate: Optional[float] = None
    performance_score: Optional[float] = None
    safety_rating: Optional[float] = None

class DriverResponse(DriverBase):
    id: int
    total_trips: int
    total_distance_km: float
    joining_date: Optional[str] = None

    class Config:
        from_attributes = True

# Shipment Schemas
class MilestoneSchema(BaseModel):
    id: Optional[int] = None
    status: str
    location: str
    notes: Optional[str] = None
    timestamp: Optional[datetime] = None

    class Config:
        from_attributes = True

class ShipmentBase(BaseModel):
    tracking_code: str
    customer_name: Optional[str] = "Enterprise Freight Corp"
    cargo_type: Optional[str] = "General Freight"
    cargo_weight: Optional[float] = 5.0
    priority: Optional[str] = "Standard"
    origin: str
    origin_lat: Optional[float] = 16.5062
    origin_lng: Optional[float] = 80.6480
    destination: str
    destination_lat: Optional[float] = 17.3850
    destination_lng: Optional[float] = 78.4867
    driver_name: Optional[str] = "Unassigned"
    vehicle_reg: Optional[str] = "Unassigned"
    status: Optional[str] = "Created"
    progress: Optional[int] = 0
    eta: Optional[str] = "Tomorrow, 5:00 PM"
    distance_km: Optional[float] = 275.0
    estimated_time_hours: Optional[float] = 5.0

class ShipmentCreate(ShipmentBase):
    pass

class ShipmentStatusUpdate(BaseModel):
    status: str
    progress: Optional[int] = None
    notes: Optional[str] = None
    location: Optional[str] = None

class ShipmentResponse(ShipmentBase):
    id: int
    driver_id: Optional[int] = None
    vehicle_id: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    milestones: List[MilestoneSchema] = []

    class Config:
        from_attributes = True

# Route Schemas
class RouteBase(BaseModel):
    route_code: str
    name: str
    origin: str
    destination: str
    optimization_type: Optional[str] = "Fastest"
    distance_km: float
    eta: str
    traffic_level: Optional[str] = "Moderate"
    fuel_estimate_liters: Optional[float] = 45.0
    cost_estimate: Optional[float] = 4200.0
    status: Optional[str] = "Optimized"
    waypoints_json: Optional[str] = None

class RouteCreate(RouteBase):
    pass

class RouteResponse(RouteBase):
    id: int
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True

# Maintenance Schemas
class MaintenanceBase(BaseModel):
    vehicle_reg: str
    category: str
    description: Optional[str] = None
    scheduled_date: str
    completed_date: Optional[str] = None
    cost: Optional[float] = 0.0
    status: Optional[str] = "Scheduled"
    technician: Optional[str] = "Authorized Service Station"

class MaintenanceCreate(MaintenanceBase):
    pass

class MaintenanceResponse(MaintenanceBase):
    id: int
    vehicle_id: Optional[int] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True

# Notification Schemas
class NotificationResponse(BaseModel):
    id: int
    title: str
    message: str
    category: str
    channel: str
    severity: str
    is_read: bool
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True

class NotificationCreate(BaseModel):
    title: str
    message: str
    category: Optional[str] = "system"
    channel: Optional[str] = "in_app"
    severity: Optional[str] = "info"
