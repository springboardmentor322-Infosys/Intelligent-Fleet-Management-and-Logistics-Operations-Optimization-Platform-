"""Maintenance scheduling, service history, alerts and the maintenance report."""
from datetime import date, timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from . import models as m, schemas_m3 as s3
from .db import get_db
from .maintenance_logic import (CATEGORIES, CENTRES, MAINT_HEADERS, OPEN_STATUSES, TRANSITIONS, maint_cells, maint_summary_pairs, maintenance_rows,
                                refresh_alerts, release_vehicle, summarise_maintenance, today_ist)
from .reportgen import MIME, render
from .security import require_roles

MANAGE = require_roles("administrator", "fleet_manager")
router = APIRouter(prefix="/maintenance", tags=["maintenance"])


def rec_out(r, today):
    return {"id": r.id, "vehicle_id": r.vehicle_id, "vehicle": r.vehicle.registration_number, "vehicle_type": r.vehicle.vehicle_type, "category": r.category,
            "description": r.description, "scheduled_date": r.scheduled_date, "service_centre": r.service_centre, "estimated_cost": r.estimated_cost, "status": r.status,
            "overdue": r.status == "Scheduled" and r.scheduled_date < today, "started_on": r.started_on, "completed_on": r.completed_on, "actual_cost": r.actual_cost,
            "repair_description": r.repair_description, "replaced_parts": r.replaced_parts, "created_at": r.created_at}


def locked(db, mid):
    r = db.execute(select(m.Maintenance).where(m.Maintenance.id == mid).with_for_update()).scalar_one_or_none()
    if not r:
        raise HTTPException(404, "Maintenance record not found")
    return r


def filters(vehicle_id, category, status, date_from, date_to):
    return {"vehicle_id": vehicle_id, "category": category, "status": status, "date_from": date_from, "date_to": date_to}


# ---------- reference data and summary ----------
@router.get("/meta")
def meta(db: Session = Depends(get_db), _=Depends(MANAGE)):
    used = [c for c in db.scalars(select(m.Maintenance.service_centre).distinct()) if c]
    return {"categories": CATEGORIES, "statuses": ["Scheduled", "In Progress", "Completed", "Cancelled"], "centres": sorted(set(CENTRES) | set(used))}


@router.get("/summary")
def summary(db: Session = Depends(get_db), _=Depends(MANAGE)):
    today = today_ist()
    n = lambda q: db.scalar(q) or 0
    return {"total_vehicles": n(select(func.count(m.Vehicle.id))), "under_maintenance": n(select(func.count(m.Vehicle.id)).where(m.Vehicle.status == "Maintenance")),
            "upcoming": n(select(func.count(m.Maintenance.id)).where(m.Maintenance.status == "Scheduled", m.Maintenance.scheduled_date >= today)),
            "overdue": n(select(func.count(m.Maintenance.id)).where(m.Maintenance.status == "Scheduled", m.Maintenance.scheduled_date < today)),
            "in_progress": n(select(func.count(m.Maintenance.id)).where(m.Maintenance.status == "In Progress"))}


@router.get("/vehicles")
def vehicles_overview(db: Session = Depends(get_db), _=Depends(MANAGE)):
    open_recs = sorted(db.scalars(select(m.Maintenance).where(m.Maintenance.status.in_(OPEN_STATUSES))).all(), key=lambda r: r.scheduled_date)
    nxt, busy = {}, set()
    for r in open_recs:
        nxt.setdefault(r.vehicle_id, r)
        if r.status == "In Progress":
            busy.add(r.vehicle_id)
    return [{"id": v.id, "registration_number": v.registration_number, "vehicle_type": v.vehicle_type, "status": v.status,
             "availability": "Under maintenance" if v.status == "Maintenance" else "On a trip" if v.status == "Active" else "Available",
             "next_maintenance": f"{nxt[v.id].category}, {nxt[v.id].scheduled_date:%d %b %Y}" if v.id in nxt else None,
             "needs_confirmation": v.status == "Maintenance" and v.id not in busy} for v in db.scalars(select(m.Vehicle).order_by(m.Vehicle.id))]


# ---------- alerts ----------
@router.get("/alerts")
def list_alerts(status: str = "Open", kind: str | None = None, db: Session = Depends(get_db), _=Depends(MANAGE)):
    today = today_ist()
    refresh_alerts(db, today)
    db.commit()
    q = select(m.MaintenanceAlert).join(m.Maintenance, m.Maintenance.id == m.MaintenanceAlert.maintenance_id).order_by(m.Maintenance.scheduled_date)
    if status in ("Open", "Resolved"):
        q = q.where(m.MaintenanceAlert.status == status)
    if kind in ("Upcoming", "Overdue"):
        q = q.where(m.MaintenanceAlert.kind == kind)
    counts = {"upcoming": 0, "overdue": 0, "resolved": 0}
    for a in db.scalars(select(m.MaintenanceAlert)):
        counts["resolved" if a.status == "Resolved" else a.kind.lower()] += 1
    items = [{"id": a.id, "maintenance_id": a.maintenance_id, "vehicle": a.maintenance.vehicle.registration_number, "category": a.maintenance.category,
              "due_date": a.maintenance.scheduled_date, "kind": a.kind, "status": a.status, "days": (a.maintenance.scheduled_date - today).days,
              "record_status": a.maintenance.status, "resolvable": a.status == "Open" and a.maintenance.status in ("Completed", "Cancelled"),
              "created_at": a.created_at, "resolved_at": a.resolved_at} for a in db.scalars(q)]
    return {"counts": counts, "items": items}


@router.post("/alerts/refresh")
def refresh(db: Session = Depends(get_db), _=Depends(MANAGE)):
    result = refresh_alerts(db)
    db.commit()
    return result


@router.post("/alerts/{aid}/resolve")
def resolve_alert(aid: int, db: Session = Depends(get_db), user=Depends(MANAGE)):
    a = db.get(m.MaintenanceAlert, aid)
    if not a:
        raise HTTPException(404, "Alert not found")
    if a.status == "Resolved":
        raise HTTPException(409, "This alert is already resolved")
    if a.maintenance.status not in ("Completed", "Cancelled"):
        raise HTTPException(409, "Complete or cancel the maintenance first, then resolve the alert")
    a.status, a.resolved_at, a.resolved_by = "Resolved", func.now(), user.id
    db.commit()
    return {"id": a.id, "status": "Resolved"}


# ---------- report ----------
@router.get("/report")
def report(vehicle_id: int | None = None, category: str | None = None, status: str | None = None, date_from: date | None = Query(None, alias="from"),
           date_to: date | None = Query(None, alias="to"), db: Session = Depends(get_db), _=Depends(MANAGE)):
    rows = maintenance_rows(db, filters(vehicle_id, category, status, date_from, date_to))
    return {"rows": rows, **summarise_maintenance(rows)}


@router.get("/report/export")
def export_report(fmt: Literal["xlsx", "pdf"] = Query("xlsx", alias="format"), vehicle_id: int | None = None, category: str | None = None, status: str | None = None,
                  date_from: date | None = Query(None, alias="from"), date_to: date | None = Query(None, alias="to"), db: Session = Depends(get_db), _=Depends(MANAGE)):
    rows = maintenance_rows(db, filters(vehicle_id, category, status, date_from, date_to))
    try:
        data = render(fmt, "Maintenance report", MAINT_HEADERS, [maint_cells(r) for r in rows], maint_summary_pairs(summarise_maintenance(rows)))
    except RuntimeError as e:
        raise HTTPException(501, str(e))
    return Response(content=data, media_type=MIME[fmt], headers={"Content-Disposition": f'attachment; filename="maintenance-report.{fmt}"'})


# ---------- service history and vehicle availability ----------
@router.get("/vehicle/{vid}/history")
def vehicle_history(vid: int, db: Session = Depends(get_db), _=Depends(MANAGE)):
    v = db.get(m.Vehicle, vid)
    if not v:
        raise HTTPException(404, "Vehicle not found")
    today = today_ist()
    recs = db.scalars(select(m.Maintenance).where(m.Maintenance.vehicle_id == vid, m.Maintenance.status == "Completed")
                      .order_by(m.Maintenance.completed_on.desc(), m.Maintenance.id.desc())).all()
    return {"vehicle": v.registration_number, "total_expense": round(sum(r.actual_cost or 0 for r in recs), 2), "records": [rec_out(r, today) for r in recs]}


@router.post("/vehicles/{vid}/confirm-operational")
def confirm_operational(vid: int, db: Session = Depends(get_db), _=Depends(MANAGE)):
    v = db.get(m.Vehicle, vid)
    if not v:
        raise HTTPException(404, "Vehicle not found")
    if v.status != "Maintenance":
        raise HTTPException(409, "This vehicle is not under maintenance")
    if not release_vehicle(db, v):
        raise HTTPException(409, "A service is still in progress on this vehicle")
    db.commit()
    return {"id": v.id, "status": v.status}


# ---------- records ----------
@router.get("")
def list_records(status: str | None = None, vehicle_id: int | None = None, category: str | None = None, date_from: date | None = Query(None, alias="from"),
                 date_to: date | None = Query(None, alias="to"), page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100),
                 db: Session = Depends(get_db), _=Depends(MANAGE)):
    rows = maintenance_rows(db, filters(vehicle_id, category, status, date_from, date_to))
    start = (page - 1) * page_size
    return {"total": len(rows), "page": page, "page_size": page_size, "items": rows[start:start + page_size]}


@router.post("", status_code=201)
def create_record(body: s3.MaintenanceIn, db: Session = Depends(get_db), user=Depends(MANAGE)):
    v = db.get(m.Vehicle, body.vehicle_id)
    if not v:
        raise HTTPException(404, "Vehicle not found")
    today = today_ist()
    if body.scheduled_date < today - timedelta(days=30):
        raise HTTPException(422, "The scheduled date cannot be more than 30 days in the past")
    r = m.Maintenance(vehicle_id=v.id, category=body.category, description=body.description, scheduled_date=body.scheduled_date,
                      service_centre=body.service_centre, estimated_cost=body.estimated_cost, created_by=user.id)
    db.add(r)
    db.flush()
    refresh_alerts(db, today)
    db.commit(); db.refresh(r)
    return rec_out(r, today)


@router.get("/{mid}")
def get_record(mid: int, db: Session = Depends(get_db), _=Depends(MANAGE)):
    r = db.get(m.Maintenance, mid)
    if not r:
        raise HTTPException(404, "Maintenance record not found")
    return rec_out(r, today_ist())


@router.patch("/{mid}")
def update_record(mid: int, body: s3.MaintenanceUpdate, db: Session = Depends(get_db), _=Depends(MANAGE)):
    r = locked(db, mid)
    if r.status != "Scheduled":
        raise HTTPException(409, "Only a service that has not started can be edited")
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(r, k, v)
    refresh_alerts(db)
    db.commit(); db.refresh(r)
    return rec_out(r, today_ist())


@router.post("/{mid}/status")
def update_status(mid: int, body: s3.MaintenanceStatusIn, db: Session = Depends(get_db), _=Depends(MANAGE)):
    r = locked(db, mid)
    if body.status not in TRANSITIONS[r.status]:
        raise HTTPException(409, f"A {r.status} service cannot move to {body.status}")
    today, v, warning, prev = today_ist(), r.vehicle, None, r.status
    if body.status == "In Progress":
        if db.scalar(select(m.Trip.id).where(m.Trip.vehicle_id == v.id, m.Trip.status == "In Progress")):
            raise HTTPException(409, "This vehicle is on a trip right now. Start the service when the trip has finished.")
        r.started_on, v.status = today, "Maintenance"  # the vehicle cannot be given new trips until the service is finished
        waiting = db.scalar(select(func.count(m.Trip.id)).where(m.Trip.vehicle_id == v.id, m.Trip.status == "Scheduled")) or 0
        if waiting:
            warning = f"{waiting} scheduled trip(s) use this vehicle. Reassign them from the Driver assignment page."
    elif body.status == "Completed":
        if body.actual_cost is None or not (body.repair_description or "").strip():
            raise HTTPException(422, "Enter the actual cost and a repair description to complete the service")
        r.completed_on, r.actual_cost = body.completed_on or today, body.actual_cost
        r.repair_description, r.replaced_parts = body.repair_description, body.replaced_parts or None
    r.status = body.status
    # the vehicle returns to service only when its own in-progress service ends (and, if completed, someone confirms it is fit to drive)
    if v.status == "Maintenance" and ((body.status == "Cancelled" and prev == "In Progress") or (body.status == "Completed" and body.confirm_operational)):
        release_vehicle(db, v, ignoring_id=r.id)
    refresh_alerts(db, today)
    db.commit(); db.refresh(r)
    return {**rec_out(r, today), "warning": warning}
