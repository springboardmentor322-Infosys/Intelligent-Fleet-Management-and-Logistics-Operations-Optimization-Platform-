"""Driver profiles: the admin's live Drivers page and profile, and a driver's own profile."""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from . import models as m, schemas as s
from .db import get_db
from .locations import REGIONS
from .routing import nearest_place
from .security import get_current_user, require_roles
from .tracking import active_ships, all_ships, notify, scale_of

STAFF = require_roles("administrator", "fleet_manager", "dispatcher")
MANAGE = require_roles("administrator", "fleet_manager")
profiles = APIRouter(prefix="/drivers", tags=["driver profiles"])
me_driver = APIRouter(prefix="/me/driver", tags=["driver profile"])
ON_TIME_GRACE_MIN = 10  # a delivery within this many minutes of the original ETA counts as on time


def code(d):
    return f"DRV-{d.id:03d}"


def place(lat, lng):
    """('Near Hyderabad, TG', 'Telangana') for a position, or (None, None)."""
    if lat is None:
        return None, None
    name, _ = nearest_place(lat, lng)
    region, abbr = REGIONS[name]
    return f"Near {name}, {abbr}", region


def running_trip(db, d):
    return db.scalars(select(m.Trip).where(m.Trip.driver_id == d.id, m.Trip.status == "In Progress").order_by(m.Trip.id.desc())).first()


def status_of(d, user, trip):
    if user is not None and not user.is_active:
        return "Deactivated"
    if trip is None:
        return "Off Duty" if d.off_duty else "Available"
    if any(x.status == "Delayed" for x in all_ships(trip)):
        return "Delayed"
    return "At Stop" if (trip.speed_kmh or 0) < 3 else "On Route"


def trip_block(t):
    loc, _ = place(t.current_lat, t.current_lng)
    return {"id": t.id, "code": f"TRP-{t.id:03d}", "route": f"{t.shipment.origin} to {t.shipment.destination}", "started_at": t.started_at, "eta": t.eta,
            "shipment_status": (active_ships(t) or all_ships(t))[0].status, "location": loc, "speed": round(t.speed_kmh or 0),
            "next_stop": f"{t.shipment.destination} ({round(t.distance_km * (1 - t.progress))} km remaining)", "vehicle": t.vehicle.registration_number}


def performance(db, d):
    trips = db.scalars(select(m.Trip).where(m.Trip.driver_id == d.id)).all()
    done = [t for t in trips if t.status == "Completed"]
    ship_ids = {x.id for t in trips for x in all_ships(t)}
    delivered = sum(1 for t in done for x in all_ships(t) if x.status == "Delivered")
    delayed = 0
    if ship_ids:
        delayed = len(set(db.scalars(select(m.ShipmentEvent.shipment_id).where(m.ShipmentEvent.status == "Delayed", m.ShipmentEvent.shipment_id.in_(ship_ids)))))
    on_time = 0
    for t in done:
        plan = t.original_eta or t.planned_eta
        if plan and t.completed_at and (t.completed_at - plan).total_seconds() * scale_of(t) / 60 <= ON_TIME_GRACE_MIN:
            on_time += 1
    return {"total_trips": len(trips), "completed_trips": len(done), "successful_deliveries": delivered, "delayed_deliveries": delayed,
            "on_time_rate": round(100 * on_time / len(done)) if done else None, "distance_km": round(sum(t.distance_km for t in done))}


def profile(db, d, with_photo=False):
    u = db.get(m.User, d.user_id) if d.user_id else None
    t = running_trip(db, d)
    v = db.scalar(select(m.Vehicle).where(m.Vehicle.driver_id == d.id))
    loc, region = place(t.current_lat, t.current_lng) if t else (None, None)
    return {"id": d.id, "code": code(d), "full_name": d.full_name, "phone": d.phone, "email": u.email if u else None, "address": d.address,
            "emergency_contact": d.emergency_contact, "photo": d.photo if with_photo else None, "has_photo": bool(d.photo), "joined": u.created_at if u else d.created_at,
            "status": status_of(d, u, t), "off_duty": d.off_duty, "last_updated": t.last_tick_at if t else None, "location": loc, "region": region,
            "license": {"number": d.license_number, "type": d.license_type, "issue_date": d.license_issue_date, "expiry_date": d.license_expiry,
                        "verified": d.license_verified, "verified_at": d.license_verified_at, "has_document": bool(d.license_doc)},
            "vehicle": {"id": v.id, "registration_number": v.registration_number, "type": v.vehicle_type, "fuel_type": v.fuel_type,
                        "capacity_kg": v.capacity_kg, "status": v.status} if v else None,
            "trip": trip_block(t) if t else None, "performance": performance(db, d),
            "account": {"linked": u is not None, "active": bool(u and u.is_active)}}


# ---------- admin: live drivers overview ----------
@profiles.get("/overview")
def overview(db: Session = Depends(get_db), _=Depends(STAFF)):
    users = {u.id: u for u in db.scalars(select(m.User).where(m.User.role == "driver"))}
    running = {t.driver_id: t for t in db.scalars(select(m.Trip).where(m.Trip.status == "In Progress"))}
    usual = {v.driver_id: v for v in db.scalars(select(m.Vehicle)) if v.driver_id}
    counts = {k: 0 for k in ("On Route", "At Stop", "Delayed", "Available", "Off Duty", "Deactivated")}
    rows = []
    for d in db.scalars(select(m.Driver).order_by(m.Driver.id)):
        u, t = users.get(d.user_id), running.get(d.id)
        st = status_of(d, u, t)
        counts[st] += 1
        loc, region = place(t.current_lat, t.current_lng) if t else (None, None)
        v = t.vehicle if t else usual.get(d.id)
        rows.append({"id": d.id, "code": code(d), "full_name": d.full_name, "phone": d.phone, "email": u.email if u else None,
                     "vehicle": v.registration_number if v else None, "vehicle_id": v.id if v else None, "trip_id": t.id if t else None,
                     "trip_code": f"TRP-{t.id:03d}" if t else None, "location": loc, "region": region, "speed": round(t.speed_kmh or 0) if t else None,
                     "status": st, "next_stop": f"{t.shipment.destination} ({round(t.distance_km * (1 - t.progress))} km)" if t else None,
                     "eta": t.eta if t else None, "license_verified": d.license_verified, "has_login": u is not None})
    q = (select(m.ShipmentEvent, m.Shipment.tracking_code, m.Driver.full_name, m.Trip.id)
         .join(m.Shipment, m.Shipment.id == m.ShipmentEvent.shipment_id).join(m.Trip, m.Trip.id == m.Shipment.trip_id)
         .join(m.Driver, m.Driver.id == m.Trip.driver_id).order_by(m.ShipmentEvent.id.desc()).limit(8))
    activity = [{"driver": name, "trip_id": tid, "tracking_code": c, "status": e.status, "note": e.note, "created_at": e.created_at} for e, c, name, tid in db.execute(q)]
    return {"counts": {"total": len(rows), **counts}, "drivers": rows, "activity": activity}


@profiles.get("/{did}")
def get_driver(did: int, db: Session = Depends(get_db), _=Depends(STAFF)):
    d = db.get(m.Driver, did)
    if not d:
        raise HTTPException(404, "Driver not found")
    return profile(db, d, with_photo=True)


@profiles.get("/{did}/document")
def get_document(did: int, db: Session = Depends(get_db), _=Depends(STAFF)):
    d = db.get(m.Driver, did)
    if not d or not d.license_doc:
        raise HTTPException(404, "No license document has been uploaded")
    return {"data_url": d.license_doc}


@profiles.post("/{did}/verify")
def verify_documents(did: int, body: s.VerifyIn, db: Session = Depends(get_db), _=Depends(MANAGE)):
    d = db.get(m.Driver, did)
    if not d:
        raise HTTPException(404, "Driver not found")
    if body.verified and not d.license_doc:
        raise HTTPException(409, "The driver has not uploaded a license document yet")
    d.license_verified = body.verified
    d.license_verified_at = datetime.now(timezone.utc) if body.verified else None
    notify(db, d.user_id, "License verified" if body.verified else "License verification removed", "An administrator updated your license verification.", "/profile")
    db.commit()
    return profile(db, d, with_photo=True)


@profiles.post("/{did}/active")
def set_account_active(did: int, body: s.ActiveIn, db: Session = Depends(get_db), _=Depends(MANAGE)):
    d = db.get(m.Driver, did)
    if not d:
        raise HTTPException(404, "Driver not found")
    u = db.get(m.User, d.user_id) if d.user_id else None
    if not u:
        raise HTTPException(409, "This driver has no login account to activate or deactivate")
    if not body.active and running_trip(db, d):
        raise HTTPException(409, "This driver is on a trip. Wait until it finishes or cancel the trip first.")
    u.is_active = body.active
    db.commit()
    return profile(db, d, with_photo=True)


@profiles.post("/{did}/assign-vehicle")
def assign_vehicle(did: int, body: s.AssignVehicleIn, db: Session = Depends(get_db), _=Depends(MANAGE)):
    d = db.get(m.Driver, did)
    if not d:
        raise HTTPException(404, "Driver not found")
    current = db.scalar(select(m.Vehicle).where(m.Vehicle.driver_id == d.id))
    if body.vehicle_id is None:
        if current:
            current.driver_id = None
    else:
        v = db.get(m.Vehicle, body.vehicle_id)
        if not v:
            raise HTTPException(404, "Vehicle not found")
        if v.driver_id and v.driver_id != d.id:
            raise HTTPException(409, "That vehicle already has a usual driver. Remove them from it first.")
        if current and current.id != v.id:
            current.driver_id = None
            db.flush()
        v.driver_id = d.id
    db.commit()
    return profile(db, d, with_photo=True)


@profiles.post("/{did}/message", status_code=204)
def message_driver(did: int, body: s.MessageIn, db: Session = Depends(get_db), user=Depends(STAFF)):
    d = db.get(m.Driver, did)
    if not d:
        raise HTTPException(404, "Driver not found")
    if not d.user_id:
        raise HTTPException(409, "This driver has no login to receive messages")
    notify(db, d.user_id, f"Message from {user.full_name}", body.text, "/my-trips")
    db.commit()


# ---------- a driver's own profile ----------
def my_driver(db, user):
    if user.role != "driver":
        raise HTTPException(403, "Only driver accounts have a driver profile")
    return db.scalar(select(m.Driver).where(m.Driver.user_id == user.id))


@me_driver.get("")
def get_my_profile(db: Session = Depends(get_db), user=Depends(get_current_user)):
    d = my_driver(db, user)
    return {"linked": False} if not d else {"linked": True, **profile(db, d, with_photo=True)}


@me_driver.get("/document")
def get_my_document(db: Session = Depends(get_db), user=Depends(get_current_user)):
    d = my_driver(db, user)
    if not d or not d.license_doc:
        raise HTTPException(404, "No license document has been uploaded")
    return {"data_url": d.license_doc}


@me_driver.patch("")
def update_my_profile(body: s.DriverSelfIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    d = my_driver(db, user)
    if not d:
        raise HTTPException(404, "Complete your driver profile first")
    data = body.model_dump(exclude_unset=True)
    license_changed = False
    if "off_duty" in data:
        if data["off_duty"] and db.scalar(select(m.Trip.id).where(m.Trip.driver_id == d.id, m.Trip.status.in_(("Scheduled", "In Progress")))):
            raise HTTPException(409, "You have a scheduled or running trip. Ask a dispatcher to reassign it before going off duty.")
        d.off_duty = bool(data.pop("off_duty"))
    for k, v in data.items():
        if k == "full_name":
            if v:
                d.full_name, user.full_name = v, v
        elif k == "license_number":
            if v and v != d.license_number:
                if db.scalar(select(m.Driver.id).where(m.Driver.license_number == v, m.Driver.id != d.id)):
                    raise HTTPException(409, "That license number is already registered")
                d.license_number, license_changed = v, True
        elif k in ("photo",):
            d.photo = v or None
        elif k == "license_doc":
            d.license_doc, license_changed = (v or None), True
        else:
            if getattr(d, k) != v and k in ("license_type", "license_issue_date", "license_expiry"):
                license_changed = True
            setattr(d, k, v)
    if license_changed:  # changed license details need checking again
        d.license_verified, d.license_verified_at = False, None
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That license number is already registered")
    return {"linked": True, **profile(db, d, with_photo=True)}
