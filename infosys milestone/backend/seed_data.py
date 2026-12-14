"""
FleetFlow - Complete Sample / Dummy Data Seed Script (Milestones 1, 2 & 3)
Populates realistic seed data for:
- Users, Drivers, Vehicles (Milestone 1)
- Optimized Routes, Trips, Shipments, Shipment History, Location Pings (Milestone 2)
- Maintenance Records, Alerts, Driver Assignments, Fuel Records (Milestone 3)
"""
import json
from datetime import datetime, timedelta, timezone
from backend.database import get_db, init_db
from backend.auth import hash_password
from backend.config import (
    ROLE_ADMIN,
    ROLE_FLEET_MANAGER,
    ROLE_DISPATCHER,
    ROLE_DRIVER
)
from backend.services.routing_service import build_route_alternatives, calculate_eta_timestamp

SAMPLE_USERS = [
    {
        "username": "admin",
        "email": "admin@fleetflow.io",
        "password": "Admin@123",
        "role": ROLE_ADMIN,
        "full_name": "Eleanor Vance (Chief Administrator)"
    },
    {
        "username": "fleet_manager",
        "email": "manager@fleetflow.io",
        "password": "Manager@123",
        "role": ROLE_FLEET_MANAGER,
        "full_name": "Marcus Kane (Fleet Operations Director)"
    },
    {
        "username": "dispatcher",
        "email": "dispatcher@fleetflow.io",
        "password": "Dispatcher@123",
        "role": ROLE_DISPATCHER,
        "full_name": "Sophia Chen (Senior Route Dispatcher)"
    },
    {
        "username": "driver",
        "email": "driver@fleetflow.io",
        "password": "Driver@123",
        "role": ROLE_DRIVER,
        "full_name": "Carlos Gomez (Lead Long-Haul Driver)"
    }
]

SAMPLE_DRIVERS = [
    {
        "full_name": "Carlos Gomez",
        "email": "carlos.gomez@fleetflow.io",
        "phone": "+1 (555) 234-5671",
        "license_number": "CDL-CA-908124",
        "license_type": "Class A Commercial",
        "status": "On Trip"
    },
    {
        "full_name": "Sarah Jenkins",
        "email": "sarah.jenkins@fleetflow.io",
        "phone": "+1 (555) 345-6782",
        "license_number": "CDL-TX-819230",
        "license_type": "Class B Commercial",
        "status": "On Trip"
    },
    {
        "full_name": "David Miller",
        "email": "david.miller@fleetflow.io",
        "phone": "+1 (555) 456-7893",
        "license_number": "CDL-IL-728194",
        "license_type": "Class A Commercial",
        "status": "On Trip"
    },
    {
        "full_name": "Amina Al-Mansoor",
        "email": "amina.mansoor@fleetflow.io",
        "phone": "+1 (555) 567-8904",
        "license_number": "CDL-NY-637281",
        "license_type": "Class A Commercial",
        "status": "Available"
    },
    {
        "full_name": "Liam O'Connor",
        "email": "liam.oconnor@fleetflow.io",
        "phone": "+1 (555) 678-9015",
        "license_number": "CDL-WA-546372",
        "license_type": "Class A Commercial",
        "status": "On Duty"
    },
    {
        "full_name": "Elena Rostova",
        "email": "elena.rostova@fleetflow.io",
        "phone": "+1 (555) 789-0126",
        "license_number": "CDL-OH-453627",
        "license_type": "Class B Commercial",
        "status": "Available"
    },
    {
        "full_name": "James Henderson",
        "email": "james.henderson@fleetflow.io",
        "phone": "+1 (555) 890-1237",
        "license_number": "CDL-FL-362514",
        "license_type": "Class A Commercial",
        "status": "Available"
    },
    {
        "full_name": "Priya Sharma",
        "email": "priya.sharma@fleetflow.io",
        "phone": "+1 (555) 901-2348",
        "license_number": "CDL-GA-271828",
        "license_type": "Class B Commercial",
        "status": "Off Duty"
    }
]

SAMPLE_VEHICLES = [
    {
        "registration_number": "FL-TRK-101",
        "vehicle_type": "Heavy Truck",
        "load_capacity_kg": 24000.0,
        "fuel_type": "Diesel",
        "driver_index": 0,
        "operational_status": "Active",
        "notes": "Freightliner Cascadia - Inter-state line haul."
    },
    {
        "registration_number": "FL-VAN-202",
        "vehicle_type": "Delivery Van",
        "load_capacity_kg": 3500.0,
        "fuel_type": "Diesel",
        "driver_index": 1,
        "operational_status": "Active",
        "notes": "Mercedes Sprinter 3500 - Urban express delivery."
    },
    {
        "registration_number": "FL-EV-303",
        "vehicle_type": "Electric Cargo Van",
        "load_capacity_kg": 1800.0,
        "fuel_type": "Electric",
        "driver_index": 2,
        "operational_status": "Active",
        "notes": "Ford E-Transit - Zero emission metropolitan route."
    },
    {
        "registration_number": "FL-TRK-404",
        "vehicle_type": "Heavy Truck",
        "load_capacity_kg": 28000.0,
        "fuel_type": "Diesel",
        "driver_index": 3,
        "operational_status": "In Maintenance",
        "notes": "Volvo FH16 - Scheduled 50,000km transmission overhaul."
    },
    {
        "registration_number": "FL-BOX-505",
        "vehicle_type": "Box Truck",
        "load_capacity_kg": 6500.0,
        "fuel_type": "Diesel",
        "driver_index": None,
        "operational_status": "Idle",
        "notes": "Isuzu NPR-HD - Staged at West Depot for regional dispatch."
    },
    {
        "registration_number": "FL-SEMI-606",
        "vehicle_type": "Electric Semi",
        "load_capacity_kg": 36000.0,
        "fuel_type": "Electric",
        "driver_index": 4,
        "operational_status": "Active",
        "notes": "Tesla Semi - Long-range highway automated convoy test."
    },
    {
        "registration_number": "FL-VAN-707",
        "vehicle_type": "Delivery Van",
        "load_capacity_kg": 2200.0,
        "fuel_type": "Petrol",
        "driver_index": None,
        "operational_status": "Idle",
        "notes": "Ram ProMaster 2500 - Standby vehicle for on-demand routes."
    },
    {
        "registration_number": "FL-TRK-808",
        "vehicle_type": "Heavy Truck",
        "load_capacity_kg": 30000.0,
        "fuel_type": "Diesel",
        "driver_index": None,
        "operational_status": "In Maintenance",
        "notes": "Kenworth T680 - Brake caliper replacement in Bay 3."
    },
    {
        "registration_number": "FL-TRK-909",
        "vehicle_type": "Heavy Truck",
        "load_capacity_kg": 25000.0,
        "fuel_type": "Diesel",
        "driver_index": 5,
        "operational_status": "Idle",
        "notes": "Scania R500 - Dedicated cold chain pharmaceutical transport."
    },
    {
        "registration_number": "FL-EV-010",
        "vehicle_type": "Electric Cargo Van",
        "load_capacity_kg": 2000.0,
        "fuel_type": "Electric",
        "driver_index": None,
        "operational_status": "Idle",
        "notes": "Rivian Commercial Van - Fully charged, pending route assignment."
    }
]


def seed_database(force=False):
    """
    Seed initial sample data across Milestones 1, 2, and 3 if tables are empty or force=True.
    Also backfills Milestone 2 & 3 tables if upgrading an existing Milestone 1 DB.
    """
    init_db()
    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("SELECT COUNT(*) FROM users;")
        user_count = cursor.fetchone()[0]
        cursor.execute("SELECT COUNT(*) FROM shipments;")
        shipment_count = cursor.fetchone()[0]

        if user_count > 0 and shipment_count > 0 and not force:
            return {
                "message": "Database already contains Milestone 1-3 seed data.",
                "users": user_count
            }

        if force:
            for tbl in (
                "background_jobs_log", "fuel_records", "driver_assignments",
                "maintenance_alerts", "maintenance_records", "route_changes",
                "location_pings", "shipment_history", "shipments",
                "trips", "routes", "vehicles", "drivers", "users"
            ):
                cursor.execute(f"DELETE FROM {tbl};")

        # 1. Users, Drivers, Vehicles (if empty)
        if user_count == 0 or force:
            for u in SAMPLE_USERS:
                pw_hash = hash_password(u["password"])
                cursor.execute(
                    """
                    INSERT OR REPLACE INTO users (username, email, password_hash, role, full_name)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (u["username"], u["email"], pw_hash, u["role"], u["full_name"])
                )

            driver_ids = []
            for d in SAMPLE_DRIVERS:
                cursor.execute(
                    """
                    INSERT OR REPLACE INTO drivers (full_name, email, phone, license_number, license_type, status)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (d["full_name"], d["email"], d["phone"], d["license_number"], d["license_type"], d["status"])
                )
                driver_ids.append(cursor.lastrowid)

            vehicle_ids = []
            for v in SAMPLE_VEHICLES:
                assigned_id = driver_ids[v["driver_index"]] if v["driver_index"] is not None else None
                cursor.execute(
                    """
                    INSERT OR REPLACE INTO vehicles (
                        registration_number, vehicle_type, load_capacity_kg, fuel_type,
                        assigned_driver_id, operational_status, notes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        v["registration_number"], v["vehicle_type"], v["load_capacity_kg"],
                        v["fuel_type"], assigned_id, v["operational_status"], v["notes"]
                    )
                )
                vehicle_ids.append(cursor.lastrowid)
        else:
            cursor.execute("SELECT id FROM drivers ORDER BY id ASC;")
            driver_ids = [r[0] for r in cursor.fetchall()]
            cursor.execute("SELECT id FROM vehicles ORDER BY id ASC;")
            vehicle_ids = [r[0] for r in cursor.fetchall()]
            cursor.execute("DELETE FROM trips;")

        # 2. Seed Milestone 2 Routes & Trips
        corridors = [
            ("Chicago Hub", "Detroit Logistics Park", vehicle_ids[0], driver_ids[0], "TRIP-9001", "In Transit"),
            ("Dallas Central Depot", "Fort Worth Facility", vehicle_ids[1], driver_ids[1], "TRIP-9002", "In Transit"),
            ("San Francisco Terminal", "San Jose Cargo Depot", vehicle_ids[2], driver_ids[2], "TRIP-9003", "In Transit"),
            ("Los Angeles Gateway", "Phoenix Freight Center", vehicle_ids[5], driver_ids[4], "TRIP-9004", "Scheduled"),
            ("Atlanta Distribution Center", "Charlotte Depot", vehicle_ids[8], driver_ids[5], "TRIP-9005", "Completed"),
        ]

        trip_ids = []
        route_ids = []
        now = datetime.now(timezone.utc)

        for idx, (orig, dest, vid, did, t_code, t_status) in enumerate(corridors):
            options = build_route_alternatives(orig, dest)
            chosen = next((o for o in options if o["is_recommended"]), options[0])
            cursor.execute(
                """
                INSERT INTO routes (
                    route_code, origin, destination, origin_lat, origin_lng,
                    dest_lat, dest_lng, route_type, distance_km, base_duration_min,
                    traffic_delay_min, estimated_duration_min, estimated_fuel_liters,
                    traffic_level, waypoints_json, is_recommended
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f"{chosen['route_code']}-{idx}", orig, dest,
                    chosen["origin_lat"], chosen["origin_lng"], chosen["dest_lat"], chosen["dest_lng"],
                    chosen["route_type"], chosen["distance_km"], chosen["base_duration_min"],
                    chosen["traffic_delay_min"], chosen["estimated_duration_min"],
                    chosen["estimated_fuel_liters"], chosen["traffic_level"],
                    chosen["waypoints_json"], 1
                )
            )
            rid = cursor.lastrowid
            route_ids.append((rid, chosen))

            eta_val = calculate_eta_timestamp(chosen["estimated_duration_min"])
            arr_val = now.strftime("%Y-%m-%d %H:%M:%S") if t_status == "Completed" else None
            sched_val = (now + timedelta(hours=2 if t_status == "Scheduled" else -1)).strftime("%Y-%m-%d %H:%M:%S")

            cursor.execute(
                """
                INSERT INTO trips (
                    trip_code, vehicle_id, driver_id, route_id, origin, destination,
                    status, scheduled_departure, arrival_time, eta, distance_km,
                    estimated_duration_min, traffic_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    t_code, vid, did, rid, orig, dest, t_status,
                    sched_val, arr_val, eta_val, chosen["distance_km"],
                    chosen["estimated_duration_min"], chosen["traffic_level"]
                )
            )
            tid = cursor.lastrowid
            trip_ids.append(tid)

            # Driver assignment record
            da_status = "Completed" if t_status == "Completed" else "Active"
            cursor.execute(
                """
                INSERT INTO driver_assignments (driver_id, vehicle_id, trip_id, status, notes)
                VALUES (?, ?, ?, ?, ?)
                """,
                (did, vid, tid, da_status, f"Primary assignment for {t_code}")
            )

            # Seed simulated GPS ping for In Transit vehicles
            if t_status == "In Transit":
                wps = chosen["waypoints"]
                mid_pt = wps[min(2, len(wps) - 1)]
                cursor.execute(
                    """
                    INSERT INTO location_pings (vehicle_id, trip_id, latitude, longitude, speed_kmh, heading_deg, is_simulated)
                    VALUES (?, ?, ?, ?, ?, ?, 1)
                    """,
                    (vid, tid, mid_pt[0], mid_pt[1], 78.5 - idx * 4.2, 65.0 + idx * 25.0)
                )

        # 3. Seed Milestone 2 Shipments & Status History
        sample_shipments = [
            ("SHP-1001", "Chicago Hub", "Detroit Logistics Park", 4200.0, "Midwest Auto Parts", trip_ids[0], "In Transit", 0, 0),
            ("SHP-1002", "Dallas Central Depot", "Fort Worth Facility", 1250.0, "LoneStar Retail", trip_ids[1], "Delayed", 1, 28),
            ("SHP-1003", "San Francisco Terminal", "San Jose Cargo Depot", 890.0, "BayTech Electronics", trip_ids[2], "In Transit", 0, 0),
            ("SHP-1004", "Los Angeles Gateway", "Phoenix Freight Center", 14500.0, "Sunbelt Solar Co.", trip_ids[3], "Assigned", 0, 0),
            ("SHP-1005", "Atlanta Distribution Center", "Charlotte Depot", 9600.0, "Apex Pharma", trip_ids[4], "Delivered", 0, 0),
            ("SHP-1006", "New York Port", "Boston Logistics Hub", 5400.0, "Atlantic Medical", None, "Created", 0, 0),
            ("SHP-1007", "Seattle Terminal", "Portland Distribution", 3100.0, "Cascade Timber", None, "Created", 0, 0),
        ]

        for s_code, orig, dest, wt, cust, tid, s_status, is_del, del_min in sample_shipments:
            eta_val = calculate_eta_timestamp(145) if tid else None
            act_val = now.strftime("%Y-%m-%d %H:%M:%S") if s_status == "Delivered" else None
            cursor.execute(
                """
                INSERT INTO shipments (
                    shipment_code, origin, destination, weight_kg, customer_name,
                    trip_id, status, eta, actual_delivery_time, is_delayed, delay_minutes
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (s_code, orig, dest, wt, cust, tid, s_status, eta_val, act_val, is_del, del_min)
            )
            sid = cursor.lastrowid
            cursor.execute(
                """
                INSERT INTO shipment_history (shipment_id, previous_status, new_status, changed_by, notes)
                VALUES (?, NULL, 'Created', 'System Seed', 'Shipment registered')
                """,
                (sid,)
            )
            if s_status in ("Assigned", "In Transit", "Delayed", "Delivered"):
                cursor.execute(
                    """
                    INSERT INTO shipment_history (shipment_id, previous_status, new_status, changed_by, notes)
                    VALUES (?, 'Created', 'Assigned', 'Sophia Chen (Dispatcher)', 'Assigned to scheduled trip')
                    """,
                    (sid,)
                )
            if s_status in ("In Transit", "Delayed", "Delivered"):
                cursor.execute(
                    """
                    INSERT INTO shipment_history (shipment_id, previous_status, new_status, changed_by, notes)
                    VALUES (?, 'Assigned', 'In Transit', 'Carlos Gomez (Driver)', 'Departed origin hub')
                    """,
                    (sid,)
                )
            if s_status == "Delayed":
                cursor.execute(
                    """
                    INSERT INTO shipment_history (shipment_id, previous_status, new_status, changed_by, notes)
                    VALUES (?, 'In Transit', 'Delayed', 'Traffic Monitor', 'Highway congestion caused 28 min delay')
                    """,
                    (sid,)
                )
            if s_status == "Delivered":
                cursor.execute(
                    """
                    INSERT INTO shipment_history (shipment_id, previous_status, new_status, changed_by, notes)
                    VALUES (?, 'In Transit', 'Delivered', 'Elena Rostova (Driver)', 'Delivered on schedule')
                    """,
                    (sid,)
                )

        # 4. Seed Milestone 3 Maintenance Records & Alerts
        today = now.date()
        sample_maint = [
            (vehicle_ids[3], "Engine Servicing", "50,000km transmission overhaul and coolant flush", (today - timedelta(days=1)).strftime("%Y-%m-%d"), None, "Detroit Heavy Truck Service", 1850.0, 0.0, "Transmission filter, gasket kit", "In Progress"),
            (vehicle_ids[7], "Brake Inspection", "Full air-brake caliper and rotor replacement in Bay 3", (today - timedelta(days=3)).strftime("%Y-%m-%d"), None, "FleetFlow Central Garage", 1200.0, 0.0, "Heavy-duty brake pads, calipers", "In Progress"),
            (vehicle_ids[0], "Oil Change", "Routine synthetic diesel oil and filter service", (today + timedelta(days=3)).strftime("%Y-%m-%d"), None, "Chicago Fleet Hub", 320.0, 0.0, "15W-40 Synthetic Oil", "Scheduled"),
            (vehicle_ids[4], "Tyre Replacement", "Rear axle dual-tyre tread replacement", (today - timedelta(days=2)).strftime("%Y-%m-%d"), None, "West Depot Service", 980.0, 0.0, "2x Commercial Radial Tyres", "Scheduled"),
            (vehicle_ids[1], "General Servicing", "25,000km inspection and cabin filter swap", (today - timedelta(days=14)).strftime("%Y-%m-%d"), (today - timedelta(days=14)).strftime("%Y-%m-%d"), "Dallas Auto Care", 240.0, 235.0, "Cabin & air filter", "Completed"),
            (vehicle_ids[6], "Unexpected Repairs", "Alternator belt snapped during regional run", (today - timedelta(days=22)).strftime("%Y-%m-%d"), (today - timedelta(days=21)).strftime("%Y-%m-%d"), "Austin Roadside Tech", 450.0, 480.0, "Serpentine belt, tensioner", "Completed"),
        ]

        for vid, cat, desc, s_date, c_date, centre, est_c, act_c, parts, m_stat in sample_maint:
            cursor.execute(
                """
                INSERT INTO maintenance_records (
                    vehicle_id, category, description, scheduled_date, completed_date,
                    service_centre, estimated_cost, actual_cost, replacement_parts, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (vid, cat, desc, s_date, c_date, centre, est_c, act_c, parts, m_stat)
            )
            mid = cursor.lastrowid
            if m_stat in ("Scheduled", "In Progress"):
                is_overdue = s_date < today.strftime("%Y-%m-%d")
                a_type = "Overdue" if is_overdue else "Upcoming"
                msg = f"{a_type.upper()}: {cat} scheduled for {s_date} at {centre}."
                cursor.execute(
                    """
                    INSERT INTO maintenance_alerts (maintenance_id, vehicle_id, alert_type, message, due_date, status)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (mid, vid, a_type, msg, s_date, a_type)
                )

        # 5. Seed Milestone 3 Fuel Monitoring Records
        sample_fuel = [
            (vehicle_ids[0], "Diesel", 210.0, 1.45, 51200.0, 740.0, (today - timedelta(days=6)).strftime("%Y-%m-%d"), "Chicago Petro Hub"),
            (vehicle_ids[0], "Diesel", 185.0, 1.48, 51860.0, 660.0, (today - timedelta(days=2)).strftime("%Y-%m-%d"), "Detroit Fuel Plaza"),
            (vehicle_ids[1], "Diesel", 68.0, 1.42, 34200.0, 520.0, (today - timedelta(days=4)).strftime("%Y-%m-%d"), "Dallas Express Fuel"),
            (vehicle_ids[4], "Diesel", 95.0, 1.44, 18900.0, 490.0, (today - timedelta(days=8)).strftime("%Y-%m-%d"), "West Depot Pump"),
            (vehicle_ids[6], "Petrol", 54.0, 1.35, 22450.0, 460.0, (today - timedelta(days=5)).strftime("%Y-%m-%d"), "Austin Energy Stop"),
            (vehicle_ids[8], "Diesel", 240.0, 1.46, 62100.0, 810.0, (today - timedelta(days=3)).strftime("%Y-%m-%d"), "Atlanta Fleet Fuel"),
        ]
        for vid, f_type, qty, price, odo, dist, r_date, station in sample_fuel:
            tot = round(qty * price, 2)
            eff = round(dist / qty, 2)
            cursor.execute(
                """
                INSERT INTO fuel_records (
                    vehicle_id, fuel_type, quantity_liters, price_per_liter, total_cost,
                    odometer_km, distance_since_last_km, fuel_efficiency_kmpl, refuel_date, station
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (vid, f_type, qty, price, tot, odo, dist, eff, r_date, station)
            )

        cursor.execute(
            """
            INSERT INTO background_jobs_log (job_name, status, details, records_processed)
            VALUES ('initial_seed_check', 'Success', 'Seeded Milestone 1, 2 & 3 demonstration records.', ?)
            """,
            (len(sample_shipments) + len(sample_maint),)
        )

    return {
        "message": "Complete Milestone 1, 2 & 3 sample data seeded successfully.",
        "users_count": len(SAMPLE_USERS),
        "drivers_count": len(SAMPLE_DRIVERS),
        "vehicles_count": len(SAMPLE_VEHICLES),
        "trips_count": len(corridors),
        "shipments_count": len(sample_shipments),
        "maintenance_count": len(sample_maint),
        "fuel_count": len(sample_fuel)
    }


if __name__ == "__main__":
    res = seed_database(force=True)
    print("Database seeding completed:", res)
