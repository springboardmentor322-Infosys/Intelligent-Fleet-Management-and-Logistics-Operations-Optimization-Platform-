import asyncio, logging, os, random
from datetime import datetime, timedelta, timezone
import jwt, redis
from fastapi import HTTPException
from sqlalchemy import select
from . import models as m
from .db import SessionLocal
from .locations import LOCATIONS
from .routing import haversine, position_at, progress_along
from .security import ALGO, SECRET, r

log = logging.getLogger("fleetflow.tracking")
SIM_SPEED = float(os.getenv("SIM_SPEED", "300"))  # 300 = one real second counts as five simulated minutes; use 1 for real time
DELAY_THRESHOLD = float(os.getenv("DELAY_THRESHOLD", "0.10"))  # Delayed when the ETA slips past this share of the planned trip time
PING_EVERY = 6.0  # a simulated GPS point is saved at most this often (seconds) per trip
TICK = 2.0

# Allowed shipment status changes. Everything that changes a status goes through transition().
ALLOWED = {
    "Created": {"Assigned", "Cancelled"},
    "Assigned": {"In Transit", "Created", "Cancelled"},
    "In Transit": {"Delayed", "Delivered", "Cancelled", "Created"},
    "Delayed": {"In Transit", "Delivered", "Cancelled", "Created"},
    "Delivered": set(),
    "Cancelled": set(),
}
_slow, _known, _last_ping = {}, {}, {}
_notified_delayed = set()  # shipments staff were already told are delayed (avoids repeat alerts)
_arrived = set()  # trips already reported as arrived near the destination
ARRIVAL_KM = 5.0
STAFF = ("administrator", "fleet_manager", "dispatcher")


class Hub:
    def __init__(self):
        self.clients = {}  # websocket -> {"id", "role"}

    async def connect(self, ws, who):
        await ws.accept(); self.clients[ws] = who

    def drop(self, ws):
        self.clients.pop(ws, None)

    async def broadcast(self, msg):
        for ws, who in list(self.clients.items()):
            if who["role"] == "driver" and msg.get("driver_user_id") != who["id"]:
                continue  # drivers only see their own trips
            try:
                await ws.send_json(msg)
            except Exception:
                self.drop(ws)


hub = Hub()


def user_from_token(token):
    """Same checks as the HTTP API: valid JWT, not revoked, account approved. Returns {"id", "role"} or None."""
    try:
        p = jwt.decode(token, SECRET, algorithms=[ALGO])
        if r.exists("bl:" + p["jti"]):
            return None
    except (jwt.PyJWTError, redis.RedisError, KeyError):
        return None
    with SessionLocal() as db:
        u = db.get(m.User, int(p["sub"]))
        return {"id": u.id, "role": u.role} if u and u.approval_status == "approved" and u.is_active else None


def add_event(db, shipment, status, note):
    db.add(m.ShipmentEvent(shipment_id=shipment.id, status=status, note=note[:200]))


def notify(db, user_id, title, body, link=None, category=None):
    """In-app notification for one user. Skipped when there is no login to notify, or when that person has switched this kind off."""
    if not user_id:
        return
    if category:
        u = db.get(m.User, user_id)
        if u is not None and not ((getattr(u, "prefs", None) or {}).get("notify") or {}).get(category, True):
            return
    db.add(m.Notification(user_id=user_id, title=title[:120], body=body[:300], link=link))


def notify_staff(db, title, body, link=None, category=None, roles=STAFF):
    for uid in db.scalars(select(m.User.id).where(m.User.role.in_(roles), m.User.approval_status == "approved")):
        notify(db, uid, title, body, link, category)


def transition(db, sh, new, note, strict=False):
    """Move a shipment to a new status if the workflow allows it, and record it in the history."""
    if new == sh.status:
        return False
    if new not in ALLOWED[sh.status]:
        if strict:
            raise ValueError(f"A {sh.status} shipment cannot move to {new}")
        log.warning("Ignored invalid status change %s -> %s for %s", sh.status, new, sh.tracking_code)
        return False
    sh.status = new
    add_event(db, sh, new, note)
    if new == "Delivered" or (new == "Delayed" and sh.id not in _notified_delayed):
        if new == "Delayed":
            _notified_delayed.add(sh.id)
        notify_staff(db, f"{sh.tracking_code} {'is delayed' if new == 'Delayed' else 'was delivered'}", f"{sh.origin} to {sh.destination}. {note}", f"/shipments/{sh.id}", category="shipment")
    return True


def all_ships(t):
    return t.shipments or [t.shipment]


def active_ships(t):
    return [x for x in all_ships(t) if x.status not in ("Delivered", "Cancelled")]


def scale_of(t):
    """Simulated trips, and trips on a simulated test tracker, run on the demo clock; everything else runs in real time."""
    if t.tracking_mode == "simulated":
        return SIM_SPEED
    if t.tracking_mode == "device":
        dev = getattr(t.vehicle, "gps_device", None)
        if dev is not None and dev.is_test:
            return SIM_SPEED
    return 1.0


def save_ping(db, t, now, recorded_at=None):
    db.add(m.LocationPing(vehicle_id=t.vehicle_id, trip_id=t.id, lat=t.current_lat, lng=t.current_lng, speed_kmh=t.speed_kmh or 0.0,
                          source=t.tracking_mode, recorded_at=recorded_at or now))
    _last_ping[t.id] = now.timestamp()


def start_trip(db, t, now):
    t.status, t.started_at, t.progress, t.speed_kmh, t.last_tick_at = "In Progress", now, 0.0, 0.0, now
    t.current_lat, t.current_lng = t.route["points"][0]
    t.planned_eta = t.original_eta = t.eta = t.eta_logged = now + timedelta(seconds=t.duration_min * 60 / scale_of(t))
    for sh in active_ships(t):
        sh.eta = t.eta
        transition(db, sh, "In Transit", f"Departed {sh.origin} with {t.vehicle.registration_number}")
    t.vehicle.status = "Active"
    save_ping(db, t, now)


def finish_trip(db, t, now, note):
    t.status, t.completed_at, t.progress, t.speed_kmh, t.eta = "Completed", now, 1.0, 0.0, now
    plan = t.original_eta or t.planned_eta
    delta = (now - plan).total_seconds() * scale_of(t) / 60 if plan else 0.0
    verdict = "on time" if abs(delta) < 1 else f"{abs(round(delta))} min {'late' if delta > 0 else 'early'}"
    for sh in active_ships(t):
        sh.delivered_at, sh.eta = now, now
        transition(db, sh, "Delivered", f"{note} ({verdict} against the original ETA)")
    t.vehicle.status = "Idle"
    _slow.pop(t.id, None)
    save_ping(db, t, now)


def _refresh_eta(db, t, now):
    """ETA from the speed achieved so far. Flips shipments between Delayed and In Transit and logs big ETA moves."""
    scale = scale_of(t)
    avg = t.distance_km / (t.duration_min / 60)  # planned km/h, traffic included
    elapsed_h = max((now - t.started_at).total_seconds() * scale / 3600, 1e-6)
    achieved = max(t.distance_km * t.progress / elapsed_h, 15) if t.progress > 0.02 else avg
    t.eta = now + timedelta(seconds=t.distance_km * (1 - t.progress) / achieved * 3600 / scale)
    planned_s = (t.planned_eta - t.started_at).total_seconds()
    late = (t.eta - t.planned_eta).total_seconds() > DELAY_THRESHOLD * planned_s
    moved = abs((t.eta - (t.eta_logged or t.planned_eta)).total_seconds()) > max(300 / scale, 0.05 * planned_s)
    d = (t.eta - (t.original_eta or t.planned_eta)).total_seconds() * scale / 60
    for sh in active_ships(t):
        sh.eta = t.eta
        if late and sh.status == "In Transit":
            transition(db, sh, "Delayed", "Running behind schedule")
        elif not late and sh.status == "Delayed":
            transition(db, sh, "In Transit", "Back on schedule")
        if moved:
            add_event(db, sh, sh.status, f"ETA updated: now about {abs(round(d))} min {'later' if d > 0 else 'earlier'} than the original estimate")
    if moved:
        t.eta_logged = t.eta


def _msg(t, source=None):
    ships = all_ships(t)
    return {"type": "update", "trip_id": t.id, "shipment_id": t.shipment_id, "tracking_code": ", ".join(x.tracking_code for x in ships),
            "vehicle_id": t.vehicle_id, "lat": round(t.current_lat, 5), "lng": round(t.current_lng, 5), "speed": round(t.speed_kmh),
            "progress": round(t.progress, 3), "eta": t.eta.isoformat(), "status": (active_ships(t) or ships)[0].status,
            "trip_status": t.status, "tracking_mode": t.tracking_mode, "source": source or t.tracking_mode, "driver_user_id": t.driver.user_id,
            "updated_at": (t.last_tick_at or datetime.now(timezone.utc)).isoformat()}


def _step(db, t, now):
    gap = (now - (t.last_tick_at or now)).total_seconds()
    dt = min(gap, 10.0)
    if gap > 3 * TICK + 5:
        # The server was stopped or the computer slept. The trip was not moving during that time,
        # so move its clock forward by the same amount instead of treating the pause as lost time.
        pause = timedelta(seconds=gap - TICK)
        t.started_at += pause
        t.planned_eta += pause
        if t.original_eta:
            t.original_eta += pause
        dt = TICK
    t.last_tick_at = now
    avg = t.distance_km / (t.duration_min / 60)
    slow = _slow.get(t.id)
    if slow and slow[0] < now.timestamp():
        _slow.pop(t.id); slow = None
    if not slow and random.random() < 0.012:  # simulated traffic jam
        slow = _slow[t.id] = (now.timestamp() + random.uniform(30, 70), random.uniform(0.25, 0.5))
    speed = avg * random.uniform(0.9, 1.1) * (slow[1] if slow else 1)
    t.progress = min(1.0, t.progress + speed * dt * SIM_SPEED / 3600 / t.distance_km)
    t.current_lat, t.current_lng = position_at(t.route["points"], t.route["segs"], t.progress)
    t.speed_kmh = speed
    if t.progress >= 1.0:
        finish_trip(db, t, now, f"Delivered at {t.shipment.destination}")
    else:
        if now.timestamp() - _last_ping.get(t.id, 0.0) >= PING_EVERY:
            save_ping(db, t, now)
        _refresh_eta(db, t, now)
    return _msg(t)


def apply_position(user_id, trip_id, lat, lng, speed, recorded_at=None):
    """A driver's phone reports its position. Returns the message to broadcast."""
    now = datetime.now(timezone.utc)
    if recorded_at is not None and not (-60 <= (now - recorded_at).total_seconds() <= 300):
        raise HTTPException(422, "The location timestamp is too old or in the future")
    with SessionLocal() as db:
        t = db.execute(select(m.Trip).where(m.Trip.id == trip_id).with_for_update()).scalar_one_or_none()
        if not t or not t.driver or t.driver.user_id != user_id:
            raise HTTPException(404, "Trip not found")
        if t.status != "In Progress" or t.tracking_mode != "gps":
            raise HTTPException(409, "This trip is not accepting phone GPS")
        prog, _ = progress_along(t.route["points"], t.route["segs"], lat, lng)
        new = min(prog, 0.999)  # only the driver confirms delivery
        if not (0 <= t.progress - new < 0.02):  # ignore tiny GPS jitter backwards, accept real moves
            t.progress = new
        t.current_lat, t.current_lng, t.speed_kmh, t.last_tick_at = lat, lng, speed, now
        save_ping(db, t, now, recorded_at)
        _refresh_eta(db, t, now)
        _check_arrival(db, t, lat, lng)
        db.commit()
        return _msg(t)


def _check_arrival(db, t, lat, lng):
    """Tell staff and the driver, once, when the vehicle is near the destination so delivery can be confirmed."""
    if t.id in _arrived:
        return
    dest = LOCATIONS.get(t.shipment.destination)
    if dest and haversine((lat, lng), dest[:2]) <= ARRIVAL_KM:
        _arrived.add(t.id)
        text = f"{t.vehicle.registration_number} has reached {t.shipment.destination}. Confirm delivery to complete the trip."
        notify_staff(db, "Vehicle arrived", text, f"/trips/{t.id}", category="arrival")
        notify(db, t.driver.user_id, "You have arrived", text, "/my-trips")


def process_device_position(db, dev, lat, lng, speed, recorded_at, now):
    """Store one fix from a vehicle's GPS tracker.
    Returns the message to broadcast, or None when the fix is only kept as history (late or duplicate)."""
    source = "devtest" if dev.is_test else "device"
    dev.last_seen_at = now
    ping = dict(vehicle_id=dev.vehicle_id, lat=lat, lng=lng, speed_kmh=speed, source=source, recorded_at=recorded_at)
    if dev.last_fix_at and recorded_at <= dev.last_fix_at:  # buffered or repeated data: keep it, but do not move the marker backwards
        db.add(m.LocationPing(trip_id=None, **ping))
        return None
    dev.last_fix_at = recorded_at
    t = db.scalars(select(m.Trip).where(m.Trip.vehicle_id == dev.vehicle_id, m.Trip.status == "In Progress",
                                        m.Trip.tracking_mode == "device").with_for_update()).first()
    if t is None:  # vehicle is not on a tracked trip: just remember where it is
        db.add(m.LocationPing(trip_id=None, **ping))
        v = db.get(m.Vehicle, dev.vehicle_id)
        return {"type": "vehicle", "vehicle_id": v.id, "vehicle_reg": v.registration_number, "lat": round(lat, 5), "lng": round(lng, 5),
                "speed": round(speed), "source": source, "updated_at": recorded_at.isoformat()}
    prog, _ = progress_along(t.route["points"], t.route["segs"], lat, lng)
    new = min(prog, 0.999)  # only a person confirms delivery
    if not (0 <= t.progress - new < 0.02):
        t.progress = new
    t.current_lat, t.current_lng, t.speed_kmh, t.last_tick_at = lat, lng, speed, now
    db.add(m.LocationPing(trip_id=t.id, **ping))
    _refresh_eta(db, t, now)
    _check_arrival(db, t, lat, lng)
    return _msg(t, source)


def _simulate_test_devices(db, now):
    """A test tracker has no hardware behind it, so the server plays the tracker. It reports a parked position when the
    vehicle is idle and drives the route during a device trip, through the same code that real tracker data goes through."""
    out = []
    for dev in db.scalars(select(m.GpsDevice).where(m.GpsDevice.is_test.is_(True), m.GpsDevice.active.is_(True))).all():
        t = db.scalars(select(m.Trip).where(m.Trip.vehicle_id == dev.vehicle_id, m.Trip.status == "In Progress",
                                            m.Trip.tracking_mode == "device").with_for_update(skip_locked=True)).first()
        if t is None:
            if dev.last_seen_at is None or (now - dev.last_seen_at).total_seconds() >= 30:  # a heartbeat, so the device shows as online
                last = db.scalars(select(m.LocationPing).where(m.LocationPing.vehicle_id == dev.vehicle_id).order_by(m.LocationPing.id.desc()).limit(1)).first()
                lat, lng = (last.lat, last.lng) if last else (17.385 + 0.01 * (dev.id % 5), 78.487 + 0.01 * (dev.id % 5))
                msg = process_device_position(db, dev, lat, lng, 0.0, now, now)
                if msg:
                    out.append(msg)
            continue
        gap = (now - (t.last_tick_at or now)).total_seconds()
        dt = min(gap, 10.0) if gap <= 3 * TICK + 5 else TICK
        speed = t.distance_km / (t.duration_min / 60) * random.uniform(0.9, 1.1)
        prog = min(0.999, t.progress + speed * dt * SIM_SPEED / 3600 / t.distance_km)
        lat, lng = position_at(t.route["points"], t.route["segs"], prog)
        msg = process_device_position(db, dev, lat, lng, 0.0 if prog >= 0.999 else speed, now, now)
        if msg:
            out.append(msg)
    return out


def tick():
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        # Row locks: if a dispatcher clicks "Start now" or "Cancel" at the same moment, only one of us acts.
        due = select(m.Trip).where(m.Trip.status == "Scheduled", m.Trip.tracking_mode == "simulated",
                                   m.Trip.scheduled_start <= now).with_for_update(skip_locked=True)
        for t in db.scalars(due).all():
            if t.vehicle.status != "Maintenance":
                start_trip(db, t, now)
        due_dev = select(m.Trip).where(m.Trip.status == "Scheduled", m.Trip.tracking_mode == "device",
                                       m.Trip.scheduled_start <= now).with_for_update(skip_locked=True)
        for t in db.scalars(due_dev).all():  # a simulated test tracker has no driver to press start, so it starts on time
            dev = getattr(t.vehicle, "gps_device", None)
            if dev is not None and dev.is_test and dev.active and t.vehicle.status != "Maintenance":
                start_trip(db, t, now)
        db.flush()
        rows = db.execute(select(m.Trip.id, m.Driver.user_id).join(m.Driver, m.Driver.id == m.Trip.driver_id)
                          .where(m.Trip.status == "In Progress")).all()
        ids = {tid: uid for tid, uid in rows}
        running = select(m.Trip).where(m.Trip.id.in_(list(ids)), m.Trip.status == "In Progress",
                                       m.Trip.tracking_mode == "simulated").with_for_update(skip_locked=True)
        out = [_step(db, t, now) for t in db.scalars(running).all()] if ids else []
        out += _simulate_test_devices(db, now)
        out += [{"type": "ended", "trip_id": i, "driver_user_id": _known[i]} for i in set(_known) - set(ids)]
        _known.clear(); _known.update(ids)
        db.commit()
    return out


async def simulator():
    while True:
        await asyncio.sleep(TICK)
        try:
            for msg in await asyncio.to_thread(tick):
                await hub.broadcast(msg)
        except Exception:
            log.exception("simulator tick failed")
