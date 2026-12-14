"""
FleetFlow - Milestone 1 Driver Management Routes
Handles:
- Listing drivers and their current vehicle assignments
- Adding new driver profiles
- Tracking driver duty status (Available, On Duty, Off Duty)
"""
from flask import Blueprint, request, jsonify
from backend.database import query_all, query_one, execute_write
from backend.auth import jwt_required, roles_required
from backend.config import ROLE_ADMIN, ROLE_FLEET_MANAGER

driver_bp = Blueprint("drivers", __name__, url_prefix="/api/drivers")

@driver_bp.route("", methods=["GET"])
@jwt_required
def list_drivers():
    """
    List all drivers with details about their currently assigned vehicle.
    """
    sql = """
        SELECT 
            d.id,
            d.full_name,
            d.email,
            d.phone,
            d.license_number,
            d.license_type,
            d.status,
            d.created_at,
            v.id AS assigned_vehicle_id,
            v.registration_number AS assigned_vehicle_plate,
            v.vehicle_type AS assigned_vehicle_type
        FROM drivers d
        LEFT JOIN vehicles v ON v.assigned_driver_id = d.id
        ORDER BY d.full_name ASC
    """
    drivers = query_all(sql)
    return jsonify({
        "success": True,
        "count": len(drivers),
        "drivers": drivers
    })

@driver_bp.route("/unassigned", methods=["GET"])
@jwt_required
def list_unassigned_drivers():
    """
    List drivers who currently have no vehicle assigned.
    Useful for populating vehicle assignment dropdowns.
    """
    sql = """
        SELECT 
            d.id,
            d.full_name,
            d.phone,
            d.license_number,
            d.license_type,
            d.status
        FROM drivers d
        LEFT JOIN vehicles v ON v.assigned_driver_id = d.id
        WHERE v.id IS NULL
        ORDER BY d.full_name ASC
    """
    unassigned = query_all(sql)
    return jsonify({
        "success": True,
        "count": len(unassigned),
        "drivers": unassigned
    })

@driver_bp.route("", methods=["POST"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER)
def create_driver():
    """
    Create a new driver profile.
    RBAC: Admin and Fleet Manager only.
    """
    data = request.get_json() or {}
    full_name = data.get("full_name", "").strip()
    email = data.get("email", "").strip().lower()
    phone = data.get("phone", "").strip()
    license_number = data.get("license_number", "").strip().upper()
    license_type = data.get("license_type", "Class A Commercial").strip()
    status = data.get("status", "Available").strip()

    if not full_name or not email or not phone or not license_number:
        return jsonify({
            "success": False,
            "error": "Full name, email, phone, and license number are required"
        }), 400

    # Check duplicates
    existing = query_one(
        "SELECT id FROM drivers WHERE email = ? OR license_number = ?",
        (email, license_number)
    )
    if existing:
        return jsonify({
            "success": False,
            "error": "A driver with this email or license number already exists"
        }), 409

    res = execute_write("""
        INSERT INTO drivers (full_name, email, phone, license_number, license_type, status)
        VALUES (?, ?, ?, ?, ?, ?)
    """, (full_name, email, phone, license_number, license_type, status))

    return jsonify({
        "success": True,
        "message": f"Driver {full_name} registered successfully",
        "driver_id": res["last_row_id"]
    }), 201
