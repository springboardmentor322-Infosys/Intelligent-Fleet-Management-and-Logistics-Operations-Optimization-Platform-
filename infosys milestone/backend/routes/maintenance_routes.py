"""
FleetFlow - Milestone 3 Maintenance Scheduling, Alerts & Reports Routes
Implements:
- Maintenance scheduling & categories
- Maintenance status lifecycle (Scheduled, In Progress, Completed, Cancelled)
- Automatic synchronization with Vehicle availability ('In Maintenance')
- Individual vehicle service history
- Upcoming & Overdue maintenance alerts
- Filtered maintenance report CSV export
"""
import csv
import io
from datetime import datetime, timezone
from flask import Blueprint, request, jsonify, Response
from backend.database import query_all, query_one, execute_write
from backend.auth import jwt_required, roles_required
from backend.config import ROLE_ADMIN, ROLE_FLEET_MANAGER
from backend.services.scheduler_service import check_maintenance_schedules

maintenance_bp = Blueprint("maintenance", __name__, url_prefix="/api/maintenance")

MAINTENANCE_CATEGORIES = [
    "Engine Servicing",
    "Oil Change",
    "Tyre Replacement",
    "Brake Inspection",
    "General Servicing",
    "Unexpected Repairs"
]

MAINTENANCE_STATUSES = ["Scheduled", "In Progress", "Completed", "Cancelled"]


@maintenance_bp.route("", methods=["GET"])
@jwt_required
def list_maintenance():
    """List maintenance records with optional vehicle, category, status, and date filters."""
    vehicle_id = request.args.get("vehicle_id", "").strip()
    category = request.args.get("category", "").strip()
    status_filter = request.args.get("status", "").strip()
    start_date = request.args.get("start_date", "").strip()
    end_date = request.args.get("end_date", "").strip()

    sql = """
        SELECT
            m.*,
            v.registration_number AS vehicle_plate,
            v.vehicle_type,
            v.operational_status AS vehicle_status
        FROM maintenance_records m
        JOIN vehicles v ON m.vehicle_id = v.id
        WHERE 1=1
    """
    params = []

    if vehicle_id:
        sql += " AND m.vehicle_id = ?"
        params.append(int(vehicle_id))
    if category and category.lower() != "all":
        sql += " AND LOWER(m.category) = LOWER(?)"
        params.append(category)
    if status_filter and status_filter.lower() != "all":
        sql += " AND LOWER(m.status) = LOWER(?)"
        params.append(status_filter)
    if start_date:
        sql += " AND DATE(m.scheduled_date) >= DATE(?)"
        params.append(start_date)
    if end_date:
        sql += " AND DATE(m.scheduled_date) <= DATE(?)"
        params.append(end_date)

    sql += " ORDER BY m.scheduled_date DESC, m.id DESC"
    records = query_all(sql, params)
    total_expense = round(
        sum(float(r.get("actual_cost") or r.get("estimated_cost") or 0.0) for r in records if r["status"] != "Cancelled"),
        2
    )

    return jsonify({
        "success": True,
        "count": len(records),
        "total_expense": total_expense,
        "categories": MAINTENANCE_CATEGORIES,
        "records": records
    })


@maintenance_bp.route("/vehicle/<int:vehicle_id>", methods=["GET"])
@jwt_required
def vehicle_service_history(vehicle_id):
    """Return complete maintenance service history and total expenses for a single vehicle."""
    vehicle = query_one("SELECT * FROM vehicles WHERE id = ?", (vehicle_id,))
    if not vehicle:
        return jsonify({"success": False, "error": f"Vehicle ID {vehicle_id} not found"}), 404

    records = query_all(
        "SELECT * FROM maintenance_records WHERE vehicle_id = ? ORDER BY scheduled_date DESC, id DESC",
        (vehicle_id,)
    )
    total_cost = round(
        sum(float(r.get("actual_cost") or r.get("estimated_cost") or 0.0) for r in records if r["status"] != "Cancelled"),
        2
    )
    return jsonify({
        "success": True,
        "vehicle": vehicle,
        "total_cost": total_cost,
        "history": records
    })


@maintenance_bp.route("", methods=["POST"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER)
def schedule_maintenance():
    """Schedule vehicle maintenance and optionally mark the vehicle In Maintenance."""
    data = request.get_json() or {}
    vehicle_id = data.get("vehicle_id")
    category = data.get("category", "").strip()
    description = data.get("description", "").strip()
    scheduled_date = data.get("scheduled_date", "").strip()
    service_centre = data.get("service_centre", "FleetFlow Central Garage").strip()
    status = data.get("status", "Scheduled").strip()
    replacement_parts = data.get("replacement_parts", "").strip()

    try:
        estimated_cost = float(data.get("estimated_cost", 0))
        if estimated_cost < 0:
            raise ValueError()
    except (ValueError, TypeError):
        return jsonify({"success": False, "error": "estimated_cost must be non-negative"}), 400

    if not vehicle_id or not category or not description or not scheduled_date:
        return jsonify({
            "success": False,
            "error": "vehicle_id, category, description, and scheduled_date are required"
        }), 400

    if status not in MAINTENANCE_STATUSES:
        return jsonify({"success": False, "error": f"Invalid status '{status}'"}), 400

    vehicle = query_one("SELECT * FROM vehicles WHERE id = ?", (vehicle_id,))
    if not vehicle:
        return jsonify({"success": False, "error": f"Vehicle ID {vehicle_id} not found"}), 404

    res = execute_write(
        """
        INSERT INTO maintenance_records (
            vehicle_id, category, description, scheduled_date, service_centre,
            estimated_cost, replacement_parts, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (vehicle_id, category, description, scheduled_date, service_centre, estimated_cost, replacement_parts, status)
    )
    maint_id = res["last_row_id"]

    # Sync vehicle availability when entering maintenance
    if status == "In Progress" or data.get("mark_vehicle_in_maintenance"):
        execute_write(
            "UPDATE vehicles SET operational_status = 'In Maintenance', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (vehicle_id,)
        )

    # Refresh alerts right away
    check_maintenance_schedules()

    return jsonify({
        "success": True,
        "message": f"Maintenance scheduled for {vehicle['registration_number']}",
        "maintenance_id": maint_id
    }), 201


@maintenance_bp.route("/<int:maint_id>/status", methods=["PUT"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER)
def update_maintenance_status(maint_id):
    """
    Update maintenance record status and automatically sync vehicle availability:
    - In Progress -> Vehicle becomes 'In Maintenance'
    - Completed / Cancelled -> Vehicle returns to 'Idle' if no other In Progress maintenance exists
    """
    record = query_one("SELECT * FROM maintenance_records WHERE id = ?", (maint_id,))
    if not record:
        return jsonify({"success": False, "error": f"Maintenance ID {maint_id} not found"}), 404

    data = request.get_json() or {}
    new_status = data.get("status", "").strip()
    if new_status not in MAINTENANCE_STATUSES:
        return jsonify({"success": False, "error": f"Invalid status '{new_status}'"}), 400

    actual_cost = data.get("actual_cost", record.get("actual_cost") or record.get("estimated_cost"))
    replacement_parts = data.get("replacement_parts", record.get("replacement_parts") or "")
    completed_date = record.get("completed_date")
    if new_status == "Completed":
        completed_date = data.get("completed_date") or datetime.now(timezone.utc).strftime("%Y-%m-%d")

    execute_write(
        """
        UPDATE maintenance_records
        SET status = ?, actual_cost = ?, replacement_parts = ?, completed_date = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
        """,
        (new_status, float(actual_cost or 0), replacement_parts, completed_date, maint_id)
    )

    vehicle_id = record["vehicle_id"]
    if new_status == "In Progress":
        execute_write(
            "UPDATE vehicles SET operational_status = 'In Maintenance', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (vehicle_id,)
        )
    elif new_status in ("Completed", "Cancelled"):
        other_active = query_one(
            "SELECT id FROM maintenance_records WHERE vehicle_id = ? AND status = 'In Progress' AND id != ?",
            (vehicle_id, maint_id)
        )
        if not other_active:
            execute_write(
                "UPDATE vehicles SET operational_status = 'Idle', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND operational_status = 'In Maintenance'",
                (vehicle_id,)
            )

    check_maintenance_schedules()

    return jsonify({
        "success": True,
        "message": f"Maintenance record #{maint_id} updated to {new_status}",
        "status": new_status
    })


@maintenance_bp.route("/alerts", methods=["GET"])
@jwt_required
def list_maintenance_alerts():
    """Return maintenance alerts (Upcoming, Overdue, Resolved)."""
    status_filter = request.args.get("status", "").strip()
    sql = """
        SELECT
            a.*,
            v.registration_number AS vehicle_plate,
            v.vehicle_type,
            m.category,
            m.estimated_cost,
            m.service_centre
        FROM maintenance_alerts a
        JOIN vehicles v ON a.vehicle_id = v.id
        JOIN maintenance_records m ON a.maintenance_id = m.id
        WHERE 1=1
    """
    params = []
    if status_filter and status_filter.lower() != "all":
        sql += " AND LOWER(a.status) = LOWER(?)"
        params.append(status_filter)
    sql += " ORDER BY CASE a.status WHEN 'Overdue' THEN 1 WHEN 'Upcoming' THEN 2 ELSE 3 END, a.due_date ASC"
    alerts = query_all(sql, params)
    return jsonify({
        "success": True,
        "count": len(alerts),
        "alerts": alerts
    })


@maintenance_bp.route("/alerts/<int:alert_id>/resolve", methods=["PUT"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER)
def resolve_alert(alert_id):
    """Mark a maintenance alert as Resolved."""
    alert = query_one("SELECT id FROM maintenance_alerts WHERE id = ?", (alert_id,))
    if not alert:
        return jsonify({"success": False, "error": f"Alert ID {alert_id} not found"}), 404

    execute_write(
        "UPDATE maintenance_alerts SET status = 'Resolved', resolved_at = CURRENT_TIMESTAMP WHERE id = ?",
        (alert_id,)
    )
    return jsonify({
        "success": True,
        "message": f"Alert #{alert_id} marked as Resolved"
    })


@maintenance_bp.route("/export", methods=["GET"])
@jwt_required
def export_maintenance_csv():
    """Export maintenance report as an Excel-compatible CSV download."""
    records = query_all(
        """
        SELECT
            m.id, v.registration_number, v.vehicle_type, m.category,
            m.description, m.scheduled_date, m.completed_date, m.service_centre,
            m.estimated_cost, m.actual_cost, m.replacement_parts, m.status
        FROM maintenance_records m
        JOIN vehicles v ON m.vehicle_id = v.id
        ORDER BY m.scheduled_date DESC
        """
    )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "ID", "Vehicle Plate", "Vehicle Type", "Category", "Description",
        "Scheduled Date", "Completed Date", "Service Centre",
        "Estimated Cost ($)", "Actual Cost ($)", "Replacement Parts", "Status"
    ])
    for r in records:
        writer.writerow([
            r["id"], r["registration_number"], r["vehicle_type"], r["category"],
            r["description"], r["scheduled_date"], r.get("completed_date") or "",
            r["service_centre"], r["estimated_cost"], r["actual_cost"],
            r.get("replacement_parts") or "", r["status"]
        ])

    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=fleetflow_maintenance_report.csv"}
    )
