from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from . import models as m, schemas as s
from .db import get_db
from .security import create_token, current_payload, get_current_user, hash_password, require_roles, revoke, verify_password

WRITE = require_roles("administrator", "fleet_manager")
FLEET = require_roles("fleet_manager")  # only fleet managers add, change and remove vehicles
auth = APIRouter(prefix="/auth", tags=["auth"])
vehicles = APIRouter(prefix="/vehicles", tags=["vehicles"])
drivers = APIRouter(prefix="/drivers", tags=["drivers"])
dashboard = APIRouter(prefix="/dashboard", tags=["dashboard"])
admin = APIRouter(prefix="/admin/managers", tags=["admin"])
ADMIN = require_roles("administrator")


def uout(u):
    return {"id": u.id, "email": u.email, "full_name": u.full_name, "role": u.role, "phone": u.phone, "approval_status": u.approval_status,
            "start_page": (u.prefs or {}).get("start_page")}


# ---------- auth ----------
@auth.post("/register", status_code=201)
def register(body: s.RegisterIn, db: Session = Depends(get_db)):
    if db.scalar(select(m.User.id).where(m.User.email == body.email.lower())):
        raise HTTPException(409, "Email already registered")
    if body.role == "driver" and db.scalar(select(m.Driver.id).where(m.Driver.license_number == body.license_number)):
        raise HTTPException(409, "That license number is already registered")
    u = m.User(email=body.email.lower(), full_name=body.full_name, phone=body.phone, hashed_password=hash_password(body.password),
               role=body.role, approval_status="pending" if body.role == "fleet_manager" else "approved")
    db.add(u)
    try:
        db.flush()
        if body.role == "driver":  # the driver record is created now, so admins can see and assign this driver straight away
            db.add(m.Driver(full_name=body.full_name, license_number=body.license_number, license_expiry=body.license_expiry, user_id=u.id))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Email or license number already registered")
    db.refresh(u)
    return uout(u)


@auth.post("/login")
def login(body: s.LoginIn, db: Session = Depends(get_db)):
    u = db.scalar(select(m.User).where(m.User.email == body.email.lower()))
    if not u or not verify_password(body.password, u.hashed_password):
        raise HTTPException(401, "Incorrect email or password")
    # Only reached with the correct password, and no rejection reason is ever revealed here.
    if u.approval_status == "pending":
        raise HTTPException(403, "Your account is awaiting administrator approval.")
    if u.approval_status != "approved":
        raise HTTPException(403, "Your registration request was not approved. Please contact an administrator.")
    if not u.is_active:
        raise HTTPException(403, "This account has been deactivated. Please contact an administrator.")
    return {"access_token": create_token(u), "token_type": "bearer", "user": uout(u)}


@auth.post("/logout", status_code=204)
def logout(p=Depends(current_payload)):
    revoke(p)


@auth.get("/me")
def me(user=Depends(get_current_user)):
    return uout(user)


DEFAULT_NOTIFY = {"shipment": True, "arrival": True, "maintenance": True}


def prefs_out(u):
    p = u.prefs or {}
    return {"notify": {**DEFAULT_NOTIFY, **(p.get("notify") or {})}, "start_page": p.get("start_page")}


def profile_out(u):
    return {**uout(u), "photo": u.photo, "joined": u.created_at, "is_active": u.is_active, "prefs": prefs_out(u)}


@auth.get("/profile")
def my_profile(user=Depends(get_current_user)):
    return profile_out(user)


@auth.patch("/me")
def update_me(body: s.MeUpdate, user=Depends(get_current_user), db: Session = Depends(get_db)):
    for k, v in body.model_dump(exclude_unset=True).items():
        if k == "full_name":
            if v:
                user.full_name = v
        elif k == "photo":
            user.photo = v or None
        else:
            user.phone = v
    db.commit()
    return profile_out(user)


@auth.patch("/preferences")
def update_preferences(body: s.PrefsIn, user=Depends(get_current_user), db: Session = Depends(get_db)):
    p = dict(user.prefs or {})
    n = dict(p.get("notify") or {})
    for k, v in (body.notify or {}).items():
        if k in DEFAULT_NOTIFY:
            n[k] = bool(v)
    p["notify"] = n
    if "start_page" in body.model_fields_set:
        p["start_page"] = body.start_page
    user.prefs = p  # a new dict, so the change is saved
    db.commit()
    return prefs_out(user)


@auth.post("/change-password", status_code=204)
def change_password(body: s.PasswordIn, user=Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(body.current_password, user.hashed_password):
        raise HTTPException(400, "Current password is incorrect")
    user.hashed_password = hash_password(body.new_password)
    db.commit()


# ---------- vehicles ----------
def vout(v):
    return {"id": v.id, "registration_number": v.registration_number, "vehicle_type": v.vehicle_type, "capacity_kg": v.capacity_kg,
            "fuel_type": v.fuel_type, "status": v.status, "driver_id": v.driver_id, "driver_name": v.driver.full_name if v.driver else None}


def check_driver(db, driver_id, vehicle_id=None):
    if driver_id is None:
        return
    if not db.get(m.Driver, driver_id):
        raise HTTPException(404, "Driver not found")
    q = select(m.Vehicle.id).where(m.Vehicle.driver_id == driver_id)
    if vehicle_id:
        q = q.where(m.Vehicle.id != vehicle_id)
    if db.scalar(q):
        raise HTTPException(409, "Driver is already assigned to another vehicle")


@vehicles.get("")
def list_vehicles(status: str | None = None, vehicle_type: str | None = None, q: str | None = None,
                  db: Session = Depends(get_db), _=Depends(get_current_user)):
    st = select(m.Vehicle).outerjoin(m.Driver).order_by(m.Vehicle.id)
    if status:
        st = st.where(m.Vehicle.status == status)
    if vehicle_type:
        st = st.where(m.Vehicle.vehicle_type == vehicle_type)
    if q:
        st = st.where(m.Vehicle.registration_number.ilike(f"%{q}%") | m.Driver.full_name.ilike(f"%{q}%"))
    tracked = set(db.scalars(select(m.GpsDevice.vehicle_id).where(m.GpsDevice.active.is_(True))))
    return [{**vout(v), "has_tracker": v.id in tracked} for v in db.scalars(st)]


@vehicles.post("", status_code=201)
def create_vehicle(body: s.VehicleIn, db: Session = Depends(get_db), _=Depends(FLEET)):
    check_driver(db, body.driver_id)
    data = body.model_dump()
    data["registration_number"] = data["registration_number"].strip().upper()
    v = m.Vehicle(**data)
    db.add(v)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Registration number already exists")
    db.refresh(v)
    return vout(v)


@vehicles.get("/{vid}")
def get_vehicle(vid: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    v = db.get(m.Vehicle, vid)
    if not v:
        raise HTTPException(404, "Vehicle not found")
    return vout(v)


@vehicles.patch("/{vid}")
def update_vehicle(vid: int, body: s.VehicleUpdate, db: Session = Depends(get_db), _=Depends(FLEET)):
    v = db.get(m.Vehicle, vid)
    if not v:
        raise HTTPException(404, "Vehicle not found")
    data = body.model_dump(exclude_unset=True)
    if "driver_id" in data:
        check_driver(db, data["driver_id"], vid)
    if data.get("registration_number"):
        data["registration_number"] = data["registration_number"].strip().upper()
    for k, val in data.items():
        setattr(v, k, val)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Registration number already exists")
    db.refresh(v)
    return vout(v)


@vehicles.delete("/{vid}", status_code=204)
def delete_vehicle(vid: int, db: Session = Depends(get_db), _=Depends(FLEET)):
    v = db.get(m.Vehicle, vid)
    if not v:
        raise HTTPException(404, "Vehicle not found")
    if db.scalar(select(m.Trip.id).where(m.Trip.vehicle_id == vid).limit(1)):
        raise HTTPException(409, "This vehicle has trips on record, so it cannot be deleted. Set its status to Idle or Maintenance instead.")
    try:
        db.delete(v); db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This vehicle is still referenced by other records and cannot be deleted.")


# ---------- drivers ----------
@drivers.get("")
def list_drivers(db: Session = Depends(get_db), me=Depends(get_current_user)):
    taken = {v.driver_id: v.registration_number for v in db.scalars(select(m.Vehicle)) if v.driver_id}
    emails = {u.id: u.email for u in db.scalars(select(m.User).where(m.User.role == "driver"))}
    inactive = {u.id for u in db.scalars(select(m.User).where(m.User.role == "driver", m.User.is_active.is_(False)))}
    show = me.role in ("administrator", "fleet_manager")  # login emails are only shown to people who manage them
    return [{"id": d.id, "full_name": d.full_name, "license_number": d.license_number, "license_expiry": d.license_expiry,
             "vehicle": taken.get(d.id), "has_login": d.user_id is not None, "off_duty": d.off_duty, "active": d.user_id not in inactive, "user_id": d.user_id if show else None, "account": emails.get(d.user_id) if show else None}
            for d in db.scalars(select(m.Driver).order_by(m.Driver.id))]


def check_account(db, user_id, exclude_driver=None):
    if user_id is None:
        return
    u = db.get(m.User, user_id)
    if not u or u.role != "driver" or u.approval_status != "approved":
        raise HTTPException(422, "Choose an approved account with the Driver role")
    q = select(m.Driver.id).where(m.Driver.user_id == user_id)
    if exclude_driver:
        q = q.where(m.Driver.id != exclude_driver)
    if db.scalar(q):
        raise HTTPException(409, "That account is already linked to another driver")


def dout(d, db):
    u = db.get(m.User, d.user_id) if d.user_id else None
    return {"id": d.id, "full_name": d.full_name, "license_number": d.license_number, "license_expiry": d.license_expiry,
            "vehicle": None, "user_id": d.user_id, "account": u.email if u else None}


@drivers.post("", status_code=201)
def create_driver(body: s.DriverIn, db: Session = Depends(get_db), _=Depends(WRITE)):
    check_account(db, body.user_id)
    d = m.Driver(**body.model_dump())
    db.add(d)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "License number already exists")
    db.refresh(d)
    return dout(d, db)


@drivers.patch("/{did}")
def update_driver(did: int, body: s.DriverUpdate, db: Session = Depends(get_db), _=Depends(WRITE)):
    d = db.get(m.Driver, did)
    if not d:
        raise HTTPException(404, "Driver not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is None and k in ("full_name", "license_number"):
            continue
        setattr(d, k, v)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "License number already exists")
    db.refresh(d)
    return dout(d, db)


# ---------- dashboard ----------
@dashboard.get("/stats")
def stats(db: Session = Depends(get_db), _=Depends(get_current_user)):
    by_status = dict(db.execute(select(m.Vehicle.status, func.count()).group_by(m.Vehicle.status)).all())
    by_type = dict(db.execute(select(m.Vehicle.vehicle_type, func.count()).group_by(m.Vehicle.vehicle_type)).all())
    assigned = select(m.Vehicle.driver_id).where(m.Vehicle.driver_id.is_not(None))
    return {"total": sum(by_status.values()), "by_status": by_status, "by_type": by_type,
            "total_drivers": db.scalar(select(func.count(m.Driver.id))),
            "unassigned_drivers": db.scalar(select(func.count(m.Driver.id)).where(m.Driver.id.not_in(assigned)))}


# ---------- admin: manager approvals ----------
def mout(u, db):
    rv = db.get(m.User, u.reviewed_by) if u.reviewed_by else None
    return {"id": u.id, "full_name": u.full_name, "email": u.email, "phone": u.phone, "created_at": u.created_at,
            "approval_status": u.approval_status, "reviewed_by": rv.full_name if rv else None,
            "reviewed_at": u.reviewed_at, "rejection_reason": u.rejection_reason}


@admin.get("")
def list_managers(status: str | None = None, db: Session = Depends(get_db), _=Depends(ADMIN)):
    if status and status not in ("pending", "approved", "rejected"):
        raise HTTPException(422, "Invalid status filter")
    mgr = m.User.role == "fleet_manager"
    raw = dict(db.execute(select(m.User.approval_status, func.count()).where(mgr).group_by(m.User.approval_status)).all())
    counts = {k: raw.get(k, 0) for k in ("pending", "approved", "rejected")}
    counts["all"] = sum(counts.values())
    q = select(m.User).where(mgr).order_by(case((m.User.approval_status == "pending", 0), else_=1), m.User.created_at.desc())
    if status:
        q = q.where(m.User.approval_status == status)
    return {"counts": counts, "items": [mout(u, db) for u in db.scalars(q)]}


def decide(db: Session, uid: int, reviewer, new_status: str, reason: str | None = None):
    # Lock the row so two admins cannot process the same request at once.
    u = db.execute(select(m.User).where(m.User.id == uid, m.User.role == "fleet_manager").with_for_update()).scalar_one_or_none()
    if not u:
        raise HTTPException(404, "Manager request not found")
    if u.approval_status != "pending":
        raise HTTPException(409, "This request has already been processed")
    u.approval_status = new_status
    u.reviewed_by = reviewer.id
    u.reviewed_at = datetime.now(timezone.utc)
    u.rejection_reason = reason if new_status == "rejected" else None
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(u)
    return mout(u, db)


@admin.post("/{uid}/approve")
def approve_manager(uid: int, db: Session = Depends(get_db), me=Depends(ADMIN)):
    return decide(db, uid, me, "approved")


@admin.post("/{uid}/reject")
def reject_manager(uid: int, body: s.RejectIn, db: Session = Depends(get_db), me=Depends(ADMIN)):
    return decide(db, uid, me, "rejected", body.reason)


# ---------- link driver records to login accounts ----------
@drivers.get("/available-accounts")
def available_accounts(db: Session = Depends(get_db), _=Depends(WRITE)):
    linked = select(m.Driver.user_id).where(m.Driver.user_id.is_not(None))
    q = select(m.User).where(m.User.role == "driver", m.User.approval_status == "approved", m.User.id.not_in(linked)).order_by(m.User.email)
    return [{"id": u.id, "email": u.email, "full_name": u.full_name} for u in db.scalars(q)]


@drivers.patch("/{did}/account")
def link_account(did: int, body: s.DriverAccountIn, db: Session = Depends(get_db), _=Depends(WRITE)):
    d = db.get(m.Driver, did)
    if not d:
        raise HTTPException(404, "Driver not found")
    if body.user_id is not None:
        u = db.get(m.User, body.user_id)
        if not u or u.role != "driver" or u.approval_status != "approved":
            raise HTTPException(422, "Choose an approved account with the Driver role")
        if db.scalar(select(m.Driver.id).where(m.Driver.user_id == u.id, m.Driver.id != did)):
            raise HTTPException(409, "That account is already linked to another driver")
    d.user_id = body.user_id
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That account is already linked to another driver")
    return {"id": d.id, "user_id": d.user_id}


# ---------- a driver who signed up before license numbers were collected completes their own profile ----------
@auth.post("/driver-profile", status_code=201)
def create_my_driver_profile(body: s.DriverProfileIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    if user.role != "driver":
        raise HTTPException(403, "Only driver accounts have a driver profile")
    if db.scalar(select(m.Driver.id).where(m.Driver.user_id == user.id)):
        raise HTTPException(409, "You already have a driver profile")
    if db.scalar(select(m.Driver.id).where(m.Driver.license_number == body.license_number)):
        raise HTTPException(409, "That license number is already registered")
    d = m.Driver(full_name=user.full_name, license_number=body.license_number, license_expiry=body.license_expiry, user_id=user.id)
    db.add(d)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That license number is already registered")
    db.refresh(d)
    return dout(d, db)
