"""Fuel records, consumption, efficiency and fuel reports."""
from datetime import date
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session
from . import models as m, schemas_m3 as s3
from .db import get_db
from .fuel_logic import FUEL_HEADERS, UNITS, distance_by_vehicle, fuel_cells, fuel_rows, fuel_summary_pairs, summarise_fuel
from .maintenance_logic import today_ist
from .reportgen import MIME, render
from .security import require_roles

MANAGE = require_roles("administrator", "fleet_manager")
router = APIRouter(prefix="/fuel", tags=["fuel"])


def filters(vehicle_id, fuel_type, date_from, date_to):
    return {"vehicle_id": vehicle_id, "fuel_type": fuel_type, "date_from": date_from, "date_to": date_to}


@router.get("/meta")
def meta(_=Depends(MANAGE)):
    return {"fuel_types": list(UNITS), "units": UNITS}


@router.get("/records")
def list_records(vehicle_id: int | None = None, fuel_type: str | None = None, date_from: date | None = Query(None, alias="from"), date_to: date | None = Query(None, alias="to"),
                 page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100), db: Session = Depends(get_db), _=Depends(MANAGE)):
    rows = fuel_rows(db, filters(vehicle_id, fuel_type, date_from, date_to))
    start = (page - 1) * page_size
    return {"total": len(rows), "page": page, "page_size": page_size, "items": rows[start:start + page_size]}


@router.post("/records", status_code=201)
def add_record(body: s3.FuelIn, db: Session = Depends(get_db), user=Depends(MANAGE)):
    v = db.get(m.Vehicle, body.vehicle_id)
    if not v:
        raise HTTPException(404, "Vehicle not found")
    if body.filled_on > today_ist():
        raise HTTPException(422, "The refuelling date cannot be in the future")
    r = m.FuelRecord(vehicle_id=v.id, fuel_type=body.fuel_type, quantity=body.quantity, price_per_unit=body.price_per_unit,
                     total_cost=round(body.quantity * body.price_per_unit, 2), filled_on=body.filled_on, created_by=user.id)  # the total is always worked out here
    db.add(r)
    db.commit(); db.refresh(r)
    return {"id": r.id, "total_cost": r.total_cost}


@router.delete("/records/{rid}", status_code=204)
def delete_record(rid: int, db: Session = Depends(get_db), _=Depends(MANAGE)):
    r = db.get(m.FuelRecord, rid)
    if not r:
        raise HTTPException(404, "Fuel record not found")
    db.delete(r)
    db.commit()


@router.get("/summary")
def summary(vehicle_id: int | None = None, fuel_type: str | None = None, date_from: date | None = Query(None, alias="from"), date_to: date | None = Query(None, alias="to"),
            db: Session = Depends(get_db), _=Depends(MANAGE)):
    f = filters(vehicle_id, fuel_type, date_from, date_to)
    return summarise_fuel(fuel_rows(db, f), distance_by_vehicle(db, f))


@router.get("/report/export")
def export_report(fmt: Literal["xlsx", "pdf"] = Query("xlsx", alias="format"), vehicle_id: int | None = None, fuel_type: str | None = None,
                  date_from: date | None = Query(None, alias="from"), date_to: date | None = Query(None, alias="to"), db: Session = Depends(get_db), _=Depends(MANAGE)):
    f = filters(vehicle_id, fuel_type, date_from, date_to)
    rows = fuel_rows(db, f)
    try:
        data = render(fmt, "Fuel report", FUEL_HEADERS, [fuel_cells(r) for r in rows], fuel_summary_pairs(summarise_fuel(rows, distance_by_vehicle(db, f))))
    except RuntimeError as e:
        raise HTTPException(501, str(e))
    return Response(content=data, media_type=MIME[fmt], headers={"Content-Disposition": f'attachment; filename="fuel-report.{fmt}"'})
