import json
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional, Literal
from ..database import get_db
from ..models import RoutePlan, Notification
from ..schemas import RouteCreate, RouteResponse
from ..services.optimizer import optimize_route
from ..auth import get_current_user

router = APIRouter(prefix="/routes", tags=["Route Optimization Module"])

# Common Indian cities coordinates for route calculations
CITY_COORDINATES = {
    "Hyderabad": (17.3850, 78.4867),
    "Vijayawada": (16.5062, 80.6480),
    "Guntur": (16.3067, 80.4365),
    "Chennai": (13.0827, 80.2707),
    "Bengaluru": (12.9716, 77.5946),
    "Visakhapatnam": (17.6868, 83.2185),
    "Mumbai": (19.0760, 72.8777),
    "Delhi": (28.6139, 77.2090),
    "Pune": (18.5204, 73.8567)
}

@router.get("", response_model=List[RouteResponse])
def get_routes(
    optimization_type: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user = Depends(get_current_user)
):
    query = db.query(RoutePlan)
    if optimization_type:
        query = query.filter(RoutePlan.optimization_type == optimization_type)
    return query.order_by(RoutePlan.id.desc()).all()

@router.get("/{route_id}", response_model=RouteResponse)
def get_route(route_id: int, db: Session = Depends(get_db), user = Depends(get_current_user)):
    r = db.query(RoutePlan).filter(RoutePlan.id == route_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Route not found")
    return r

@router.post("/optimize")
def calculate_optimized_route(
    origin: str = Query(..., examples=["Vijayawada"]),
    destination: str = Query(..., examples=["Hyderabad"]),
    strategy: Literal["Shortest", "Fastest", "Traffic Avoidance", "Fuel Efficient"] = Query("Fastest"),
    save: bool = Query(False),
    db: Session = Depends(get_db),
    user = Depends(get_current_user)
):
    orig_coords = CITY_COORDINATES.get(origin, (16.5062, 80.6480))
    dest_coords = CITY_COORDINATES.get(destination, (17.3850, 78.4867))

    plan = optimize_route(origin, destination, orig_coords, dest_coords, strategy)

    if save:
        code = f"RT-{len(db.query(RoutePlan).all()) + 101}"
        db_route = RoutePlan(
            route_code=code,
            name=f"{origin} → {destination} ({strategy})",
            origin=origin,
            destination=destination,
            optimization_type=strategy,
            distance_km=plan["distance_km"],
            eta=plan["eta"],
            traffic_level="Heavy" if strategy == "Shortest" else ("Low" if strategy == "Traffic Avoidance" else "Moderate"),
            fuel_estimate_liters=plan["fuel_estimate_liters"],
            cost_estimate=plan["cost_estimate"],
            status="Optimized",
            waypoints_json=json.dumps(plan["waypoints"])
        )
        db.add(db_route)
        db.commit()
        db.refresh(db_route)
        plan["saved_route_id"] = db_route.id
        plan["route_code"] = db_route.route_code

    return plan

@router.post("/{route_id}/recalculate")
def recalculate_route(
    route_id: int,
    db: Session = Depends(get_db),
    user = Depends(get_current_user)
):
    r = db.query(RoutePlan).filter(RoutePlan.id == route_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Route not found")

    # Shift strategy dynamically to Traffic Avoidance or Fastest
    new_strategy = "Traffic Avoidance" if r.optimization_type != "Traffic Avoidance" else "Fuel Efficient"
    orig_coords = CITY_COORDINATES.get(r.origin, (16.5062, 80.6480))
    dest_coords = CITY_COORDINATES.get(r.destination, (17.3850, 78.4867))
    new_plan = optimize_route(r.origin, r.destination, orig_coords, dest_coords, new_strategy)

    r.optimization_type = new_strategy
    r.distance_km = new_plan["distance_km"]
    r.eta = new_plan["eta"]
    r.fuel_estimate_liters = new_plan["fuel_estimate_liters"]
    r.cost_estimate = new_plan["cost_estimate"]
    r.status = "Recalculated"
    r.waypoints_json = json.dumps(new_plan["waypoints"])
    
    # Send route change alert
    notif = Notification(
        title="Route Recalculated",
        message=f"Route {r.route_code} ({r.name}) recalculated using {new_strategy} to bypass corridor delays.",
        category="route",
        channel="push",
        severity="warning"
    )
    db.add(notif)
    db.commit()
    db.refresh(r)
    return r
