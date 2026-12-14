"""
FleetFlow - Milestone 1 Authentication & RBAC Engine
Implements:
1. Secure password hashing (Werkzeug / PBKDF2 HMAC SHA-256)
2. JWT token issuance and signature verification (HS256 standard)
3. Role-Based Access Control (RBAC) middleware decorators
"""
import time
import json
import base64
import hmac
import hashlib
from functools import wraps
from flask import request, jsonify, g
from werkzeug.security import generate_password_hash, check_password_hash
from backend.config import (
    JWT_SECRET_KEY,
    JWT_EXPIRATION_HOURS,
    WRITE_PERMITTED_ROLES,
    ROLE_ADMIN,
    ROLE_FLEET_MANAGER
)

# -------------------------------------------------------------
# Base64URL Helpers for Standard HS256 JWT
# -------------------------------------------------------------
def _b64url_encode(data: bytes) -> str:
    """Encode bytes to base64url string without padding."""
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode('utf-8')

def _b64url_decode(data_str: str) -> bytes:
    """Decode base64url string with proper padding."""
    rem = len(data_str) % 4
    if rem > 0:
        data_str += '=' * (4 - rem)
    return base64.urlsafe_b64decode(data_str.encode('utf-8'))

def create_access_token(user: dict) -> str:
    """
    Generate a signed JWT token containing user identity and role.
    Expiration defaults to JWT_EXPIRATION_HOURS.
    """
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": user["id"],
        "username": user["username"],
        "email": user["email"],
        "role": user["role"],
        "full_name": user.get("full_name", ""),
        "iat": int(time.time()),
        "exp": int(time.time()) + (JWT_EXPIRATION_HOURS * 3600)
    }

    header_bytes = json.dumps(header, separators=(',', ':')).encode('utf-8')
    payload_bytes = json.dumps(payload, separators=(',', ':')).encode('utf-8')

    segment_header = _b64url_encode(header_bytes)
    segment_payload = _b64url_encode(payload_bytes)
    signing_input = f"{segment_header}.{segment_payload}".encode('utf-8')

    signature = hmac.new(
        JWT_SECRET_KEY.encode('utf-8'),
        signing_input,
        hashlib.sha256
    ).digest()
    segment_signature = _b64url_encode(signature)

    return f"{segment_header}.{segment_payload}.{segment_signature}"

def verify_access_token(token: str):
    """
    Verify and decode a JWT token.
    Returns the payload dictionary if valid; raises ValueError if invalid or expired.
    """
    parts = token.strip().split('.')
    if len(parts) != 3:
        raise ValueError("Malformed token format")

    segment_header, segment_payload, segment_signature = parts
    signing_input = f"{segment_header}.{segment_payload}".encode('utf-8')

    expected_sig = hmac.new(
        JWT_SECRET_KEY.encode('utf-8'),
        signing_input,
        hashlib.sha256
    ).digest()

    try:
        actual_sig = _b64url_decode(segment_signature)
    except Exception:
        raise ValueError("Invalid token signature encoding")

    if not hmac.compare_digest(expected_sig, actual_sig):
        raise ValueError("Invalid token signature")

    try:
        payload_bytes = _b64url_decode(segment_payload)
        payload = json.loads(payload_bytes.decode('utf-8'))
    except Exception:
        raise ValueError("Failed to parse token payload")

    # Verify expiration
    if payload.get("exp", 0) < time.time():
        raise ValueError("Token has expired. Please log in again.")

    return payload

# -------------------------------------------------------------
# Password Hashing Helpers
# -------------------------------------------------------------
def hash_password(password: str) -> str:
    """Hash password securely using PBKDF2 SHA-256."""
    return generate_password_hash(password, method="pbkdf2:sha256:600000")

def verify_password(password: str, hashed: str) -> bool:
    """Verify raw password against stored hash."""
    return check_password_hash(hashed, password)

# -------------------------------------------------------------
# Flask RBAC Middleware & Decorators
# -------------------------------------------------------------
def get_token_from_request():
    """Extract Bearer token from Authorization header or cookie."""
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header[7:].strip()
    return None

def jwt_required(f):
    """Decorator ensuring that request has a valid JWT token."""
    @wraps(f)
    def decorated(*args, **kwargs):
        token = get_token_from_request()
        if not token:
            return jsonify({
                "success": False,
                "error": "Unauthorized",
                "message": "Missing Authorization header with Bearer token"
            }), 401

        try:
            payload = verify_access_token(token)
            g.current_user = payload
        except ValueError as e:
            return jsonify({
                "success": False,
                "error": "Unauthorized",
                "message": str(e)
            }), 401

        return f(*args, **kwargs)
    return decorated

def roles_required(*allowed_roles):
    """
    RBAC Decorator enforcing allowed roles.
    Admins and Fleet Managers can modify fleet assets.
    Dispatchers and Drivers have restricted read-only access.
    """
    def decorator(f):
        @wraps(f)
        def decorated(*args, **kwargs):
            token = get_token_from_request()
            if not token:
                return jsonify({
                    "success": False,
                    "error": "Unauthorized",
                    "message": "Authentication required"
                }), 401

            try:
                payload = verify_access_token(token)
                g.current_user = payload
            except ValueError as e:
                return jsonify({
                    "success": False,
                    "error": "Unauthorized",
                    "message": str(e)
                }), 401

            user_role = payload.get("role")
            if user_role not in allowed_roles:
                return jsonify({
                    "success": False,
                    "error": "Forbidden",
                    "message": f"Access denied. Required role(s): {', '.join(allowed_roles)}. Your current role is '{user_role}'."
                }), 403

            return f(*args, **kwargs)
        return decorated
    return decorator
