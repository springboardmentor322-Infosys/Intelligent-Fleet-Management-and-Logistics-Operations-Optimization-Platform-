
from datetime import date, datetime, time, timedelta, timezone, tzinfo
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import SessionLocal
from app.drivers import get_driver_performance_metrics
from app.models import Driver, MaintenanceRecord, Shipment, Trip, User, Vehicle
from app.models import VehicleLocation

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


def daily_trip_counts(db: Session, driver_id: int | None = None):
    first_day = date.today() - timedelta(days=6)
    start = datetime.combine(first_day, time.min, tzinfo=timezone.utc)
    end = start + timedelta(days=7)
    scheduled_day = func.date(Trip.scheduled_at)
    query = select(scheduled_day, func.count()).where(
        Trip.scheduled_at >= start,
        Trip.scheduled_at < end,
    )
    if driver_id is not None:
        query = query.where(Trip.driver_id == driver_id)
    grouped_counts = {
        str(day): count
        for day, count in db.execute(query.group_by(scheduled_day)).all()
    }
    return [
        {
            "date": (first_day + timedelta(days=offset)).isoformat(),
            "count": grouped_counts.get(
                (first_day + timedelta(days=offset)).isoformat(),
                0,
            ),
        }
        for offset in range(7)
    ]


def daily_trip_creation_counts(
    db: Session,
    local_timezone: tzinfo,
    driver_id: int | None = None,
):
    local_today = datetime.now(local_timezone).date()
    first_day = local_today - timedelta(days=6)
    days = [first_day + timedelta(days=offset_days) for offset_days in range(7)]
    ranges = [
        (
            datetime.combine(day, time.min, tzinfo=local_timezone).astimezone(timezone.utc),
            datetime.combine(
                day + timedelta(days=1),
                time.min,
                tzinfo=local_timezone,
            ).astimezone(timezone.utc),
        )
        for day in days
    ]
    daily_counts = [
        func.coalesce(
            func.sum(
                case(
                    (
                        and_(
                            Trip.created_at >= start,
                            Trip.created_at < end,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ),
            0,
        )
        for start, end in ranges
    ]
    query = select(*daily_counts).where(
        Trip.created_at >= ranges[0][0],
        Trip.created_at < ranges[-1][1],
    )
    if driver_id is not None:
        query = query.where(Trip.driver_id == driver_id)
    counts = db.execute(query).one()
    return [
        {"date": day.isoformat(), "count": int(count)}
        for day, count in zip(days, counts)
    ]


def recent_trip_performance(db: Session, driver_id: int | None = None):
    query = (
        select(
            Trip.id,
            Trip.started_at,
            Trip.completed_at,
            Trip.duration_seconds,
        )
        .where(
            Trip.status == "COMPLETED",
            Trip.started_at.is_not(None),
            Trip.completed_at.is_not(None),
            Trip.duration_seconds.is_not(None),
            Trip.duration_seconds > 0,
            Trip.completed_at > Trip.started_at,
        )
        .order_by(Trip.completed_at.desc(), Trip.id.desc())
        .limit(8)
    )
    if driver_id is not None:
        query = query.where(Trip.driver_id == driver_id)

    return [
        {
            "trip_id": trip_id,
            "actual_duration_seconds": (completed_at - started_at).total_seconds(),
            "estimated_duration_seconds": float(estimated_duration_seconds),
        }
        for trip_id, started_at, completed_at, estimated_duration_seconds
        in db.execute(query).all()
    ]


def driver_monitoring_summary(db: Session):
    current_trip = (
        select(
            Trip.driver_id,
            Trip.vehicle_id,
            Trip.shipment_id,
            Trip.status,
            func.row_number()
            .over(
                partition_by=Trip.driver_id,
                order_by=(
                    case((Trip.status == "IN_PROGRESS", 0), else_=1),
                    Trip.scheduled_at,
                    Trip.id,
                ),
            )
            .label("position"),
        )
        .where(Trip.status.in_(("IN_PROGRESS", "SCHEDULED")))
        .subquery()
    )
    latest_shipment = (
        select(
            Shipment.assigned_driver_id,
            Shipment.status,
            func.row_number()
            .over(
                partition_by=Shipment.assigned_driver_id,
                order_by=(Shipment.created_at.desc(), Shipment.id.desc()),
            )
            .label("position"),
        )
        .where(Shipment.assigned_driver_id.is_not(None))
        .subquery()
    )
    assigned_vehicle = (
        select(
            Vehicle.assigned_driver_id,
            Vehicle.id,
            func.row_number()
            .over(
                partition_by=Vehicle.assigned_driver_id,
                order_by=Vehicle.id,
            )
            .label("position"),
        )
        .where(Vehicle.assigned_driver_id.is_not(None))
        .subquery()
    )
    latest_location = (
        select(
            VehicleLocation.vehicle_id,
            VehicleLocation.source,
            func.row_number()
            .over(
                partition_by=VehicleLocation.vehicle_id,
                order_by=(
                    VehicleLocation.recorded_at.desc(),
                    VehicleLocation.id.desc(),
                ),
            )
            .label("position"),
        )
        .subquery()
    )
    effective_vehicle_id = func.coalesce(
        current_trip.c.vehicle_id,
        assigned_vehicle.c.id,
    )
    effective_shipment_status = func.coalesce(
        Shipment.status,
        latest_shipment.c.status,
    )
    rows = db.execute(
        select(
            Driver.is_available,
            current_trip.c.status,
            effective_shipment_status,
            latest_location.c.source,
        )
        .outerjoin(
            current_trip,
            and_(
                current_trip.c.driver_id == Driver.id,
                current_trip.c.position == 1,
            ),
        )
        .outerjoin(Shipment, Shipment.id == current_trip.c.shipment_id)
        .outerjoin(
            latest_shipment,
            and_(
                latest_shipment.c.assigned_driver_id == Driver.id,
                latest_shipment.c.position == 1,
            ),
        )
        .outerjoin(
            assigned_vehicle,
            and_(
                assigned_vehicle.c.assigned_driver_id == Driver.id,
                assigned_vehicle.c.position == 1,
            ),
        )
        .outerjoin(
            latest_location,
            and_(
                latest_location.c.vehicle_id == effective_vehicle_id,
                latest_location.c.position == 1,
            ),
        )
    ).all()

    summary = {
        "on_route": 0,
        "delayed": 0,
        "off_duty": 0,
        "gps_unavailable": 0,
    }
    for is_available, trip_status, shipment_status, location_source in rows:
        if shipment_status == "DELAYED":
            summary["delayed"] += 1
        elif trip_status == "IN_PROGRESS":
            summary["on_route"] += 1
        elif not is_available:
            summary["off_duty"] += 1
        if location_source != "GPS":
            summary["gps_unavailable"] += 1
    return summary


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@router.get("/stats")
def get_dashboard_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    timezone_offset_minutes: int = 0,
    timezone_name: str | None = None,
    local_day_start: datetime | None = None,
    local_day_end: datetime | None = None,
):
    if not -840 <= timezone_offset_minutes <= 840:
        raise HTTPException(
            status_code=422,
            detail="timezone_offset_minutes must be between -840 and 840.",
        )
    try:
        local_timezone = (
            ZoneInfo(timezone_name)
            if timezone_name
            else timezone(timedelta(minutes=-timezone_offset_minutes))
        )
    except (ValueError, ZoneInfoNotFoundError) as exc:
        raise HTTPException(
            status_code=422,
            detail="timezone_name must be a recognized IANA timezone.",
        ) from exc
    if (local_day_start is None) != (local_day_end is None):
        raise HTTPException(
            status_code=422,
            detail="Both local day boundaries must be provided together.",
        )
    if local_day_start is None:
        local_now = datetime.now(local_timezone)
        local_day_start = (
            datetime.combine(local_now.date(), time.min, tzinfo=local_timezone)
            .astimezone(timezone.utc)
        )
        local_day_end = datetime.combine(
            local_now.date() + timedelta(days=1),
            time.min,
            tzinfo=local_timezone,
        ).astimezone(timezone.utc)
    elif (
        local_day_start.tzinfo is None
        or local_day_start.utcoffset() is None
        or local_day_end is None
        or local_day_end.tzinfo is None
        or local_day_end.utcoffset() is None
        or local_day_end <= local_day_start
    ):
        raise HTTPException(
            status_code=422,
            detail="Local day boundaries must be timezone-aware and ordered.",
        )

    if current_user.role == "DRIVER":
        own_driver = db.scalar(
            select(Driver).where(Driver.user_id == current_user.id)
        )
        own_driver_id = own_driver.id if own_driver else -1
        driver_performance = get_driver_performance_metrics(db, own_driver_id)
        own_vehicle = (
            db.scalar(
                select(Vehicle).where(Vehicle.assigned_driver_id == own_driver.id)
            )
            if own_driver
            else None
        )
        own_trip_counts = {
            status: count
            for status, count in db.execute(
                select(Trip.status, func.count())
                .where(Trip.driver_id == own_driver_id)
                .group_by(Trip.status)
            ).all()
        }
        own_shipment_counts = {
            status: count
            for status, count in db.execute(
                select(Shipment.status, func.count())
                .where(Shipment.assigned_driver_id == own_driver_id)
                .group_by(Shipment.status)
            ).all()
        }
        delayed_trips = db.scalar(
            select(func.count())
            .select_from(Trip)
            .join(Shipment, Shipment.id == Trip.shipment_id)
            .where(
                Trip.driver_id == own_driver_id,
                Shipment.status == "DELAYED",
            )
        ) or 0
        return {
            "total_vehicles": 1 if own_vehicle else 0,
            "active_vehicles": int(
                bool(own_vehicle and own_vehicle.status in {"ACTIVE", "IN_USE"})
            ),
            "maintenance_vehicles": int(
                bool(own_vehicle and own_vehicle.status in {"MAINTENANCE", "UNDER_MAINTENANCE"})
            ),
            "idle_vehicles": int(
                bool(own_vehicle and own_vehicle.status in {"IDLE", "AVAILABLE"})
            ),
            "unassigned_vehicles": 0,
            "unassigned_drivers": 0,
            "total_drivers": 1 if own_driver else 0,
            "available_drivers": int(bool(own_driver and own_driver.is_available)),
            "total_users": None,
            "total_trips": db.scalar(
                select(func.count()).select_from(Trip).where(
                    Trip.driver_id == own_driver_id
                )
            ) or 0,
            "pending_trips": db.scalar(
                select(func.count()).select_from(Trip).where(
                    Trip.driver_id == own_driver_id,
                    Trip.status == "SCHEDULED",
                )
            ) or 0,
            "active_trips": db.scalar(
                select(func.count()).select_from(Trip).where(
                    Trip.driver_id == own_driver_id,
                    Trip.status == "IN_PROGRESS",
                )
            ) or 0,
            "active_trip_vehicle_count": db.scalar(
                select(func.count(func.distinct(Trip.vehicle_id))).where(
                    Trip.driver_id == own_driver_id,
                    Trip.status == "IN_PROGRESS",
                )
            ) or 0,
            "completed_trips": driver_performance["completed_trips"],
            "successful_deliveries": driver_performance["successful_deliveries"],
            "delayed_deliveries": driver_performance["delayed_deliveries"],
            "delayed_trips": delayed_trips,
            "on_time_delivery_percentage": driver_performance[
                "on_time_delivery_percentage"
            ],
            "on_time_delivery_sample_size": driver_performance[
                "on_time_delivery_sample_size"
            ],
            "today_trip_count": db.scalar(
                select(func.count()).select_from(Trip).where(
                    Trip.driver_id == own_driver_id,
                    Trip.scheduled_at >= local_day_start,
                    Trip.scheduled_at < local_day_end,
                )
            ) or 0,
            "trip_status_counts": own_trip_counts,
            "daily_trip_counts": daily_trip_counts(db, own_driver_id),
            "daily_trip_creation_counts": daily_trip_creation_counts(
                db,
                local_timezone,
                own_driver_id,
            ),
            "total_shipments": db.scalar(
                select(func.count()).select_from(Shipment).where(
                    Shipment.assigned_driver_id == own_driver_id
                )
            ) or 0,
            "shipment_status_counts": own_shipment_counts,
            "pending_account_approvals": None,
            "overdue_maintenance_records": None,
            "upcoming_maintenance_records": None,
        }

    total_vehicles = db.scalar(
        select(func.count()).select_from(Vehicle)
    ) or 0

    active_vehicles = db.scalar(
        select(func.count()).select_from(Vehicle).where(
            Vehicle.status.in_(["ACTIVE", "IN_USE"])
        )
    ) or 0
    idle_vehicles = db.scalar(
        select(func.count()).select_from(Vehicle).where(
            Vehicle.status.in_(["IDLE", "AVAILABLE"])
        )
    ) or 0

    maintenance_vehicles = db.scalar(
        select(func.count()).select_from(Vehicle).where(
            Vehicle.status.in_(["MAINTENANCE", "UNDER_MAINTENANCE"])
        )
    ) or 0

    unassigned_drivers = db.scalar(
        select(func.count()).select_from(Driver).where(
            ~select(Vehicle.id).where(
                Vehicle.assigned_driver_id == Driver.id
            ).exists()
        )
    ) or 0

    total_users = (
        db.scalar(select(func.count()).select_from(User)) or 0
        if current_user.role == "ADMIN"
        else None
    )
    pending_approvals = (
        db.scalar(
            select(func.count()).select_from(User).where(
                User.approval_status == "PENDING"
            )
        ) or 0
        if current_user.role == "ADMIN"
        else None
    )
    trip_counts = {
        status: count
        for status, count in db.execute(
            select(Trip.status, func.count()).group_by(Trip.status)
        ).all()
    }
    shipment_counts = {
        status: count
        for status, count in db.execute(
            select(Shipment.status, func.count()).group_by(Shipment.status)
        ).all()
    }
    vehicle_counts = {
        status: count
        for status, count in db.execute(
            select(Vehicle.status, func.count()).group_by(Vehicle.status)
        ).all()
    }
    overdue_maintenance = None
    upcoming_maintenance = None
    if current_user.role in {"ADMIN", "FLEET_MANAGER"}:
        today = date.today()
        scheduled_maintenance = MaintenanceRecord.status == "SCHEDULED"
        overdue_maintenance = db.scalar(
            select(func.count()).select_from(MaintenanceRecord).where(
                scheduled_maintenance,
                MaintenanceRecord.due_date < today,
            )
        ) or 0
        upcoming_maintenance = db.scalar(
            select(func.count()).select_from(MaintenanceRecord).where(
                scheduled_maintenance,
                MaintenanceRecord.due_date >= today,
                MaintenanceRecord.due_date <= today + timedelta(days=30),
            )
        ) or 0

    return {
        "total_vehicles": total_vehicles,
        "active_vehicles": active_vehicles,
        "idle_vehicles": idle_vehicles,
        "maintenance_vehicles": maintenance_vehicles,
        "unassigned_vehicles": db.scalar(
            select(func.count()).select_from(Vehicle).where(
                Vehicle.assigned_driver_id.is_(None)
            )
        ) or 0,
        "unassigned_drivers": unassigned_drivers,
        "total_drivers": db.scalar(
            select(func.count()).select_from(Driver)
        ) or 0,
        "available_drivers": db.scalar(
            select(func.count()).select_from(Driver).where(
                Driver.is_available.is_(True)
            )
        ) or 0,
        "total_users": total_users if current_user.role == "ADMIN" else None,
        "total_trips": sum(trip_counts.values()),
        "pending_trips": trip_counts.get("SCHEDULED", 0),
        "active_trips": trip_counts.get("IN_PROGRESS", 0),
        "active_trip_vehicle_count": db.scalar(
            select(func.count(func.distinct(Trip.vehicle_id))).where(
                Trip.status == "IN_PROGRESS"
            )
        ) or 0,
        "completed_trips": trip_counts.get("COMPLETED", 0),
        "trip_status_counts": trip_counts,
        "daily_trip_counts": daily_trip_counts(db),
        "daily_trip_creation_counts": daily_trip_creation_counts(
            db,
            local_timezone,
        ),
        "recent_trip_performance": recent_trip_performance(db),
        "total_shipments": sum(shipment_counts.values()),
        "shipment_status_counts": shipment_counts,
        "vehicle_status_counts": vehicle_counts,
        "pending_account_approvals": pending_approvals,
        "overdue_maintenance_records": overdue_maintenance,
        "upcoming_maintenance_records": upcoming_maintenance,
        "monitoring_summary": driver_monitoring_summary(db),
    }