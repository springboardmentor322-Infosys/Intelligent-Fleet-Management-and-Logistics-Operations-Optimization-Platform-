"""
FleetFlow - Milestone 1 Vehicle Management Routes
Handles:
- Vehicle registration & specification configuration
- Status tracking (Active, Idle, In Maintenance)
- Driver assignment & reassignment
- Filtering by status, vehicle type, and text search
- Strict RBAC: Write operations restricted to Admin & Fleet Manager
"""
from flask import Blueprint, request, jsonify, g
from backend.database import query_all, query_one, execute_write
from backend.auth import jwt_required, roles_required
from backend.config import ROLE_ADMIN, ROLE_FLEET_MANAGER

vehicle_bp = Blueprint("vehicles", __name__, url_prefix="/api/vehicles")

VALID_STATUSES = ["Active", "Idle", "In Maintenance"]
VALID_FUEL_TYPES = ["Diesel", "Electric", "Petrol", "Hybrid", "CNG"]
VALID_VEHICLE_TYPES = [
    "Heavy Truck",
    "Delivery Van",
    "Electric Cargo Van",
    "Electric Semi",
    "Box Truck",
    "Cargo Trailer",
    "Pickup Truck"
]

@vehicle_bp.route("", methods=["GET"])
@jwt_required
def list_vehicles():
    """
    List registered vehicles with optional query parameters:
    - status: 'Active', 'Idle', 'In Maintenance'
    - type: vehicle type
    - search: registration number, notes, or assigned driver name
    Accessible by all authenticated roles (Admin, Fleet Manager, Dispatcher, Driver).
    """
    status_filter = request.args.get("status", "").strip()
    type_filter = request.args.get("type", "").strip()
    search = request.args.get("search", "").strip()

    sql = """
        SELECT 
            v.id,
            v.registration_number,
            v.vehicle_type,
            v.load_capacity_kg,
            v.fuel_type,
            v.assigned_driver_id,
            v.operational_status,
            v.notes,
            v.created_at,
            v.updated_at,
            d.full_name AS assigned_driver_name,
            d.phone AS assigned_driver_phone,
            d.license_number AS assigned_driver_license
        FROM vehicles v
        LEFT JOIN drivers d ON v.assigned_driver_id = d.id
        WHERE 1=1
    """
    params = []

    if status_filter and status_filter.lower() != "all":
        sql += " AND LOWER(v.operational_status) = LOWER(?)"
        params.append(status_filter)

    if type_filter and type_filter.lower() != "all":
        sql += " AND LOWER(v.vehicle_type) = LOWER(?)"
        params.append(type_filter)

    if search:
        search_pattern = f"%{search}%"
        sql += """ AND (
            v.registration_number LIKE ? OR 
            v.vehicle_type LIKE ? OR 
            v.notes LIKE ? OR 
            d.full_name LIKE ?
        )"""
        params.extend([search_pattern, search_pattern, search_pattern, search_pattern])

    sql += " ORDER BY v.id DESC"
    vehicles = query_all(sql, params)

    return jsonify({
        "success": True,
        "count": len(vehicles),
        "vehicles": vehicles
    })

@vehicle_bp.route("/<int:vehicle_id>", methods=["GET"])
@jwt_required
def get_vehicle(vehicle_id):
    """Get single vehicle details by ID."""
    vehicle = query_one("""
        SELECT 
            v.id,
            v.registration_number,
            v.vehicle_type,
            v.load_capacity_kg,
            v.fuel_type,
            v.assigned_driver_id,
            v.operational_status,
            v.notes,
            v.created_at,
            v.updated_at,
            d.full_name AS assigned_driver_name,
            d.phone AS assigned_driver_phone
        FROM vehicles v
        LEFT JOIN drivers d ON v.assigned_driver_id = d.id
        WHERE v.id = ?
    """, (vehicle_id,))

    if not vehicle:
        return jsonify({"success": False, "error": f"Vehicle with ID {vehicle_id} not found"}), 404

    return jsonify({
        "success": True,
        "vehicle": vehicle
    })

@vehicle_bp.route("", methods=["POST"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER)
def create_vehicle():
    """
    Create a new vehicle in the fleet catalog.
    RBAC: Only Admin and Fleet Manager are authorized.
    """
    data = request.get_json() or {}
    reg_num = data.get("registration_number", "").strip().upper()
    v_type = data.get("vehicle_type", "").strip()
    fuel_type = data.get("fuel_type", "Diesel").strip()
    status = data.get("operational_status", "Idle").strip()
    notes = data.get("notes", "").strip()
    driver_id = data.get("assigned_driver_id")

    # Validate capacity
    try:
        capacity = float(data.get("load_capacity_kg", 0))
        if capacity <= 0:
            raise ValueError()
    except (ValueError, TypeError):
        return jsonify({
            "success": False,
            "error": "Load capacity must be a positive number (kg)"
        }), 400

    if not reg_num or not v_type:
        return jsonify({
            "success": False,
            "error": "Registration number and Vehicle Type are required"
        }), 400

    # Check unique registration number
    existing = query_one("SELECT id FROM vehicles WHERE registration_number = ?", (reg_num,))
    if existing:
        return jsonify({
            "success": False,
            "error": f"Vehicle with registration plate '{reg_num}' already exists"
        }), 409

    # Verify driver if specified
    if driver_id:
        driver = query_one("SELECT id FROM drivers WHERE id = ?", (driver_id,))
        if not driver:
            return jsonify({
                "success": False,
                "error": f"Assigned driver with ID {driver_id} not found"
            }), 400

    res = execute_write("""
        INSERT INTO vehicles (
            registration_number, vehicle_type, load_capacity_kg,
            fuel_type, assigned_driver_id, operational_status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (reg_num, v_type, capacity, fuel_type, driver_id, status, notes))

    new_id = res["last_row_id"]
    return jsonify({
        "success": True,
        "message": f"Vehicle {reg_num} successfully registered",
        "vehicle_id": new_id
    }), 201

@vehicle_bp.route("/<int:vehicle_id>", methods=["PUT"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER)
def update_vehicle(vehicle_id):
    """
    Update vehicle specifications, operational status, or driver assignment.
    RBAC: Only Admin and Fleet Manager are authorized.
    """
    vehicle = query_one("SELECT id FROM vehicles WHERE id = ?", (vehicle_id,))
    if not vehicle:
        return jsonify({"success": False, "error": f"Vehicle ID {vehicle_id} not found"}), 404

    data = request.get_json() or {}
    reg_num = data.get("registration_number", "").strip().upper()
    v_type = data.get("vehicle_type", "").strip()
    fuel_type = data.get("fuel_type", "").strip()
    status = data.get("operational_status", "").strip()
    notes = data.get("notes", "").strip()
    driver_id = data.get("assigned_driver_id")

    # Allow empty/None driver_id to unassign
    if driver_id == "" or driver_id == 0:
        driver_id = None

    try:
        capacity = float(data.get("load_capacity_kg", 0))
        if capacity <= 0:
            raise ValueError()
    except (ValueError, TypeError):
        return jsonify({
            "success": False,
            "error": "Load capacity must be a positive number (kg)"
        }), 400

    if not reg_num or not v_type or not fuel_type or not status:
        return jsonify({
            "success": False,
            "error": "Registration number, vehicle type, fuel type, and operational status are required"
        }), 400

    # Check uniqueness of registration number if changed
    conflict = query_one(
        "SELECT id FROM vehicles WHERE registration_number = ? AND id != ?",
        (reg_num, vehicle_id)
    )
    if conflict:
        return jsonify({
            "success": False,
            "error": f"Registration number '{reg_num}' is already assigned to another vehicle"
        }), 409

    execute_write("""
        UPDATE vehicles SET
            registration_number = ?,
            vehicle_type = ?,
            load_capacity_kg = ?,
            fuel_type = ?,
            assigned_driver_id = ?,
            operational_status = ?,
            notes = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    """, (reg_num, v_type, capacity, fuel_type, driver_id, status, notes, vehicle_id))

    return jsonify({
        "success": True,
        "message": f"Vehicle {reg_num} successfully updated"
    })

@vehicle_bp.route("/<int:vehicle_id>/assign-driver", methods=["POST"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER)
def assign_driver(vehicle_id):
    """
    Assign or unassign a driver from a vehicle.
    RBAC: Admin and Fleet Manager only.
    """
    data = request.get_json() or {}
    driver_id = data.get("driver_id")

    vehicle = query_one("SELECT registration_number FROM vehicles WHERE id = ?", (vehicle_id,))
    if not vehicle:
        return jsonify({"success": False, "error": f"Vehicle ID {vehicle_id} not found"}), 404

    if driver_id:
        driver = query_one("SELECT full_name FROM drivers WHERE id = ?", (driver_id,))
        if not driver:
            return jsonify({"success": False, "error": f"Driver ID {driver_id} not found"}), 404
        driver_name = driver["full_name"]
    else:
        driver_id = None
        driver_name = "None (Unassigned)"

    execute_write("""
        UPDATE vehicles SET assigned_driver_id = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    """, (driver_id, vehicle_id))

    return jsonify({
        "success": True,
        "message": f"Driver {driver_name} successfully linked to {vehicle['registration_number']}"
    })

@vehicle_bp.route("/<int:vehicle_id>", methods=["DELETE"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER)
def delete_vehicle(vehicle_id):
    """
    Remove a vehicle from the fleet catalog.
    RBAC: Only Admin and Fleet Manager are authorized.
    """
    vehicle = query_one("SELECT registration_number FROM vehicles WHERE id = ?", (vehicle_id,))
    if not vehicle:
        return jsonify({"success": False, "error": f"Vehicle ID {vehicle_id} not found"}), 404

    execute_write("DELETE FROM vehicles WHERE id = ?", (vehicle_id,))
    return jsonify({
        "success": True,
        "message": f"Vehicle {vehicle['registration_number']} deleted from fleet"
    })
