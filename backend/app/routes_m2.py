import asyncio
import logging
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy import case, func, select, update
from sqlalchemy.orm import Session
from . import models as m, schemas as s
from .db import get_db
from .locations import LOCATIONS
from .ors import refine
from .routing import IST, compare, evaluate_path, nearest_place, plan, remaining_path
from .security import get_current_user, require_roles
from .tracking import (ALLOWED, DELAY_THRESHOLD, SIM_SPEED, active_ships, add_event, all_ships, apply_position, finish_trip, hub,
                       notify, scale_of, start_trip, transition, user_from_token)

DISPATCH = require_roles("administrator", "fleet_manager", "dispatcher")
shipments = APIRouter(prefix="/shipments", tags=["shipments"])
trips = APIRouter(prefix="/trips", tags=["trips"])
meta = APIRouter(tags=["routes and tracking"])
OPEN = ("Scheduled", "In Progress")
log = logging.getLogger("fleetflow.routes")
MANUAL = {"Delayed", "In Transit", "Cancelled"}  # statuses a dispatcher may set by hand; the rest follow trip actions


def aware(dt):
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def check_cities(a, b):
    if a not in LOCATIONS or b not in LOCATIONS:
        raise HTTPException(422, "Unknown location")
    if a == b:
        raise HTTPException(422, "Origin and destination must be different")


def trip_of(db, sh):
    if sh.trip_id:
        return db.get(m.Trip, sh.trip_id)
    return db.scalar(select(m.Trip).where(m.Trip.shipment_id == sh.id).order_by(m.Trip.id.desc()).limit(1))


def manual_targets(sh):
    return [x for x in sorted(ALLOWED[sh.status]) if x in MANUAL and (x == "Cancelled" or sh.status in ("In Transit", "Delayed"))]


def sout(sh, db):
    t = trip_of(db, sh)
    return {"id": sh.id, "tracking_code": sh.tracking_code, "origin": sh.origin, "destination": sh.destination, "cargo": sh.cargo,
            "weight_kg": sh.weight_kg, "status": sh.status, "vehicle": sh.vehicle.registration_number if sh.vehicle else None,
            "driver": t.driver.full_name if t and sh.vehicle else None, "trip_id": t.id if t else None,
            "trip_status": t.status if t else None, "progress": t.progress if t else 0, "eta": sh.eta,
            "created_at": sh.created_at, "delivered_at": sh.delivered_at}


def tout(t):
    ships = all_ships(t)
    return {"id": t.id, "trip_code": f"TRP-{t.id:03d}", "shipment_id": t.shipment_id, "vehicle_id": t.vehicle_id, "driver_id": t.driver_id,
            "tracking_code": ", ".join(x.tracking_code for x in ships), "origin": t.shipment.origin, "destination": t.shipment.destination,
            "vehicle": t.vehicle.registration_number, "driver": t.driver.full_name, "route_mode": t.route_mode,
            "tracking_mode": t.tracking_mode, "cargo": ", ".join(dict.fromkeys(x.cargo for x in ships)),
            "weight_kg": sum(x.weight_kg for x in ships),
            "shipments": [{"id": x.id, "tracking_code": x.tracking_code, "cargo": x.cargo, "weight_kg": x.weight_kg, "status": x.status} for x in ships],
            "remaining_km": round(t.distance_km * (1 - t.progress), 1), "road_source": t.route.get("road_source", "model"),
            "path": t.route["path"], "distance_km": t.distance_km, "duration_min": t.duration_min, "scheduled_start": t.scheduled_start,
            "started_at": t.started_at, "completed_at": t.completed_at, "planned_eta": t.planned_eta, "original_eta": t.original_eta,
            "status": t.status, "progress": t.progress, "eta": t.eta}


# ---------- reference data and route planning ----------
@meta.get("/locations")
def locations(_=Depends(get_current_user)):
    return [{"name": n, "lat": v[0], "lng": v[1]} for n, v in LOCATIONS.items()]


@meta.post("/routes/plan")
def route_options(body: s.RoutePlanIn, _=Depends(get_current_user)):
    check_cities(body.origin, body.destination)
    return compare(body.origin, body.destination, aware(body.depart_at) or datetime.now(timezone.utc))


# ---------- shipments ----------
@shipments.get("")
def list_shipments(status: str | None = None, q: str | None = None, db: Session = Depends(get_db), _=Depends(get_current_user)):
    st = select(m.Shipment).order_by(m.Shipment.id.desc())
    if status:
        st = st.where(m.Shipment.status == status)
    if q:
        like = f"%{q}%"
        st = st.where(m.Shipment.tracking_code.ilike(like) | m.Shipment.origin.ilike(like) | m.Shipment.destination.ilike(like))
    return [sout(x, db) for x in db.scalars(st)]


@shipments.post("", status_code=201)
def create_shipment(body: s.ShipmentIn, db: Session = Depends(get_db), user=Depends(DISPATCH)):
    check_cities(body.origin, body.destination)
    sh = m.Shipment(**body.model_dump(), created_by=user.id)
    db.add(sh); db.flush()
    sh.tracking_code = f"SH-{sh.id:04d}"
    add_event(db, sh, "Created", f"Shipment created: {sh.origin} to {sh.destination}")
    db.commit(); db.refresh(sh)
    return sout(sh, db)


@shipments.get("/{sid}")
def get_shipment(sid: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    sh = db.get(m.Shipment, sid)
    if not sh:
        raise HTTPException(404, "Shipment not found")
    ev = db.scalars(select(m.ShipmentEvent).where(m.ShipmentEvent.shipment_id == sid).order_by(m.ShipmentEvent.id))
    t = trip_of(db, sh)
    trip = delivery = None
    if t:
        trip = {"id": t.id, "status": t.status, "vehicle": t.vehicle.registration_number, "driver": t.driver.full_name,
                "route_mode": t.route_mode, "tracking_mode": t.tracking_mode, "path": t.route["path"], "distance_km": t.distance_km,
                "duration_min": t.duration_min, "scheduled_start": t.scheduled_start, "started_at": t.started_at,
                "original_eta": t.original_eta, "eta": t.eta}
        planned = t.original_eta or t.planned_eta
        if sh.status == "Delivered" and sh.delivered_at and planned:
            delivery = {"delivered_at": sh.delivered_at, "original_eta": planned,
                        "delta_min": round((sh.delivered_at - planned).total_seconds() * scale_of(t) / 60)}
    return {**sout(sh, db), "events": [{"status": e.status, "note": e.note, "created_at": e.created_at} for e in ev],
            "trip": trip, "delivery": delivery, "can_edit": sh.status == "Created", "manual_statuses": manual_targets(sh),
            "delay_threshold": DELAY_THRESHOLD}


@shipments.patch("/{sid}")
def update_shipment(sid: int, body: s.ShipmentUpdate, db: Session = Depends(get_db), _=Depends(DISPATCH)):
    sh = db.execute(select(m.Shipment).where(m.Shipment.id == sid).with_for_update()).scalar_one_or_none()
    if not sh:
        raise HTTPException(404, "Shipment not found")
    if sh.status != "Created":
        raise HTTPException(409, "Only shipments that are not yet assigned to a trip can be edited")
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(sh, k, v)
    check_cities(sh.origin, sh.destination)
    add_event(db, sh, "Created", "Shipment details edited")
    db.commit()
    return sout(sh, db)


def do_cancel(db, sh):
    if "Cancelled" not in ALLOWED[sh.status]:
        raise HTTPException(409, f"A {sh.status.lower()} shipment cannot be cancelled")
    t = trip_of(db, sh)
    if t and t.status in OPEN:
        others = [x for x in all_ships(t) if x.id != sh.id and x.status not in ("Cancelled", "Delivered")]
        if others:
            sh.trip_id = None  # the trip carries on without this shipment
        else:
            if t.status == "In Progress":
                t.vehicle.status = "Idle"
            t.status = "Cancelled"
    transition(db, sh, "Cancelled", "Shipment cancelled")
    sh.eta = None
    db.commit()
    return sout(sh, db)


@shipments.post("/{sid}/cancel")
def cancel_shipment(sid: int, db: Session = Depends(get_db), _=Depends(DISPATCH)):
    sh = db.execute(select(m.Shipment).where(m.Shipment.id == sid).with_for_update()).scalar_one_or_none()
    if not sh:
        raise HTTPException(404, "Shipment not found")
    return do_cancel(db, sh)


@shipments.post("/{sid}/status")
def set_status(sid: int, body: s.StatusIn, db: Session = Depends(get_db), _=Depends(DISPATCH)):
    sh = db.execute(select(m.Shipment).where(m.Shipment.id == sid).with_for_update()).scalar_one_or_none()
    if not sh:
        raise HTTPException(404, "Shipment not found")
    if body.status == "Cancelled":
        return do_cancel(db, sh)
    if body.status not in manual_targets(sh):
        raise HTTPException(409, f"A {sh.status} shipment cannot be set to {body.status} here. Assigned, In Transit and Delivered follow trip actions.")
    try:
        transition(db, sh, body.status, body.note or f"Marked {body.status} by dispatcher", strict=True)
    except ValueError as e:
        raise HTTPException(409, str(e))
    db.commit()
    return sout(sh, db)


# ---------- trips ----------
@trips.get("")
def list_trips(status: str | None = None, db: Session = Depends(get_db), user=Depends(get_current_user)):
    st = select(m.Trip).order_by(m.Trip.scheduled_start.desc())
    if user.role == "driver":  # drivers only see their own trips
        st = st.join(m.Driver, m.Driver.id == m.Trip.driver_id).where(m.Driver.user_id == user.id)
    if status:
        st = st.where(m.Trip.status == status)
    return [tout(t) for t in db.scalars(st)]


@trips.post("", status_code=201)
def create_trip(body: s.TripIn, db: Session = Depends(get_db), user=Depends(DISPATCH)):
    ids = list(dict.fromkeys(body.shipment_ids))
    found = {x.id: x for x in db.scalars(select(m.Shipment).where(m.Shipment.id.in_(ids)).with_for_update())}  # lock: nobody else can schedule them now
    v = db.get(m.Vehicle, body.vehicle_id)
    if not v or len(found) != len(ids):
        raise HTTPException(404, "Shipment or vehicle not found")
    ships = [found[i] for i in ids]
    first = ships[0]
    if any(x.status != "Created" for x in ships):
        raise HTTPException(409, "Only shipments in Created status can be scheduled")
    if any((x.origin, x.destination) != (first.origin, first.destination) for x in ships):
        raise HTTPException(422, "Shipments on one trip must share the same origin and destination")
    driver_id = body.driver_id or v.driver_id
    if not driver_id:
        raise HTTPException(409, "Choose a driver for this trip")
    d = db.get(m.Driver, driver_id)
    if not d:
        raise HTTPException(404, "Driver not found")
    du = db.get(m.User, d.user_id) if d.user_id else None
    if d.off_duty or (du is not None and not du.is_active):
        raise HTTPException(409, f"{d.full_name} is off duty or deactivated and cannot be assigned a trip")
    if v.status == "Maintenance":
        raise HTTPException(409, "This vehicle is in maintenance")
    if body.tracking_mode == "device" and not db.scalar(select(m.GpsDevice.id).where(m.GpsDevice.vehicle_id == v.id, m.GpsDevice.active.is_(True))):
        raise HTTPException(409, "This vehicle has no active GPS tracker. Register one under GPS devices, or pick another tracking option.")
    total = sum(x.weight_kg for x in ships)
    if total > v.capacity_kg:
        raise HTTPException(400, f"The shipments weigh {total} kg but the vehicle carries {v.capacity_kg} kg")
    if db.scalar(select(m.Trip.id).where(m.Trip.vehicle_id == v.id, m.Trip.status.in_(OPEN))):
        raise HTTPException(409, "This vehicle already has a scheduled or running trip")
    if db.scalar(select(m.Trip.id).where(m.Trip.driver_id == d.id, m.Trip.status.in_(OPEN))):
        raise HTTPException(409, "This driver already has a scheduled or running trip")
    start = aware(body.scheduled_start) or datetime.now(timezone.utc)
    route = refine(plan(first.origin, first.destination, body.route_mode, start))
    t = m.Trip(shipment_id=first.id, vehicle_id=v.id, driver_id=d.id, route_mode=body.route_mode, route=route, distance_km=route["distance_km"],
               duration_min=max(route["duration_min"], 1), scheduled_start=start, created_by=user.id, tracking_mode=body.tracking_mode)
    db.add(t); db.flush()
    for x in ships:
        x.trip_id, x.vehicle_id = t.id, v.id
        transition(db, x, "Assigned", f"Assigned to {v.registration_number}, driver {d.full_name}, {body.route_mode.replace('_', ' ')} route", strict=True)
    db.add(m.RouteChange(trip_id=t.id, reason="Route chosen when the trip was scheduled", to_route=" > ".join(route["path"]), to_mode=body.route_mode,
                         distance_km=route["distance_km"], duration_min=route["duration_min"], changed_by=user.id))
    db.add(m.TripAssignment(trip_id=t.id, driver_id=d.id, vehicle_id=v.id, assigned_on=datetime.now(IST).date(), assigned_by=user.id))
    when = start.astimezone(IST).strftime("%d %b %H:%M")
    notify(db, d.user_id, "New trip assigned", f"{', '.join(x.tracking_code for x in ships)}: {first.origin} to {first.destination} in {v.registration_number}. Departure {when}.", "/my-trips")
    db.commit(); db.refresh(t)
    return tout(t)


@trips.get("/{tid}")
def trip_detail(tid: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    t = db.get(m.Trip, tid)
    if not t or (user.role == "driver" and t.driver.user_id != user.id):
        raise HTTPException(404, "Trip not found")
    changes = db.scalars(select(m.RouteChange).where(m.RouteChange.trip_id == tid).order_by(m.RouteChange.id))
    return {**tout(t), "points": t.route["points"], "fuel_l": t.route.get("fuel_l"), "traffic_delay_min": t.route.get("traffic_delay_min"),
            "current": {"lat": t.current_lat, "lng": t.current_lng, "speed": round(t.speed_kmh or 0),
                        "place": "Near {} ({} km)".format(*nearest_place(t.current_lat, t.current_lng)) if t.current_lat is not None else None},
            "route_changes": [{"changed_at": c.changed_at, "reason": c.reason, "from_route": c.from_route, "to_route": c.to_route,
                               "to_mode": c.to_mode, "distance_km": c.distance_km, "duration_min": c.duration_min} for c in changes]}


@trips.post("/{tid}/start")
def start(tid: int, db: Session = Depends(get_db), _=Depends(DISPATCH)):
    t = db.execute(select(m.Trip).where(m.Trip.id == tid).with_for_update()).scalar_one_or_none()  # lock: the simulator may start it too
    if not t:
        raise HTTPException(404, "Trip not found")
    if t.status != "Scheduled":
        raise HTTPException(409, "This trip has already started or finished")
    if t.vehicle.status == "Maintenance":
        raise HTTPException(409, "This vehicle is in maintenance")
    start_trip(db, t, datetime.now(timezone.utc))
    db.commit(); db.refresh(t)
    return tout(t)


@trips.post("/{tid}/cancel")
def cancel_trip(tid: int, db: Session = Depends(get_db), _=Depends(DISPATCH)):
    t = db.execute(select(m.Trip).where(m.Trip.id == tid).with_for_update()).scalar_one_or_none()
    if not t:
        raise HTTPException(404, "Trip not found")
    if t.status not in OPEN:
        raise HTTPException(409, "This trip is already finished or cancelled")
    if t.status == "In Progress":
        t.vehicle.status = "Idle"
    t.status = "Cancelled"
    for sh in all_ships(t):
        if sh.status not in ("Delivered", "Cancelled"):
            transition(db, sh, "Created", "Trip cancelled; shipment is waiting for a new trip")
            sh.trip_id, sh.vehicle_id, sh.eta = None, None, None
    notify(db, t.driver.user_id, "Trip cancelled", f"Trip {t.id} ({', '.join(x.tracking_code for x in all_ships(t))}) was cancelled.", "/my-trips")
    db.commit(); db.refresh(t)
    return tout(t)


@trips.post("/{tid}/complete")
def complete_trip(tid: int, db: Session = Depends(get_db), user=Depends(DISPATCH)):
    """Dispatcher fallback: confirm delivery when the driver cannot (for example a phone with no signal)."""
    t = db.execute(select(m.Trip).where(m.Trip.id == tid).with_for_update()).scalar_one_or_none()
    if not t:
        raise HTTPException(404, "Trip not found")
    if t.status != "In Progress":
        raise HTTPException(409, "Only a trip on the road can be marked delivered")
    try:
        finish_trip(db, t, datetime.now(timezone.utc), f"Delivered at {t.shipment.destination}, confirmed by {user.full_name}")
        db.commit()
    except Exception:
        db.rollback()  # nothing half-saved; the real error is logged and still reaches the response
        log.exception("Could not complete trip %s", tid)
        raise
    db.refresh(t)
    return tout(t)


# ---------- driver app: own trips, pickup, delivery, phone GPS ----------
def own_trip(db, tid, user):
    t = db.execute(select(m.Trip).where(m.Trip.id == tid).with_for_update()).scalar_one_or_none()
    if not t or not t.driver or t.driver.user_id != user.id:
        raise HTTPException(404, "Trip not found")  # same answer whether it exists or belongs to someone else
    return t


@meta.get("/me/trips")
def my_trips(db: Session = Depends(get_db), user=Depends(get_current_user)):
    d = db.scalar(select(m.Driver).where(m.Driver.user_id == user.id))
    if not d:
        return {"linked": False, "trips": []}
    order = case((m.Trip.status == "In Progress", 0), (m.Trip.status == "Scheduled", 1), else_=2)
    rows = db.scalars(select(m.Trip).where(m.Trip.driver_id == d.id).order_by(order, m.Trip.scheduled_start.desc()).limit(20))
    return {"linked": True, "driver": d.full_name, "trips": [tout(t) for t in rows]}


@trips.post("/{tid}/driver/start")
def driver_start(tid: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    t = own_trip(db, tid, user)
    if t.status != "Scheduled":
        raise HTTPException(409, "This trip has already started or finished")
    if t.vehicle.status == "Maintenance":
        raise HTTPException(409, "This vehicle is in maintenance")
    start_trip(db, t, datetime.now(timezone.utc))
    db.commit(); db.refresh(t)
    return tout(t)


@trips.post("/{tid}/driver/deliver")
def driver_deliver(tid: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    t = own_trip(db, tid, user)
    if t.status != "In Progress":
        raise HTTPException(409, "Only a trip on the road can be marked delivered")
    try:
        finish_trip(db, t, datetime.now(timezone.utc), f"Delivered at {t.shipment.destination}, confirmed by driver {t.driver.full_name}")
        db.commit()
    except Exception:
        db.rollback()  # nothing half-saved; the real error is logged and still reaches the response
        log.exception("Could not deliver trip %s", tid)
        raise
    db.refresh(t)
    return tout(t)


@trips.post("/{tid}/position")
async def post_position(tid: int, body: s.PositionIn, user=Depends(get_current_user)):
    msg = await asyncio.to_thread(apply_position, user.id, tid, body.lat, body.lng, body.speed_kmh, aware(body.recorded_at))
    await hub.broadcast(msg)
    return {"ok": True, "progress": msg["progress"]}


# ---------- traffic check and route recalculation for a trip already on the road ----------
def running_trip(db, tid):
    t = db.execute(select(m.Trip).where(m.Trip.id == tid).with_for_update()).scalar_one_or_none()
    if not t:
        raise HTTPException(404, "Trip not found")
    if t.status != "In Progress" or t.current_lat is None:
        raise HTTPException(409, "Only a trip on the road can be re-routed")
    return t


@trips.get("/{tid}/route-advice")
def route_advice(tid: int, db: Session = Depends(get_db), _=Depends(DISPATCH)):
    """Compare the rest of the current route with the alternatives under traffic right now."""
    t = running_trip(db, tid)
    now, here = datetime.now(timezone.utc), (t.current_lat, t.current_lng)
    options = compare(None, t.shipment.destination, now, start=here)
    best = min(options, key=lambda o: o["duration_min"])
    if t.route.get("road_source", "model") == "model":
        names = remaining_path(t.route, t.progress)
        cur_min, cur_km = evaluate_path(names, here, now)
    else:  # real road geometry: no per-city legs to re-evaluate, so scale the planned figures
        names, cur_min, cur_km = t.route["path"], round(t.duration_min * (1 - t.progress)), round(t.distance_km * (1 - t.progress), 1)
    saving = cur_min - best["duration_min"]
    return {"current": {"duration_min": cur_min, "distance_km": cur_km, "path": names}, "options": options, "best_mode": best["mode"],
            "saving_min": saving, "recommend": saving >= max(10, 0.10 * cur_min),
            "rule": "An alternative is recommended when it saves at least 10 minutes and 10% of the time left."}


@trips.post("/{tid}/recalculate")
def recalculate(tid: int, body: s.RecalcIn, db: Session = Depends(get_db), user=Depends(DISPATCH)):
    t = running_trip(db, tid)
    now = datetime.now(timezone.utc)
    mode, old = body.route_mode or t.route_mode, " > ".join(t.route["path"])
    route = refine(plan(None, t.shipment.destination, mode, now, start=(t.current_lat, t.current_lng)))
    t.route, t.route_mode = route, mode
    t.distance_km, t.duration_min = route["distance_km"], max(route["duration_min"], 1)
    t.progress, t.started_at, t.last_tick_at = 0.0, now, now  # progress is measured along the new route
    t.planned_eta = t.eta = t.eta_logged = now + timedelta(seconds=t.duration_min * 60 / scale_of(t))
    for sh in active_ships(t):
        sh.eta = t.eta
        if sh.status == "Delayed":
            transition(db, sh, "In Transit", "Route recalculated; back on schedule")
        add_event(db, sh, sh.status, f"Route recalculated ({mode.replace('_', ' ')}): {route['distance_km']} km to go, about {route['duration_min']} min")
    db.add(m.RouteChange(trip_id=t.id, reason=body.reason or "Re-routed by dispatcher", from_route=old, to_route=" > ".join(route["path"]), to_mode=mode,
                         distance_km=route["distance_km"], duration_min=route["duration_min"], changed_by=user.id))
    notify(db, t.driver.user_id, "Route changed", f"Trip {t.id} has a new {mode.replace('_', ' ')} route: {route['distance_km']} km to go.", "/my-trips")
    db.commit(); db.refresh(t)
    return tout(t)


# ---------- live tracking ----------
@meta.get("/tracking/live")
def live(db: Session = Depends(get_db), user=Depends(get_current_user)):
    q = select(m.Trip).where(m.Trip.status == "In Progress")
    if user.role == "driver":
        q = q.join(m.Driver, m.Driver.id == m.Trip.driver_id).where(m.Driver.user_id == user.id)
    now = datetime.now(timezone.utc)
    devices = {d.vehicle_id: d for d in db.scalars(select(m.GpsDevice))}
    out = []
    for t in db.scalars(q):
        dev = devices.get(t.vehicle_id) if t.tracking_mode == "device" else None
        seen = (dev.last_seen_at if dev and dev.last_seen_at else t.last_tick_at)
        out.append({"trip_id": t.id, "shipment_id": t.shipment_id, "vehicle_id": t.vehicle_id, "tracking_code": ", ".join(x.tracking_code for x in all_ships(t)),
                    "vehicle_reg": t.vehicle.registration_number, "driver": t.driver.full_name, "origin": t.shipment.origin, "destination": t.shipment.destination,
                    "points": t.route["points"], "lat": t.current_lat, "lng": t.current_lng, "speed": round(t.speed_kmh or 0), "progress": round(t.progress, 3),
                    "eta": t.eta, "status": (active_ships(t) or all_ships(t))[0].status, "trip_status": t.status, "tracking_mode": t.tracking_mode,
                    "source": ("devtest" if dev.is_test else "device") if dev else t.tracking_mode, "updated_at": t.last_tick_at,
                    "stale": bool(dev and seen and (now - seen).total_seconds() > 180)})  # a tracker that has gone quiet
    return {"sim_speed": SIM_SPEED, "delay_threshold": DELAY_THRESHOLD, "trips": out}


@meta.get("/tracking/latest")
def latest_positions(db: Session = Depends(get_db), user=Depends(get_current_user)):
    """Last known position of every vehicle that has ever reported one (parked vehicles included)."""
    if user.role == "driver":
        return []
    newest = select(func.max(m.LocationPing.id)).group_by(m.LocationPing.vehicle_id)
    out = []
    for p in db.scalars(select(m.LocationPing).where(m.LocationPing.id.in_(newest))):
        v = db.get(m.Vehicle, p.vehicle_id)
        out.append({"vehicle_id": p.vehicle_id, "vehicle_reg": v.registration_number, "vehicle_status": v.status, "lat": p.lat, "lng": p.lng,
                    "speed": round(p.speed_kmh or 0), "source": p.source, "recorded_at": p.recorded_at})
    return out


@meta.websocket("/ws/tracking")
async def ws_tracking(ws: WebSocket, token: str = ""):
    who = await asyncio.to_thread(user_from_token, token)
    if not who:
        await ws.close(code=4401)
        return
    await hub.connect(ws, who)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        hub.drop(ws)


# ---------- notifications ----------
@meta.get("/notifications")
def list_notifications(limit: int = 30, db: Session = Depends(get_db), user=Depends(get_current_user)):
    unread = db.scalar(select(func.count(m.Notification.id)).where(m.Notification.user_id == user.id, m.Notification.read_at.is_(None)))
    rows = db.scalars(select(m.Notification).where(m.Notification.user_id == user.id).order_by(m.Notification.id.desc()).limit(min(max(limit, 1), 200)))
    return {"unread": unread, "items": [{"id": n.id, "title": n.title, "body": n.body, "link": n.link, "created_at": n.created_at,
                                         "read": n.read_at is not None} for n in rows]}


@meta.post("/notifications/read", status_code=204)
def read_all_notifications(db: Session = Depends(get_db), user=Depends(get_current_user)):
    db.execute(update(m.Notification).where(m.Notification.user_id == user.id, m.Notification.read_at.is_(None)).values(read_at=func.now()))
    db.commit()


@meta.post("/notifications/{nid}/read", status_code=204)
def read_notification(nid: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    db.execute(update(m.Notification).where(m.Notification.user_id == user.id, m.Notification.id == nid, m.Notification.read_at.is_(None)).values(read_at=func.now()))
    db.commit()


# ---------- live dashboard ----------
@meta.get("/dashboard/live")
def dashboard_live(db: Session = Depends(get_db), user=Depends(get_current_user)):
    by = dict(db.execute(select(m.Shipment.status, func.count()).group_by(m.Shipment.status)).all())
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    delivered = db.scalar(select(func.count(m.Shipment.id)).where(m.Shipment.delivered_at >= since)) or 0
    q = select(m.Trip).where(m.Trip.status == "In Progress")
    if user.role == "driver":
        q = q.join(m.Driver, m.Driver.id == m.Trip.driver_id).where(m.Driver.user_id == user.id)
    running = db.scalars(q.order_by(m.Trip.id.desc())).all()
    events = []
    if user.role != "driver":
        rows = db.execute(select(m.ShipmentEvent, m.Shipment.tracking_code, m.Shipment.id).join(m.Shipment, m.Shipment.id == m.ShipmentEvent.shipment_id)
                          .order_by(m.ShipmentEvent.id.desc()).limit(10)).all()
        events = [{"shipment_id": sid, "tracking_code": code, "status": e.status, "note": e.note, "created_at": e.created_at} for e, code, sid in rows]
    return {"shipments": {"created": by.get("Created", 0), "assigned": by.get("Assigned", 0), "in_transit": by.get("In Transit", 0),
                          "delayed": by.get("Delayed", 0), "delivered_24h": delivered},
            "trips_on_road": len(running),
            "trips": [{"id": t.id, "trip_code": f"TRP-{t.id:03d}", "tracking_code": ", ".join(x.tracking_code for x in all_ships(t)), "origin": t.shipment.origin,
                       "destination": t.shipment.destination, "vehicle": t.vehicle.registration_number, "driver": t.driver.full_name,
                       "progress": t.progress, "eta": t.eta, "status": (active_ships(t) or all_ships(t))[0].status} for t in running[:8]],
            "events": events}


# ---------- analytics for the admin dashboard ----------
@meta.get("/dashboard/analytics")
def dashboard_analytics(db: Session = Depends(get_db), _=Depends(DISPATCH)):
    now = datetime.now(timezone.utc)
    days = [now.astimezone(IST).date() - timedelta(days=i) for i in range(6, -1, -1)]
    start = datetime.combine(days[0], datetime.min.time(), tzinfo=IST)
    per_day, before = {d: 0 for d in days}, 0
    for t in db.scalars(select(m.Shipment.delivered_at).where(m.Shipment.delivered_at >= start - timedelta(days=7))):
        day = t.astimezone(IST).date()
        if day in per_day:
            per_day[day] += 1
        elif t < start:
            before += 1
    total = sum(per_day.values())
    done = db.scalars(select(m.Trip).where(m.Trip.status == "Completed", m.Trip.completed_at >= now - timedelta(days=30))).all()
    on_time = sum(1 for t in done if (t.original_eta or t.planned_eta) and (t.completed_at - (t.original_eta or t.planned_eta)).total_seconds() * scale_of(t) / 60 <= 10)
    routes = db.execute(select(m.Shipment.origin, m.Shipment.destination, func.count()).where(m.Shipment.status != "Cancelled")
                        .group_by(m.Shipment.origin, m.Shipment.destination).order_by(func.count().desc()).limit(5)).all()
    top = db.execute(select(m.Driver.full_name, func.count(m.Trip.id)).join(m.Trip, m.Trip.driver_id == m.Driver.id).where(m.Trip.status == "Completed")
                     .group_by(m.Driver.id, m.Driver.full_name).order_by(func.count(m.Trip.id).desc()).limit(5)).all()
    return {"deliveries_7d": [{"date": d.isoformat(), "label": d.strftime("%a %d"), "count": per_day[d]} for d in days], "deliveries_total_7d": total,
            "trend_pct": round(100 * (total - before) / before) if before else None,
            "shipments_by_status": dict(db.execute(select(m.Shipment.status, func.count()).group_by(m.Shipment.status)).all()),
            "vehicles_by_status": dict(db.execute(select(m.Vehicle.status, func.count()).group_by(m.Vehicle.status)).all()),
            "on_time": {"completed": len(done), "on_time": on_time, "rate": round(100 * on_time / len(done)) if done else None},
            "distance_30d": round(sum(t.distance_km for t in done)),
            "top_routes": [{"origin": o, "destination": d, "count": c} for o, d, c in routes], "top_drivers": [{"name": n, "trips": c} for n, c in top]}
