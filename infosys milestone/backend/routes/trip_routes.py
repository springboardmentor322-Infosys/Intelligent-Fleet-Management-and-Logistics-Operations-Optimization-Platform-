"""
FleetFlow - Milestone 2 Trip Scheduling & ETA Management Routes
Implements:
- Trip scheduling connecting one vehicle, one driver, and one route
- Conflict validation preventing overlapping vehicle/driver assignments or maintenance vehicles
- Associating shipments with scheduled trips
- Trip lifecycle transitions & ETA recalculation
"""
import json
from datetime import datetime, timezone
from flask import Blueprint, request, jsonify, g
from backend.database import query_all, query_one, execute_write
from backend.auth import jwt_required, roles_required
from backend.config import ROLE_ADMIN, ROLE_FLEET_MANAGER, ROLE_DISPATCHER, ROLE_DRIVER
from backend.services.routing_service import build_route_alternatives, calculate_eta_timestamp
from backend.services.realtime_service import broadcast_tracking_event

trip_bp = Blueprint("trips", __name__, url_prefix="/api/trips")

VALID_TRIP_STATUSES = ["Scheduled", "In Transit", "Delayed", "Completed", "Cancelled"]


@trip_bp.route("", methods=["GET"])
@jwt_required
def list_trips():
    """List scheduled, active, delayed, completed, and cancelled trips."""
    status_filter = request.args.get("status", "").strip()
    vehicle_id = request.args.get("vehicle_id", "").strip()
    driver_id = request.args.get("driver_id", "").strip()

    sql = """
        SELECT
            t.*,
            v.registration_number AS vehicle_plate,
            v.vehicle_type,
            v.operational_status AS vehicle_status,
            d.full_name AS driver_name,
            d.phone AS driver_phone,
            r.route_code,
            r.route_type,
            r.traffic_level,
            (SELECT COUNT(*) FROM shipments s WHERE s.trip_id = t.id) AS shipment_count
        FROM trips t
        LEFT JOIN vehicles v ON t.vehicle_id = v.id
        LEFT JOIN drivers d ON t.driver_id = d.id
        LEFT JOIN routes r ON t.route_id = r.id
        WHERE 1=1
    """
    params = []

    if status_filter and status_filter.lower() != "all":
        sql += " AND LOWER(t.status) = LOWER(?)"
        params.append(status_filter)

    if vehicle_id:
        sql += " AND t.vehicle_id = ?"
        params.append(int(vehicle_id))

    if driver_id:
        sql += " AND t.driver_id = ?"
        params.append(int(driver_id))

    sql += " ORDER BY t.id DESC"
    trips = query_all(sql, params)
    return jsonify({
        "success": True,
        "count": len(trips),
        "trips": trips
    })


@trip_bp.route("/<int:trip_id>", methods=["GET"])
@jwt_required
def get_trip_details(trip_id):
    """Return detailed trip information including route waypoints, shipments, and route change logs."""
    trip = query_one(
        """
        SELECT
            t.*,
            v.registration_number AS vehicle_plate,
            v.vehicle_type,
            v.fuel_type,
            d.full_name AS driver_name,
            d.phone AS driver_phone,
            d.license_number AS driver_license,
            r.route_code,
            r.route_type,
            r.traffic_level,
            r.waypoints_json,
            r.origin_lat,
            r.origin_lng,
            r.dest_lat,
            r.dest_lng
        FROM trips t
        LEFT JOIN vehicles v ON t.vehicle_id = v.id
        LEFT JOIN drivers d ON t.driver_id = d.id
        LEFT JOIN routes r ON t.route_id = r.id
        WHERE t.id = ?
        """,
        (trip_id,)
    )
    if not trip:
        return jsonify({"success": False, "error": f"Trip ID {trip_id} not found"}), 404

    try:
        trip["waypoints"] = json.loads(trip.get("waypoints_json") or "[]")
    except Exception:
        trip["waypoints"] = []

    shipments = query_all("SELECT * FROM shipments WHERE trip_id = ? ORDER BY id DESC", (trip_id,))
    route_changes = query_all("SELECT * FROM route_changes WHERE trip_id = ? ORDER BY id DESC", (trip_id,))

    return jsonify({
        "success": True,
        "trip": trip,
        "shipments": shipments,
        "route_changes": route_changes
    })


@trip_bp.route("", methods=["POST"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER, ROLE_DISPATCHER)
def schedule_trip():
    """
    Schedule a trip connecting one vehicle, one driver, and one route.
    Validates vehicle availability (not in maintenance / no active conflicting trip)
    and driver availability (not off duty / no active conflicting trip).
    """
    data = request.get_json() or {}
    vehicle_id = data.get("vehicle_id")
    driver_id = data.get("driver_id")
    route_id = data.get("route_id")
    origin = data.get("origin", "").strip()
    destination = data.get("destination", "").strip()
    scheduled_departure = data.get("scheduled_departure") or datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    initial_status = data.get("status", "Scheduled").strip()
    notes = data.get("notes", "").strip()
    shipment_ids = data.get("shipment_ids") or []

    if initial_status not in ("Scheduled", "In Transit"):
        initial_status = "Scheduled"

    if not vehicle_id or not driver_id or not origin or not destination:
        return jsonify({
            "success": False,
            "error": "vehicle_id, driver_id, origin, and destination are required"
        }), 400

    # 1. Validate Vehicle exists and is not in maintenance
    vehicle = query_one("SELECT * FROM vehicles WHERE id = ?", (vehicle_id,))
    if not vehicle:
        return jsonify({"success": False, "error": f"Vehicle ID {vehicle_id} not found"}), 404
    if vehicle["operational_status"] == "In Maintenance":
        return jsonify({
            "success": False,
            "error": f"Vehicle {vehicle['registration_number']} is currently In Maintenance and cannot be assigned to a trip"
        }), 409

    # Check conflicting active/scheduled trip for vehicle
    vehicle_conflict = query_one(
        """
        SELECT trip_code, status FROM trips
        WHERE vehicle_id = ? AND status IN ('Scheduled', 'In Transit', 'Delayed')
        """,
        (vehicle_id,)
    )
    if vehicle_conflict:
        return jsonify({
            "success": False,
            "error": f"Vehicle {vehicle['registration_number']} already has an active/scheduled trip ({vehicle_conflict['trip_code']})"
        }), 409

    # 2. Validate Driver exists and is available
    driver = query_one("SELECT * FROM drivers WHERE id = ?", (driver_id,))
    if not driver:
        return jsonify({"success": False, "error": f"Driver ID {driver_id} not found"}), 404
    if driver["status"] == "Off Duty":
        return jsonify({
            "success": False,
            "error": f"Driver {driver['full_name']} is currently Off Duty"
        }), 409

    # Check conflicting active/scheduled trip for driver
    driver_conflict = query_one(
        """
        SELECT trip_code, status FROM trips
        WHERE driver_id = ? AND status IN ('Scheduled', 'In Transit', 'Delayed')
        """,
        (driver_id,)
    )
    if driver_conflict:
        return jsonify({
            "success": False,
            "error": f"Driver {driver['full_name']} is already assigned to active/scheduled trip ({driver_conflict['trip_code']})"
        }), 409

    # 3. Resolve or generate route
    route = None
    if route_id:
        route = query_one("SELECT * FROM routes WHERE id = ?", (route_id,))
        if not route:
            return jsonify({"success": False, "error": f"Route ID {route_id} not found"}), 404
    else:
        options = build_route_alternatives(origin, destination)
        best = next((o for o in options if o["is_recommended"]), options[0])
        r_res = execute_write(
            """
            INSERT INTO routes (
                route_code, origin, destination, origin_lat, origin_lng,
                dest_lat, dest_lng, route_type, distance_km, base_duration_min,
                traffic_delay_min, estimated_duration_min, estimated_fuel_liters,
                traffic_level, waypoints_json, is_recommended
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                best["route_code"], best["origin"], best["destination"],
                best["origin_lat"], best["origin_lng"], best["dest_lat"], best["dest_lng"],
                best["route_type"], best["distance_km"], best["base_duration_min"],
                best["traffic_delay_min"], best["estimated_duration_min"],
                best["estimated_fuel_liters"], best["traffic_level"],
                best["waypoints_json"], best["is_recommended"]
            )
        )
        route_id = r_res["last_row_id"]
        route = best
        route["id"] = route_id

    distance_km = float(route["distance_km"])
    est_duration_min = float(route["estimated_duration_min"])
    eta = calculate_eta_timestamp(est_duration_min)
    stamp = datetime.now(timezone.utc).strftime("%y%m%d%H%M%S")
    trip_code = data.get("trip_code", "").strip().upper() or f"TRIP-{stamp}"

    t_res = execute_write(
        """
        INSERT INTO trips (
            trip_code, vehicle_id, driver_id, route_id, origin, destination,
            status, scheduled_departure, eta, distance_km, estimated_duration_min,
            traffic_status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            trip_code, vehicle_id, driver_id, route_id, origin, destination,
            initial_status, scheduled_departure, eta, distance_km, est_duration_min,
            route.get("traffic_level", "Low"), notes
        )
    )
    trip_id = t_res["last_row_id"]

    # Update vehicle & driver status
    new_vehicle_status = "Active" if initial_status == "In Transit" else "Assigned"
    new_driver_status = "On Trip" if initial_status == "In Transit" else "On Duty"
    execute_write(
        "UPDATE vehicles SET assigned_driver_id = ?, operational_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        (driver_id, new_vehicle_status, vehicle_id)
    )
    execute_write("UPDATE drivers SET status = ? WHERE id = ?", (new_driver_status, driver_id))

    # Record driver assignment history
    execute_write(
        """
        INSERT INTO driver_assignments (driver_id, vehicle_id, trip_id, status, notes)
        VALUES (?, ?, ?, 'Active', ?)
        """,
        (driver_id, vehicle_id, trip_id, f"Scheduled for {trip_code}")
    )

    # Associate selected shipments if provided
    actor = f"{g.current_user.get('username')} ({g.current_user.get('role')})"
    for sid in shipment_ids:
        shp = query_one("SELECT id, status FROM shipments WHERE id = ?", (sid,))
        if shp and shp["status"] not in ("Delivered", "Cancelled"):
            new_s_status = "In Transit" if initial_status == "In Transit" else "Assigned"
            execute_write(
                "UPDATE shipments SET trip_id = ?, status = ?, eta = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (trip_id, new_s_status, eta, sid)
            )
            execute_write(
                """
                INSERT INTO shipment_history (shipment_id, previous_status, new_status, changed_by, notes)
                VALUES (?, ?, ?, ?, ?)
                """,
                (sid, shp["status"], new_s_status, actor, f"Linked to newly scheduled trip {trip_code}")
            )

    return jsonify({
        "success": True,
        "message": f"Trip {trip_code} scheduled successfully",
        "trip_id": trip_id,
        "trip_code": trip_code,
        "eta": eta,
        "route_id": route_id
    }), 201


@trip_bp.route("/<int:trip_id>/status", methods=["PUT"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER, ROLE_DISPATCHER, ROLE_DRIVER)
def update_trip_status(trip_id):
    """Update trip status and synchronize vehicle, driver, and assignment states."""
    trip = query_one("SELECT * FROM trips WHERE id = ?", (trip_id,))
    if not trip:
        return jsonify({"success": False, "error": f"Trip ID {trip_id} not found"}), 404

    data = request.get_json() or {}
    new_status = data.get("status", "").strip()
    if new_status not in VALID_TRIP_STATUSES:
        return jsonify({
            "success": False,
            "error": f"Invalid trip status '{new_status}'. Allowed: {', '.join(VALID_TRIP_STATUSES)}"
        }), 400

    arrival_time = trip.get("arrival_time")
    if new_status == "Completed":
        arrival_time = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")

    execute_write(
        "UPDATE trips SET status = ?, arrival_time = ? WHERE id = ?",
        (new_status, arrival_time, trip_id)
    )

    if new_status == "In Transit":
        execute_write("UPDATE vehicles SET operational_status = 'Active' WHERE id = ?", (trip["vehicle_id"],))
        execute_write("UPDATE drivers SET status = 'On Trip' WHERE id = ?", (trip["driver_id"],))
        execute_write(
            "UPDATE shipments SET status = 'In Transit', updated_at = CURRENT_TIMESTAMP WHERE trip_id = ? AND status = 'Assigned'",
            (trip_id,)
        )
    elif new_status in ("Completed", "Cancelled"):
        execute_write(
            "UPDATE vehicles SET operational_status = 'Idle' WHERE id = ? AND operational_status != 'In Maintenance'",
            (trip["vehicle_id"],)
        )
        execute_write("UPDATE drivers SET status = 'Available' WHERE id = ?", (trip["driver_id"],))
        execute_write(
            "UPDATE driver_assignments SET status = ?, unassigned_at = CURRENT_TIMESTAMP WHERE trip_id = ? AND status = 'Active'",
            (new_status, trip_id)
        )

    broadcast_tracking_event(
        "trip_status_update",
        {
            "trip_id": trip_id,
            "trip_code": trip["trip_code"],
            "status": new_status
        }
    )

    return jsonify({
        "success": True,
        "message": f"Trip {trip['trip_code']} status updated to {new_status}",
        "status": new_status
    })


@trip_bp.route("/<int:trip_id>/recalculate-eta", methods=["POST"])
@jwt_required
def recalculate_trip_eta(trip_id):
    """Recalculate ETA from remaining travel duration or distance/speed."""
    trip = query_one("SELECT * FROM trips WHERE id = ?", (trip_id,))
    if not trip:
        return jsonify({"success": False, "error": f"Trip ID {trip_id} not found"}), 404

    data = request.get_json() or {}
    remaining_min = data.get("remaining_duration_min")
    if remaining_min is None:
        remaining_min = float(trip.get("estimated_duration_min") or 120.0)

    new_eta = calculate_eta_timestamp(float(remaining_min))
    execute_write("UPDATE trips SET eta = ? WHERE id = ?", (new_eta, trip_id))
    execute_write(
        "UPDATE shipments SET eta = ?, updated_at = CURRENT_TIMESTAMP WHERE trip_id = ? AND status IN ('Assigned', 'In Transit', 'Delayed')",
        (new_eta, trip_id)
    )

    broadcast_tracking_event(
        "eta_update",
        {"trip_id": trip_id, "trip_code": trip["trip_code"], "new_eta": new_eta}
    )

    return jsonify({
        "success": True,
        "trip_id": trip_id,
        "eta": new_eta
    })
