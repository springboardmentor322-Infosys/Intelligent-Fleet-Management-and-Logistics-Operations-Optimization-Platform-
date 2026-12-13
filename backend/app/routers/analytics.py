from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func
from ..database import get_db
from ..models import Vehicle, Driver, Shipment, MaintenanceRecord, RoutePlan
from ..auth import get_current_user

router = APIRouter(prefix="/analytics", tags=["Analytics Dashboard Module"])

@router.get("/dashboard-kpis")
def get_dashboard_kpis(db: Session = Depends(get_db), user = Depends(get_current_user)):
    total_v = db.query(Vehicle).count()
    active_v = db.query(Vehicle).filter(Vehicle.status == "On Trip").count()
    available_v = db.query(Vehicle).filter(Vehicle.status == "Available").count()
    maintenance_v = db.query(Vehicle).filter(Vehicle.status == "Maintenance").count()

    total_s = db.query(Shipment).count()
    in_transit_s = db.query(Shipment).filter(Shipment.status == "In Transit").count()
    delivered_s = db.query(Shipment).filter(Shipment.status == "Delivered").count()
    delayed_s = db.query(Shipment).filter(Shipment.status == "Delayed").count()

    total_d = db.query(Driver).count()
    active_d = db.query(Driver).filter(Driver.status == "Active").count()

    avg_fuel = db.query(func.avg(Vehicle.fuel_level)).scalar() or 0.0
    avg_driver_perf = db.query(func.avg(Driver.performance_score)).scalar() or 0.0

    utilization_rate = round((active_v / total_v * 100), 1) if total_v > 0 else 0.0
    delivery_rate = round((delivered_s / total_s * 100), 1) if total_s > 0 else 0.0

    return {
        "fleet": {
            "total_vehicles": total_v,
            "active_vehicles": active_v,
            "available_vehicles": available_v,
            "maintenance_vehicles": maintenance_v,
            "utilization_rate": utilization_rate,
            "average_fuel_level": round(float(avg_fuel), 1)
        },
        "logistics": {
            "total_shipments": total_s,
            "in_transit": in_transit_s,
            "delivered": delivered_s,
            "delayed": delayed_s,
            "on_time_delivery_rate": delivery_rate
        },
        "drivers": {
            "total_drivers": total_d,
            "active_drivers": active_d,
            "average_performance": round(float(avg_driver_perf), 1)
        }
    }

@router.get("/fuel-trends")
def get_fuel_trends(user = Depends(get_current_user)):
    return [
        {"month": "May", "consumption_liters": 4350, "cost_inr": 428000, "efficiency_kml": 4.2},
        {"month": "Jun", "consumption_liters": 4120, "cost_inr": 405000, "efficiency_kml": 4.4},
        {"month": "Jul", "consumption_liters": 4680, "cost_inr": 461000, "efficiency_kml": 4.1},
        {"month": "Aug", "consumption_liters": 4290, "cost_inr": 422000, "efficiency_kml": 4.5},
        {"month": "Sep", "consumption_liters": 3890, "cost_inr": 383000, "efficiency_kml": 4.8},
        {"month": "Oct", "consumption_liters": 3650, "cost_inr": 359500, "efficiency_kml": 5.1}
    ]

@router.get("/delivery-metrics")
def get_delivery_metrics(db: Session = Depends(get_db), user = Depends(get_current_user)):
    statuses = ["Created", "Assigned", "In Transit", "Delayed", "Delivered", "Cancelled"]
    breakdown = []
    for st in statuses:
        cnt = db.query(Shipment).filter(Shipment.status == st).count()
        breakdown.append({"status": st, "count": cnt})
    return breakdown

@router.get("/driver-rankings")
def get_driver_rankings(db: Session = Depends(get_db), user = Depends(get_current_user)):
    drivers = db.query(Driver).order_by(Driver.performance_score.desc()).limit(10).all()
    return [
        {
            "id": d.id,
            "name": d.name,
            "license": d.license_number,
            "performance": d.performance_score,
            "attendance": d.attendance_rate,
            "safety_rating": d.safety_rating,
            "vehicle": d.assigned_vehicle,
            "trips": d.total_trips
        }
        for d in drivers
    ]

@router.get("/route-efficiency")
def get_route_efficiency(db: Session = Depends(get_db), user = Depends(get_current_user)):
    routes = db.query(RoutePlan).all()
    if not routes:
        return [
            {"route": "Vijayawada → Hyderabad", "efficiency_score": 94, "avg_speed": 72},
            {"route": "Guntur → Chennai", "efficiency_score": 88, "avg_speed": 66},
            {"route": "Hyderabad → Bengaluru", "efficiency_score": 82, "avg_speed": 70},
            {"route": "Vizag → Vijayawada", "efficiency_score": 91, "avg_speed": 68}
        ]
    return [
        {
            "route": r.name,
            "type": r.optimization_type,
            "distance": f"{r.distance_km} km",
            "eta": r.eta,
            "traffic": r.traffic_level,
            "efficiency_score": 95 if r.optimization_type == "Fuel Efficient" else (90 if r.optimization_type == "Fastest" else 85)
        }
        for r in routes
    ]
