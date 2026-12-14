"""
FleetFlow - Milestone 1 Fleet Overview & Statistics Routes
Provides aggregated metrics for the Fleet Monitoring Dashboard Overview Cards:
- Total Fleet Count
- Active Vehicles
- Vehicles in Maintenance
- Idle Vehicles
- Total Drivers & Unassigned Drivers
- Breakdown by Vehicle Type & Fuel Type
"""
from flask import Blueprint, jsonify
from backend.database import query_all, query_one
from backend.auth import jwt_required

stats_bp = Blueprint("stats", __name__, url_prefix="/api/stats")

@stats_bp.route("/overview", methods=["GET"])
@jwt_required
def get_fleet_overview():
    """
    Returns aggregated KPIs for the Fleet Monitoring Dashboard cards.
    Accessible by all authenticated roles.
    """
    # Total vehicles
    total_vehicles = query_one("SELECT COUNT(*) AS count FROM vehicles")["count"]

    # Vehicles by status
    active_vehicles = query_one(
        "SELECT COUNT(*) AS count FROM vehicles WHERE operational_status = 'Active'"
    )["count"]

    maintenance_vehicles = query_one(
        "SELECT COUNT(*) AS count FROM vehicles WHERE operational_status = 'In Maintenance'"
    )["count"]

    idle_vehicles = query_one(
        "SELECT COUNT(*) AS count FROM vehicles WHERE operational_status = 'Idle'"
    )["count"]

    # Drivers count
    total_drivers = query_one("SELECT COUNT(*) AS count FROM drivers")["count"]

    # Unassigned drivers (drivers with no assigned vehicle)
    unassigned_drivers = query_one("""
        SELECT COUNT(*) AS count
        FROM drivers d
        LEFT JOIN vehicles v ON v.assigned_driver_id = d.id
        WHERE v.id IS NULL
    """)["count"]

    # Breakdown by vehicle type
    type_breakdown = query_all("""
        SELECT vehicle_type, COUNT(*) AS count
        FROM vehicles
        GROUP BY vehicle_type
        ORDER BY count DESC
    """)

    # Breakdown by fuel type
    fuel_breakdown = query_all("""
        SELECT fuel_type, COUNT(*) AS count
        FROM vehicles
        GROUP BY fuel_type
        ORDER BY count DESC
    """)

    return jsonify({
        "success": True,
        "overview": {
            "total_fleet_count": total_vehicles,
            "active_vehicles": active_vehicles,
            "maintenance_vehicles": maintenance_vehicles,
            "idle_vehicles": idle_vehicles,
            "total_drivers": total_drivers,
            "unassigned_drivers": unassigned_drivers,
            "assigned_drivers": total_drivers - unassigned_drivers,
            "type_breakdown": type_breakdown,
            "fuel_breakdown": fuel_breakdown
        }
    })
