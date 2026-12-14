"""
FleetFlow - Milestone 3 Operational Analytics & Background Jobs Routes
Implements:
- Comprehensive Fleet Performance Dashboard API with filters
- Background job scheduler status inspection and manual job triggers
"""
from flask import Blueprint, request, jsonify
from backend.auth import jwt_required, roles_required
from backend.config import ROLE_ADMIN, ROLE_FLEET_MANAGER
from backend.services.analytics_service import compute_operational_analytics
from backend.services.scheduler_service import get_scheduler_status, run_job_by_name

analytics_bp = Blueprint("analytics", __name__, url_prefix="/api/analytics")


@analytics_bp.route("/dashboard", methods=["GET"])
@jwt_required
def get_analytics_dashboard():
    """Return full operational analytics, chart datasets, and insights."""
    start_date = request.args.get("start_date", "").strip()
    end_date = request.args.get("end_date", "").strip()
    vehicle_id = request.args.get("vehicle_id", "").strip()
    driver_id = request.args.get("driver_id", "").strip()
    trip_status = request.args.get("trip_status", "").strip()

    analytics = compute_operational_analytics(
        start_date=start_date,
        end_date=end_date,
        vehicle_id=vehicle_id,
        driver_id=driver_id,
        trip_status=trip_status
    )
    return jsonify({
        "success": True,
        "analytics": analytics
    })


@analytics_bp.route("/jobs", methods=["GET"])
@jwt_required
def get_background_jobs():
    """Return background scheduler status and recent execution logs."""
    return jsonify({
        "success": True,
        "scheduler": get_scheduler_status()
    })


@analytics_bp.route("/jobs/run", methods=["POST"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER)
def trigger_background_job():
    """Manually trigger a background job immediately."""
    data = request.get_json() or {}
    job_name = data.get("job_name", "").strip()
    if not job_name:
        return jsonify({"success": False, "error": "job_name is required"}), 400

    try:
        result = run_job_by_name(job_name)
        return jsonify({
            "success": True,
            "result": result
        })
    except ValueError as exc:
        return jsonify({"success": False, "error": str(exc)}), 400
