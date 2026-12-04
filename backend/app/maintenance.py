from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_roles
from app.database import SessionLocal
from app.models import Driver, MaintenanceRecord, Trip, User, Vehicle
from app.schemas import (
    MaintenanceAlertsResponse,
    MaintenanceCreate,
    MaintenanceResponse,
    MaintenanceStatus,
    MaintenanceUpdate,
)

router = APIRouter(prefix="/maintenance", tags=["Maintenance"])
MAINTENANCE_TRANSITIONS = {
    "SCHEDULED": {"IN_PROGRESS", "COMPLETED", "CANCELLED"},
    "IN_PROGRESS": {"COMPLETED", "CANCELLED"},
    "COMPLETED": set(),
    "CANCELLED": set(),
}


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _records_for_user(db: Session, current_user: User):
    query = select(MaintenanceRecord)
    if current_user.role == "DRIVER":
        driver = db.scalar(select(Driver).where(Driver.user_id == current_user.id))
        if driver is None:
            raise HTTPException(status_code=404, detail="Driver profile not found.")
        vehicle_ids = select(Vehicle.id).where(Vehicle.assigned_driver_id == driver.id)
        query = query.where(MaintenanceRecord.vehicle_id.in_(vehicle_ids))
    elif current_user.role not in {"ADMIN", "FLEET_MANAGER", "DISPATCHER"}:
        raise HTTPException(status_code=403, detail="Insufficient permissions.")
    return query


@router.get("/alerts", response_model=MaintenanceAlertsResponse)
def get_maintenance_alerts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    today = date.today()
    scheduled = MaintenanceRecord.status == "SCHEDULED"
    overdue_filter = scheduled & (MaintenanceRecord.due_date < today)
    upcoming_filter = scheduled & (MaintenanceRecord.due_date >= today) & (
        MaintenanceRecord.due_date <= today + timedelta(days=30)
    )
    scoped_query = _records_for_user(db, current_user)
    scope_ids = scoped_query.with_only_columns(MaintenanceRecord.id)
    overdue_count = db.scalar(
        select(func.count())
        .select_from(MaintenanceRecord)
        .where(overdue_filter, MaintenanceRecord.id.in_(scope_ids))
    ) or 0
    upcoming_count = db.scalar(
        select(func.count())
        .select_from(MaintenanceRecord)
        .where(upcoming_filter, MaintenanceRecord.id.in_(scope_ids))
    ) or 0
    overdue = db.scalars(
        select(MaintenanceRecord)
        .where(overdue_filter, MaintenanceRecord.id.in_(scope_ids))
        .order_by(MaintenanceRecord.due_date, MaintenanceRecord.id)
        .limit(100)
    ).all()
    upcoming = db.scalars(
        select(MaintenanceRecord)
        .where(upcoming_filter, MaintenanceRecord.id.in_(scope_ids))
        .order_by(MaintenanceRecord.due_date, MaintenanceRecord.id)
        .limit(100)
    ).all()
    return {
        "overdue_count": overdue_count,
        "upcoming_count": upcoming_count,
        "overdue": overdue,
        "upcoming": upcoming,
    }


@router.get("/my-vehicle", response_model=list[MaintenanceResponse])
def list_my_vehicle_maintenance(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "DRIVER":
        raise HTTPException(
            status_code=403,
            detail="This maintenance view is restricted to drivers.",
        )
    driver = db.scalar(select(Driver).where(Driver.user_id == current_user.id))
    if driver is None:
        raise HTTPException(status_code=404, detail="Driver profile not found.")
    vehicle_ids = select(Vehicle.id).where(Vehicle.assigned_driver_id == driver.id)
    return db.scalars(
        select(MaintenanceRecord)
        .where(MaintenanceRecord.vehicle_id.in_(vehicle_ids))
        .order_by(MaintenanceRecord.due_date, MaintenanceRecord.id.desc())
        .limit(200)
    ).all()


@router.get("", response_model=list[MaintenanceResponse])
def list_maintenance_records(
    vehicle_id: int | None = Query(default=None, gt=0),
    record_status: MaintenanceStatus | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = _records_for_user(db, current_user).order_by(
        MaintenanceRecord.due_date,
        MaintenanceRecord.id.desc(),
    )
    if vehicle_id is not None:
        query = query.where(MaintenanceRecord.vehicle_id == vehicle_id)
    if record_status is not None:
        query = query.where(MaintenanceRecord.status == record_status)
    return db.scalars(query.limit(200)).all()


@router.post(
    "",
    response_model=MaintenanceResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_maintenance_record(
    data: MaintenanceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles("ADMIN", "FLEET_MANAGER")
    ),
):
    vehicle = db.scalar(
        select(Vehicle)
        .where(Vehicle.id == data.vehicle_id)
        .with_for_update()
    )
    if vehicle is None:
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    if data.status == "IN_PROGRESS":
        conflicting_trip = db.scalar(
            select(Trip.id).where(
                Trip.vehicle_id == vehicle.id,
                Trip.status.in_(("SCHEDULED", "IN_PROGRESS")),
            )
        )
        if conflicting_trip is not None:
            raise HTTPException(
                status_code=409,
                detail="Maintenance cannot start while the vehicle has a scheduled or active trip.",
            )
        vehicle.status = "MAINTENANCE"
    record = MaintenanceRecord(
        **data.model_dump(),
        created_by_user_id=current_user.id,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


@router.get("/{maintenance_id}", response_model=MaintenanceResponse)
def get_maintenance_record(
    maintenance_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    record = db.scalar(
        _records_for_user(db, current_user).where(
            MaintenanceRecord.id == maintenance_id
        )
    )
    if record is None:
        raise HTTPException(status_code=404, detail="Maintenance record not found.")
    return record


@router.patch("/{maintenance_id}", response_model=MaintenanceResponse)
def update_maintenance_record(
    maintenance_id: int,
    data: MaintenanceUpdate,
    db: Session = Depends(get_db),
    _current_user: User = Depends(
        require_roles("ADMIN", "FLEET_MANAGER")
    ),
):
    record = db.scalar(
        select(MaintenanceRecord)
        .where(MaintenanceRecord.id == maintenance_id)
        .with_for_update()
    )
    if record is None:
        raise HTTPException(status_code=404, detail="Maintenance record not found.")

    changes = data.model_dump(exclude_unset=True)
    next_status = changes.get("status", record.status)
    if next_status != record.status and next_status not in MAINTENANCE_TRANSITIONS[record.status]:
        raise HTTPException(
            status_code=409,
            detail=f"Maintenance cannot transition from {record.status} to {next_status}.",
        )
    service_date = changes.get("service_date", record.service_date)
    due_date = changes.get("due_date", record.due_date)
    if due_date < service_date:
        raise HTTPException(
            status_code=422,
            detail="Due date cannot be earlier than the service date.",
        )

    if next_status == "IN_PROGRESS" and record.status != "IN_PROGRESS":
        vehicle = db.scalar(
            select(Vehicle)
            .where(Vehicle.id == record.vehicle_id)
            .with_for_update()
        )
        if vehicle is None:
            raise HTTPException(status_code=404, detail="Vehicle not found.")
        conflicting_trip = db.scalar(
            select(Trip.id).where(
                Trip.vehicle_id == vehicle.id,
                Trip.status.in_(("SCHEDULED", "IN_PROGRESS")),
            )
        )
        if conflicting_trip is not None:
            raise HTTPException(
                status_code=409,
                detail="Maintenance cannot start while the vehicle has a scheduled or active trip.",
            )
        vehicle.status = "MAINTENANCE"

    for field, value in changes.items():
        setattr(record, field, value)
    db.commit()
    db.refresh(record)
    return record
