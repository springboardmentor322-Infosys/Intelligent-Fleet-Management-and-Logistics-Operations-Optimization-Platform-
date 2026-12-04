
from datetime import datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_roles
from app.database import SessionLocal
from app.models import AttendanceLog, Driver, Shipment, Trip, User, Vehicle
from app.schemas import (
    AttendanceAction,
    AttendanceSummaryResponse,
    DriverCreate,
    DriverDirectoryResponse,
    DriverPerformanceResponse,
    DriverResponse,
    DriverUpdate,
    DriverVehicleAssignmentResponse,
    DriverVehicleAssignmentUpdate,
    UserResponse,
)

router = APIRouter(prefix="/drivers", tags=["Drivers"])


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_attendance_events(db: Session, driver_id: int, today_only: bool = False):
    query = select(AttendanceLog).where(AttendanceLog.driver_id == driver_id)
    if today_only:
        today = datetime.now(timezone.utc).date()
        start = datetime.combine(today, time.min, tzinfo=timezone.utc)
        query = query.where(
            AttendanceLog.attendance_date >= start,
            AttendanceLog.attendance_date < start + timedelta(days=1),
        )
    return db.scalars(
        query.order_by(
            AttendanceLog.attendance_date.desc(),
            AttendanceLog.id.desc(),
        ).limit(30)
    ).all()


def get_my_attendance(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "DRIVER":
        raise HTTPException(status_code=403, detail="Driver attendance is restricted to drivers.")
    driver = db.scalar(select(Driver).where(Driver.user_id == current_user.id))
    if driver is None:
        raise HTTPException(status_code=404, detail="Driver profile not found.")
    today_events = get_attendance_events(db, driver.id, today_only=True)
    events = get_attendance_events(db, driver.id)
    return {
        "status": today_events[0].status if today_events else None,
        "events": events,
    }


def record_my_attendance(
    data: AttendanceAction,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "DRIVER":
        raise HTTPException(status_code=403, detail="Driver attendance is restricted to drivers.")
    driver = db.scalar(select(Driver).where(Driver.user_id == current_user.id))
    if driver is None:
        raise HTTPException(status_code=404, detail="Driver profile not found.")
    today_events = get_attendance_events(db, driver.id, today_only=True)
    latest_status = today_events[0].status if today_events else None
    if data.status == "CHECKED_IN" and latest_status == "CHECKED_IN":
        raise HTTPException(status_code=409, detail="You are already checked in today.")
    if data.status == "CHECKED_OUT" and latest_status != "CHECKED_IN":
        raise HTTPException(status_code=409, detail="Check in before checking out.")

    event = AttendanceLog(
        driver_id=driver.id,
        attendance_date=datetime.now(timezone.utc),
        status=data.status,
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return get_my_attendance(db, current_user)


@router.post("", response_model=DriverResponse, status_code=201)
def create_driver(
    data: DriverCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("ADMIN", "FLEET_MANAGER")),
):
    existing = db.scalar(
        select(Driver).where(Driver.license_number == data.license_number)
    )
    if existing:
        raise HTTPException(status_code=409, detail="License number already exists.")

    if data.user_id is not None:
        user = db.get(User, data.user_id)
        if user is None:
            raise HTTPException(status_code=404, detail="User account not found.")
        if user.role != "DRIVER":
            raise HTTPException(
                status_code=400,
                detail="The linked user account must have the DRIVER role.",
            )
        if db.scalar(select(Driver).where(Driver.user_id == data.user_id)):
            raise HTTPException(
                status_code=409,
                detail="This user already has a driver profile.",
            )

    driver = Driver(**data.model_dump())
    db.add(driver)
    try:
        db.commit()
        db.refresh(driver)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Driver data conflicts with an existing record.")

    return driver


def driver_directory_entry(driver: Driver, expose_personal_data: bool):
    return {
        "id": driver.id,
        "user_id": driver.user_id,
        "full_name": driver.full_name,
        "license_number": driver.license_number if expose_personal_data else None,
        "phone": driver.phone if expose_personal_data else None,
        "is_available": driver.is_available,
    }


def get_driver_performance_metrics(db: Session, driver_id: int):
    completed_trips = db.scalar(
        select(func.count()).select_from(Trip).where(
            Trip.driver_id == driver_id,
            Trip.status == "COMPLETED",
        )
    ) or 0
    successful_deliveries = db.scalar(
        select(func.count()).select_from(Shipment).where(
            Shipment.assigned_driver_id == driver_id,
            Shipment.status == "DELIVERED",
        )
    ) or 0
    delayed_deliveries = db.scalar(
        select(func.count()).select_from(Shipment).where(
            Shipment.assigned_driver_id == driver_id,
            Shipment.status == "DELAYED",
        )
    ) or 0
    delivered_trip_conditions = (
        Trip.driver_id == driver_id,
        Trip.status == "COMPLETED",
        Trip.shipment_id.is_not(None),
        Trip.completed_at.is_not(None),
        Trip.estimated_arrival.is_not(None),
        Shipment.assigned_driver_id == driver_id,
        Shipment.status == "DELIVERED",
    )
    on_time_sample_size = db.scalar(
        select(func.count())
        .select_from(Trip)
        .join(Shipment, Shipment.id == Trip.shipment_id)
        .where(*delivered_trip_conditions)
    ) or 0
    on_time_deliveries = db.scalar(
        select(func.count())
        .select_from(Trip)
        .join(Shipment, Shipment.id == Trip.shipment_id)
        .where(
            *delivered_trip_conditions,
            Trip.completed_at <= Trip.estimated_arrival,
        )
    ) or 0
    return {
        "completed_trips": completed_trips,
        "successful_deliveries": successful_deliveries,
        "delayed_deliveries": delayed_deliveries,
        "on_time_delivery_percentage": (
            round(on_time_deliveries / on_time_sample_size * 100, 1)
            if on_time_sample_size
            else None
        ),
        "on_time_delivery_sample_size": on_time_sample_size,
    }


@router.get("", response_model=list[DriverDirectoryResponse])
def list_drivers(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in {"ADMIN", "FLEET_MANAGER", "DISPATCHER", "DRIVER"}:
        raise HTTPException(status_code=403, detail="Insufficient permissions.")
    if current_user.role == "DRIVER":
        own_driver = db.scalar(
            select(Driver).where(Driver.user_id == current_user.id)
        )
        return [driver_directory_entry(own_driver, True)] if own_driver else []
    expose_personal_data = current_user.role in {"ADMIN", "FLEET_MANAGER"}
    return [
        driver_directory_entry(driver, expose_personal_data)
        for driver in db.scalars(select(Driver).order_by(Driver.id)).all()
    ]


@router.get("/accounts", response_model=list[UserResponse])
def list_driver_accounts(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("ADMIN", "FLEET_MANAGER")),
):
    return db.scalars(
        select(User)
        .where(User.role == "DRIVER", User.is_active.is_(True))
        .order_by(User.id)
    ).all()


@router.get("/me/attendance", response_model=AttendanceSummaryResponse)
def read_my_attendance(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_my_attendance(db, current_user)


@router.get("/{driver_id}/attendance", response_model=AttendanceSummaryResponse)
def read_driver_attendance(
    driver_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in {"ADMIN", "FLEET_MANAGER", "DISPATCHER", "DRIVER"}:
        raise HTTPException(status_code=403, detail="Insufficient permissions.")
    query = select(Driver).where(Driver.id == driver_id)
    if current_user.role == "DRIVER":
        query = query.where(Driver.user_id == current_user.id)
    driver = db.scalar(query)
    if driver is None:
        raise HTTPException(status_code=404, detail="Driver not found.")
    today_events = get_attendance_events(db, driver.id, today_only=True)
    return {
        "status": today_events[0].status if today_events else None,
        "events": get_attendance_events(db, driver.id),
    }


@router.post("/me/attendance", response_model=AttendanceSummaryResponse)
def write_my_attendance(
    data: AttendanceAction,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return record_my_attendance(data, db, current_user)


@router.get("/{driver_id}", response_model=DriverDirectoryResponse)
def get_driver(
    driver_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in {"ADMIN", "FLEET_MANAGER", "DISPATCHER", "DRIVER"}:
        raise HTTPException(status_code=403, detail="Insufficient permissions.")
    query = select(Driver).where(Driver.id == driver_id)
    if current_user.role == "DRIVER":
        query = query.where(Driver.user_id == current_user.id)
    driver = db.scalar(query)
    if driver is None:
        raise HTTPException(status_code=404, detail="Driver not found.")
    return driver_directory_entry(
        driver,
        current_user.role in {"ADMIN", "FLEET_MANAGER", "DRIVER"},
    )


@router.patch(
    "/{driver_id}/vehicle",
    response_model=DriverVehicleAssignmentResponse,
)
def reassign_driver_vehicle(
    driver_id: int,
    data: DriverVehicleAssignmentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("ADMIN", "FLEET_MANAGER")),
):
    driver = db.scalar(
        select(Driver).where(Driver.id == driver_id).with_for_update()
    )
    if driver is None:
        raise HTTPException(status_code=404, detail="Driver not found.")

    assigned_vehicles = db.scalars(
        select(Vehicle)
        .where(Vehicle.assigned_driver_id == driver.id)
        .order_by(Vehicle.id)
        .with_for_update()
    ).all()
    if len(assigned_vehicles) > 1:
        raise HTTPException(
            status_code=409,
            detail="This driver has multiple assigned vehicles; resolve the existing assignments first.",
        )
    current_vehicle = assigned_vehicles[0] if assigned_vehicles else None

    target_vehicle = None
    if data.vehicle_id is not None:
        target_vehicle = db.scalar(
            select(Vehicle)
            .where(Vehicle.id == data.vehicle_id)
            .with_for_update()
        )
        if target_vehicle is None:
            raise HTTPException(status_code=404, detail="Vehicle not found.")

    if target_vehicle is current_vehicle:
        return {"driver_id": driver.id, "vehicle_id": current_vehicle.id}

    if target_vehicle is not None:
        if not driver.is_available:
            raise HTTPException(status_code=409, detail="Driver is unavailable.")
        if target_vehicle.assigned_driver_id not in {None, driver.id}:
            raise HTTPException(
                status_code=409,
                detail="Vehicle is already assigned to another driver.",
            )
        if target_vehicle.status in {
            "IN_USE",
            "MAINTENANCE",
            "UNDER_MAINTENANCE",
        }:
            raise HTTPException(
                status_code=409,
                detail="A vehicle that is in use or maintenance cannot receive a driver assignment.",
            )

        conflicting_trip = db.scalar(
            select(Trip.id).where(
                Trip.driver_id == driver.id,
                Trip.status.in_(("SCHEDULED", "IN_PROGRESS")),
                Trip.vehicle_id != target_vehicle.id,
            )
        )
        if conflicting_trip is not None:
            raise HTTPException(
                status_code=409,
                detail="This driver has a scheduled or active trip on another vehicle.",
            )

        scheduled_trip = db.scalar(
            select(Trip.id).where(
                Trip.vehicle_id == target_vehicle.id,
                Trip.status == "SCHEDULED",
                Trip.driver_id != driver.id,
            )
        )
        if scheduled_trip is not None:
            raise HTTPException(
                status_code=409,
                detail="This vehicle has a scheduled trip assigned to another driver.",
            )

    changing_vehicle_ids = [
        vehicle.id
        for vehicle in (current_vehicle, target_vehicle)
        if vehicle is not None
    ]
    if changing_vehicle_ids:
        active_trip = db.scalar(
            select(Trip.id).where(
                Trip.vehicle_id.in_(changing_vehicle_ids),
                Trip.status == "IN_PROGRESS",
            )
        )
        if active_trip is not None:
            raise HTTPException(
                status_code=409,
                detail="A vehicle on an active trip cannot be reassigned.",
            )

    if current_vehicle is not None:
        scheduled_trip = db.scalar(
            select(Trip.id).where(
                Trip.vehicle_id == current_vehicle.id,
                Trip.status == "SCHEDULED",
            )
        )
        if scheduled_trip is not None:
            raise HTTPException(
                status_code=409,
                detail="A vehicle with a scheduled trip cannot be reassigned.",
            )

    try:
        if current_vehicle is not None:
            current_vehicle.assigned_driver_id = None
        if target_vehicle is not None:
            target_vehicle.assigned_driver_id = driver.id
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Vehicle assignment conflicts with an existing record.",
        ) from exc
    except Exception:
        db.rollback()
        raise

    return {
        "driver_id": driver.id,
        "vehicle_id": target_vehicle.id if target_vehicle is not None else None,
    }


@router.get(
    "/{driver_id}/performance",
    response_model=DriverPerformanceResponse,
)
def get_driver_performance(
    driver_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in {"ADMIN", "FLEET_MANAGER", "DISPATCHER", "DRIVER"}:
        raise HTTPException(status_code=403, detail="Insufficient permissions.")

    query = select(Driver).where(Driver.id == driver_id)
    if current_user.role == "DRIVER":
        query = query.where(Driver.user_id == current_user.id)
    driver = db.scalar(query)
    if driver is None:
        raise HTTPException(status_code=404, detail="Driver not found.")
    return get_driver_performance_metrics(db, driver.id)


@router.patch("/{driver_id}", response_model=DriverResponse)
def update_driver(
    driver_id: int,
    data: DriverUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("ADMIN", "FLEET_MANAGER")),
):
    driver = db.get(Driver, driver_id)
    if driver is None:
        raise HTTPException(status_code=404, detail="Driver not found.")

    changes = data.model_dump(exclude_unset=True)

    if (
        changes.get("user_id", driver.user_id) != driver.user_id
        or changes.get("is_available", driver.is_available) is True
    ):
        active_trip = db.scalar(
            select(Trip.id).where(
                Trip.driver_id == driver_id,
                Trip.status == "IN_PROGRESS",
            )
        )
        if active_trip is not None:
            raise HTTPException(
                status_code=409,
                detail="A driver on an active trip cannot be relinked or marked available.",
            )

    if "license_number" in changes:
        existing = db.scalar(
            select(Driver).where(
                Driver.license_number == changes["license_number"],
                Driver.id != driver_id,
            )
        )
        if existing:
            raise HTTPException(status_code=409, detail="License number already exists.")

    if "user_id" in changes and changes["user_id"] is not None:
        user = db.get(User, changes["user_id"])
        if user is None or user.role != "DRIVER":
            raise HTTPException(
                status_code=400,
                detail="The linked user account must have the DRIVER role.",
            )
        linked_driver = db.scalar(
            select(Driver).where(
                Driver.user_id == changes["user_id"],
                Driver.id != driver_id,
            )
        )
        if linked_driver:
            raise HTTPException(
                status_code=409,
                detail="This user already has a driver profile.",
            )

    for field, value in changes.items():
        setattr(driver, field, value)

    try:
        db.commit()
        db.refresh(driver)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Driver data conflicts with an existing record.")

    return driver