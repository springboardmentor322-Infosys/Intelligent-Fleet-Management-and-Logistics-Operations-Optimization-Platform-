
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_roles
from app.database import SessionLocal
from app.models import (
    Driver,
    FuelLog,
    MaintenanceRecord,
    Shipment,
    Trip,
    User,
    Vehicle,
    VehicleLocation,
)
from app.schemas import VehicleCreate, VehicleResponse, VehicleUpdate

router = APIRouter(prefix="/vehicles", tags=["Vehicles"])


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@router.post(
    "",
    response_model=VehicleResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_vehicle(
    data: VehicleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles("ADMIN", "FLEET_MANAGER")
    ),
):
    existing = db.scalar(
        select(Vehicle.id).where(
            func.lower(Vehicle.registration_number)
            == data.registration_number.lower()
        )
    )
    if existing:
        raise HTTPException(
            status_code=409,
            detail="A vehicle with this registration number already exists.",
        )

    if data.assigned_driver_id is not None:
        driver = db.scalar(
            select(Driver)
            .where(Driver.id == data.assigned_driver_id)
            .with_for_update()
        )
        if driver is None:
            raise HTTPException(status_code=404, detail="Driver not found.")
        if not driver.is_available:
            raise HTTPException(status_code=409, detail="Driver is unavailable.")
        if data.status in {"IN_USE", "MAINTENANCE", "UNDER_MAINTENANCE"}:
            raise HTTPException(
                status_code=409,
                detail="A vehicle that is in use or maintenance cannot receive a driver assignment.",
            )
        if db.scalar(
            select(Trip.id).where(
                Trip.driver_id == driver.id,
                Trip.status == "IN_PROGRESS",
            )
        ):
            raise HTTPException(
                status_code=409,
                detail="A driver on an active trip cannot be assigned to a new vehicle.",
            )

        already_assigned = db.scalar(
            select(Vehicle).where(
                Vehicle.assigned_driver_id == data.assigned_driver_id
            )
        )
        if already_assigned:
            raise HTTPException(
                status_code=409,
                detail="This driver is already assigned to a vehicle.",
            )

    vehicle = Vehicle(**data.model_dump())
    db.add(vehicle)
    try:
        db.commit()
        db.refresh(vehicle)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="A vehicle with this registration number already exists.",
        ) from exc
    return vehicle


@router.get("", response_model=list[VehicleResponse])
def list_vehicles(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role == "DRIVER":
        own_driver = db.scalar(
            select(Driver).where(Driver.user_id == current_user.id)
        )
        if own_driver is None:
            return []
        return db.scalars(
            select(Vehicle)
            .where(Vehicle.assigned_driver_id == own_driver.id)
            .order_by(Vehicle.id)
        ).all()
    return db.scalars(select(Vehicle).order_by(Vehicle.id)).all()


@router.get("/{vehicle_id}", response_model=VehicleResponse)
def get_vehicle(
    vehicle_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(Vehicle).where(Vehicle.id == vehicle_id)
    if current_user.role == "DRIVER":
        own_driver = db.scalar(
            select(Driver).where(Driver.user_id == current_user.id)
        )
        if own_driver is None:
            raise HTTPException(status_code=404, detail="Vehicle not found.")
        query = query.where(Vehicle.assigned_driver_id == own_driver.id)
    vehicle = db.scalar(query)
    if vehicle is None:
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    return vehicle


@router.patch("/{vehicle_id}", response_model=VehicleResponse)
def update_vehicle(
    vehicle_id: int,
    data: VehicleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles("ADMIN", "FLEET_MANAGER")
    ),
):
    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise HTTPException(status_code=404, detail="Vehicle not found.")

    changes = data.model_dump(exclude_unset=True)
    driver_id = changes.get("assigned_driver_id")
    driver = None
    if driver_id is not None:
        driver = db.scalar(
            select(Driver).where(Driver.id == driver_id).with_for_update()
        )
    vehicle = db.scalar(
        select(Vehicle).where(Vehicle.id == vehicle_id).with_for_update()
    )
    if vehicle is None:
        raise HTTPException(status_code=404, detail="Vehicle not found.")

    if "registration_number" in changes and db.scalar(
        select(Vehicle.id).where(
            func.lower(Vehicle.registration_number)
            == changes["registration_number"].lower(),
            Vehicle.id != vehicle_id,
        )
    ):
        raise HTTPException(
            status_code=409,
            detail="A vehicle with this registration number already exists.",
        )


    active_trip = db.scalar(
        select(Trip.id).where(
            Trip.vehicle_id == vehicle_id,
            Trip.status == "IN_PROGRESS",
        )
    )
    assignment_changed = (
        "assigned_driver_id" in changes
        and changes["assigned_driver_id"] != vehicle.assigned_driver_id
    )
    status_changed = "status" in changes and changes["status"] != vehicle.status
    if active_trip is not None and (assignment_changed or status_changed):
        raise HTTPException(
            status_code=409,
            detail="A vehicle on an active trip cannot be reassigned or have its status changed.",
        )

    scheduled_trip = db.scalar(
        select(Trip).where(
            Trip.vehicle_id == vehicle_id,
            Trip.status == "SCHEDULED",
        )
    )
    resulting_driver_id = changes.get(
        "assigned_driver_id", vehicle.assigned_driver_id
    )
    if scheduled_trip is not None and (
        scheduled_trip.driver_id != resulting_driver_id
        or (
            status_changed
            and changes["status"] in {"MAINTENANCE", "UNDER_MAINTENANCE"}
        )
    ):
        raise HTTPException(
            status_code=409,
            detail="This vehicle has a scheduled trip that conflicts with the requested change.",
        )

    if driver_id is not None:
        if driver is None:
            raise HTTPException(
                status_code=404,
                detail="Driver not found.",
            )
        if not driver.is_available:
            raise HTTPException(status_code=409, detail="Driver is unavailable.")
        conflicting_trip = db.scalar(
            select(Trip.id).where(
                Trip.driver_id == driver_id,
                Trip.status.in_(("SCHEDULED", "IN_PROGRESS")),
                Trip.vehicle_id != vehicle_id,
            )
        )
        if conflicting_trip is not None:
            raise HTTPException(
                status_code=409,
                detail="This driver has a scheduled or active trip on another vehicle.",
            )
        resulting_vehicle_status = changes.get("status", vehicle.status)
        if resulting_vehicle_status in {
            "IN_USE",
            "MAINTENANCE",
            "UNDER_MAINTENANCE",
        }:
            raise HTTPException(
                status_code=409,
                detail="A vehicle that is in use or maintenance cannot receive a driver assignment.",
            )

        already_assigned = db.scalar(
            select(Vehicle).where(
                Vehicle.assigned_driver_id == driver_id,
                Vehicle.id != vehicle_id,
            )
        )
        if already_assigned:
            raise HTTPException(
                status_code=409,
                detail="This driver is already assigned to another vehicle.",
            )
    for field, value in changes.items():
        setattr(vehicle, field, value)

    try:
        db.commit()
        db.refresh(vehicle)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Vehicle data conflicts with an existing registration number.",
        ) from exc
    return vehicle


@router.delete("/{vehicle_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_vehicle(
    vehicle_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("ADMIN")),
):
    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise HTTPException(status_code=404, detail="Vehicle not found.")

    referenced = db.scalar(
        select(Trip.id).where(Trip.vehicle_id == vehicle_id).limit(1)
    ) or db.scalar(
        select(Shipment.id).where(
            Shipment.assigned_vehicle_id == vehicle_id
        ).limit(1)
    ) or db.scalar(
        select(VehicleLocation.id).where(
            VehicleLocation.vehicle_id == vehicle_id
        ).limit(1)
    ) or db.scalar(
        select(MaintenanceRecord.id).where(
            MaintenanceRecord.vehicle_id == vehicle_id
        ).limit(1)
    ) or db.scalar(
        select(FuelLog.id).where(
            FuelLog.vehicle_id == vehicle_id
        ).limit(1)
    )
    if referenced is not None:
        raise HTTPException(
            status_code=409,
            detail="This vehicle has operational history and cannot be deleted.",
        )

    db.delete(vehicle)
    db.commit()
    return None