import re
from datetime import date, datetime, timezone
from typing import List, Literal, Optional
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

Role = Literal["administrator", "fleet_manager", "dispatcher", "driver"]
VType = Literal["Truck", "Van", "Pickup", "Trailer"]
Fuel = Literal["Diesel", "Petrol", "Electric", "CNG"]
Status = Literal["Active", "Idle", "Maintenance"]


class RegisterIn(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2)
    password: str = Field(min_length=8)
    role: Literal["dispatcher", "driver", "fleet_manager"] = "driver"  # fleet_manager needs admin approval; admins come from seed only
    phone: Optional[str] = Field(default=None, pattern=r"^[0-9+()\- ]{7,20}$")

    license_number: Optional[str] = Field(default=None, min_length=3, max_length=50)  # drivers give this when they sign up
    license_expiry: Optional[date] = None

    @field_validator("phone", mode="before")
    @classmethod
    def blank_phone_is_none(cls, v):
        return v.strip() or None if isinstance(v, str) else v

    @model_validator(mode="after")
    def driver_needs_license(self):
        if self.role == "driver" and not self.license_number:
            raise ValueError("Drivers must enter their license number")
        return self


class RejectIn(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=500)

    @field_validator("reason", mode="before")
    @classmethod
    def blank_reason_is_none(cls, v):
        return v.strip() or None if isinstance(v, str) else v


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class ProfileIn(BaseModel):
    full_name: str = Field(min_length=2)


class PasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8)


class VehicleIn(BaseModel):
    registration_number: str = Field(min_length=3)
    vehicle_type: VType
    capacity_kg: int = Field(gt=0)
    fuel_type: Fuel
    status: Status = "Idle"
    driver_id: Optional[int] = None


class VehicleUpdate(BaseModel):
    registration_number: Optional[str] = Field(default=None, min_length=3)
    vehicle_type: Optional[VType] = None
    capacity_kg: Optional[int] = Field(default=None, gt=0)
    fuel_type: Optional[Fuel] = None
    status: Optional[Status] = None
    driver_id: Optional[int] = None


class DriverIn(BaseModel):
    full_name: str = Field(min_length=2)
    license_number: str = Field(min_length=3)
    license_expiry: Optional[date] = None
    user_id: Optional[int] = None  # login account to link (optional)


RouteMode = Literal["shortest", "fastest", "traffic_avoidance", "fuel_efficient"]


class ShipmentIn(BaseModel):
    origin: str
    destination: str
    cargo: str = Field(min_length=2, max_length=200)
    weight_kg: int = Field(gt=0)


class RoutePlanIn(BaseModel):
    origin: str
    destination: str
    depart_at: Optional[datetime] = None


class TripIn(BaseModel):
    shipment_ids: List[int] = Field(min_length=1, max_length=10)  # all must share origin and destination
    vehicle_id: int
    driver_id: Optional[int] = None  # defaults to the vehicle's usual driver
    route_mode: RouteMode = "fastest"
    scheduled_start: Optional[datetime] = None
    tracking_mode: Literal["simulated", "gps", "device"] = "simulated"  # device = hardware tracker in the vehicle


class RecalcIn(BaseModel):
    route_mode: Optional[RouteMode] = None
    reason: Optional[str] = Field(default=None, max_length=120)


class PositionIn(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    speed_kmh: float = Field(default=0.0, ge=0, le=250)
    recorded_at: Optional[datetime] = None


class DriverAccountIn(BaseModel):
    user_id: Optional[int] = None


class ShipmentUpdate(BaseModel):
    origin: Optional[str] = None
    destination: Optional[str] = None
    cargo: Optional[str] = Field(default=None, min_length=2, max_length=200)
    weight_kg: Optional[int] = Field(default=None, gt=0)


class StatusIn(BaseModel):
    status: Literal["Created", "Assigned", "In Transit", "Delayed", "Delivered", "Cancelled"]
    note: Optional[str] = Field(default=None, max_length=150)


class DriverUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2)
    license_number: Optional[str] = Field(default=None, min_length=3, max_length=50)
    license_expiry: Optional[date] = None
    phone: Optional[str] = Field(default=None, max_length=20)
    address: Optional[str] = Field(default=None, max_length=200)
    emergency_contact: Optional[str] = Field(default=None, max_length=120)
    license_type: Optional[str] = Field(default=None, max_length=40)
    license_issue_date: Optional[date] = None


class DriverProfileIn(BaseModel):
    license_number: str = Field(min_length=3, max_length=50)
    license_expiry: Optional[date] = None


class DeviceIn(BaseModel):
    vehicle_id: int
    device_uid: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.:-]+$")
    name: Optional[str] = Field(default=None, max_length=80)
    is_test: bool = False


class DeviceUpdate(BaseModel):
    active: bool


class DevicePositionIn(BaseModel):
    device_id: Optional[str] = Field(default=None, max_length=64)  # optional: checked against the key's device
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    speed_kmh: float = Field(default=0.0, ge=0, le=250)
    timestamp: Optional[datetime] = None  # time of the GPS fix; defaults to now


_PHOTO = re.compile(r"^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$")
_DOC = re.compile(r"^data:(image/(png|jpeg|webp)|application/pdf);base64,[A-Za-z0-9+/=]+$")


class DriverSelfIn(BaseModel):
    """What a driver may change about their own profile. A blank text value clears the field."""
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, pattern=r"^[0-9+()\- ]{7,20}$")
    address: Optional[str] = Field(default=None, max_length=200)
    emergency_contact: Optional[str] = Field(default=None, max_length=120)
    license_number: Optional[str] = Field(default=None, min_length=3, max_length=50)
    license_type: Optional[str] = Field(default=None, max_length=40)
    license_issue_date: Optional[date] = None
    license_expiry: Optional[date] = None
    off_duty: Optional[bool] = None
    photo: Optional[str] = Field(default=None, max_length=200_000)  # data URL; "" removes the photo
    license_doc: Optional[str] = Field(default=None, max_length=1_400_000)  # data URL (image or PDF); "" removes it

    @field_validator("full_name", "phone", "address", "emergency_contact", "license_number", "license_type", mode="before")
    @classmethod
    def blank_is_none(cls, v):
        return (v.strip() or None) if isinstance(v, str) else v

    @field_validator("photo")
    @classmethod
    def photo_ok(cls, v):
        if v and not _PHOTO.match(v):
            raise ValueError("The photo must be a PNG, JPEG or WebP image")
        return v

    @field_validator("license_doc")
    @classmethod
    def doc_ok(cls, v):
        if v and not _DOC.match(v):
            raise ValueError("The license document must be a PDF or a PNG, JPEG or WebP image")
        return v


class VerifyIn(BaseModel):
    verified: bool


class ActiveIn(BaseModel):
    active: bool


class AssignVehicleIn(BaseModel):
    vehicle_id: Optional[int] = None  # null removes the driver's usual vehicle


class MessageIn(BaseModel):
    text: str = Field(min_length=1, max_length=300)


class MeUpdate(BaseModel):
    """What any signed-in user may change about their own profile. A blank phone clears it; photo "" removes the picture."""
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, pattern=r"^[0-9+()\- ]{7,20}$")
    photo: Optional[str] = Field(default=None, max_length=200_000)

    @field_validator("full_name", "phone", mode="before")
    @classmethod
    def blank_is_none(cls, v):
        return (v.strip() or None) if isinstance(v, str) else v

    @field_validator("photo")
    @classmethod
    def photo_ok(cls, v):
        if v and not _PHOTO.match(v):
            raise ValueError("The photo must be a PNG, JPEG or WebP image")
        return v


class PrefsIn(BaseModel):
    notify: Optional[dict[str, bool]] = None  # shipment, arrival, maintenance
    start_page: Optional[Literal["/dashboard", "/shipments", "/trips", "/tracking"]] = None
