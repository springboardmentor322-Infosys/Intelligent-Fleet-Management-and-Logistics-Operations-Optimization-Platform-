"""
FleetFlow - Complete Application Server (Milestones 1, 2 & 3)
Integrates:
- Blueprints for Auth, Vehicles, Drivers, Stats (Milestone 1)
- Blueprints for Shipments, Routes, Trips, GPS Tracking & SSE (Milestone 2)
- Blueprints for Maintenance, Driver Assignments, Fuel, Analytics & Jobs (Milestone 3)
- Pure-Python RFC 6455 WebSocket Server & Periodic Background Scheduler
"""
from flask import Flask, jsonify, render_template
from backend.config import BASE_DIR, SERVER_HOST, SERVER_PORT, WS_PORT, DEBUG_MODE, CORS_ORIGINS
from backend.database import init_db
from backend.seed_data import seed_database
from backend.routes.auth_routes import auth_bp
from backend.routes.vehicle_routes import vehicle_bp
from backend.routes.driver_routes import driver_bp
from backend.routes.stats_routes import stats_bp
from backend.routes.shipment_routes import shipment_bp
from backend.routes.route_routes import route_bp
from backend.routes.trip_routes import trip_bp
from backend.routes.tracking_routes import tracking_bp
from backend.routes.maintenance_routes import maintenance_bp
from backend.routes.assignment_routes import assignment_bp
from backend.routes.fuel_routes import fuel_bp
from backend.routes.analytics_routes import analytics_bp
from backend.services.realtime_service import start_websocket_server, get_realtime_status
from backend.services.scheduler_service import start_background_scheduler


def create_app():
    """Application factory for FleetFlow."""
    frontend_dir = BASE_DIR / "frontend"
    static_dir = frontend_dir / "static"
    template_dir = frontend_dir / "templates"

    app = Flask(
        __name__,
        static_folder=str(static_dir),
        template_folder=str(template_dir)
    )

    @app.after_request
    def add_cors_headers(response):
        response.headers["Access-Control-Allow-Origin"] = CORS_ORIGINS
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        return response

    # Milestone 1 Blueprints
    app.register_blueprint(auth_bp)
    app.register_blueprint(vehicle_bp)
    app.register_blueprint(driver_bp)
    app.register_blueprint(stats_bp)

    # Milestone 2 Blueprints
    app.register_blueprint(shipment_bp)
    app.register_blueprint(route_bp)
    app.register_blueprint(trip_bp)
    app.register_blueprint(tracking_bp)

    # Milestone 3 Blueprints
    app.register_blueprint(maintenance_bp)
    app.register_blueprint(assignment_bp)
    app.register_blueprint(fuel_bp)
    app.register_blueprint(analytics_bp)

    @app.route("/api/health", methods=["GET"])
    def health_check():
        return jsonify({
            "status": "online",
            "service": "FleetFlow Logistics & Fleet Management System",
            "milestone": "Milestone 1, 2 & 3",
            "version": "3.0.0",
            "realtime": get_realtime_status()
        })

    @app.route("/", methods=["GET"])
    def index():
        return render_template("index.html")

    @app.errorhandler(404)
    def not_found(e):
        return jsonify({"success": False, "error": "Endpoint not found"}), 404

    @app.errorhandler(500)
    def internal_error(e):
        return jsonify({"success": False, "error": "Internal server error"}), 500

    return app


def setup_and_run():
    """Initialize DB, seed data, launch WebSocket + Background Scheduler, and run Flask."""
    print("==========================================================")
    print("   FleetFlow Fleet Management System - Milestones 1, 2 & 3")
    print("==========================================================")
    print("Initializing Relational Database Schema...")
    init_db()

    print("Checking and seeding demonstration data...")
    seed_res = seed_database(force=False)
    print(f"Seed status: {seed_res.get('message', 'Done')}")

    print(f"Starting pure-Python WebSocket server on port {WS_PORT}...")
    start_websocket_server(host=SERVER_HOST, port=WS_PORT)

    print("Starting background maintenance & analytics scheduler...")
    start_background_scheduler()

    app = create_app()
    print(f"\nServer launching at http://{SERVER_HOST}:{SERVER_PORT}")
    print("Evaluation quick accounts:")
    print("  Administrator:  admin@fleetflow.io      / Admin@123")
    print("  Fleet Manager:  manager@fleetflow.io    / Manager@123")
    print("  Dispatcher:     dispatcher@fleetflow.io / Dispatcher@123")
    print("  Driver:         driver@fleetflow.io     / Driver@123")
    print("==========================================================\n")
    app.run(host=SERVER_HOST, port=SERVER_PORT, debug=DEBUG_MODE, threaded=True)


if __name__ == "__main__":
    setup_and_run()
