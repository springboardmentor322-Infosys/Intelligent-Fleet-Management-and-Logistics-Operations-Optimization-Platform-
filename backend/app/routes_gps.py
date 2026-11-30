"""GPS tracker integration layer.

A hardware tracker normally speaks its maker's own protocol over a SIM card's mobile data to a tracking server or the
maker's cloud, not straight to our API. FleetFlow therefore accepts positions from that layer in two ways:
  POST /gps/ingest   a gateway (or a tracker that can send HTTP) posts JSON with a per-device key
  POST /gps/traccar  a Traccar server forwards positions as JSON, protected by one shared integration key
Both end in the same code, which stores the fix, updates the trip and shipments, and pushes it over the WebSocket.
"""
import asyncio
import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Body, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from . import models as m, schemas as s
from .db import SessionLocal, get_db
from .gpsparse import traccar_to_fix
from .security import require_roles
from .tracking import hub, process_device_position

WRITE = require_roles("administrator", "fleet_manager")
gps = APIRouter(prefix="/gps", tags=["gps tracking"])
TRACCAR_KEY = os.getenv("TRACCAR_WEBHOOK_KEY")  # shared secret for the Traccar forwarder; the endpoint is off until it is set
ONLINE_WITHIN_S = 300


def sha(key):
    return hashlib.sha256(key.encode()).hexdigest()


def new_key():
    key = secrets.token_urlsafe(32)
    return key, sha(key)


def aware(dt):
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def dev_out(d, db):
    v = db.get(m.Vehicle, d.vehicle_id)
    age = int((datetime.now(timezone.utc) - d.last_seen_at).total_seconds()) if d.last_seen_at else None
    return {"id": d.id, "vehicle_id": d.vehicle_id, "vehicle_reg": v.registration_number if v else None, "device_uid": d.device_uid, "name": d.name,
            "is_test": d.is_test, "active": d.active, "created_at": d.created_at, "last_seen_at": d.last_seen_at, "seconds_since_seen": age,
            "state": "never connected" if age is None else "online" if age <= ONLINE_WITHIN_S else "offline"}


# ---------- device management (admin and fleet manager) ----------
@gps.get("/devices")
def list_devices(db: Session = Depends(get_db), _=Depends(WRITE)):
    return [dev_out(d, db) for d in db.scalars(select(m.GpsDevice).order_by(m.GpsDevice.id))]


@gps.post("/devices", status_code=201)
def register_device(body: s.DeviceIn, db: Session = Depends(get_db), _=Depends(WRITE)):
    v = db.get(m.Vehicle, body.vehicle_id)
    if not v:
        raise HTTPException(404, "Vehicle not found")
    if db.scalar(select(m.GpsDevice.id).where(m.GpsDevice.vehicle_id == v.id)):
        raise HTTPException(409, "This vehicle already has a tracker. Remove it or rotate its key instead.")
    if db.scalar(select(m.GpsDevice.id).where(m.GpsDevice.device_uid == body.device_uid)):
        raise HTTPException(409, "That device ID is already registered")
    key, digest = new_key()
    d = m.GpsDevice(vehicle_id=v.id, device_uid=body.device_uid, name=body.name or v.registration_number, key_hash=digest, is_test=body.is_test)
    db.add(d)
    db.commit(); db.refresh(d)
    return {**dev_out(d, db), "api_key": key}  # shown once; only its hash is stored


@gps.post("/devices/{did}/rotate-key")
def rotate_key(did: int, db: Session = Depends(get_db), _=Depends(WRITE)):
    d = db.get(m.GpsDevice, did)
    if not d:
        raise HTTPException(404, "Device not found")
    key, d.key_hash = new_key()
    db.commit(); db.refresh(d)
    return {**dev_out(d, db), "api_key": key}


@gps.patch("/devices/{did}")
def set_active(did: int, body: s.DeviceUpdate, db: Session = Depends(get_db), _=Depends(WRITE)):
    d = db.get(m.GpsDevice, did)
    if not d:
        raise HTTPException(404, "Device not found")
    d.active = body.active
    db.commit(); db.refresh(d)
    return dev_out(d, db)


@gps.delete("/devices/{did}", status_code=204)
def remove_device(did: int, db: Session = Depends(get_db), _=Depends(WRITE)):
    d = db.get(m.GpsDevice, did)
    if not d:
        raise HTTPException(404, "Device not found")
    if db.scalar(select(m.Trip.id).where(m.Trip.vehicle_id == d.vehicle_id, m.Trip.tracking_mode == "device", m.Trip.status.in_(("Scheduled", "In Progress")))):
        raise HTTPException(409, "This vehicle has a scheduled or running trip that uses the tracker")
    db.delete(d)
    db.commit()


# ---------- receiving positions ----------
def store_fix(lookup, lat, lng, speed, recorded_at):
    """Runs in a worker thread. `lookup(db)` finds and authorises the device."""
    now = datetime.now(timezone.utc)
    if lat == 0 and lng == 0:
        raise HTTPException(422, "Ignored: 0,0 usually means the tracker has no GPS fix yet")
    when = recorded_at or now
    if when > now + timedelta(minutes=5):
        raise HTTPException(422, "The timestamp is in the future")
    if now - when > timedelta(hours=24):
        raise HTTPException(422, "The timestamp is more than 24 hours old")
    with SessionLocal() as db:
        dev = lookup(db)
        msg = process_device_position(db, dev, lat, lng, speed, when, now)
        db.commit()
        return msg


@gps.post("/ingest", status_code=202)
async def ingest(body: s.DevicePositionIn, x_device_key: str | None = Header(default=None)):
    def lookup(db):
        if not x_device_key:
            raise HTTPException(401, "Missing X-Device-Key header")
        dev = db.scalar(select(m.GpsDevice).where(m.GpsDevice.key_hash == sha(x_device_key)))
        if not dev or not dev.active:
            raise HTTPException(401, "Invalid or inactive device key")
        if body.device_id and body.device_id != dev.device_uid:
            raise HTTPException(400, "device_id does not match this key")
        return dev
    msg = await asyncio.to_thread(store_fix, lookup, body.lat, body.lng, body.speed_kmh, aware(body.timestamp))
    if msg:
        await hub.broadcast(msg)
    return {"accepted": True, "live": msg is not None}


@gps.post("/traccar", status_code=202)
async def traccar(payload: dict = Body(...), x_integration_key: str | None = Header(default=None)):
    if not TRACCAR_KEY:
        raise HTTPException(503, "The Traccar integration is not configured (set TRACCAR_WEBHOOK_KEY on the server)")
    if not x_integration_key or not hmac.compare_digest(x_integration_key.encode(), TRACCAR_KEY.encode()):
        raise HTTPException(401, "Invalid integration key")
    try:
        uid, lat, lng, speed, when, valid = traccar_to_fix(payload)
    except (KeyError, TypeError, ValueError) as e:
        raise HTTPException(422, f"Unusable Traccar payload: {e}")
    if not valid:
        return {"accepted": False, "ignored": "the tracker reported an invalid GPS fix"}

    def lookup(db):
        dev = db.scalar(select(m.GpsDevice).where(m.GpsDevice.device_uid == uid, m.GpsDevice.active.is_(True)))
        if not dev:
            raise HTTPException(404, "Unknown or inactive device. Register it under GPS devices first.")
        return dev
    msg = await asyncio.to_thread(store_fix, lookup, lat, lng, speed, when)
    if msg:
        await hub.broadcast(msg)
    return {"accepted": True, "live": msg is not None}
