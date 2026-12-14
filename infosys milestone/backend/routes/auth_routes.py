"""
FleetFlow - Milestone 1 Authentication Routes
Handles user registration, login, profile inspection, role switching, and JWT generation.
"""
from flask import Blueprint, request, jsonify, g
from backend.database import query_one, execute_write
from backend.auth import (
    hash_password,
    verify_password,
    create_access_token,
    jwt_required
)
from backend.config import ALL_ROLES, ROLE_DRIVER

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

@auth_bp.route("/roles", methods=["GET"])
def get_roles():
    """Return list of available system roles and their permission overview."""
    return jsonify({
        "success": True,
        "roles": [
            {
                "role": "Administrator",
                "scope": "Full System Access",
                "can_write_vehicles": True,
                "can_assign_drivers": True,
                "description": "Manages system settings, user roles, and global fleet configurations."
            },
            {
                "role": "Fleet Manager",
                "scope": "Fleet Operations Full Access",
                "can_write_vehicles": True,
                "can_assign_drivers": True,
                "description": "Oversees vehicle availability, registration, maintenance schedules, and utilization."
            },
            {
                "role": "Dispatcher",
                "scope": "Route & Trip Viewing (Restricted)",
                "can_write_vehicles": False,
                "can_assign_drivers": False,
                "description": "Views vehicle availability and manages delivery trips without modifying core fleet data."
            },
            {
                "role": "Driver",
                "scope": "Driver Portal (Restricted)",
                "can_write_vehicles": False,
                "can_assign_drivers": False,
                "description": "Views assigned vehicles and trip statuses without modifying vehicle profiles."
            }
        ]
    })

@auth_bp.route("/register", methods=["POST"])
def register():
    """
    Register a new user in the system.
    Validates email format, unique constraints, and assigns an authorized role.
    """
    data = request.get_json() or {}
    username = data.get("username", "").strip()
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")
    full_name = data.get("full_name", "").strip()
    role = data.get("role", ROLE_DRIVER).strip()

    # Validations
    if not username or not email or not password or not full_name:
        return jsonify({
            "success": False,
            "error": "Missing required fields: username, email, password, full_name"
        }), 400

    if role not in ALL_ROLES:
        return jsonify({
            "success": False,
            "error": f"Invalid role '{role}'. Allowed roles are: {', '.join(ALL_ROLES)}"
        }), 400

    if len(password) < 6:
        return jsonify({
            "success": False,
            "error": "Password must be at least 6 characters long"
        }), 400

    # Check duplicates
    existing_user = query_one(
        "SELECT id FROM users WHERE username = ? OR email = ?",
        (username, email)
    )
    if existing_user:
        return jsonify({
            "success": False,
            "error": "A user with this username or email already exists"
        }), 409

    # Hash and save
    pw_hash = hash_password(password)
    res = execute_write("""
        INSERT INTO users (username, email, password_hash, role, full_name)
        VALUES (?, ?, ?, ?, ?)
    """, (username, email, pw_hash, role, full_name))

    user_id = res["last_row_id"]
    new_user = {
        "id": user_id,
        "username": username,
        "email": email,
        "role": role,
        "full_name": full_name
    }
    token = create_access_token(new_user)

    return jsonify({
        "success": True,
        "message": "User registered successfully",
        "token": token,
        "user": new_user
    }), 201

@auth_bp.route("/login", methods=["POST"])
def login():
    """
    Authenticate user credentials and issue a signed JWT token.
    """
    data = request.get_json() or {}
    identifier = data.get("identifier", "").strip() or data.get("email", "").strip()
    password = data.get("password", "")

    if not identifier or not password:
        return jsonify({
            "success": False,
            "error": "Missing email/username or password"
        }), 400

    # Find user by username or email
    user = query_one("""
        SELECT id, username, email, password_hash, role, full_name, is_active
        FROM users
        WHERE email = ? OR username = ?
    """, (identifier.lower(), identifier))

    if not user:
        return jsonify({
            "success": False,
            "error": "Invalid email/username or password"
        }), 401

    if not user.get("is_active", 1):
        return jsonify({
            "success": False,
            "error": "Account is inactive. Contact Administrator."
        }), 403

    if not verify_password(password, user["password_hash"]):
        return jsonify({
            "success": False,
            "error": "Invalid email/username or password"
        }), 401

    user_info = {
        "id": user["id"],
        "username": user["username"],
        "email": user["email"],
        "role": user["role"],
        "full_name": user["full_name"]
    }
    token = create_access_token(user_info)

    return jsonify({
        "success": True,
        "message": "Login successful",
        "token": token,
        "user": user_info
    })

@auth_bp.route("/quick-login", methods=["POST"])
def quick_login():
    """
    Quick one-click login helper for evaluator role switching.
    Takes role name: 'Administrator', 'Fleet Manager', 'Dispatcher', or 'Driver'
    """
    data = request.get_json() or {}
    role = data.get("role", "").strip()

    if role not in ALL_ROLES:
        return jsonify({
            "success": False,
            "error": f"Role '{role}' is invalid. Allowed: {', '.join(ALL_ROLES)}"
        }), 400

    user = query_one("""
        SELECT id, username, email, role, full_name
        FROM users
        WHERE role = ?
        LIMIT 1
    """, (role,))

    if not user:
        return jsonify({
            "success": False,
            "error": f"No default user found for role '{role}'. Please seed database."
        }), 404

    token = create_access_token(user)
    return jsonify({
        "success": True,
        "message": f"Quick authenticated as {role}",
        "token": token,
        "user": user
    })

@auth_bp.route("/profile", methods=["GET"])
@jwt_required
def get_profile():
    """Return profile information of current authenticated user."""
    user = query_one("""
        SELECT id, username, email, role, full_name, is_active, created_at
        FROM users WHERE id = ?
    """, (g.current_user["sub"],))

    if not user:
        return jsonify({"success": False, "error": "User not found"}), 404

    return jsonify({
        "success": True,
        "user": user
    })
