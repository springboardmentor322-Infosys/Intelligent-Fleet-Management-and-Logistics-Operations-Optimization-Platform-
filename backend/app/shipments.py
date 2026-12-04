from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_roles
from app.database import SessionLocal
from app.live_updates import updates
from app.models import (
    Driver,
    Shipment,
    ShipmentStatusHistory,
    Trip,
    User,
    Vehicle,
)
from app.schemas import (
    ShipmentCreate,
    ShipmentResponse,
    ShipmentStatusHistoryResponse,
    ShipmentUpdate,
)

router = APIRouter(prefix="/shipments", tags=["Shipments"])

STATUS_TRANSITIONS = {
    "CREATED": {"ASSIGNED", "CANCELLED"},
    "ASSIGNED": {"CREATED", "IN_TRANSIT", "CANCELLED"},
    "IN_TRANSIT": {"DELAYED", "DELIVERED", "CANCELLED"},
    "DELAYED": {"IN_TRANSIT", "DELIVERED", "CANCELLED"},
    "DELIVERED": set(),
    "CANCELLED": set(),
}
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def driver_for_user(db: Session, user: User) -> Driver | None:
    return db.scalar(select(Driver).where(Driver.user_id == user.id))


def append_history(
    db: Session,
    shipment: Shipment,
    user: User,
    notes: str | None = None,
) -> None:
    db.add(
        ShipmentStatusHistory(
            shipment_id=shipment.id,
            status=shipment.status,
            notes=notes,
            changed_by_user_id=user.id,
        )
    )


@router.post("", response_model=ShipmentResponse, status_code=status.HTTP_201_CREATED)
async def create_shipment(
    data: ShipmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles("ADMIN", "FLEET_MANAGER", "DISPATCHER")
    ),
):
    if db.scalar(
        select(Shipment.id).where(Shipment.tracking_number == data.tracking_number)
    ):
        raise HTTPException(status_code=409, detail="Tracking number already exists.")

    shipment = Shipment(**data.model_dump(), status="CREATED")
    db.add(shipment)
    try:
        db.flush()
        append_history(db, shipment, current_user, "Shipment created.")
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Tracking number already exists.",
        ) from exc
    db.refresh(shipment)
    await updates.publish(
        {
            "type": "shipment.created",
            "shipment_id": shipment.id,
            "driver_id": None,
            "status": shipment.status,
        }
    )
    return shipment


@router.get("", response_model=list[ShipmentResponse])
def list_shipments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(Shipment).order_by(Shipment.created_at.desc(), Shipment.id.desc())
    if current_user.role == "DRIVER":
        own_driver = driver_for_user(db, current_user)
        if own_driver is None:
            return []
        query = query.where(Shipment.assigned_driver_id == own_driver.id)
    return db.scalars(query.limit(200)).all()


@router.get("/{shipment_id}", response_model=ShipmentResponse)
def get_shipment(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(Shipment).where(Shipment.id == shipment_id)
    if current_user.role == "DRIVER":
        own_driver = driver_for_user(db, current_user)
        if own_driver is None:
            raise HTTPException(status_code=404, detail="Shipment not found.")
        query = query.where(Shipment.assigned_driver_id == own_driver.id)
    shipment = db.scalar(query)
    if shipment is None:
        raise HTTPException(status_code=404, detail="Shipment not found.")
    return shipment


@router.get(
    "/{shipment_id}/history",
    response_model=list[ShipmentStatusHistoryResponse],
)
def list_shipment_history(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    shipment = get_shipment(shipment_id, db, current_user)
    return db.scalars(
        select(ShipmentStatusHistory)
        .where(ShipmentStatusHistory.shipment_id == shipment.id)
        .order_by(ShipmentStatusHistory.created_at.desc())
    ).all()


@router.patch("/{shipment_id}", response_model=ShipmentResponse)
async def update_shipment(
    shipment_id: int,
    data: ShipmentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    changes = data.model_dump(exclude_unset=True)
    if "status" in changes and changes["status"] is None:
        raise HTTPException(status_code=422, detail="Shipment status cannot be null.")
    if current_user.role == "DRIVER":
        own_driver = driver_for_user(db, current_user)
        shipment = db.scalar(
            select(Shipment)
            .where(
                Shipment.id == shipment_id,
                Shipment.assigned_driver_id
                == (own_driver.id if own_driver is not None else -1),
            )
            .with_for_update()
        )
        if shipment is None:
            raise HTTPException(status_code=404, detail="Shipment not found.")
        if set(changes) - {"status", "notes"}:
            raise HTTPException(
                status_code=403,
                detail="Drivers may only update the status of their assigned shipments.",
            )
        if changes.get("status") not in {"IN_TRANSIT", "DELAYED", "DELIVERED"}:
            raise HTTPException(
                status_code=403,
                detail="Drivers may only report in-transit, delayed, or delivered status.",
            )
    elif current_user.role in {"ADMIN", "FLEET_MANAGER", "DISPATCHER"}:
        shipment = db.scalar(
            select(Shipment)
            .where(Shipment.id == shipment_id)
            .with_for_update()
        )
        if shipment is None:
            raise HTTPException(status_code=404, detail="Shipment not found.")
    else:
        raise HTTPException(status_code=403, detail="Insufficient permissions.")

    if shipment.status in {"DELIVERED", "CANCELLED"} and (
        "status" in changes
        or "assigned_driver_id" in changes
        or "assigned_vehicle_id" in changes
    ):
        raise HTTPException(
            status_code=409,
            detail="Delivered or cancelled shipments cannot be changed.",
        )

    assignment_fields = {"assigned_vehicle_id", "assigned_driver_id"}
    if assignment_fields.intersection(changes) and not assignment_fields.issubset(changes):
        raise HTTPException(
            status_code=422,
            detail="Assign or clear the vehicle and driver together.",
        )

    if assignment_fields.issubset(changes):
        vehicle_id = changes["assigned_vehicle_id"]
        driver_id = changes["assigned_driver_id"]
        if (vehicle_id is None) != (driver_id is None):
            raise HTTPException(
                status_code=422,
                detail="A shipment requires both a vehicle and driver assignment.",
            )
        if vehicle_id is not None:
            vehicle = db.scalar(
                select(Vehicle)
                .where(Vehicle.id == vehicle_id)
                .with_for_update()
            )
            driver = db.scalar(
                select(Driver)
                .where(Driver.id == driver_id)
                .with_for_update()
            )
            if vehicle is None or driver is None:
                raise HTTPException(status_code=404, detail="Vehicle or driver not found.")
            if not driver.is_available:
                raise HTTPException(status_code=409, detail="Driver is unavailable.")
            if vehicle.status in {"MAINTENANCE", "UNDER_MAINTENANCE"}:
                raise HTTPException(
                    status_code=409,
                    detail="A vehicle under maintenance cannot be assigned.",
                )
            active_trip = db.scalar(
                select(Trip.id).where(
                    Trip.status == "IN_PROGRESS",
                    (Trip.driver_id == driver.id) | (Trip.vehicle_id == vehicle.id),
                )
            )
            if active_trip is not None:
                raise HTTPException(
                    status_code=409,
                    detail="The driver or vehicle already has an active trip.",
                )
            if vehicle.assigned_driver_id not in {None, driver.id}:
                raise HTTPException(
                    status_code=409,
                    detail="The selected vehicle is assigned to a different driver.",
                )

    old_status = shipment.status
    next_status = changes.get("status", old_status)
    assignment_changed = any(
        field in changes
        and changes[field] != getattr(shipment, field)
        for field in assignment_fields
    )
    if assignment_changed and "status" not in changes:
        if changes["assigned_driver_id"] is None:
            next_status = "CREATED"
        elif old_status == "CREATED":
            next_status = "ASSIGNED"
    if next_status != old_status and next_status not in STATUS_TRANSITIONS[old_status]:
        raise HTTPException(
            status_code=409,
            detail=f"Shipment cannot transition from {old_status} to {next_status}.",
        )
    resulting_vehicle_id = changes.get(
        "assigned_vehicle_id", shipment.assigned_vehicle_id
    )
    resulting_driver_id = changes.get(
        "assigned_driver_id", shipment.assigned_driver_id
    )
    if next_status in {"ASSIGNED", "IN_TRANSIT", "DELAYED", "DELIVERED"} and (
        resulting_vehicle_id is None or resulting_driver_id is None
    ):
        raise HTTPException(
            status_code=422,
            detail=f"A vehicle and driver must be assigned before status {next_status}.",
        )
    if next_status == "CREATED" and (
        resulting_vehicle_id is not None or resulting_driver_id is not None
    ):
        raise HTTPException(
            status_code=422,
            detail="Clear the vehicle and driver assignment before returning to CREATED.",
        )
    if next_status == "CANCELLED" and db.scalar(
        select(Trip.id).where(
            Trip.shipment_id == shipment.id,
            Trip.status == "IN_PROGRESS",
        )
    ):
        raise HTTPException(
            status_code=409,
            detail="A shipment cannot be cancelled while its trip is in progress.",
        )

    for field, value in changes.items():
        if field not in {"status", "notes"}:
            setattr(shipment, field, value)
    if next_status != old_status:
        shipment.status = next_status
        append_history(db, shipment, current_user, changes.get("notes"))
    elif assignment_changed:
        append_history(db, shipment, current_user, changes.get("notes") or "Assignment updated.")

    db.commit()
    db.refresh(shipment)
    await updates.publish(
        {
            "type": "shipment.updated",
            "shipment_id": shipment.id,
            "driver_id": shipment.assigned_driver_id,
            "status": shipment.status,
        }
    )
    return shipment
