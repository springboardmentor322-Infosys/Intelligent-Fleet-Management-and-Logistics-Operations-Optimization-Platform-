"""Operational analytics and the generated report files."""
from datetime import date
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from . import models as m
from .analytics import compute_operations, gather_operations
from .db import get_db
from .jobs import REPORT_DIR, run_generate_fuel_report, run_generate_maintenance_report
from .reportgen import MIME
from .security import require_roles

MANAGE = require_roles("administrator", "fleet_manager")
analytics = APIRouter(prefix="/analytics", tags=["analytics"])
reports = APIRouter(prefix="/reports", tags=["reports"])


@analytics.get("/operations")
def operations(date_from: date | None = Query(None, alias="from"), date_to: date | None = Query(None, alias="to"), vehicle_id: int | None = None,
               driver_id: int | None = None, trip_status: str | None = None, db: Session = Depends(get_db), _=Depends(MANAGE)):
    f = {"date_from": date_from, "date_to": date_to, "vehicle_id": vehicle_id, "driver_id": driver_id, "trip_status": trip_status}
    return compute_operations(gather_operations(db, f))


@analytics.get("/snapshots/latest")
def latest_snapshot(db: Session = Depends(get_db), _=Depends(MANAGE)):
    s = db.scalars(select(m.AnalyticsSnapshot).order_by(m.AnalyticsSnapshot.id.desc())).first()
    return {"created_at": s.created_at if s else None, "count": db.scalar(select(func.count(m.AnalyticsSnapshot.id))) or 0}


@reports.get("/files")
def list_files(db: Session = Depends(get_db), _=Depends(MANAGE)):
    return [{"id": r.id, "kind": r.kind, "filename": r.filename, "created_at": r.created_at} for r in db.scalars(select(m.GeneratedReport).order_by(m.GeneratedReport.id.desc()).limit(30))]


@reports.get("/files/{rid}/download")
def download(rid: int, db: Session = Depends(get_db), _=Depends(MANAGE)):
    r = db.get(m.GeneratedReport, rid)
    path = (REPORT_DIR / r.filename).resolve() if r else None
    if not r or REPORT_DIR.resolve() not in path.parents or not path.exists():
        raise HTTPException(404, "That report file is no longer available")
    return Response(content=path.read_bytes(), media_type=MIME["xlsx"], headers={"Content-Disposition": f'attachment; filename="{r.filename}"'})


@reports.post("/generate/{kind}")
def generate(kind: Literal["maintenance", "fuel"], db: Session = Depends(get_db), _=Depends(MANAGE)):
    try:
        rec = run_generate_maintenance_report(db) if kind == "maintenance" else run_generate_fuel_report(db)
    except RuntimeError as e:
        raise HTTPException(501, str(e))
    return {"id": rec.id, "filename": rec.filename}
