"""Driver assignment: give a scheduled trip a different driver and vehicle, with availability checks and a history."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from . import models as m, schemas_m3 as s3
from .db import get_db
from .maintenance_logic import today_ist
from .security import require_roles
from .tracking import all_ships, notify

MANAGE = require_roles("administrator", "fleet_manager")
router = APIRouter(prefix="/assignments", tags=["driver assignment"])
OPEN = ("Scheduled", "In Progress")


def driver_state(d, user, running, scheduled):
    if user is not None and not user.is_active:
        return "Deactivated"
    if d.id in running:
        return "On Trip"
    if d.off_duty:
        return "Off Duty"
    return "Assigned" if d.id in scheduled else "Available"


def vehicle_state(v, running, scheduled):
    if v.status == "Maintenance":
        return "Maintenance"
    return "On Trip" if v.id in running else "Assigned" if v.id in scheduled else "Available"


@router.get("/overview")
def overview(db: Session = Depends(get_db), _=Depends(MANAGE)):
    users = {u.id: u for u in db.scalars(select(m.User).where(m.User.role == "driver"))}
    trips = db.scalars(select(m.Trip).where(m.Trip.status.in_(OPEN)).order_by(m.Trip.scheduled_start.desc())).all()
    run_d = {t.driver_id for t in trips if t.status == "In Progress"}
    sch_d = {t.driver_id for t in trips if t.status == "Scheduled"}
    run_v = {t.vehicle_id for t in trips if t.status == "In Progress"}
    sch_v = {t.vehicle_id for t in trips if t.status == "Scheduled"}
    drivers = [{"id": d.id, "code": f"DRV-{d.id:03d}", "name": d.full_name, "license": d.license_number, "phone": d.phone, "status": driver_state(d, users.get(d.user_id), run_d, sch_d)}
               for d in db.scalars(select(m.Driver).order_by(m.Driver.id))]
    tracked = set(db.scalars(select(m.GpsDevice.vehicle_id).where(m.GpsDevice.active.is_(True))))
    vehicles = [{"id": v.id, "registration_number": v.registration_number, "type": v.vehicle_type, "capacity_kg": v.capacity_kg, "status": vehicle_state(v, run_v, sch_v), "has_tracker": v.id in tracked}
                for v in db.scalars(select(m.Vehicle).order_by(m.Vehicle.id))]
    unassigned = [{"id": x.id, "code": x.tracking_code, "origin": x.origin, "destination": x.destination, "weight_kg": x.weight_kg, "cargo": x.cargo}
                  for x in db.scalars(select(m.Shipment).where(m.Shipment.status == "Created").order_by(m.Shipment.id.desc()))]
    since = {a.trip_id: a.assigned_on for a in db.scalars(select(m.TripAssignment).where(m.TripAssignment.active.is_(True)))}
    code = lambda t: f"TRP-{t.id:03d}"
    current = [{"trip_id": t.id, "trip_code": code(t), "route": f"{t.shipment.origin} to {t.shipment.destination}", "driver": t.driver.full_name, "driver_code": f"DRV-{t.driver_id:03d}",
                "vehicle": t.vehicle.registration_number, "assigned_on": since.get(t.id), "status": "On Trip" if t.status == "In Progress" else "Scheduled"} for t in trips]
    scheduled = [{"id": t.id, "code": code(t), "route": f"{t.shipment.origin} to {t.shipment.destination}", "driver_id": t.driver_id, "vehicle_id": t.vehicle_id,
                  "weight_kg": sum(x.weight_kg for x in all_ships(t)), "scheduled_start": t.scheduled_start} for t in trips if t.status == "Scheduled"]
    hist = db.scalars(select(m.TripAssignment).order_by(m.TripAssignment.id.desc()).limit(40)).all()
    history = [{"id": a.id, "driver": a.driver.full_name, "driver_code": f"DRV-{a.driver_id:03d}", "vehicle": a.vehicle.registration_number, "trip_code": code(a.trip),
                "route": f"{a.trip.shipment.origin} to {a.trip.shipment.destination}", "assigned_on": a.assigned_on,
                "status": "Replaced" if not a.active else {"Completed": "Completed", "Cancelled": "Cancelled", "In Progress": "On Trip"}.get(a.trip.status, "Scheduled")} for a in hist]
    return {"counts": {"total_drivers": len(drivers), "available_drivers": sum(1 for d in drivers if d["status"] == "Available"),
                       "available_vehicles": sum(1 for v in vehicles if v["status"] == "Available"), "active_assignments": len(trips)},
            "drivers": drivers, "vehicles": vehicles, "unassigned_shipments": unassigned, "current": current, "scheduled_trips": scheduled, "history": history}


@router.post("")
def assign(body: s3.AssignIn, db: Session = Depends(get_db), user=Depends(MANAGE)):
    t = db.execute(select(m.Trip).where(m.Trip.id == body.trip_id).with_for_update()).scalar_one_or_none()
    d, v = db.get(m.Driver, body.driver_id), db.get(m.Vehicle, body.vehicle_id)
    if not t or not d or not v:
        raise HTTPException(404, "Trip, driver or vehicle not found")
    if t.status != "Scheduled":
        raise HTTPException(409, f"Only a scheduled trip can be reassigned. This trip is {t.status.lower()}.")
    if d.id == t.driver_id and v.id == t.vehicle_id:
        raise HTTPException(409, "This driver and vehicle are already assigned to the trip")
    du = db.get(m.User, d.user_id) if d.user_id else None
    if d.off_duty or (du is not None and not du.is_active):
        raise HTTPException(409, f"{d.full_name} is off duty or deactivated and cannot be assigned")
    if v.status == "Maintenance":
        raise HTTPException(409, f"{v.registration_number} is under maintenance and cannot be assigned")
    busy = lambda col, val: db.scalar(select(m.Trip.id).where(col == val, m.Trip.id != t.id, m.Trip.status.in_(OPEN)))
    if busy(m.Trip.driver_id, d.id):
        raise HTTPException(409, f"{d.full_name} is already assigned to another active trip")
    if busy(m.Trip.vehicle_id, v.id):
        raise HTTPException(409, f"{v.registration_number} is already assigned to another active trip")
    weight = sum(x.weight_kg for x in all_ships(t))
    if weight > v.capacity_kg:
        raise HTTPException(400, f"The trip carries {weight} kg but {v.registration_number} takes {v.capacity_kg} kg")
    if t.tracking_mode == "device" and not db.scalar(select(m.GpsDevice.id).where(m.GpsDevice.vehicle_id == v.id, m.GpsDevice.active.is_(True))):
        raise HTTPException(409, f"This trip is tracked by a vehicle GPS tracker and {v.registration_number} has none")
    old_driver = t.driver
    for a in db.scalars(select(m.TripAssignment).where(m.TripAssignment.trip_id == t.id, m.TripAssignment.active.is_(True))):
        a.active = False
    t.driver_id, t.vehicle_id = d.id, v.id
    for sh in all_ships(t):
        sh.vehicle_id = v.id
    db.add(m.TripAssignment(trip_id=t.id, driver_id=d.id, vehicle_id=v.id, assigned_on=body.assigned_on or today_ist(), assigned_by=user.id))
    route = f"{t.shipment.origin} to {t.shipment.destination}"
    notify(db, d.user_id, "New trip assigned", f"TRP-{t.id:03d}: {route} in {v.registration_number}.", "/my-trips")
    if old_driver.id != d.id:
        notify(db, old_driver.user_id, "Trip reassigned", f"TRP-{t.id:03d} ({route}) was given to another driver.", "/my-trips")
    db.commit()
    return {"trip_id": t.id, "driver": d.full_name, "vehicle": v.registration_number}
