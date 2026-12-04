import asyncio
import json
import logging
import math
import time
from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_roles
from app.database import SessionLocal
from app.live_updates import updates
from app.models import Driver, Trip, User, Vehicle, VehicleLocation
from app.schemas import VehicleSimulationStart

router = APIRouter(prefix="/gps-simulation", tags=["Software GPS simulation"])
SIMULATOR_ROLES = ("ADMIN", "FLEET_MANAGER")
MONITOR_ROLES = ("ADMIN", "FLEET_MANAGER", "DISPATCHER")
logger = logging.getLogger(__name__)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@dataclass
class Simulation:
    vehicle_id: int
    trip_id: int
    driver_id: int
    started_by_user_id: int
    interval_seconds: int
    duration_seconds: int
    started_at: datetime
    route: list[tuple[float, float]]
    task: asyncio.Task | None = None
    status: str = "RUNNING"
    last_location: dict | None = None
    error: str | None = None


simulations: dict[int, Simulation] = {}
simulation_lock = asyncio.Lock()


def _validated_route(trip: Trip) -> list[tuple[float, float]]:
    coordinates = None
    try:
        geometry = json.loads(trip.route_geometry or "")
        coordinates = geometry.get("coordinates") if geometry.get("type") == "LineString" else None
        if isinstance(coordinates, list) and len(coordinates) >= 2:
            route = []
            for coordinate in coordinates:
                if not isinstance(coordinate, list) or len(coordinate) < 2:
                    raise ValueError("Invalid route coordinate.")
                longitude, latitude = float(coordinate[0]), float(coordinate[1])
                if (
                    not math.isfinite(latitude)
                    or not math.isfinite(longitude)
                    or not -90 <= latitude <= 90
                    or not -180 <= longitude <= 180
                ):
                    raise ValueError("Route contains out-of-range coordinates.")
                route.append((latitude, longitude))
            return route
    except (TypeError, ValueError, json.JSONDecodeError):
        coordinates = None

    if coordinates is not None:
        raise HTTPException(status_code=409, detail="The saved route contains invalid coordinates.")
    fallback = [
        (trip.origin_latitude, trip.origin_longitude),
        (trip.destination_latitude, trip.destination_longitude),
    ]
    if any(
        not math.isfinite(latitude)
        or not math.isfinite(longitude)
        or not -90 <= latitude <= 90
        or not -180 <= longitude <= 180
        for latitude, longitude in fallback
    ):
        raise HTTPException(status_code=409, detail="The trip has invalid route coordinates.")
    return fallback


def _distance_meters(left: tuple[float, float], right: tuple[float, float]) -> float:
    radius = 6_371_000
    lat1, lon1 = map(math.radians, left)
    lat2, lon2 = map(math.radians, right)
    delta_lat = lat2 - lat1
    delta_lon = lon2 - lon1
    value = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(delta_lon / 2) ** 2
    )
    return radius * 2 * math.atan2(math.sqrt(value), math.sqrt(1 - value))


def _point_at_progress(route: list[tuple[float, float]], progress: float) -> tuple[float, float]:
    segment_lengths = [
        _distance_meters(route[index], route[index + 1])
        for index in range(len(route) - 1)
    ]
    total_distance = sum(segment_lengths)
    if total_distance <= 0:
        return route[-1]
    target_distance = min(max(progress, 0), 1) * total_distance
    traversed = 0.0
    for index, segment_length in enumerate(segment_lengths):
        if target_distance <= traversed + segment_length or index == len(segment_lengths) - 1:
            fraction = 0 if segment_length <= 0 else (target_distance - traversed) / segment_length
            start = route[index]
            end = route[index + 1]
            return (
                start[0] + (end[0] - start[0]) * fraction,
                start[1] + (end[1] - start[1]) * fraction,
            )
        traversed += segment_length
    return route[-1]


def _validate_vehicle_trip(db: Session, vehicle_id: int, trip_id: int) -> tuple[Vehicle, Trip]:
    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    trip = db.get(Trip, trip_id)
    if trip is None:
        raise HTTPException(status_code=404, detail="Trip not found.")
    if trip.vehicle_id != vehicle.id:
        raise HTTPException(status_code=409, detail="The selected trip is not assigned to this vehicle.")
    if trip.status != "IN_PROGRESS":
        raise HTTPException(status_code=409, detail="GPS simulation requires an in-progress trip.")
    return vehicle, trip


def _simulation_response(simulation: Simulation) -> dict:
    return {
        "vehicle_id": simulation.vehicle_id,
        "trip_id": simulation.trip_id,
        "status": simulation.status,
        "interval_seconds": simulation.interval_seconds,
        "simulation_duration_seconds": simulation.duration_seconds,
        "started_at": simulation.started_at,
        "last_location": simulation.last_location,
        "error": simulation.error,
    }


async def _run_simulation(simulation: Simulation) -> None:
    started_monotonic = time.monotonic()
    try:
        while True:
            elapsed = time.monotonic() - started_monotonic
            progress = min(elapsed / simulation.duration_seconds, 1.0)
            latitude, longitude = _point_at_progress(simulation.route, progress)
            db = SessionLocal()
            try:
                vehicle, trip = _validate_vehicle_trip(db, simulation.vehicle_id, simulation.trip_id)
                latest = db.scalar(
                    select(VehicleLocation)
                    .where(
                        VehicleLocation.vehicle_id == vehicle.id,
                        VehicleLocation.trip_id == trip.id,
                    )
                    .order_by(VehicleLocation.recorded_at.desc(), VehicleLocation.id.desc())
                )
                if latest is not None and (
                    latest.source == "SIMULATED"
                    and round(latest.latitude, 7) == round(latitude, 7)
                    and round(latest.longitude, 7) == round(longitude, 7)
                ):
                    saved_location = latest
                else:
                    saved_location = VehicleLocation(
                        vehicle_id=vehicle.id,
                        trip_id=trip.id,
                        latitude=latitude,
                        longitude=longitude,
                        source="SIMULATED",
                        recorded_by_user_id=simulation.started_by_user_id,
                    )
                    db.add(saved_location)
                    db.commit()
                    db.refresh(saved_location)
                simulation.last_location = {
                    "id": saved_location.id,
                    "vehicle_id": vehicle.id,
                    "trip_id": trip.id,
                    "latitude": saved_location.latitude,
                    "longitude": saved_location.longitude,
                    "source": "SIMULATED",
                    "recorded_at": saved_location.recorded_at.isoformat(),
                    "recorded_by_user_id": simulation.started_by_user_id,
                }
                if saved_location is not latest:
                    await updates.publish(
                        {
                            "type": "location.updated",
                            "location_id": saved_location.id,
                            "vehicle_id": vehicle.id,
                            "trip_id": trip.id,
                            "driver_id": trip.driver_id,
                            "shipment_id": trip.shipment_id,
                            "latitude": saved_location.latitude,
                            "longitude": saved_location.longitude,
                            "source": "SIMULATED",
                            "recorded_at": saved_location.recorded_at.isoformat(),
                        }
                    )
            except HTTPException as exc:
                db.rollback()
                simulation.status = "STOPPED"
                simulation.error = exc.detail
                await updates.publish(
                    {
                        "type": "gps_simulation.status",
                        "vehicle_id": simulation.vehicle_id,
                        "trip_id": simulation.trip_id,
                        "status": simulation.status,
                        "error": exc.detail,
                    }
                )
                return
            finally:
                db.close()
            if progress >= 1:
                simulation.status = "STOPPED"
                await updates.publish(
                    {
                        "type": "gps_simulation.status",
                        "vehicle_id": simulation.vehicle_id,
                        "trip_id": simulation.trip_id,
                        "status": simulation.status,
                    }
                )
                return
            await asyncio.sleep(simulation.interval_seconds)
    except asyncio.CancelledError:
        simulation.status = "STOPPED"
        raise
    except Exception as exc:
        simulation.status = "ERROR"
        simulation.error = "Simulation stopped because a location update could not be saved."
        logger.exception("Software GPS simulation failed for vehicle %s.", simulation.vehicle_id)


@router.post("/vehicles/{vehicle_id}/start")
async def start_simulation(
    vehicle_id: int,
    data: VehicleSimulationStart,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*SIMULATOR_ROLES)),
):
    vehicle, trip = _validate_vehicle_trip(db, vehicle_id, data.trip_id)
    route = _validated_route(trip)
    async with simulation_lock:
        existing = simulations.get(vehicle.id)
        if existing and existing.status == "RUNNING" and existing.task and not existing.task.done():
            raise HTTPException(status_code=409, detail="A GPS simulation is already running for this vehicle.")
        simulation = Simulation(
            vehicle_id=vehicle.id,
            trip_id=trip.id,
            driver_id=trip.driver_id,
            started_by_user_id=current_user.id,
            interval_seconds=data.interval_seconds,
            duration_seconds=data.simulation_duration_seconds,
            started_at=datetime.now(timezone.utc),
            route=route,
        )
        simulations[vehicle.id] = simulation
        simulation.task = asyncio.create_task(_run_simulation(simulation))
    await updates.publish(
        {
            "type": "gps_simulation.status",
            "vehicle_id": vehicle.id,
            "trip_id": trip.id,
            "status": "RUNNING",
        }
    )
    return _simulation_response(simulation)


@router.post("/vehicles/{vehicle_id}/stop")
async def stop_simulation(
    vehicle_id: int,
    current_user: User = Depends(require_roles(*SIMULATOR_ROLES)),
):
    async with simulation_lock:
        simulation = simulations.get(vehicle_id)
        if simulation is None:
            return {"vehicle_id": vehicle_id, "status": "STOPPED", "last_location": None}
        simulation.status = "STOPPED"
        task = simulation.task
        if task and task is not asyncio.current_task() and not task.done():
            task.cancel()
    if task and task is not asyncio.current_task() and not task.done():
        try:
            await task
        except asyncio.CancelledError:
            pass
    await updates.publish(
        {
            "type": "gps_simulation.status",
            "vehicle_id": vehicle_id,
            "trip_id": simulation.trip_id if simulation else None,
            "status": "STOPPED",
        }
    )
    return _simulation_response(simulation)


@router.get("/status")
async def simulation_status(
    current_user: User = Depends(require_roles(*MONITOR_ROLES)),
):
    return [_simulation_response(simulation) for simulation in simulations.values()]
