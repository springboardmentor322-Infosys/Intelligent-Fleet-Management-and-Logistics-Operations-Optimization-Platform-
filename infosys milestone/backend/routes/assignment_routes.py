"""
FleetFlow - Milestone 3 Driver Assignment System Routes
Implements:
- Conflict-checked driver, vehicle, and trip assignments
- Status synchronization (Driver -> On Trip, Vehicle -> Assigned)
- Full driver assignment history tracking
"""
from flask import Blueprint, request, jsonify
from backend.database import query_all, query_one, execute_write
from backend.auth import jwt_required, roles_required
from backend.config import ROLE_ADMIN, ROLE_FLEET_MANAGER

assignment_bp = Blueprint("assignments", __name__, url_prefix="/api/assignments")


@assignment_bp.route("", methods=["GET"])
@jwt_required
def list_assignments():
    """Return active and historical driver-vehicle-trip assignments."""
    rows = query_all(
        """
        SELECT
            da.*,
            d.full_name AS driver_name,
            d.license_number,
            d.status AS driver_status,
            v.registration_number AS vehicle_plate,
            v.vehicle_type,
            v.operational_status AS vehicle_status,
            t.trip_code,
            t.origin,
            t.destination,
            t.status AS trip_status
        FROM driver_assignments da
        JOIN drivers d ON da.driver_id = d.id
        JOIN vehicles v ON da.vehicle_id = v.id
        LEFT JOIN trips t ON da.trip_id = t.id
        ORDER BY da.id DESC
        """
    )
    return jsonify({
        "success": True,
        "count": len(rows),
        "assignments": rows
    })


@assignment_bp.route("", methods=["POST"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER)
def create_assignment():
    """
    Assign an available driver to an operational vehicle (and optional trip).
    Prevents conflicting assignments and maintenance vehicles.
    """
    data = request.get_json() or {}
    driver_id = data.get("driver_id")
    vehicle_id = data.get("vehicle_id")
    trip_id = data.get("trip_id")
    notes = data.get("notes", "").strip()

    if not driver_id or not vehicle_id:
        return jsonify({"success": False, "error": "driver_id and vehicle_id are required"}), 400

    driver = query_one("SELECT * FROM drivers WHERE id = ?", (driver_id,))
    if not driver:
        return jsonify({"success": False, "error": f"Driver ID {driver_id} not found"}), 404
    if driver["status"] in ("On Trip", "Off Duty"):
        return jsonify({
            "success": False,
            "error": f"Driver {driver['full_name']} is currently '{driver['status']}' and unavailable"
        }), 409

    # Check active assignment conflict for driver
    existing_d = query_one(
        "SELECT id FROM driver_assignments WHERE driver_id = ? AND status = 'Active'",
        (driver_id,)
    )
    if existing_d:
        return jsonify({
            "success": False,
            "error": f"Driver {driver['full_name']} already has an Active assignment (#{existing_d['id']})"
        }), 409

    vehicle = query_one("SELECT * FROM vehicles WHERE id = ?", (vehicle_id,))
    if not vehicle:
        return jsonify({"success": False, "error": f"Vehicle ID {vehicle_id} not found"}), 404
    if vehicle["operational_status"] == "In Maintenance":
        return jsonify({
            "success": False,
            "error": f"Vehicle {vehicle['registration_number']} is In Maintenance and cannot be assigned"
        }), 409

    existing_v = query_one(
        "SELECT id FROM driver_assignments WHERE vehicle_id = ? AND status = 'Active'",
        (vehicle_id,)
    )
    if existing_v:
        return jsonify({
            "success": False,
            "error": f"Vehicle {vehicle['registration_number']} is already allocated to an Active assignment (#{existing_v['id']})"
        }), 409

    if trip_id:
        trip = query_one("SELECT * FROM trips WHERE id = ?", (trip_id,))
        if not trip:
            return jsonify({"success": False, "error": f"Trip ID {trip_id} not found"}), 404
        if trip["status"] in ("Completed", "Cancelled"):
            return jsonify({"success": False, "error": f"Trip {trip['trip_code']} is already {trip['status']}"}), 400
        execute_write(
            "UPDATE trips SET vehicle_id = ?, driver_id = ? WHERE id = ?",
            (vehicle_id, driver_id, trip_id)
        )

    res = execute_write(
        """
        INSERT INTO driver_assignments (driver_id, vehicle_id, trip_id, status, notes)
        VALUES (?, ?, ?, 'Active', ?)
        """,
        (driver_id, vehicle_id, trip_id or None, notes)
    )

    execute_write("UPDATE drivers SET status = 'On Trip' WHERE id = ?", (driver_id,))
    execute_write(
        "UPDATE vehicles SET assigned_driver_id = ?, operational_status = 'Assigned', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        (driver_id, vehicle_id)
    )

    return jsonify({
        "success": True,
        "message": f"{driver['full_name']} assigned to {vehicle['registration_number']}",
        "assignment_id": res["last_row_id"]
    }), 201


@assignment_bp.route("/<int:assignment_id>/complete", methods=["PUT"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER)
def complete_assignment(assignment_id):
    """Complete a driver assignment and release driver/vehicle back to available pool."""
    assignment = query_one("SELECT * FROM driver_assignments WHERE id = ?", (assignment_id,))
    if not assignment:
        return jsonify({"success": False, "error": f"Assignment ID {assignment_id} not found"}), 404

    if assignment["status"] != "Active":
        return jsonify({"success": False, "error": f"Assignment is already {assignment['status']}"}), 400

    execute_write(
        "UPDATE driver_assignments SET status = 'Completed', unassigned_at = CURRENT_TIMESTAMP WHERE id = ?",
        (assignment_id,)
    )
    execute_write("UPDATE drivers SET status = 'Available' WHERE id = ?", (assignment["driver_id"],))
    execute_write(
        "UPDATE vehicles SET operational_status = 'Idle', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND operational_status != 'In Maintenance'",
        (assignment["vehicle_id"],)
    )

    return jsonify({
        "success": True,
        "message": f"Assignment #{assignment_id} marked as Completed"
    })
