
import re
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    ValidationInfo,
    field_validator,
    model_validator,
)


PASSWORD_REQUIREMENTS = (
    ("uppercase letter", re.compile(r"[A-Z]")),
    ("lowercase letter", re.compile(r"[a-z]")),
    ("number", re.compile(r"\d")),
    ("special character", re.compile(r"[^A-Za-z0-9\s]")),
)
VALID_ROLES = ("ADMIN", "FLEET_MANAGER", "DISPATCHER", "DRIVER")
PUBLIC_REQUESTED_ROLES = ("FLEET_MANAGER", "DISPATCHER", "DRIVER")
APPROVAL_STATUSES = ("PENDING", "APPROVED", "REJECTED")


def validate_password_policy(password: str) -> str:
    if not password or not password.strip():
        raise ValueError("Password must not be empty or whitespace only.")
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    missing = [
        requirement
        for requirement, pattern in PASSWORD_REQUIREMENTS
        if not pattern.search(password)
    ]
    if missing:
        raise ValueError(
            "Password must include at least one " + ", ".join(missing) + "."
        )
    return password


class UserCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=1, max_length=128)
    requested_role: Literal["FLEET_MANAGER", "DISPATCHER", "DRIVER"] = "DRIVER"

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Full name must contain at least 2 characters.")
        return value

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid email address.")
        return value

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        return validate_password_policy(value)

    @field_validator("confirm_password")
    @classmethod
    def validate_password_confirmation(cls, value: str, info: ValidationInfo) -> str:
        if value != info.data.get("password"):
            raise ValueError("Passwords do not match.")
        return value


class UserLogin(BaseModel):
    email: str
    password: str
    role: Literal["ADMIN", "FLEET_MANAGER", "DISPATCHER", "DRIVER"] | None = None


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str | None
    email: str
    role: str
    is_active: bool
    approval_status: str
    requested_role: str | None


class UserRoleUpdate(BaseModel):
    role: Literal["ADMIN", "FLEET_MANAGER", "DISPATCHER", "DRIVER"] | None = None
    is_active: bool | None = None
    approval_status: Literal["PENDING", "APPROVED", "REJECTED"] | None = None
    requested_role: Literal["FLEET_MANAGER", "DISPATCHER", "DRIVER"] | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


VehicleStatus = Literal[
    "IDLE",
    "ACTIVE",
    "IN_USE",
    "MAINTENANCE",
    "UNDER_MAINTENANCE",
    "AVAILABLE",
]


class VehicleCreate(BaseModel):
    registration_number: str = Field(min_length=2, max_length=30)
    vehicle_type: str = Field(min_length=2, max_length=50)
    capacity: float = Field(gt=0, allow_inf_nan=False)
    fuel_type: str = Field(min_length=2, max_length=30)
    status: VehicleStatus = "IDLE"
    assigned_driver_id: int | None = None

    @field_validator("registration_number", "vehicle_type", "fuel_type")
    @classmethod
    def trim_vehicle_text(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Value must contain at least 2 non-whitespace characters.")
        return value

    @field_validator("registration_number")
    @classmethod
    def normalize_registration_number(cls, value: str) -> str:
        return value.strip().upper()


class VehicleUpdate(BaseModel):
    registration_number: str | None = Field(default=None, min_length=2, max_length=30)
    vehicle_type: str | None = None
    capacity: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    fuel_type: str | None = None
    status: VehicleStatus | None = None
    assigned_driver_id: int | None = None

    @field_validator("registration_number", "vehicle_type", "fuel_type")
    @classmethod
    def trim_optional_vehicle_text(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("This field cannot be null.")
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Value must contain at least 2 non-whitespace characters.")
        return value

    @field_validator("registration_number")
    @classmethod
    def normalize_optional_registration_number(cls, value: str | None) -> str | None:
        return value.strip().upper() if value is not None else None

    @model_validator(mode="after")
    def reject_null_non_nullable_values(self):
        for field_name in {"capacity", "status"}:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null.")
        if not self.model_fields_set:
            raise ValueError("At least one vehicle field must be provided.")
        return self


class VehicleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    registration_number: str
    vehicle_type: str
    capacity: float
    fuel_type: str
    status: str
    assigned_driver_id: int | None


class DriverCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=100)
    license_number: str = Field(min_length=3, max_length=50)
    phone: str | None = None
    user_id: int | None = None
    is_available: bool = True


class DriverUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=100)
    license_number: str | None = Field(default=None, min_length=3, max_length=50)
    phone: str | None = None
    user_id: int | None = None
    is_available: bool | None = None


class DriverVehicleAssignmentUpdate(BaseModel):
    vehicle_id: int | None = Field(default=..., gt=0)


class DriverVehicleAssignmentResponse(BaseModel):
    driver_id: int
    vehicle_id: int | None


class DriverResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int | None
    full_name: str
    license_number: str
    phone: str | None
    is_available: bool


class DriverDirectoryResponse(BaseModel):
    id: int
    user_id: int | None
    full_name: str
    license_number: str | None
    phone: str | None
    is_available: bool


class DriverPerformanceResponse(BaseModel):
    completed_trips: int
    successful_deliveries: int
    delayed_deliveries: int
    on_time_delivery_percentage: float | None
    on_time_delivery_sample_size: int


class AttendanceAction(BaseModel):
    status: Literal["CHECKED_IN", "CHECKED_OUT"]


class AttendanceLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    driver_id: int
    attendance_date: datetime
    status: str


class AttendanceSummaryResponse(BaseModel):
    status: Literal["CHECKED_IN", "CHECKED_OUT"] | None
    events: list[AttendanceLogResponse]


ShipmentStatus = Literal[
    "CREATED", "ASSIGNED", "IN_TRANSIT", "DELAYED", "DELIVERED", "CANCELLED"
]
TripStatus = Literal["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]
LocationSource = Literal["GPS", "SIMULATED"]


class ShipmentCreate(BaseModel):
    tracking_number: str = Field(min_length=2, max_length=50)
    pickup_location: str = Field(min_length=2, max_length=255)
    delivery_location: str = Field(min_length=2, max_length=255)
    pickup_latitude: float | None = Field(
        default=None, ge=-90, le=90, allow_inf_nan=False
    )
    pickup_longitude: float | None = Field(
        default=None, ge=-180, le=180, allow_inf_nan=False
    )
    delivery_latitude: float | None = Field(
        default=None, ge=-90, le=90, allow_inf_nan=False
    )
    delivery_longitude: float | None = Field(
        default=None, ge=-180, le=180, allow_inf_nan=False
    )
    delivery_notes: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def validate_coordinate_pairs(self):
        if (self.pickup_latitude is None) != (self.pickup_longitude is None):
            raise ValueError("Pickup latitude and longitude must be provided together.")
        if (self.delivery_latitude is None) != (self.delivery_longitude is None):
            raise ValueError("Delivery latitude and longitude must be provided together.")
        return self


class ShipmentUpdate(BaseModel):
    assigned_vehicle_id: int | None = None
    assigned_driver_id: int | None = None
    status: ShipmentStatus | None = None
    delivery_notes: str | None = Field(default=None, max_length=1000)
    notes: str | None = Field(default=None, max_length=1000)


class ShipmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tracking_number: str
    pickup_location: str
    delivery_location: str
    pickup_latitude: float | None
    pickup_longitude: float | None
    delivery_latitude: float | None
    delivery_longitude: float | None
    assigned_vehicle_id: int | None
    assigned_driver_id: int | None
    status: str
    estimated_arrival: datetime | None
    delivery_notes: str | None
    created_at: datetime
    updated_at: datetime


class ShipmentStatusHistoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    shipment_id: int
    status: str
    notes: str | None
    changed_by_user_id: int
    created_at: datetime


class TripCreate(BaseModel):
    shipment_id: int | None = None
    vehicle_id: int
    driver_id: int
    origin_latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    origin_longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    destination_latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    destination_longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    scheduled_at: datetime
    route_preference: Literal["fastest", "shortest"] = "fastest"

    @field_validator("scheduled_at")
    @classmethod
    def require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("scheduled_at must include a timezone.")
        return value


class TripStatusUpdate(BaseModel):
    status: TripStatus


class TripAssignmentUpdate(BaseModel):
    driver_id: int = Field(gt=0)
    vehicle_id: int = Field(gt=0)
    shipment_id: int | None = Field(default=None, gt=0)


class TripResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    shipment_id: int | None
    vehicle_id: int
    driver_id: int
    origin_latitude: float
    origin_longitude: float
    destination_latitude: float
    destination_longitude: float
    scheduled_at: datetime
    status: str
    route_preference: str
    distance_meters: float | None
    duration_seconds: float | None
    route_geometry: str | None
    estimated_arrival: datetime | None
    started_at: datetime | None
    completed_at: datetime | None
    created_by_user_id: int
    created_at: datetime


class RouteRecalculateRequest(BaseModel):
    route_preference: Literal["fastest", "shortest"]


class VehicleLocationCreate(BaseModel):
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    source: LocationSource


class VehicleSimulationStart(BaseModel):
    trip_id: int = Field(gt=0)
    interval_seconds: int = Field(default=5, ge=1, le=60)
    simulation_duration_seconds: int = Field(default=300, ge=30, le=86400)


class VehicleLocationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    vehicle_id: int
    trip_id: int | None
    latitude: float
    longitude: float
    source: str
    recorded_by_user_id: int
    recorded_at: datetime


MaintenanceStatus = Literal["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]


class MaintenanceCreate(BaseModel):
    vehicle_id: int = Field(gt=0)
    maintenance_type: str = Field(min_length=2, max_length=80)
    description: str = Field(min_length=2, max_length=1000)
    service_center: str | None = Field(default=None, min_length=2, max_length=200)
    service_date: date
    due_date: date
    status: MaintenanceStatus = "SCHEDULED"
    cost: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)

    @field_validator("maintenance_type", "description", "service_center")
    @classmethod
    def trim_maintenance_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Value must contain at least 2 non-whitespace characters.")
        return value

    @model_validator(mode="after")
    def validate_service_dates(self):
        if self.due_date < self.service_date:
            raise ValueError("Due date cannot be earlier than the service date.")
        return self


class MaintenanceUpdate(BaseModel):
    maintenance_type: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, min_length=2, max_length=1000)
    service_center: str | None = Field(default=None, min_length=2, max_length=200)
    service_date: date | None = None
    due_date: date | None = None
    status: MaintenanceStatus | None = None
    cost: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)

    @field_validator("maintenance_type", "description", "service_center")
    @classmethod
    def trim_optional_maintenance_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Value must contain at least 2 non-whitespace characters.")
        return value

    @model_validator(mode="after")
    def reject_null_required_values(self):
        for field_name in {"service_date", "due_date", "status"}:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null.")
        if not self.model_fields_set:
            raise ValueError("At least one maintenance field must be provided.")
        return self


class MaintenanceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    vehicle_id: int
    maintenance_type: str
    description: str
    service_center: str | None
    service_date: date
    due_date: date
    status: str
    cost: Decimal | None
    created_by_user_id: int
    created_at: datetime
    updated_at: datetime


class MaintenanceAlertsResponse(BaseModel):
    overdue_count: int
    upcoming_count: int
    overdue: list[MaintenanceResponse]
    upcoming: list[MaintenanceResponse]


class FuelLogCreate(BaseModel):
    vehicle_id: int = Field(gt=0)
    refueled_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    quantity: Decimal = Field(gt=0, max_digits=12, decimal_places=3)
    quantity_unit: Literal["LITERS"] = "LITERS"
    unit_price: Decimal = Field(ge=0, max_digits=12, decimal_places=4)
    odometer_km: Decimal | None = Field(
        default=None, ge=0, max_digits=12, decimal_places=1
    )
    notes: str | None = Field(default=None, max_length=500)

    @field_validator("refueled_at")
    @classmethod
    def require_refueled_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("refueled_at must include a timezone.")
        return value

    @field_validator("notes")
    @classmethod
    def normalize_fuel_notes(cls, value: str | None) -> str | None:
        return value.strip() if value and value.strip() else None


class FuelLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    vehicle_id: int
    refueled_at: datetime
    quantity: Decimal
    quantity_unit: str
    unit_price: Decimal
    total_cost: Decimal
    odometer_km: Decimal | None
    notes: str | None
    created_by_user_id: int
    created_at: datetime


class FuelSummaryResponse(BaseModel):
    log_count: int
    quantity_liters: Decimal
    total_cost: Decimal
    consumption_available: bool
    consumption_unavailable_reason: str | None