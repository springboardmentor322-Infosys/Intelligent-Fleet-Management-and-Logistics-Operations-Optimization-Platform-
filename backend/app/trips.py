import asyncio
import json
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import JWT_ALGORITHM, JWT_SECRET, get_current_user
from app.database import SessionLocal
from app.live_updates import updates
from app.models import (
    Driver,
    Shipment,
    ShipmentStatusHistory,
    Trip,
    User,
    Vehicle,
    VehicleLocation,
)
from app.route_planner import calculate_route
from app.schemas import (
    RouteRecalculateRequest,
    TripAssignmentUpdate,
    TripCreate,
    TripResponse,
    TripStatusUpdate,
    VehicleLocationCreate,
    VehicleLocationResponse,
)

router = APIRouter(tags=["Trips and tracking"])
ACTIVE_TRIP_STATUSES = {"SCHEDULED", "IN_PROGRESS"}
TRIP_TRANSITIONS = {
    "SCHEDULED": {"IN_PROGRESS", "CANCELLED"},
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


def get_driver(db: Session, user: User) -> Driver | None:
    return db.scalar(select(Driver).where(Driver.user_id == user.id))


def get_authorized_trip(db: Session, trip_id: int, user: User) -> Trip:
    query = select(Trip).where(Trip.id == trip_id).with_for_update()
    if user.role == "DRIVER":
        driver = get_driver(db, user)
        query = query.where(Trip.driver_id == (driver.id if driver else -1))
    trip = db.scalar(query)
    if trip is None:
        raise HTTPException(status_code=404, detail="Trip not found.")
    return trip


def is_fleet_manager(user: User) -> bool:
    return user.role in {"ADMIN", "FLEET_MANAGER", "DISPATCHER"}


def has_schedule_conflict(
    db: Session,
    driver_id: int,
    vehicle_id: int,
    scheduled_at: datetime,
    duration_seconds: float,
    exclude_trip_id: int | None = None,
) -> bool:
    candidate_start = scheduled_at
    if candidate_start.tzinfo is None:
        candidate_start = candidate_start.replace(tzinfo=timezone.utc)
    candidate_end = candidate_start + timedelta(seconds=duration_seconds)
    query = select(Trip).where(
        Trip.status.in_(ACTIVE_TRIP_STATUSES),
        (Trip.driver_id == driver_id) | (Trip.vehicle_id == vehicle_id),
    )
    if exclude_trip_id is not None:
        query = query.where(Trip.id != exclude_trip_id)
    existing_trips = db.scalars(query).all()
    for existing in existing_trips:
        if existing.status == "IN_PROGRESS":
            return True
        existing_start = existing.scheduled_at
        if existing_start.tzinfo is None:
            existing_start = existing_start.replace(tzinfo=timezone.utc)
        existing_duration = existing.duration_seconds or 8 * 60 * 60
        existing_end = existing_start + timedelta(seconds=existing_duration)
        if candidate_start < existing_end and existing_start < candidate_end:
            return True
    return False


@router.post("/trips", response_model=TripResponse, status_code=status.HTTP_201_CREATED)
async def create_trip(
    data: TripCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not is_fleet_manager(current_user):
        raise HTTPException(status_code=403, detail="Insufficient permissions.")

    if data.scheduled_at <= datetime.now(timezone.utc):
        raise HTTPException(
            status_code=422,
            detail="A trip must be scheduled for a future time.",
        )
    route = await asyncio.to_thread(
        calculate_route,
        data.origin_latitude,
        data.origin_longitude,
        data.destination_latitude,
        data.destination_longitude,
        data.route_preference,
    )

    shipment = None
    if data.shipment_id is not None:
        shipment = db.scalar(
            select(Shipment)
            .where(Shipment.id == data.shipment_id)
            .with_for_update()
        )
        if shipment is None:
            raise HTTPException(status_code=404, detail="Shipment not found.")
        if shipment.status in {"DELIVERED", "CANCELLED"}:
            raise HTTPException(
                status_code=409,
                detail="A delivered or cancelled shipment cannot be scheduled.",
            )

    driver = db.scalar(
        select(Driver).where(Driver.id == data.driver_id).with_for_update()
    )
    vehicle = db.scalar(
        select(Vehicle).where(Vehicle.id == data.vehicle_id).with_for_update()
    )
    if vehicle is None or driver is None:
        raise HTTPException(status_code=404, detail="Vehicle or driver not found.")
    if not driver.is_available:
        raise HTTPException(status_code=409, detail="Driver is unavailable.")
    if vehicle.status in {"IN_USE", "MAINTENANCE", "UNDER_MAINTENANCE"}:
        raise HTTPException(
            status_code=409,
            detail="A vehicle that is already in use or under maintenance cannot be scheduled.",
        )
    if vehicle.assigned_driver_id not in {None, driver.id}:
        raise HTTPException(
            status_code=409,
            detail="The selected vehicle is assigned to a different driver.",
        )
    if shipment is not None:
        if shipment.assigned_driver_id not in {None, driver.id} or (
            shipment.assigned_vehicle_id not in {None, vehicle.id}
        ):
            raise HTTPException(
                status_code=409,
                detail="Trip assignments must match the shipment assignment.",
            )
        if db.scalar(select(Trip.id).where(Trip.shipment_id == shipment.id)):
            raise HTTPException(
                status_code=409,
                detail="This shipment is already linked to a trip.",
            )

    if has_schedule_conflict(
        db,
        driver.id,
        vehicle.id,
        data.scheduled_at,
        route["duration_seconds"],
    ):
        raise HTTPException(
            status_code=409,
            detail="The driver or vehicle has another trip scheduled at that time.",
        )
    trip = Trip(
        **data.model_dump(),
        status="SCHEDULED",
        distance_meters=route["distance_meters"],
        duration_seconds=route["duration_seconds"],
        route_geometry=route["route_geometry"],
        estimated_arrival=data.scheduled_at + timedelta(
            seconds=route["duration_seconds"]
        ),
        created_by_user_id=current_user.id,
    )
    if shipment is not None:
        shipment.assigned_vehicle_id = vehicle.id
        shipment.assigned_driver_id = driver.id
        if shipment.status == "CREATED":
            shipment.status = "ASSIGNED"
            db.add(
                ShipmentStatusHistory(
                    shipment_id=shipment.id,
                    status="ASSIGNED",
                    notes="Assigned when trip was scheduled.",
                    changed_by_user_id=current_user.id,
                )
            )
        shipment.estimated_arrival = data.scheduled_at + timedelta(
            seconds=route["duration_seconds"]
        )
    db.add(trip)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="The shipment was linked to another trip or an assignment changed.",
        ) from exc
    db.refresh(trip)
    await updates.publish(
        {
            "type": "trip.created",
            "trip_id": trip.id,
            "vehicle_id": trip.vehicle_id,
            "driver_id": trip.driver_id,
            "shipment_id": trip.shipment_id,
            "status": trip.status,
        }
    )
    return trip


@router.get("/trips", response_model=list[TripResponse])
def list_trips(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(Trip).order_by(Trip.scheduled_at.desc(), Trip.id.desc())
    if current_user.role == "DRIVER":
        driver = get_driver(db, current_user)
        if driver is None:
            return []
        query = query.where(Trip.driver_id == driver.id)
    return db.scalars(query.limit(200)).all()


@router.patch(
    "/trips/{trip_id}/assignment",
    response_model=TripResponse,
)
async def update_trip_assignment(
    trip_id: int,
    data: TripAssignmentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not is_fleet_manager(current_user):
        raise HTTPException(status_code=403, detail="Insufficient permissions.")

    trip = db.scalar(
        select(Trip).where(Trip.id == trip_id).with_for_update()
    )
    if trip is None:
        raise HTTPException(status_code=404, detail="Trip not found.")
    if trip.status != "SCHEDULED":
        raise HTTPException(
            status_code=409,
            detail="Only scheduled trips can have their assignments changed.",
        )
    if (
        trip.driver_id == data.driver_id
        and trip.vehicle_id == data.vehicle_id
        and trip.shipment_id == data.shipment_id
    ):
        raise HTTPException(
            status_code=409,
            detail="This driver, vehicle, and shipment are already assigned to the trip.",
        )

    driver = db.scalar(
        select(Driver).where(Driver.id == data.driver_id).with_for_update()
    )
    vehicle = db.scalar(
        select(Vehicle).where(Vehicle.id == data.vehicle_id).with_for_update()
    )
    if driver is None or vehicle is None:
        raise HTTPException(status_code=404, detail="Driver or vehicle not found.")
    if not driver.is_available:
        raise HTTPException(status_code=409, detail="The selected driver is unavailable.")
    if vehicle.status in {"IN_USE", "MAINTENANCE", "UNDER_MAINTENANCE"}:
        raise HTTPException(
            status_code=409,
            detail="The selected vehicle is in use or under maintenance.",
        )
    if vehicle.assigned_driver_id not in {None, driver.id}:
        raise HTTPException(
            status_code=409,
            detail="The selected vehicle is assigned to a different driver.",
        )
    if has_schedule_conflict(
        db,
        driver.id,
        vehicle.id,
        trip.scheduled_at,
        trip.duration_seconds or 8 * 60 * 60,
        exclude_trip_id=trip.id,
    ):
        raise HTTPException(
            status_code=409,
            detail="The selected driver or vehicle has a conflicting trip assignment.",
        )

    shipment = None
    if data.shipment_id is not None:
        shipment = db.scalar(
            select(Shipment)
            .where(Shipment.id == data.shipment_id)
            .with_for_update()
        )
        if shipment is None:
            raise HTTPException(status_code=404, detail="Shipment not found.")
        if shipment.status in {"DELIVERED", "CANCELLED"}:
            raise HTTPException(
                status_code=409,
                detail="A delivered or cancelled shipment cannot be assigned.",
            )
        existing_trip = db.scalar(
            select(Trip.id).where(
                Trip.shipment_id == shipment.id,
                Trip.id != trip.id,
            )
        )
        if existing_trip is not None:
            raise HTTPException(
                status_code=409,
                detail="This shipment is already linked to another trip.",
            )
        shipment_is_already_linked = shipment.id == trip.shipment_id
        if not shipment_is_already_linked and (
            shipment.assigned_driver_id not in {None, driver.id}
            or shipment.assigned_vehicle_id not in {None, vehicle.id}
        ):
            raise HTTPException(
                status_code=409,
                detail="The shipment assignment must match the selected driver and vehicle.",
            )
        if shipment.status in {"IN_TRANSIT", "DELAYED"}:
            raise HTTPException(
                status_code=409,
                detail="An in-transit or delayed shipment cannot be reassigned to a scheduled trip.",
            )

    previous_driver_id = trip.driver_id
    previous_vehicle_id = trip.vehicle_id
    previous_shipment_id = trip.shipment_id
    trip.driver_id = driver.id
    trip.vehicle_id = vehicle.id
    trip.shipment_id = data.shipment_id
    if shipment is not None:
        shipment.assigned_driver_id = driver.id
        shipment.assigned_vehicle_id = vehicle.id
        if shipment.status == "CREATED":
            shipment.status = "ASSIGNED"
            db.add(
                ShipmentStatusHistory(
                    shipment_id=shipment.id,
                    status="ASSIGNED",
                    notes="Assigned when trip assignment was updated.",
                    changed_by_user_id=current_user.id,
                )
            )
    if previous_shipment_id is not None and previous_shipment_id != data.shipment_id:
        previous_shipment = db.scalar(
            select(Shipment)
            .where(Shipment.id == previous_shipment_id)
            .with_for_update()
        )
        if previous_shipment and previous_shipment.status == "ASSIGNED":
            previous_shipment.status = "CREATED"
            previous_shipment.assigned_driver_id = None
            previous_shipment.assigned_vehicle_id = None
            db.add(
                ShipmentStatusHistory(
                    shipment_id=previous_shipment.id,
                    status="CREATED",
                    notes="Unassigned from scheduled trip.",
                    changed_by_user_id=current_user.id,
                )
            )

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="The assignment conflicts with another trip or shipment update.",
        ) from exc
    db.refresh(trip)
    await updates.publish(
        {
            "type": "trip.assignment_updated",
            "trip_id": trip.id,
            "previous_driver_id": previous_driver_id,
            "previous_vehicle_id": previous_vehicle_id,
            "driver_id": trip.driver_id,
            "vehicle_id": trip.vehicle_id,
            "shipment_id": trip.shipment_id,
            "status": trip.status,
        }
    )
    return trip


@router.patch("/trips/{trip_id}/status", response_model=TripResponse)
async def update_trip_status(
    trip_id: int,
    data: TripStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    trip = get_authorized_trip(db, trip_id, current_user)
    if current_user.role == "DRIVER" and data.status == "CANCELLED":
        raise HTTPException(status_code=403, detail="Drivers cannot cancel trips.")
    if not is_fleet_manager(current_user) and current_user.role != "DRIVER":
        raise HTTPException(status_code=403, detail="Insufficient permissions.")
    if data.status not in TRIP_TRANSITIONS[trip.status]:
        raise HTTPException(
            status_code=409,
            detail=f"Trip cannot transition from {trip.status} to {data.status}.",
        )

    now = datetime.now(timezone.utc)
    trip.status = data.status
    if data.status == "IN_PROGRESS":
        trip.started_at = now
        trip.estimated_arrival = now + timedelta(
            seconds=trip.duration_seconds or 0
        )
    elif data.status == "COMPLETED":
        trip.completed_at = now

    driver = db.scalar(
        select(Driver).where(Driver.id == trip.driver_id).with_for_update()
    )
    vehicle = db.scalar(
        select(Vehicle).where(Vehicle.id == trip.vehicle_id).with_for_update()
    )
    shipment = db.get(Shipment, trip.shipment_id) if trip.shipment_id else None
    if data.status == "IN_PROGRESS":
        if driver is None or vehicle is None:
            raise HTTPException(
                status_code=409,
                detail="Trip assignments are no longer available.",
            )
        if not driver.is_available or vehicle.status == "IN_USE":
            raise HTTPException(
                status_code=409,
                detail="The driver or vehicle is already on an active trip.",
            )
        concurrent_trip = db.scalar(
            select(Trip.id).where(
                Trip.id != trip.id,
                Trip.status == "IN_PROGRESS",
                (Trip.driver_id == driver.id) | (Trip.vehicle_id == vehicle.id),
            )
        )
        if concurrent_trip is not None:
            raise HTTPException(
                status_code=409,
                detail="The driver or vehicle is already on an active trip.",
            )
        driver.is_available = False
        vehicle.status = "IN_USE"
        if shipment and shipment.status in {"ASSIGNED", "DELAYED"}:
            shipment.status = "IN_TRANSIT"
            shipment.estimated_arrival = trip.estimated_arrival
            db.add(
                ShipmentStatusHistory(
                    shipment_id=shipment.id,
                    status="IN_TRANSIT",
                    notes="Trip started.",
                    changed_by_user_id=current_user.id,
                )
            )
    elif data.status in {"COMPLETED", "CANCELLED"}:
        if driver:
            driver.is_available = True
        if vehicle:
            vehicle.status = "IDLE"
        if shipment and data.status == "COMPLETED" and shipment.status in {
            "IN_TRANSIT",
            "DELAYED",
        }:
            shipment.status = "DELIVERED"
            db.add(
                ShipmentStatusHistory(
                    shipment_id=shipment.id,
                    status="DELIVERED",
                    notes="Trip completed.",
                    changed_by_user_id=current_user.id,
                )
            )

    db.commit()
    db.refresh(trip)
    await updates.publish(
        {
            "type": "trip.updated",
            "trip_id": trip.id,
            "vehicle_id": trip.vehicle_id,
            "driver_id": trip.driver_id,
            "shipment_id": trip.shipment_id,
            "status": trip.status,
        }
    )
    return trip


@router.post(
    "/trips/{trip_id}/route",
    response_model=TripResponse,
)
async def recalculate_trip_route(
    trip_id: int,
    data: RouteRecalculateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not is_fleet_manager(current_user):
        raise HTTPException(status_code=403, detail="Insufficient permissions.")
    trip = db.get(Trip, trip_id)
    if trip is None:
        raise HTTPException(status_code=404, detail="Trip not found.")
    if trip.status not in {"SCHEDULED", "IN_PROGRESS"}:
        raise HTTPException(
            status_code=409,
            detail="Only scheduled or in-progress trips can be recalculated.",
        )

    route = await asyncio.to_thread(
        calculate_route,
        trip.origin_latitude,
        trip.origin_longitude,
        trip.destination_latitude,
        trip.destination_longitude,
        data.route_preference,
    )
    trip = db.scalar(
        select(Trip).where(Trip.id == trip_id).with_for_update()
    )
    if trip is None or trip.status not in {"SCHEDULED", "IN_PROGRESS"}:
        raise HTTPException(
            status_code=409,
            detail="Trip status changed while the route was being calculated.",
        )
    trip.route_preference = data.route_preference
    trip.distance_meters = route["distance_meters"]
    trip.duration_seconds = route["duration_seconds"]
    trip.route_geometry = route["route_geometry"]
    trip.estimated_arrival = (
        datetime.now(timezone.utc)
        if trip.status == "IN_PROGRESS"
        else trip.scheduled_at
    ) + timedelta(seconds=route["duration_seconds"])
    shipment = db.get(Shipment, trip.shipment_id) if trip.shipment_id else None
    if shipment:
        shipment.estimated_arrival = datetime.now(timezone.utc) + timedelta(
            seconds=route["duration_seconds"]
        )
    db.commit()
    db.refresh(trip)
    await updates.publish(
        {
            "type": "trip.route_recalculated",
            "trip_id": trip.id,
            "vehicle_id": trip.vehicle_id,
            "driver_id": trip.driver_id,
            "shipment_id": trip.shipment_id,
            "status": trip.status,
        }
    )
    return trip


@router.post(
    "/trips/{trip_id}/locations",
    response_model=VehicleLocationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def record_location(
    trip_id: int,
    data: VehicleLocationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    trip = get_authorized_trip(db, trip_id, current_user)
    if not is_fleet_manager(current_user) and current_user.role != "DRIVER":
        raise HTTPException(status_code=403, detail="Insufficient permissions.")
    if current_user.role == "DRIVER" and data.source != "GPS":
        raise HTTPException(
            status_code=403,
            detail="Drivers may share device GPS only; simulated location updates are restricted to operations staff.",
        )
    if trip.status != "IN_PROGRESS":
        raise HTTPException(
            status_code=409,
            detail="Location updates are accepted only for in-progress trips.",
        )

    location = VehicleLocation(
        vehicle_id=trip.vehicle_id,
        trip_id=trip.id,
        latitude=data.latitude,
        longitude=data.longitude,
        source=data.source,
        recorded_by_user_id=current_user.id,
    )
    db.add(location)
    db.commit()
    db.refresh(location)
    await updates.publish(
        {
            "type": "location.updated",
            "location_id": location.id,
            "trip_id": trip.id,
            "vehicle_id": trip.vehicle_id,
            "driver_id": trip.driver_id,
            "shipment_id": trip.shipment_id,
            "latitude": location.latitude,
            "longitude": location.longitude,
            "source": location.source,
            "recorded_at": location.recorded_at.isoformat(),
        }
    )
    return location


@router.get(
    "/trips/{trip_id}/locations",
    response_model=list[VehicleLocationResponse],
)
def list_trip_locations(
    trip_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    trip = get_authorized_trip(db, trip_id, current_user)
    return db.scalars(
        select(VehicleLocation)
        .where(VehicleLocation.trip_id == trip.id)
        .order_by(VehicleLocation.recorded_at.desc())
        .limit(500)
    ).all()


@router.get(
    "/locations/latest",
    response_model=list[VehicleLocationResponse],
)
def latest_vehicle_locations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = (
        select(VehicleLocation)
        .order_by(VehicleLocation.recorded_at.desc(), VehicleLocation.id.desc())
        .limit(500)
    )
    if current_user.role == "DRIVER":
        driver = get_driver(db, current_user)
        if driver is None:
            return []
        query = query.where(
            or_(
                VehicleLocation.vehicle_id.in_(
                    select(Vehicle.id).where(
                        Vehicle.assigned_driver_id == driver.id
                    )
                ),
                VehicleLocation.trip_id.in_(
                    select(Trip.id).where(Trip.driver_id == driver.id)
                ),
            )
        )

    latest_by_vehicle = {}
    for update in db.scalars(query).all():
        latest_by_vehicle.setdefault(update.vehicle_id, update)
    return list(latest_by_vehicle.values())


@router.websocket("/ws/updates")
async def updates_websocket(websocket: WebSocket):
    origin = websocket.headers.get("origin")
    if origin and origin not in {
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    }:
        await websocket.close(code=4403)
        return
    ticket = websocket.query_params.get("ticket")
    if not ticket:
        await websocket.close(code=4401)
        return

    db = SessionLocal()
    user = None
    try:
        payload = jwt.decode(
            ticket,
            JWT_SECRET,
            algorithms=[JWT_ALGORITHM],
            options={"verify_aud": False},
        )
        if payload.get("purpose") != "websocket":
            raise jwt.InvalidTokenError("Invalid websocket ticket.")
        user_id = int(payload["sub"])
        user = db.get(User, user_id)
        if (
            user is None
            or not user.is_active
            or user.approval_status != "APPROVED"
        ):
            await websocket.close(code=4401)
            return
        driver = get_driver(db, user) if user.role == "DRIVER" else None
        connection_id = await updates.connect(websocket, user, driver.id if driver else None)
        await websocket.send_json({"type": "connected", "user_id": user.id})
        while True:
            await websocket.receive_text()
    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError):
        await websocket.close(code=4401)
    except WebSocketDisconnect:
        pass
    finally:
        if user is not None and "connection_id" in locals():
            await updates.disconnect(connection_id)
        db.close()
