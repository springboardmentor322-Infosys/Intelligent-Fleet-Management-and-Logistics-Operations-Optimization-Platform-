"""Input rules for the Milestone 3 endpoints."""
from datetime import date
from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator

Category = Literal["Engine Servicing", "Oil Change", "Tyre Replacement", "Brake Inspection", "General Servicing", "Unexpected Repairs"]
MStatus = Literal["Scheduled", "In Progress", "Completed", "Cancelled"]
FuelType = Literal["Diesel", "Petrol", "CNG", "Electric"]


def _strip(v):
    return v.strip() if isinstance(v, str) else v


class MaintenanceIn(BaseModel):
    vehicle_id: int
    category: Category
    description: str = Field(min_length=3, max_length=500)
    scheduled_date: date
    service_centre: str = Field(min_length=2, max_length=120)
    estimated_cost: float = Field(ge=0, le=10_000_000)

    _s = field_validator("description", "service_centre", mode="before")(_strip)


class MaintenanceUpdate(BaseModel):
    category: Optional[Category] = None
    description: Optional[str] = Field(default=None, min_length=3, max_length=500)
    scheduled_date: Optional[date] = None
    service_centre: Optional[str] = Field(default=None, min_length=2, max_length=120)
    estimated_cost: Optional[float] = Field(default=None, ge=0, le=10_000_000)

    _s = field_validator("description", "service_centre", mode="before")(_strip)


class MaintenanceStatusIn(BaseModel):
    status: MStatus
    actual_cost: Optional[float] = Field(default=None, ge=0, le=10_000_000)
    repair_description: Optional[str] = Field(default=None, max_length=500)
    replaced_parts: Optional[str] = Field(default=None, max_length=300)
    completed_on: Optional[date] = None
    confirm_operational: bool = True  # the vehicle goes back into service only when someone confirms it is fit to drive

    _s = field_validator("repair_description", "replaced_parts", mode="before")(_strip)


class FuelIn(BaseModel):
    vehicle_id: int
    fuel_type: FuelType
    quantity: float = Field(gt=0, le=5000)
    price_per_unit: float = Field(gt=0, le=10000)
    filled_on: date


class AssignIn(BaseModel):
    trip_id: int
    driver_id: int
    vehicle_id: int
    assigned_on: Optional[date] = None
