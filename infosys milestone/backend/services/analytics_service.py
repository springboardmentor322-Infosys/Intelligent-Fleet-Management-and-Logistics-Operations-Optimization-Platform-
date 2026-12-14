"""
FleetFlow - Operational Analytics & Fleet Performance Service (Milestone 3)
Implemented using Python standard libraries (collections, datetime) — no external
data-science packages required.
Computes:
- Fleet Utilisation % and asset availability breakdown
- Driver Summary & Driver Performance (completed trips, deliveries, distance, delays)
- Trip Performance & Delivery On-Time Performance
- Maintenance Analytics (scheduled, pending, overdue, total expenses)
- Fuel Monitoring Analytics (consumption, expenditure, km/L efficiency)
- Operational Insights (frequent-maintenance vehicles, delayed drivers, poor routes)
"""
from collections import defaultdict
from backend.database import query_all


def compute_operational_analytics(
    start_date: str = "",
    end_date: str = "",
    vehicle_id: str = "",
    driver_id: str = "",
    trip_status: str = ""
):
    """Aggregate comprehensive fleet, driver, trip, maintenance, and fuel metrics."""
    vehicles = query_all("SELECT * FROM vehicles ORDER BY id ASC")
    drivers = query_all("SELECT * FROM drivers ORDER BY id ASC")

    # Filtered Trips
    trip_sql = """
        SELECT t.*, v.registration_number, d.full_name AS driver_name
        FROM trips t
        LEFT JOIN vehicles v ON t.vehicle_id = v.id
        LEFT JOIN drivers d ON t.driver_id = d.id
        WHERE 1=1
    """
    trip_params = []
    if vehicle_id:
        trip_sql += " AND t.vehicle_id = ?"
        trip_params.append(int(vehicle_id))
    if driver_id:
        trip_sql += " AND t.driver_id = ?"
        trip_params.append(int(driver_id))
    if trip_status and trip_status.lower() != "all":
        trip_sql += " AND LOWER(t.status) = LOWER(?)"
        trip_params.append(trip_status)
    if start_date:
        trip_sql += " AND DATE(COALESCE(t.departure_time, t.created_at)) >= DATE(?)"
        trip_params.append(start_date)
    if end_date:
        trip_sql += " AND DATE(COALESCE(t.departure_time, t.created_at)) <= DATE(?)"
        trip_params.append(end_date)
    trips = query_all(trip_sql, trip_params)

    # Shipments
    shipments = query_all("""
        SELECT s.*, t.driver_id, t.vehicle_id, t.origin AS trip_origin, t.destination AS trip_dest
        FROM shipments s
        LEFT JOIN trips t ON s.trip_id = t.id
    """)

    # Maintenance
    maint_sql = """
        SELECT m.*, v.registration_number
        FROM maintenance_records m
        LEFT JOIN vehicles v ON m.vehicle_id = v.id
        WHERE 1=1
    """
    maint_params = []
    if vehicle_id:
        maint_sql += " AND m.vehicle_id = ?"
        maint_params.append(int(vehicle_id))
    if start_date:
        maint_sql += " AND DATE(m.scheduled_date) >= DATE(?)"
        maint_params.append(start_date)
    if end_date:
        maint_sql += " AND DATE(m.scheduled_date) <= DATE(?)"
        maint_params.append(end_date)
    maintenance = query_all(maint_sql, maint_params)
    alerts = query_all("SELECT * FROM maintenance_alerts")

    # Fuel
    fuel_sql = """
        SELECT f.*, v.registration_number, v.vehicle_type
        FROM fuel_records f
        LEFT JOIN vehicles v ON f.vehicle_id = v.id
        WHERE 1=1
    """
    fuel_params = []
    if vehicle_id:
        fuel_sql += " AND f.vehicle_id = ?"
        fuel_params.append(int(vehicle_id))
    if start_date:
        fuel_sql += " AND DATE(f.refuel_date) >= DATE(?)"
        fuel_params.append(start_date)
    if end_date:
        fuel_sql += " AND DATE(f.refuel_date) <= DATE(?)"
        fuel_params.append(end_date)
    fuel_records = query_all(fuel_sql, fuel_params)

    # -------------------------------------------------------------
    # 1. Fleet Summary & Utilisation
    # -------------------------------------------------------------
    total_vehicles = len(vehicles)
    active_vehicles = sum(1 for v in vehicles if v["operational_status"] in ("Active", "Assigned"))
    idle_vehicles = sum(1 for v in vehicles if v["operational_status"] == "Idle")
    maintenance_vehicles = sum(1 for v in vehicles if v["operational_status"] == "In Maintenance")
    operational_fleet = max(1, total_vehicles - maintenance_vehicles)
    fleet_utilisation_pct = round((active_vehicles / total_vehicles) * 100.0, 1) if total_vehicles else 0.0
    operational_utilisation_pct = round((active_vehicles / operational_fleet) * 100.0, 1) if total_vehicles else 0.0

    fleet_summary = {
        "total_vehicles": total_vehicles,
        "active_vehicles": active_vehicles,
        "available_vehicles": idle_vehicles,
        "maintenance_vehicles": maintenance_vehicles,
        "fleet_utilisation_pct": fleet_utilisation_pct,
        "operational_utilisation_pct": operational_utilisation_pct
    }

    # -------------------------------------------------------------
    # 2. Driver Summary
    # -------------------------------------------------------------
    total_drivers = len(drivers)
    available_drivers = sum(1 for d in drivers if d["status"] == "Available")
    on_trip_drivers = sum(1 for d in drivers if d["status"] in ("On Duty", "On Trip"))
    off_duty_drivers = sum(1 for d in drivers if d["status"] == "Off Duty")

    driver_summary = {
        "total_drivers": total_drivers,
        "available_drivers": available_drivers,
        "on_trip_drivers": on_trip_drivers,
        "off_duty_drivers": off_duty_drivers
    }

    # -------------------------------------------------------------
    # 3. Trip Performance & Distance Analytics
    # -------------------------------------------------------------
    trip_counts = {
        "total": len(trips),
        "completed": sum(1 for t in trips if t["status"] == "Completed"),
        "ongoing": sum(1 for t in trips if t["status"] in ("In Transit", "Scheduled")),
        "in_transit": sum(1 for t in trips if t["status"] == "In Transit"),
        "scheduled": sum(1 for t in trips if t["status"] == "Scheduled"),
        "delayed": sum(1 for t in trips if t["status"] == "Delayed"),
        "cancelled": sum(1 for t in trips if t["status"] == "Cancelled")
    }

    vehicle_distance_map = defaultdict(lambda: {"registration_number": "", "distance_km": 0.0, "trips": 0})
    for t in trips:
        vid = t["vehicle_id"]
        vehicle_distance_map[vid]["registration_number"] = t.get("registration_number") or f"VEH-{vid}"
        vehicle_distance_map[vid]["distance_km"] = round(
            vehicle_distance_map[vid]["distance_km"] + float(t.get("distance_km") or 0.0), 2
        )
        vehicle_distance_map[vid]["trips"] += 1

    # Add odometer/refuel distance when trips have 0 recorded distance
    total_trip_distance = round(sum(float(t.get("distance_km") or 0.0) for t in trips), 2)
    distance_by_vehicle = sorted(
        vehicle_distance_map.values(),
        key=lambda x: x["distance_km"],
        reverse=True
    )

    # -------------------------------------------------------------
    # 4. Delivery Performance
    # -------------------------------------------------------------
    delivered_shipments = [s for s in shipments if s["status"] == "Delivered"]
    delayed_shipments = [s for s in shipments if s["status"] == "Delayed" or s.get("is_delayed")]
    on_time_deliveries = sum(1 for s in delivered_shipments if not s.get("is_delayed"))
    total_evaluated = len(delivered_shipments) + sum(1 for s in shipments if s["status"] == "Delayed")
    on_time_pct = round((on_time_deliveries / total_evaluated) * 100.0, 1) if total_evaluated else 100.0

    delivery_performance = {
        "total_shipments": len(shipments),
        "delivered": len(delivered_shipments),
        "on_time_deliveries": on_time_deliveries,
        "delayed_deliveries": len(delayed_shipments),
        "in_transit": sum(1 for s in shipments if s["status"] == "In Transit"),
        "on_time_pct": on_time_pct
    }

    # -------------------------------------------------------------
    # 5. Driver-Wise Performance
    # -------------------------------------------------------------
    driver_perf_map = {}
    for d in drivers:
        driver_perf_map[d["id"]] = {
            "driver_id": d["id"],
            "driver_name": d["full_name"],
            "status": d["status"],
            "completed_trips": 0,
            "active_trips": 0,
            "distance_km": 0.0,
            "successful_deliveries": 0,
            "delayed_deliveries": 0
        }

    for t in trips:
        did = t["driver_id"]
        if did not in driver_perf_map:
            continue
        if t["status"] == "Completed":
            driver_perf_map[did]["completed_trips"] += 1
        elif t["status"] in ("In Transit", "Scheduled", "Delayed"):
            driver_perf_map[did]["active_trips"] += 1
        driver_perf_map[did]["distance_km"] = round(
            driver_perf_map[did]["distance_km"] + float(t.get("distance_km") or 0.0), 2
        )

    for s in shipments:
        did = s.get("driver_id")
        if not did or did not in driver_perf_map:
            continue
        if s["status"] == "Delivered" and not s.get("is_delayed"):
            driver_perf_map[did]["successful_deliveries"] += 1
        elif s["status"] == "Delayed" or s.get("is_delayed"):
            driver_perf_map[did]["delayed_deliveries"] += 1

    driver_performance = sorted(
        driver_perf_map.values(),
        key=lambda x: (x["completed_trips"], x["successful_deliveries"]),
        reverse=True
    )

    # -------------------------------------------------------------
    # 6. Maintenance Analytics
    # -------------------------------------------------------------
    maint_completed = sum(1 for m in maintenance if m["status"] == "Completed")
    maint_pending = sum(1 for m in maintenance if m["status"] in ("Scheduled", "In Progress"))
    maint_overdue = sum(1 for a in alerts if a["status"] == "Overdue")
    maint_upcoming = sum(1 for a in alerts if a["status"] == "Upcoming")
    total_maint_expense = round(
        sum(float(m.get("actual_cost") or m.get("estimated_cost") or 0.0) for m in maintenance if m["status"] != "Cancelled"),
        2
    )

    maint_by_vehicle = defaultdict(lambda: {"registration_number": "", "count": 0, "total_cost": 0.0})
    for m in maintenance:
        vid = m["vehicle_id"]
        maint_by_vehicle[vid]["registration_number"] = m.get("registration_number") or f"VEH-{vid}"
        maint_by_vehicle[vid]["count"] += 1
        if m["status"] != "Cancelled":
            maint_by_vehicle[vid]["total_cost"] = round(
                maint_by_vehicle[vid]["total_cost"] + float(m.get("actual_cost") or m.get("estimated_cost") or 0.0), 2
            )

    maintenance_analytics = {
        "total_records": len(maintenance),
        "completed": maint_completed,
        "pending": maint_pending,
        "overdue": maint_overdue,
        "upcoming_alerts": maint_upcoming,
        "total_expense": total_maint_expense,
        "by_vehicle": sorted(maint_by_vehicle.values(), key=lambda x: x["total_cost"], reverse=True)
    }

    # -------------------------------------------------------------
    # 7. Fuel Monitoring Analytics
    # -------------------------------------------------------------
    total_fuel_liters = round(sum(float(f["quantity_liters"]) for f in fuel_records), 2)
    total_fuel_cost = round(sum(float(f["total_cost"]) for f in fuel_records), 2)
    efficiencies = [float(f["fuel_efficiency_kmpl"]) for f in fuel_records if float(f.get("fuel_efficiency_kmpl") or 0) > 0]
    avg_efficiency = round(sum(efficiencies) / len(efficiencies), 2) if efficiencies else 0.0

    fuel_by_vehicle_map = defaultdict(lambda: {
        "registration_number": "",
        "fuel_type": "",
        "total_liters": 0.0,
        "total_cost": 0.0,
        "distance_km": 0.0,
        "efficiency_kmpl": 0.0
    })
    for f in fuel_records:
        vid = f["vehicle_id"]
        entry = fuel_by_vehicle_map[vid]
        entry["registration_number"] = f.get("registration_number") or f"VEH-{vid}"
        entry["fuel_type"] = f.get("fuel_type", "Diesel")
        entry["total_liters"] = round(entry["total_liters"] + float(f["quantity_liters"]), 2)
        entry["total_cost"] = round(entry["total_cost"] + float(f["total_cost"]), 2)
        entry["distance_km"] = round(entry["distance_km"] + float(f.get("distance_since_last_km") or 0.0), 2)
        if entry["total_liters"] > 0 and entry["distance_km"] > 0:
            entry["efficiency_kmpl"] = round(entry["distance_km"] / entry["total_liters"], 2)

    fuel_analytics = {
        "total_transactions": len(fuel_records),
        "total_liters": total_fuel_liters,
        "total_cost": total_fuel_cost,
        "avg_efficiency_kmpl": avg_efficiency,
        "by_vehicle": sorted(fuel_by_vehicle_map.values(), key=lambda x: x["total_cost"], reverse=True)
    }

    # -------------------------------------------------------------
    # 8. Operational Insights
    # -------------------------------------------------------------
    insights = []
    frequent_maint = [v for v in maint_by_vehicle.values() if v["count"] >= 2]
    if frequent_maint:
        top_v = frequent_maint[0]
        insights.append({
            "severity": "warning",
            "category": "Maintenance Frequency",
            "message": f"Vehicle {top_v['registration_number']} has {top_v['count']} maintenance logs (${top_v['total_cost']:,.2f} total cost). Consider preventative inspection."
        })

    delayed_drivers = [d for d in driver_performance if d["delayed_deliveries"] >= 1]
    if delayed_drivers:
        top_d = sorted(delayed_drivers, key=lambda x: x["delayed_deliveries"], reverse=True)[0]
        insights.append({
            "severity": "info",
            "category": "Driver Delivery Delay",
            "message": f"Driver {top_d['driver_name']} recorded {top_d['delayed_deliveries']} delayed delivery(s). Review route congestion on assigned corridors."
        })

    high_fuel_vehicles = sorted(fuel_by_vehicle_map.values(), key=lambda x: x["total_cost"], reverse=True)
    if high_fuel_vehicles:
        top_f = high_fuel_vehicles[0]
        insights.append({
            "severity": "info",
            "category": "Fuel Expenditure",
            "message": f"Highest fuel spend: {top_f['registration_number']} (${top_f['total_cost']:,.2f} across {top_f['total_liters']} L)."
        })

    route_delay_map = defaultdict(int)
    for s in delayed_shipments:
        corridor = f"{s['origin']} -> {s['destination']}"
        route_delay_map[corridor] += 1
    if route_delay_map:
        worst_route, cnt = max(route_delay_map.items(), key=lambda x: x[1])
        insights.append({
            "severity": "danger",
            "category": "Route Bottleneck",
            "message": f"Corridor '{worst_route}' experienced {cnt} delayed shipment(s). Traffic-Avoidance routing recommended."
        })

    return {
        "fleet_summary": fleet_summary,
        "driver_summary": driver_summary,
        "trip_performance": trip_counts,
        "delivery_performance": delivery_performance,
        "driver_performance": driver_performance,
        "maintenance_analytics": maintenance_analytics,
        "distance_analytics": {
            "total_distance_km": total_trip_distance,
            "by_vehicle": distance_by_vehicle
        },
        "fuel_analytics": fuel_analytics,
        "operational_insights": insights
    }
