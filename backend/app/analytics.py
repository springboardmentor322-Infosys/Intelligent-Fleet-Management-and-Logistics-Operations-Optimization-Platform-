"""Operational analytics. gather_operations() reads rows from the database; compute_operations() works out the metrics with plain Python."""
from collections import Counter, defaultdict
from datetime import datetime, time, timedelta
from sqlalchemy import select
from . import models as m
from .fuel_logic import distance_by_vehicle, fuel_rows, summarise_fuel
from .maintenance_logic import OPEN_STATUSES, maintenance_rows, today_ist
from .routing import IST
from .tracking import all_ships, scale_of

ON_TIME_GRACE_MIN = 10  # a delivery within this many minutes of the original ETA counts as on time
FREQUENT_MAINTENANCE = 3  # this many services in 90 days marks a vehicle as needing frequent maintenance
REPEAT_DELAYS = 2  # this many delayed deliveries marks a driver for review
POOR_ROUTE_RATE = 50  # percent of trips delayed that makes a route "poor"


def gather_operations(db, f):
    today = today_ist()
    tq = select(m.Trip)
    if f.get("date_from"):
        tq = tq.where(m.Trip.scheduled_start >= datetime.combine(f["date_from"], time.min, tzinfo=IST))
    if f.get("date_to"):
        tq = tq.where(m.Trip.scheduled_start <= datetime.combine(f["date_to"], time.max, tzinfo=IST))
    if f.get("vehicle_id"):
        tq = tq.where(m.Trip.vehicle_id == f["vehicle_id"])
    if f.get("driver_id"):
        tq = tq.where(m.Trip.driver_id == f["driver_id"])
    wanted = f.get("trip_status")
    if wanted and wanted != "Delayed":
        tq = tq.where(m.Trip.status == wanted)
    delayed_ids = set(db.scalars(select(m.ShipmentEvent.shipment_id).where(m.ShipmentEvent.status == "Delayed")))
    trips = []
    for t in db.scalars(tq):
        ships = all_ships(t)
        late_ships = [x for x in ships if x.id in delayed_ids or x.status == "Delayed"]
        plan = t.original_eta or t.planned_eta
        late = (t.completed_at - plan).total_seconds() * scale_of(t) / 60 if t.status == "Completed" and t.completed_at and plan else None
        trips.append({"id": t.id, "vehicle_id": t.vehicle_id, "vehicle": t.vehicle.registration_number, "driver_id": t.driver_id, "driver": t.driver.full_name,
                      "status": t.status, "distance_km": t.distance_km or 0.0, "origin": t.shipment.origin, "destination": t.shipment.destination,
                      "delayed": bool(late_ships), "delivered": sum(1 for x in ships if x.status == "Delivered"),
                      "delayed_deliveries": sum(1 for x in late_ships if x.status == "Delivered"), "late_min": late})
    if wanted == "Delayed":
        trips = [t for t in trips if t["delayed"]]
    vq = select(m.Vehicle).order_by(m.Vehicle.id)
    if f.get("vehicle_id"):
        vq = vq.where(m.Vehicle.id == f["vehicle_id"])
    vehicles = [{"id": v.id, "reg": v.registration_number, "type": v.vehicle_type, "status": v.status} for v in db.scalars(vq)]
    on_trip = set(db.scalars(select(m.Trip.driver_id).where(m.Trip.status == "In Progress")))
    inactive = set(db.scalars(select(m.User.id).where(m.User.is_active.is_(False))))
    dq = select(m.Driver).order_by(m.Driver.id)
    if f.get("driver_id"):
        dq = dq.where(m.Driver.id == f["driver_id"])
    drivers = [{"id": d.id, "name": d.full_name, "status": "On Trip" if d.id in on_trip else "Off Duty" if d.off_duty or d.user_id in inactive else "Available"} for d in db.scalars(dq)]
    maint = maintenance_rows(db, {k: f.get(k) for k in ("vehicle_id", "date_from", "date_to")}, today)
    ff = {k: f.get(k) for k in ("vehicle_id", "date_from", "date_to")}
    return {"today": today, "vehicles": vehicles, "drivers": drivers, "trips": trips, "maintenance": maint,
            "fuel": summarise_fuel(fuel_rows(db, ff), distance_by_vehicle(db, ff))}


def compute_operations(inp):
    today, vehicles, trips, maint = inp["today"], inp["vehicles"], inp["trips"], inp["maintenance"]
    operational = [v for v in vehicles if v["status"] != "Maintenance"]
    in_use = [v for v in vehicles if v["status"] == "Active"]
    fleet = {"total": len(vehicles), "active": len(in_use), "available": sum(1 for v in vehicles if v["status"] == "Idle"),
             "maintenance": sum(1 for v in vehicles if v["status"] == "Maintenance"),
             "utilisation_pct": round(100 * len(in_use) / len(operational)) if operational else 0}
    dc = Counter(d["status"] for d in inp["drivers"])
    driver_summary = {"total": len(inp["drivers"]), "available": dc["Available"], "on_trip": dc["On Trip"], "off_duty": dc["Off Duty"]}

    by = Counter(t["status"] for t in trips)
    trip_performance = {"completed": by["Completed"], "ongoing": by["In Progress"], "scheduled": by["Scheduled"], "cancelled": by["Cancelled"],
                        "delayed": sum(1 for t in trips if t["delayed"]), "total": len(trips)}
    delivered = sum(t["delivered"] for t in trips)
    on_time = sum(t["delivered"] for t in trips if t["status"] == "Completed" and t["late_min"] is not None and t["late_min"] <= ON_TIME_GRACE_MIN)
    delivery = {"successful": delivered, "delayed": sum(t["delayed_deliveries"] for t in trips), "on_time": on_time,
                "on_time_pct": round(100 * on_time / delivered) if delivered else None}

    dp = {}
    for t in trips:
        p = dp.setdefault(t["driver_id"], {"driver_id": t["driver_id"], "driver": t["driver"], "completed_trips": 0, "deliveries": 0, "delayed_deliveries": 0, "distance_km": 0.0})
        if t["status"] == "Completed":
            p["completed_trips"] += 1; p["distance_km"] += t["distance_km"]
        p["deliveries"] += t["delivered"]; p["delayed_deliveries"] += t["delayed_deliveries"]
    driver_performance = sorted(({**p, "distance_km": round(p["distance_km"])} for p in dp.values()), key=lambda p: (-p["completed_trips"], p["driver"]))

    vd = {}
    for t in trips:
        if t["status"] == "Completed":
            v = vd.setdefault(t["vehicle_id"], {"vehicle": t["vehicle"], "distance_km": 0.0, "trips": 0})
            v["distance_km"] += t["distance_km"]; v["trips"] += 1
    vehicle_distance = sorted(({**v, "distance_km": round(v["distance_km"])} for v in vd.values()), key=lambda v: -v["distance_km"])

    done = [r for r in maint if r["status"] == "Completed"]
    maintenance = {"completed": len(done), "pending": sum(1 for r in maint if r["status"] in OPEN_STATUSES), "cancelled": sum(1 for r in maint if r["status"] == "Cancelled"),
                   "overdue": sum(1 for r in maint if r["status"] == "Scheduled" and r["scheduled_date"] < today),
                   "expense": round(sum(r["actual_cost"] or 0 for r in done), 2),
                   "pending_estimate": round(sum(r["estimated_cost"] or 0 for r in maint if r["status"] in OPEN_STATUSES), 2)}

    recent = Counter(r["vehicle"] for r in maint if r["status"] != "Cancelled" and r["scheduled_date"] >= today - timedelta(days=90))
    routes = defaultdict(lambda: {"trips": 0, "delayed": 0})
    for t in trips:
        if t["status"] in ("Completed", "In Progress"):
            r = routes[(t["origin"], t["destination"])]
            r["trips"] += 1; r["delayed"] += 1 if t["delayed"] else 0
    insights = {
        "frequent_maintenance": [{"vehicle": v, "count": c} for v, c in recent.most_common() if c >= FREQUENT_MAINTENANCE],
        "repeat_delays": [{"driver": p["driver"], "delayed": p["delayed_deliveries"]} for p in driver_performance if p["delayed_deliveries"] >= REPEAT_DELAYS],
        "poor_routes": sorted(({"route": f"{o} to {d}", "trips": r["trips"], "delayed": r["delayed"], "delay_rate": round(100 * r["delayed"] / r["trips"])}
                               for (o, d), r in routes.items() if r["trips"] >= 2 and 100 * r["delayed"] / r["trips"] >= POOR_ROUTE_RATE), key=lambda r: -r["delay_rate"]),
    }
    fuel = inp["fuel"]
    return {"fleet": fleet, "drivers_summary": driver_summary, "trip_performance": trip_performance, "delivery_performance": delivery,
            "driver_performance": driver_performance, "vehicle_distance": vehicle_distance, "total_distance_km": round(sum(v["distance_km"] for v in vehicle_distance)),
            "maintenance": maintenance, "fuel": {"totals": fuel["totals"], "top_vehicles": fuel["vehicles"][:5]}, "insights": insights}
