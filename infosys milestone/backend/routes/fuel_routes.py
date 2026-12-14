"""
FleetFlow - Milestone 3 Fuel Monitoring & Efficiency Analytics Routes
Implements:
- Fuel transaction logging with automatic expenditure calculation (qty * price)
- Vehicle fuel efficiency calculation (km per liter)
- Filtered fuel history (vehicle, fuel type, date range)
- CSV report export
"""
import csv
import io
from flask import Blueprint, request, jsonify, Response
from backend.database import query_all, query_one, execute_write
from backend.auth import jwt_required, roles_required
from backend.config import ROLE_ADMIN, ROLE_FLEET_MANAGER, ROLE_DISPATCHER
from backend.services.analytics_service import compute_operational_analytics

fuel_bp = Blueprint("fuel", __name__, url_prefix="/api/fuel")


@fuel_bp.route("", methods=["GET"])
@jwt_required
def list_fuel_records():
    """List fuel transactions with optional vehicle, fuel type, and date filters."""
    vehicle_id = request.args.get("vehicle_id", "").strip()
    fuel_type = request.args.get("fuel_type", "").strip()
    start_date = request.args.get("start_date", "").strip()
    end_date = request.args.get("end_date", "").strip()

    sql = """
        SELECT
            f.*,
            v.registration_number AS vehicle_plate,
            v.vehicle_type
        FROM fuel_records f
        JOIN vehicles v ON f.vehicle_id = v.id
        WHERE 1=1
    """
    params = []

    if vehicle_id:
        sql += " AND f.vehicle_id = ?"
        params.append(int(vehicle_id))
    if fuel_type and fuel_type.lower() != "all":
        sql += " AND LOWER(f.fuel_type) = LOWER(?)"
        params.append(fuel_type)
    if start_date:
        sql += " AND DATE(f.refuel_date) >= DATE(?)"
        params.append(start_date)
    if end_date:
        sql += " AND DATE(f.refuel_date) <= DATE(?)"
        params.append(end_date)

    sql += " ORDER BY f.refuel_date DESC, f.id DESC"
    records = query_all(sql, params)
    total_liters = round(sum(float(r["quantity_liters"]) for r in records), 2)
    total_cost = round(sum(float(r["total_cost"]) for r in records), 2)

    return jsonify({
        "success": True,
        "count": len(records),
        "total_liters": total_liters,
        "total_cost": total_cost,
        "records": records
    })


@fuel_bp.route("", methods=["POST"])
@roles_required(ROLE_ADMIN, ROLE_FLEET_MANAGER, ROLE_DISPATCHER)
def create_fuel_record():
    """Save a new fuel transaction and compute total cost & km/L efficiency."""
    data = request.get_json() or {}
    vehicle_id = data.get("vehicle_id")
    fuel_type = data.get("fuel_type", "").strip()
    refuel_date = data.get("refuel_date", "").strip()
    station = data.get("station", "Fleet Hub Fuel Station").strip()

    try:
        quantity = float(data.get("quantity_liters", 0))
        price = float(data.get("price_per_liter", 0))
        odometer_km = float(data.get("odometer_km", 0))
        distance_km = float(data.get("distance_since_last_km", 0))
        if quantity <= 0 or price <= 0:
            raise ValueError()
    except (ValueError, TypeError):
        return jsonify({
            "success": False,
            "error": "quantity_liters and price_per_liter must be positive numbers"
        }), 400

    if not vehicle_id or not refuel_date:
        return jsonify({
            "success": False,
            "error": "vehicle_id and refuel_date are required"
        }), 400

    vehicle = query_one("SELECT * FROM vehicles WHERE id = ?", (vehicle_id,))
    if not vehicle:
        return jsonify({"success": False, "error": f"Vehicle ID {vehicle_id} not found"}), 404

    if not fuel_type:
        fuel_type = vehicle["fuel_type"]

    # Auto-compute distance from last odometer reading if not explicitly entered
    if distance_km <= 0 and odometer_km > 0:
        last_rec = query_one(
            "SELECT odometer_km FROM fuel_records WHERE vehicle_id = ? AND odometer_km > 0 ORDER BY id DESC LIMIT 1",
            (vehicle_id,)
        )
        if last_rec and odometer_km > float(last_rec["odometer_km"]):
            distance_km = round(odometer_km - float(last_rec["odometer_km"]), 2)

    total_cost = round(quantity * price, 2)
    efficiency_kmpl = round(distance_km / quantity, 2) if distance_km > 0 else 0.0

    res = execute_write(
        """
        INSERT INTO fuel_records (
            vehicle_id, fuel_type, quantity_liters, price_per_liter, total_cost,
            odometer_km, distance_since_last_km, fuel_efficiency_kmpl, refuel_date, station
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (vehicle_id, fuel_type, quantity, price, total_cost, odometer_km, distance_km, efficiency_kmpl, refuel_date, station)
    )

    return jsonify({
        "success": True,
        "message": f"Fuel record saved for {vehicle['registration_number']} (${total_cost:,.2f})",
        "fuel_record_id": res["last_row_id"],
        "total_cost": total_cost,
        "fuel_efficiency_kmpl": efficiency_kmpl
    }), 201


@fuel_bp.route("/analytics", methods=["GET"])
@jwt_required
def get_fuel_analytics():
    """Return aggregated fuel consumption, cost, and efficiency metrics."""
    vehicle_id = request.args.get("vehicle_id", "").strip()
    start_date = request.args.get("start_date", "").strip()
    end_date = request.args.get("end_date", "").strip()
    analytics = compute_operational_analytics(
        start_date=start_date,
        end_date=end_date,
        vehicle_id=vehicle_id
    )
    return jsonify({
        "success": True,
        "fuel_analytics": analytics["fuel_analytics"]
    })


@fuel_bp.route("/export", methods=["GET"])
@jwt_required
def export_fuel_csv():
    """Export fuel transactions as downloadable CSV report."""
    records = query_all(
        """
        SELECT f.*, v.registration_number, v.vehicle_type
        FROM fuel_records f
        JOIN vehicles v ON f.vehicle_id = v.id
        ORDER BY f.refuel_date DESC
        """
    )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "ID", "Vehicle Plate", "Vehicle Type", "Fuel Type", "Quantity (L)",
        "Price/L ($)", "Total Cost ($)", "Odometer (km)", "Distance (km)",
        "Efficiency (km/L)", "Refuel Date", "Station"
    ])
    for r in records:
        writer.writerow([
            r["id"], r["registration_number"], r["vehicle_type"], r["fuel_type"],
            r["quantity_liters"], r["price_per_liter"], r["total_cost"],
            r["odometer_km"], r["distance_since_last_km"], r["fuel_efficiency_kmpl"],
            r["refuel_date"], r["station"]
        ])

    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=fleetflow_fuel_report.csv"}
    )
