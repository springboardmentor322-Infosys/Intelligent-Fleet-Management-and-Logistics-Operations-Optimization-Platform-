"""Fuel rules: rows, distance travelled, and per-vehicle consumption, cost and efficiency."""
from collections import defaultdict
from datetime import datetime, time
from sqlalchemy import select
from . import models as m
from .routing import IST

UNITS = {"Diesel": "L", "Petrol": "L", "CNG": "kg", "Electric": "kWh"}
FUEL_HEADERS = ["Vehicle", "Fuel type", "Quantity", "Unit", "Price per unit", "Total cost", "Date"]


def fuel_rows(db, f):
    q = select(m.FuelRecord).order_by(m.FuelRecord.filled_on.desc(), m.FuelRecord.id.desc())
    if f.get("vehicle_id"):
        q = q.where(m.FuelRecord.vehicle_id == f["vehicle_id"])
    if f.get("fuel_type"):
        q = q.where(m.FuelRecord.fuel_type == f["fuel_type"])
    if f.get("date_from"):
        q = q.where(m.FuelRecord.filled_on >= f["date_from"])
    if f.get("date_to"):
        q = q.where(m.FuelRecord.filled_on <= f["date_to"])
    return [{"id": r.id, "vehicle_id": r.vehicle_id, "vehicle": r.vehicle.registration_number, "vehicle_type": r.vehicle.vehicle_type, "fuel_type": r.fuel_type,
             "unit": UNITS[r.fuel_type], "quantity": r.quantity, "price_per_unit": r.price_per_unit, "total_cost": r.total_cost, "filled_on": r.filled_on} for r in db.scalars(q)]


def distance_by_vehicle(db, f):
    """Kilometres driven on completed trips in the period, per vehicle (used for fuel efficiency)."""
    q = select(m.Trip.vehicle_id, m.Trip.distance_km).where(m.Trip.status == "Completed")
    if f.get("vehicle_id"):
        q = q.where(m.Trip.vehicle_id == f["vehicle_id"])
    if f.get("date_from"):
        q = q.where(m.Trip.completed_at >= datetime.combine(f["date_from"], time.min, tzinfo=IST))
    if f.get("date_to"):
        q = q.where(m.Trip.completed_at <= datetime.combine(f["date_to"], time.max, tzinfo=IST))
    out = defaultdict(float)
    for vid, km in db.execute(q):
        out[vid] += km or 0.0
    return dict(out)


def summarise_fuel(rows, distance):
    """Per-vehicle consumption, cost and efficiency (distance per unit of fuel) plus fleet totals and a monthly series."""
    per = {}
    for r in rows:
        p = per.setdefault(r["vehicle_id"], {"vehicle_id": r["vehicle_id"], "vehicle": r["vehicle"], "quantity": 0.0, "cost": 0.0, "records": 0, "types": set()})
        p["quantity"] += r["quantity"]; p["cost"] += r["total_cost"]; p["records"] += 1; p["types"].add(r["fuel_type"])
    vehicles = []
    for p in per.values():
        km = distance.get(p["vehicle_id"], 0.0)
        single = len(p["types"]) == 1  # different fuels use different units, so efficiency is only worked out for one fuel type
        eff = round(km / p["quantity"], 2) if km > 0 and p["quantity"] > 0 and single else None
        unit = UNITS[next(iter(p["types"]))] if single else "mixed"
        vehicles.append({"vehicle_id": p["vehicle_id"], "vehicle": p["vehicle"], "quantity": round(p["quantity"], 2), "unit": unit, "cost": round(p["cost"], 2), "records": p["records"],
                         "distance_km": round(km), "efficiency": eff, "cost_per_km": round(p["cost"] / km, 2) if km > 0 else None, "fuel_types": sorted(p["types"])})
    avg_cost = sum(v["cost"] for v in vehicles) / len(vehicles) if vehicles else 0
    for v in vehicles:
        v["high_expense"] = len(vehicles) > 1 and v["cost"] > 1.25 * avg_cost  # clearly above the fleet average
    vehicles.sort(key=lambda v: -v["cost"])
    months = defaultdict(lambda: {"quantity": 0.0, "cost": 0.0})
    for r in rows:
        k = r["filled_on"].strftime("%Y-%m"); months[k]["quantity"] += r["quantity"]; months[k]["cost"] += r["total_cost"]
    effs = [v["efficiency"] for v in vehicles if v["efficiency"] is not None]
    return {"vehicles": vehicles, "totals": {"records": len(rows), "quantity": round(sum(v["quantity"] for v in vehicles), 2), "cost": round(sum(v["cost"] for v in vehicles), 2),
                                             "avg_efficiency": round(sum(effs) / len(effs), 2) if effs else None},
            "by_month": [{"month": k, "quantity": round(v["quantity"], 2), "cost": round(v["cost"], 2)} for k, v in sorted(months.items())]}


def fuel_cells(r):
    return [r["vehicle"], r["fuel_type"], r["quantity"], r["unit"], r["price_per_unit"], r["total_cost"], r["filled_on"].strftime("%d %b %Y")]


def fuel_summary_pairs(summary):
    t = summary["totals"]
    return [("Records", t["records"]), ("Total fuel quantity", t["quantity"]), ("Total fuel expense", t["cost"]), ("Average efficiency (distance per unit)", t["avg_efficiency"] if t["avg_efficiency"] is not None else "n/a")]
