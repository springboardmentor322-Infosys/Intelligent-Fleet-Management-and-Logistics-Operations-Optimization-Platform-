"""
FleetFlow - Milestone 2 Shipment Tracking & Delivery Status Monitoring Routes
Implements:
- Shipment creation & trip assignment
- Enforced status transitions: Created -> Assigned -> In Transit -> Delivered (plus Delayed, Cancelled)
- Delay detection against ETA & separate Delayed Shipments view
- Full Shipment Status History audit trail
"""
from datetime import datetime, timezone
from flask import Blueprint, request, jsonify, g
from backend.database import query_all, query_one, execute_write
from backend.auth import jwt_required, roles_required
from backend.config import (
    ROLE_ADMIN,
    ROLE_FLEET_MANAGER,
    ROLE_DISPATCHER,
    ROLE_DRIVER,
    DELAY_THRESHOLD_MINUTES
)
from backend.services.realtime_service import broadcast_tracking_event

shipment_bp = Blueprint("shipments", __name__, url_prefix="/api/shipments")

ALLOWED_SHIPMENT_TRANSITIONS = {
    "Created": ["Assigned", "Cancelled"],
    "Assigned": ["In Transit", "Delayed", "Cancelled"],
    "In Transit": ["Delivered", "Delayed", "Cancelled"],
    "Delayed": ["In Transit", "Delivered", "Cancelled"],
    "Delivered": [],
    "Cancelled": []
}


def _record_history(shipment_id: int, prev_status, new_status: str, changed_by: str, notes: str = ""):
    execute_write(
        """
        INSERT INTO shipment_history (shipment_id, previous_status, new_status, changed_by, notes)
        VALUES (?, ?, ?, ?, ?)
        """,
        (shipment_id, prev_status, new_status, changed_by, notes)
    )


@shipment_bp.route("", methods=["GET"])
@jwt_required
def list_shipments():
    """List shipments with optional status, delayed_only, and search filters."""
    status_filter = request.args.get("status", "").strip()
    delayed_only = request.args.get("delayed_only", "").lower() in ("true", "1", "yes")
    search = request.args.get("search", "").strip()

    sql = """
        SELECT
            s.*,
            t.trip_code,
            t.status AS trip_status,
            v.id AS vehicle_id,
            v.registration_number AS vehicle_plate,
            d.id AS driver_id,
            d.full_name AS driver_name
        FROM shipments s
        LEFT JOIN trips t ON s.trip_id = t.id
        LEFT JOIN vehicles v ON t.vehicle_id = v.id
        LEFT JOIN drivers d ON t.driver_id = d.id
        WHERE 1=1
    """
    params = []

    if status_filter and status_filter.lower() != "all":
        sql += " AND LOWER(s.status) = LOWER(?)"
        params.append(status_filter)

    if delayed_only:
        sql += " AND (s.status = 'Delayed' OR s.is_delayed = 1)"

    if search:
        pat = f"%{search}%"
        sql += """ AND (
            s.shipment_code LIKE ? OR
            s.origin LIKE ? OR
            s.destination LIKE ? OR
            s.customer_name LIKE ? OR
            t.trip_code LIKE ?
        )"""
        params.extend([pat, pat, pat, pat, pat])

    sql += " ORDER BY s.id DESC"
    shipments = query_all(sql, params)
    return jsonify({
        "success": True,
        "count": len(shipments),
        "shipments": shipments
    })


@shipment_bp.route("/delayed", methods=["GET"])
@jwt_required
def list_delayed_shipments():
    """Return all currently delayed or late-delivered shipments."""
    delayed = query_all(
        """
        SELECT
            s.*,
            t.trip_code,
            v.registration_number AS vehicle_plate,
            d.full_name AS driver_name
        FROM shipments s
        LEFT JOIN trips t ON s.trip_id = t.id
        LEFT JOIN vehicles v ON t.vehicle_id = v.id
        LEFT JOIN drivers d ON t.driver_id = d.id
        WHERE s.status = 'Delayed' OR s.is_delayed = 1
        ORDER BY s.updated_at DESC
        """
    )
    return jsonify({
        "success": True,
        "count": len(delayed),
        "shipments": delayed
    })


@shipment_bp.route("/<int:shipment_id>", methods=["GET"])
@jwt_required
def get_shipment_details(shipment_id):
    """Retrieve full shipment details, linked trip/vehicle/driver, and status history."""
    shipment = query_one(
        """
        SELECT
            s.*,
            t.trip_code,
            t.status AS trip_status,
            t.distance_km AS trip_distance_km,
            t.estimated_duration_min AS trip_duration_min,
            t.traffic_status AS trip_traffic_status,
            v.id AS vehicle_id,
            v.registration_number AS vehicle_plate,
            v.vehicle_type AS vehicle_type,
            d.id AS driver_id,
            d.full_name AS driver_name,
            d.phone AS driver_phone
        FROM shipments s
        LEFT JOIN trips t ON s.trip_id = t.id
        LEFT JOIN vehicles v ON t.vehicle_id = v.id
        LEFT JOIN drivers d ON t.driver_id = d.id
        WHERE s.id = ?
        """,
        (shipment_id,)
    )
    if not shipment:
        return jsonify({"success": False, "error": f"Shipment ID {shipment_id} not found"}), 404

    history = query_all(
        """
        SELECT id, previous_status, new_status, changed_by, notes, changed_at
        FROM shipment_history
        WHERE shipment_id = ?
        ORDER BY id ASC
        """,
        (shipment_id,)
    )

    return jsonify({
        "success": True,
        "shipment": shipment,
        "history": history,
        "allowed_transitions": ALLOWED_SHIPMENT_TRANSITIONS.get(shipment["status"], [])
    })


@shipment_bp.route("", methods=["POST"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER, ROLE_DISPATCHER)
def create_shipment():
    """Create a new shipment and optionally assign it to a trip."""
    data = request.get_json() or {}
    origin = data.get("origin", "").strip()
    destination = data.get("destination", "").strip()
    customer_name = data.get("customer_name", "Standard Freight Client").strip()
    notes = data.get("notes", "").strip()
    trip_id = data.get("trip_id")
    shipment_code = data.get("shipment_code", "").strip().upper()

    try:
        weight_kg = float(data.get("weight_kg", 500))
        if weight_kg <= 0:
            raise ValueError()
    except (ValueError, TypeError):
        return jsonify({"success": False, "error": "Weight must be a positive number (kg)"}), 400

    if not origin or not destination:
        return jsonify({"success": False, "error": "Origin and destination are required"}), 400

    if not shipment_code:
        stamp = datetime.now(timezone.utc).strftime("%y%m%d%H%M%S")
        shipment_code = f"SHP-{stamp}"

    existing = query_one("SELECT id FROM shipments WHERE shipment_code = ?", (shipment_code,))
    if existing:
        return jsonify({"success": False, "error": f"Shipment code '{shipment_code}' already exists"}), 409

    status = "Created"
    eta = data.get("eta")

    if trip_id:
        trip = query_one("SELECT id, status, eta FROM trips WHERE id = ?", (trip_id,))
        if not trip:
            return jsonify({"success": False, "error": f"Trip ID {trip_id} not found"}), 404
        if trip["status"] == "Cancelled":
            return jsonify({"success": False, "error": "Cannot assign shipment to a Cancelled trip"}), 400
        status = "Assigned"
        eta = eta or trip.get("eta")

    res = execute_write(
        """
        INSERT INTO shipments (shipment_code, origin, destination, weight_kg, customer_name, trip_id, status, eta, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (shipment_code, origin, destination, weight_kg, customer_name, trip_id or None, status, eta, notes)
    )
    shipment_id = res["last_row_id"]
    actor = f"{g.current_user.get('username')} ({g.current_user.get('role')})"
    _record_history(shipment_id, None, "Created", actor, "Shipment registered in FleetFlow")
    if status == "Assigned":
        _record_history(shipment_id, "Created", "Assigned", actor, f"Assigned to Trip ID {trip_id}")

    return jsonify({
        "success": True,
        "message": f"Shipment {shipment_code} created",
        "shipment_id": shipment_id,
        "shipment_code": shipment_code,
        "status": status
    }), 201


@shipment_bp.route("/<int:shipment_id>/assign-trip", methods=["POST"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER, ROLE_DISPATCHER)
def assign_shipment_to_trip(shipment_id):
    """Assign an existing shipment to a scheduled or active trip."""
    shipment = query_one("SELECT * FROM shipments WHERE id = ?", (shipment_id,))
    if not shipment:
        return jsonify({"success": False, "error": f"Shipment ID {shipment_id} not found"}), 404

    if shipment["status"] in ("Delivered", "Cancelled"):
        return jsonify({"success": False, "error": f"Cannot assign a {shipment['status']} shipment"}), 400

    data = request.get_json() or {}
    trip_id = data.get("trip_id")
    if not trip_id:
        return jsonify({"success": False, "error": "trip_id is required"}), 400

    trip = query_one("SELECT * FROM trips WHERE id = ?", (trip_id,))
    if not trip:
        return jsonify({"success": False, "error": f"Trip ID {trip_id} not found"}), 404
    if trip["status"] in ("Completed", "Cancelled"):
        return jsonify({"success": False, "error": f"Cannot assign shipment to a {trip['status']} trip"}), 400

    prev_status = shipment["status"]
    new_status = "Assigned" if prev_status == "Created" else prev_status
    new_eta = trip.get("eta") or shipment.get("eta")

    execute_write(
        """
        UPDATE shipments
        SET trip_id = ?, status = ?, eta = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
        """,
        (trip_id, new_status, new_eta, shipment_id)
    )

    actor = f"{g.current_user.get('username')} ({g.current_user.get('role')})"
    _record_history(
        shipment_id,
        prev_status,
        new_status,
        actor,
        f"Assigned to trip {trip['trip_code']}"
    )

    return jsonify({
        "success": True,
        "message": f"Shipment {shipment['shipment_code']} assigned to {trip['trip_code']}",
        "status": new_status,
        "eta": new_eta
    })


@shipment_bp.route("/<int:shipment_id>/status", methods=["PUT"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER, ROLE_DISPATCHER, ROLE_DRIVER)
def update_shipment_status(shipment_id):
    """
    Update shipment delivery status while enforcing valid state-machine transitions.
    Compares actual vs estimated delivery time when delivered.
    """
    shipment = query_one("SELECT * FROM shipments WHERE id = ?", (shipment_id,))
    if not shipment:
        return jsonify({"success": False, "error": f"Shipment ID {shipment_id} not found"}), 404

    data = request.get_json() or {}
    new_status = data.get("status", "").strip()
    notes = data.get("notes", "").strip()
    prev_status = shipment["status"]

    if not new_status:
        return jsonify({"success": False, "error": "New status is required"}), 400

    allowed = ALLOWED_SHIPMENT_TRANSITIONS.get(prev_status, [])
    if new_status not in allowed:
        return jsonify({
            "success": False,
            "error": "Invalid status transition",
            "message": f"Cannot transition shipment from '{prev_status}' to '{new_status}'. Allowed: {allowed or 'None (terminal state)'}"
        }), 400

    if new_status in ("Assigned", "In Transit") and not shipment.get("trip_id"):
        return jsonify({
            "success": False,
            "error": "Shipment must be assigned to a trip before moving to Assigned or In Transit"
        }), 400

    is_delayed = shipment.get("is_delayed", 0)
    delay_minutes = shipment.get("delay_minutes", 0)
    actual_delivery = shipment.get("actual_delivery_time")

    if new_status == "Delayed":
        is_delayed = 1
        delay_minutes = max(DELAY_THRESHOLD_MINUTES + 5, int(data.get("delay_minutes") or 25))
    elif new_status == "Delivered":
        now_dt = datetime.now(timezone.utc)
        actual_delivery = now_dt.strftime("%Y-%m-%d %H:%M:%S")
        if shipment.get("eta"):
            try:
                eta_str = str(shipment["eta"]).replace("T", " ")[:19]
                eta_dt = datetime.strptime(eta_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
                diff_min = int((now_dt - eta_dt).total_seconds() / 60.0)
                if diff_min > DELAY_THRESHOLD_MINUTES:
                    is_delayed = 1
                    delay_minutes = diff_min
            except Exception:
                pass

    execute_write(
        """
        UPDATE shipments
        SET status = ?, is_delayed = ?, delay_minutes = ?, actual_delivery_time = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
        """,
        (new_status, is_delayed, delay_minutes, actual_delivery, shipment_id)
    )

    actor = f"{g.current_user.get('username')} ({g.current_user.get('role')})"
    _record_history(
        shipment_id,
        prev_status,
        new_status,
        actor,
        notes or f"Status updated from {prev_status} to {new_status}"
    )

    broadcast_tracking_event(
        "shipment_status_update",
        {
            "shipment_id": shipment_id,
            "shipment_code": shipment["shipment_code"],
            "previous_status": prev_status,
            "new_status": new_status,
            "is_delayed": bool(is_delayed),
            "delay_minutes": delay_minutes
        }
    )

    return jsonify({
        "success": True,
        "message": f"Shipment {shipment['shipment_code']} moved to '{new_status}'",
        "status": new_status,
        "is_delayed": bool(is_delayed),
        "delay_minutes": delay_minutes,
        "actual_delivery_time": actual_delivery
    })
