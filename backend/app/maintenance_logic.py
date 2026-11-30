"""Maintenance rules: alert classification, report rows and totals. Kept apart from the routes so the Celery jobs can reuse them."""
from collections import defaultdict
from datetime import datetime, timedelta
from sqlalchemy import select
from . import models as m
from .routing import IST
from .tracking import notify_staff

CATEGORIES = ["Engine Servicing", "Oil Change", "Tyre Replacement", "Brake Inspection", "General Servicing", "Unexpected Repairs"]
OPEN_STATUSES = ("Scheduled", "In Progress")
TRANSITIONS = {"Scheduled": {"In Progress", "Cancelled"}, "In Progress": {"Completed", "Cancelled"}, "Completed": set(), "Cancelled": set()}
UPCOMING_DAYS = 7  # a scheduled service within this many days raises an "Upcoming" alert
CENTRES = ["FleetCare Service Hub, Hyderabad", "Sri Sai Motors, Vijayawada", "Bharat Truck Care, Bangalore", "Southern Auto Works, Chennai", "Western Fleet Services, Pune"]
MAINT_HEADERS = ["Vehicle", "Category", "Description", "Scheduled", "Service centre", "Status", "Estimated cost", "Completed on", "Actual cost", "Parts replaced"]


def today_ist():
    return datetime.now(IST).date()


def classify(status, due, today):
    """Upcoming / Overdue / None for a maintenance record. Only services that have not started can be overdue."""
    if status != "Scheduled":
        return None
    if due < today:
        return "Overdue"
    if due <= today + timedelta(days=UPCOMING_DAYS):
        return "Upcoming"
    return None


def release_vehicle(db, vehicle, ignoring_id=None):
    """Put a vehicle back into service once nothing else keeps it in the workshop."""
    q = select(m.Maintenance.id).where(m.Maintenance.vehicle_id == vehicle.id, m.Maintenance.status == "In Progress")
    if ignoring_id is not None:
        q = q.where(m.Maintenance.id != ignoring_id)
    if vehicle.status == "Maintenance" and not db.scalar(q):
        vehicle.status = "Idle"
        return True
    return False


def refresh_alerts(db, today=None):
    """Create, update or remove alerts so they match the maintenance schedule. Safe to run as often as you like."""
    today = today or today_ist()
    existing = {a.maintenance_id: a for a in db.scalars(select(m.MaintenanceAlert))}
    created = updated = removed = 0
    for rec in db.scalars(select(m.Maintenance).where(m.Maintenance.status == "Scheduled")).all():
        kind, alert = classify(rec.status, rec.scheduled_date, today), existing.get(rec.id)
        if kind is None:
            if alert is not None and alert.status == "Open":
                db.delete(alert); removed += 1
            continue
        text = f"{rec.vehicle.registration_number}: {rec.category} is {'overdue since' if kind == 'Overdue' else 'due on'} {rec.scheduled_date:%d %b %Y}."
        if alert is None:
            db.add(m.MaintenanceAlert(maintenance_id=rec.id, kind=kind, status="Open")); created += 1
            notify_staff(db, f"Maintenance {kind.lower()}", text, "/maintenance?tab=alerts", category="maintenance", roles=("administrator", "fleet_manager"))
        elif alert.status == "Open" and alert.kind != kind:
            alert.kind, alert.updated_at = kind, datetime.now(IST); updated += 1
            notify_staff(db, f"Maintenance {kind.lower()}", text, "/maintenance?tab=alerts", category="maintenance", roles=("administrator", "fleet_manager"))
    return {"created": created, "updated": updated, "removed": removed}


def maintenance_rows(db, f, today=None):
    """Maintenance records as plain dictionaries, filtered. `status` may also be 'Overdue'."""
    today = today or today_ist()
    q = select(m.Maintenance).order_by(m.Maintenance.scheduled_date.desc(), m.Maintenance.id.desc())
    if f.get("vehicle_id"):
        q = q.where(m.Maintenance.vehicle_id == f["vehicle_id"])
    if f.get("category"):
        q = q.where(m.Maintenance.category == f["category"])
    if f.get("status") == "Overdue":
        q = q.where(m.Maintenance.status == "Scheduled", m.Maintenance.scheduled_date < today)
    elif f.get("status"):
        q = q.where(m.Maintenance.status == f["status"])
    if f.get("date_from"):
        q = q.where(m.Maintenance.scheduled_date >= f["date_from"])
    if f.get("date_to"):
        q = q.where(m.Maintenance.scheduled_date <= f["date_to"])
    return [{"id": r.id, "vehicle_id": r.vehicle_id, "vehicle": r.vehicle.registration_number, "category": r.category, "description": r.description,
             "scheduled_date": r.scheduled_date, "service_centre": r.service_centre, "estimated_cost": r.estimated_cost, "status": r.status,
             "overdue": r.status == "Scheduled" and r.scheduled_date < today, "completed_on": r.completed_on, "actual_cost": r.actual_cost,
             "replaced_parts": r.replaced_parts, "repair_description": r.repair_description} for r in db.scalars(q)]


def summarise_maintenance(rows):
    """Counts and expense totals for a list of rows from maintenance_rows."""
    counts = {"scheduled": 0, "in_progress": 0, "completed": 0, "cancelled": 0, "overdue": 0}
    per = {}
    for r in rows:
        counts[{"Scheduled": "scheduled", "In Progress": "in_progress", "Completed": "completed", "Cancelled": "cancelled"}[r["status"]]] += 1
        counts["overdue"] += 1 if r["overdue"] else 0
        p = per.setdefault(r["vehicle_id"], {"vehicle": r["vehicle"], "records": 0, "actual": 0.0, "pending_estimate": 0.0})
        p["records"] += 1
        if r["status"] == "Completed":
            p["actual"] += r["actual_cost"] or 0.0
        elif r["status"] in OPEN_STATUSES:
            p["pending_estimate"] += r["estimated_cost"] or 0.0
    counts["pending"] = counts["scheduled"] + counts["in_progress"]
    by_vehicle = sorted(({**p, "actual": round(p["actual"], 2), "pending_estimate": round(p["pending_estimate"], 2)} for p in per.values()), key=lambda p: -p["actual"])
    return {"counts": counts, "totals": {"fleet_actual": round(sum(p["actual"] for p in by_vehicle), 2),
                                         "fleet_pending_estimate": round(sum(p["pending_estimate"] for p in by_vehicle), 2), "by_vehicle": by_vehicle}}


def maint_cells(r):
    d = lambda x: x.strftime("%d %b %Y") if x else ""
    return [r["vehicle"], r["category"], r["description"], d(r["scheduled_date"]), r["service_centre"], "Overdue" if r["overdue"] else r["status"],
            r["estimated_cost"], d(r["completed_on"]), r["actual_cost"] if r["actual_cost"] is not None else "", r["replaced_parts"] or ""]


def maint_summary_pairs(summary):
    c, t = summary["counts"], summary["totals"]
    return [("Scheduled", c["scheduled"]), ("In progress", c["in_progress"]), ("Completed", c["completed"]), ("Pending", c["pending"]), ("Overdue", c["overdue"]),
            ("Fleet maintenance expense (completed)", t["fleet_actual"]), ("Estimated cost of pending work", t["fleet_pending_estimate"])]
