"""
FleetFlow - Milestone 2 GPS Tracking, Simulated Pings & Real-Time Stream Routes
Implements:
- Incoming GPS LocationPing validation & storage
- Latest vehicle locations joined with active trips & ETAs
- Simulated GPS step & auto-simulation toggle
- Authenticated Server-Sent Events (SSE) stream alongside RFC 6455 WebSockets
"""
import json
import queue
from datetime import datetime, timezone
from flask import Blueprint, request, jsonify, Response, stream_with_context
from backend.database import query_all, query_one, execute_write
from backend.auth import jwt_required, verify_access_token
from backend.services.realtime_service import (
    broadcast_tracking_event,
    subscribe_sse,
    unsubscribe_sse,
    get_realtime_status
)
from backend.services.routing_service import calculate_eta_timestamp
from backend.services.scheduler_service import simulate_gps_step, set_auto_gps_simulation

tracking_bp = Blueprint("tracking", __name__, url_prefix="/api/tracking")


@tracking_bp.route("/ping", methods=["POST"])
@jwt_required
def ingest_location_ping():
    """
    Receive incoming GPS coordinate ping (real or simulated), validate it,
    persist to location_pings, update ETA if needed, and broadcast to live clients.
    """
    data = request.get_json() or {}
    vehicle_id = data.get("vehicle_id")
    trip_id = data.get("trip_id")
    is_simulated = 1 if data.get("is_simulated", True) else 0

    try:
        lat = float(data.get("latitude"))
        lng = float(data.get("longitude"))
        speed = float(data.get("speed_kmh", 0.0))
        heading = float(data.get("heading_deg", 0.0))
    except (TypeError, ValueError):
        return jsonify({
            "success": False,
            "error": "latitude, longitude, and numeric speed_kmh are required"
        }), 400

    if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lng <= 180.0) or speed < 0:
        return jsonify({
            "success": False,
            "error": "GPS coordinates out of valid range (-90..90, -180..180) or negative speed"
        }), 400

    vehicle = query_one("SELECT id, registration_number, operational_status FROM vehicles WHERE id = ?", (vehicle_id,))
    if not vehicle:
        return jsonify({"success": False, "error": f"Vehicle ID {vehicle_id} not found"}), 404

    # Auto-detect active trip for this vehicle if trip_id omitted
    active_trip = None
    if trip_id:
        active_trip = query_one("SELECT * FROM trips WHERE id = ?", (trip_id,))
    else:
        active_trip = query_one(
            "SELECT * FROM trips WHERE vehicle_id = ? AND status IN ('In Transit', 'Scheduled', 'Delayed') ORDER BY id DESC LIMIT 1",
            (vehicle_id,)
        )
        if active_trip:
            trip_id = active_trip["id"]

    res = execute_write(
        """
        INSERT INTO location_pings (vehicle_id, trip_id, latitude, longitude, speed_kmh, heading_deg, is_simulated)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (vehicle_id, trip_id, lat, lng, speed, heading, is_simulated)
    )

    new_eta = active_trip.get("eta") if active_trip else None
    if active_trip and speed > 5:
        rem_min = max(5.0, round((float(active_trip.get("distance_km") or 60.0) * 0.5 / speed) * 60.0, 1))
        new_eta = calculate_eta_timestamp(rem_min)
        execute_write("UPDATE trips SET eta = ? WHERE id = ?", (new_eta, active_trip["id"]))

    recorded_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    payload = {
        "ping_id": res["last_row_id"],
        "vehicle_id": vehicle_id,
        "registration_number": vehicle["registration_number"],
        "trip_id": trip_id,
        "trip_code": active_trip["trip_code"] if active_trip else None,
        "latitude": lat,
        "longitude": lng,
        "speed_kmh": speed,
        "heading_deg": heading,
        "eta": new_eta,
        "is_simulated": bool(is_simulated),
        "recorded_at": recorded_at
    }
    broadcast_tracking_event("location_update", payload)

    return jsonify({
        "success": True,
        "message": "GPS location ping recorded and published",
        "ping": payload
    }), 201


@tracking_bp.route("/latest", methods=["GET"])
@jwt_required
def get_latest_locations():
    """Retrieve the latest GPS location ping for every vehicle."""
    rows = query_all(
        """
        SELECT
            v.id AS vehicle_id,
            v.registration_number,
            v.vehicle_type,
            v.operational_status,
            d.full_name AS driver_name,
            t.id AS trip_id,
            t.trip_code,
            t.origin,
            t.destination,
            t.status AS trip_status,
            t.eta,
            r.waypoints_json,
            lp.latitude,
            lp.longitude,
            lp.speed_kmh,
            lp.heading_deg,
            lp.is_simulated,
            lp.recorded_at
        FROM vehicles v
        LEFT JOIN drivers d ON v.assigned_driver_id = d.id
        LEFT JOIN trips t ON t.id = (
            SELECT id FROM trips t2
            WHERE t2.vehicle_id = v.id AND t2.status IN ('In Transit', 'Scheduled', 'Delayed')
            ORDER BY t2.id DESC LIMIT 1
        )
        LEFT JOIN routes r ON t.route_id = r.id
        LEFT JOIN location_pings lp ON lp.id = (
            SELECT id FROM location_pings lp2
            WHERE lp2.vehicle_id = v.id
            ORDER BY lp2.id DESC LIMIT 1
        )
        ORDER BY v.id ASC
        """
    )

    for r in rows:
        try:
            r["waypoints"] = json.loads(r.get("waypoints_json") or "[]")
        except Exception:
            r["waypoints"] = []

    return jsonify({
        "success": True,
        "count": len(rows),
        "vehicles": rows,
        "realtime": get_realtime_status()
    })


@tracking_bp.route("/history/<int:vehicle_id>", methods=["GET"])
@jwt_required
def get_vehicle_gps_history(vehicle_id):
    """Retrieve recent GPS breadcrumbs for a specific vehicle."""
    pings = query_all(
        """
        SELECT * FROM location_pings
        WHERE vehicle_id = ?
        ORDER BY id DESC LIMIT 50
        """,
        (vehicle_id,)
    )
    return jsonify({
        "success": True,
        "vehicle_id": vehicle_id,
        "count": len(pings),
        "pings": pings
    })


@tracking_bp.route("/simulate-step", methods=["POST"])
@jwt_required
def trigger_simulation_step():
    """Manually trigger one simulated GPS movement tick for active trips."""
    result = simulate_gps_step()
    return jsonify({
        "success": True,
        "result": result
    })


@tracking_bp.route("/auto-simulate", methods=["POST"])
@jwt_required
def toggle_auto_simulation():
    """Enable or disable background simulated GPS updates."""
    data = request.get_json() or {}
    enabled = bool(data.get("enabled", True))
    state = set_auto_gps_simulation(enabled)
    return jsonify({
        "success": True,
        "auto_gps_simulation": state
    })


@tracking_bp.route("/stream", methods=["GET"])
def stream_tracking():
    """
    Authenticated Server-Sent Events (SSE) endpoint for real-time vehicle tracking.
    Supports JWT via ?token=... query parameter or Authorization Bearer header.
    """
    token = request.args.get("token", "").strip()
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:].strip()

    if not token:
        return jsonify({"success": False, "error": "Authentication token required"}), 401

    try:
        user = verify_access_token(token)
    except ValueError as exc:
        return jsonify({"success": False, "error": str(exc)}), 401

    sub_queue = subscribe_sse()

    def event_stream():
        try:
            hello = json.dumps({
                "event": "connected",
                "user": user.get("username"),
                "role": user.get("role")
            })
            yield f"data: {hello}\n\n"
            while True:
                try:
                    msg = sub_queue.get(timeout=15)
                    yield f"data: {msg}\n\n"
                except queue.Empty:
                    yield ": keepalive\n\n"
        finally:
            unsubscribe_sse(sub_queue)

    return Response(
        stream_with_context(event_stream()),
        mimetype="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no"
        }
    )
