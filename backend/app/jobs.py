"""The work behind the background jobs. Plain functions that take a database session, so the API and Celery can both call them."""
import os
from datetime import datetime
from pathlib import Path
from sqlalchemy import select
from . import models as m
from .analytics import compute_operations, gather_operations
from .fuel_logic import FUEL_HEADERS, distance_by_vehicle, fuel_cells, fuel_rows, fuel_summary_pairs, summarise_fuel
from .maintenance_logic import MAINT_HEADERS, maint_cells, maint_summary_pairs, maintenance_rows, refresh_alerts, summarise_maintenance
from .reportgen import to_xlsx
from .routing import IST

REPORT_DIR = Path(os.getenv("REPORT_DIR", "generated_reports"))
KEEP_REPORTS = 60  # older files are deleted so the folder cannot grow forever


def run_check_maintenance(db):
    result = refresh_alerts(db)
    db.commit()
    return result


def run_update_analytics(db):
    data = compute_operations(gather_operations(db, {}))
    db.add(m.AnalyticsSnapshot(data=data))
    old = db.scalars(select(m.AnalyticsSnapshot.id).order_by(m.AnalyticsSnapshot.id.desc()).offset(200)).all()
    for i in old:
        db.delete(db.get(m.AnalyticsSnapshot, i))
    db.commit()
    return {"utilisation_pct": data["fleet"]["utilisation_pct"], "trips": data["trip_performance"]["total"]}


def save_report(db, kind, content, ext="xlsx"):
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{kind}-{datetime.now(IST):%Y%m%d-%H%M%S}.{ext}"
    (REPORT_DIR / filename).write_bytes(content)
    rec = m.GeneratedReport(kind=kind, filename=filename)
    db.add(rec)
    db.flush()
    for r in db.scalars(select(m.GeneratedReport).order_by(m.GeneratedReport.id.desc()).offset(KEEP_REPORTS)).all():
        (REPORT_DIR / r.filename).unlink(missing_ok=True)
        db.delete(r)
    db.commit()
    return rec


def run_generate_maintenance_report(db):
    rows = maintenance_rows(db, {})
    content = to_xlsx("Maintenance report", MAINT_HEADERS, [maint_cells(r) for r in rows], maint_summary_pairs(summarise_maintenance(rows)))
    return save_report(db, "maintenance", content)


def run_generate_fuel_report(db):
    f = {"date_from": datetime.now(IST).date().replace(day=1)}  # this month so far
    rows = fuel_rows(db, f)
    content = to_xlsx("Fuel report", FUEL_HEADERS, [fuel_cells(r) for r in rows], fuel_summary_pairs(summarise_fuel(rows, distance_by_vehicle(db, f))))
    return save_report(db, "fuel", content)
