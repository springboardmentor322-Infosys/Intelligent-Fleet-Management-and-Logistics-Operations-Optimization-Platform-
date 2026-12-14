"""
FleetFlow - Milestone 2 Route Optimization & Traffic-Aware Routing Routes
Implements:
- 4-strategy route evaluation: Shortest, Fastest, Traffic-Avoidance, Fuel-Efficient
- Traffic-aware route refresh and alternative recommendation
- Applying reroutes to active trips with automatic ETA recalculation
"""
import json
from flask import Blueprint, request, jsonify, g
from backend.database import query_all, query_one, execute_write
from backend.auth import jwt_required, roles_required
from backend.config import ROLE_ADMIN, ROLE_FLEET_MANAGER, ROLE_DISPATCHER
from backend.services.routing_service import (
    build_route_alternatives,
    evaluate_traffic_reroute,
    calculate_eta_timestamp
)
from backend.services.realtime_service import broadcast_tracking_event

route_bp = Blueprint("routes", __name__, url_prefix="/api/routes")


@route_bp.route("", methods=["GET"])
@jwt_required
def list_routes():
    """List saved route records."""
    rows = query_all("SELECT * FROM routes ORDER BY id DESC LIMIT 60")
    for r in rows:
        try:
            r["waypoints"] = json.loads(r.get("waypoints_json") or "[]")
        except Exception:
            r["waypoints"] = []
    return jsonify({
        "success": True,
        "count": len(rows),
        "routes": rows
    })


@route_bp.route("/plan", methods=["POST"])
@jwt_required
def plan_routes():
    """
    Evaluate 4 route alternatives between origin and destination, persist them
    to the routes table, and return comparison metrics + map polylines.
    """
    data = request.get_json() or {}
    origin = data.get("origin", "").strip()
    destination = data.get("destination", "").strip()

    if not origin or not destination:
        return jsonify({
            "success": False,
            "error": "Both origin and destination are required"
        }), 400

    alternatives = build_route_alternatives(origin, destination)
    saved_routes = []

    for opt in alternatives:
        res = execute_write(
            """
            INSERT INTO routes (
                route_code, origin, destination, origin_lat, origin_lng,
                dest_lat, dest_lng, route_type, distance_km, base_duration_min,
                traffic_delay_min, estimated_duration_min, estimated_fuel_liters,
                traffic_level, waypoints_json, is_recommended
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                opt["route_code"],
                opt["origin"],
                opt["destination"],
                opt["origin_lat"],
                opt["origin_lng"],
                opt["dest_lat"],
                opt["dest_lng"],
                opt["route_type"],
                opt["distance_km"],
                opt["base_duration_min"],
                opt["traffic_delay_min"],
                opt["estimated_duration_min"],
                opt["estimated_fuel_liters"],
                opt["traffic_level"],
                opt["waypoints_json"],
                opt["is_recommended"]
            )
        )
        opt["id"] = res["last_row_id"]
        saved_routes.append(opt)

    return jsonify({
        "success": True,
        "origin": origin,
        "destination": destination,
        "routes": saved_routes
    })


@route_bp.route("/traffic-refresh", methods=["POST"])
@jwt_required
def refresh_traffic():
    """
    Evaluate real-time traffic conditions for a trip or route and recommend
    an alternative route when congestion reduces efficiency.
    """
    data = request.get_json() or {}
    trip_id = data.get("trip_id")
    route_id = data.get("route_id")
    traffic_spike = int(data.get("traffic_spike", 35))

    current_route = None
    trip = None

    if trip_id:
        trip = query_one("SELECT * FROM trips WHERE id = ?", (trip_id,))
        if not trip:
            return jsonify({"success": False, "error": f"Trip ID {trip_id} not found"}), 404
        if trip.get("route_id"):
            current_route = query_one("SELECT * FROM routes WHERE id = ?", (trip["route_id"],))
        if not current_route:
            current_route = {
                "id": None,
                "origin": trip["origin"],
                "destination": trip["destination"],
                "route_type": "Shortest Route"
            }
    elif route_id:
        current_route = query_one("SELECT * FROM routes WHERE id = ?", (route_id,))
        if not current_route:
            return jsonify({"success": False, "error": f"Route ID {route_id} not found"}), 404
    else:
        origin = data.get("origin", "").strip()
        destination = data.get("destination", "").strip()
        if not origin or not destination:
            return jsonify({"success": False, "error": "Provide trip_id, route_id, or origin & destination"}), 400
        current_route = {
            "id": None,
            "origin": origin,
            "destination": destination,
            "route_type": data.get("route_type", "Shortest Route")
        }

    evaluation = evaluate_traffic_reroute(current_route, traffic_spike=traffic_spike)

    # Persist the recommended alternative route so it can be applied cleanly
    rec = evaluation["recommended_alternative"]
    res = execute_write(
        """
        INSERT INTO routes (
            route_code, origin, destination, origin_lat, origin_lng,
            dest_lat, dest_lng, route_type, distance_km, base_duration_min,
            traffic_delay_min, estimated_duration_min, estimated_fuel_liters,
            traffic_level, waypoints_json, is_recommended
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        """,
        (
            rec["route_code"],
            rec["origin"],
            rec["destination"],
            rec["origin_lat"],
            rec["origin_lng"],
            rec["dest_lat"],
            rec["dest_lng"],
            rec["route_type"],
            rec["distance_km"],
            rec["base_duration_min"],
            rec["traffic_delay_min"],
            rec["estimated_duration_min"],
            rec["estimated_fuel_liters"],
            rec["traffic_level"],
            rec["waypoints_json"]
        )
    )
    rec["id"] = res["last_row_id"]

    return jsonify({
        "success": True,
        "trip_id": trip_id,
        "evaluation": evaluation
    })


@route_bp.route("/apply-reroute", methods=["POST"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER, ROLE_DISPATCHER)
def apply_reroute():
    """
    Accept a traffic-aware alternative route for a trip, update trip & shipment ETAs,
    and record the change in route_changes.
    """
    data = request.get_json() or {}
    trip_id = data.get("trip_id")
    new_route_id = data.get("new_route_id")
    reason = data.get("reason", "Traffic-aware route optimization accepted").strip()
    time_saved_min = float(data.get("time_saved_min", 0))

    if not trip_id or not new_route_id:
        return jsonify({"success": False, "error": "trip_id and new_route_id are required"}), 400

    trip = query_one("SELECT * FROM trips WHERE id = ?", (trip_id,))
    if not trip:
        return jsonify({"success": False, "error": f"Trip ID {trip_id} not found"}), 404

    new_route = query_one("SELECT * FROM routes WHERE id = ?", (new_route_id,))
    if not new_route:
        return jsonify({"success": False, "error": f"Route ID {new_route_id} not found"}), 404

    old_route_id = trip.get("route_id")
    new_eta = calculate_eta_timestamp(new_route["estimated_duration_min"])

    execute_write(
        """
        UPDATE trips
        SET route_id = ?, distance_km = ?, estimated_duration_min = ?, eta = ?,
            traffic_status = ?
        WHERE id = ?
        """,
        (
            new_route_id,
            new_route["distance_km"],
            new_route["estimated_duration_min"],
            new_eta,
            f"Rerouted ({new_route['route_type']})",
            trip_id
        )
    )

    # Propagate updated ETA to all active/assigned shipments on this trip
    execute_write(
        """
        UPDATE shipments
        SET eta = ?, updated_at = CURRENT_TIMESTAMP
        WHERE trip_id = ? AND status IN ('Assigned', 'In Transit', 'Delayed')
        """,
        (new_eta, trip_id)
    )

    actor = f"{g.current_user.get('username')} ({g.current_user.get('role')})"
    execute_write(
        """
        INSERT INTO route_changes (trip_id, old_route_id, new_route_id, reason, time_saved_min, changed_by)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (trip_id, old_route_id, new_route_id, reason, time_saved_min, actor)
    )

    broadcast_tracking_event(
        "eta_update",
        {
            "trip_id": trip_id,
            "trip_code": trip["trip_code"],
            "new_route_id": new_route_id,
            "route_type": new_route["route_type"],
            "new_eta": new_eta,
            "time_saved_min": time_saved_min
        }
    )

    return jsonify({
        "success": True,
        "message": f"Trip {trip['trip_code']} rerouted via {new_route['route_type']}",
        "new_eta": new_eta,
        "distance_km": new_route["distance_km"],
        "estimated_duration_min": new_route["estimated_duration_min"]
    })
