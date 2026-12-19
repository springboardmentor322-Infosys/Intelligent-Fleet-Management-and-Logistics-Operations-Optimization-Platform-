import json
from sqlalchemy.orm import Session
from .models import User, Vehicle, Driver, Shipment, ShipmentMilestone, RoutePlan, MaintenanceRecord, Notification
from .auth import hash_password

def seed_database(db: Session):
    # Check if already seeded
    if db.query(User).first():
        return

    # 1. Users for each role defined in the specification
    users = [
        User(
            name="Alexander Vance (Admin)",
            email="admin@fleetflow.com",
            password_hash=hash_password("admin123"),
            role="Administrator",
            phone="+91 98490 11223",
            department="Executive IT & Security"
        ),
        User(
            name="Siddharth Rao (Fleet Manager)",
            email="manager@fleetflow.com",
            password_hash=hash_password("manager123"),
            role="Fleet Manager",
            phone="+91 98490 22334",
            department="Fleet Operations Hub"
        ),
        User(
            name="Ananya Sharma (Dispatcher)",
            email="dispatcher@fleetflow.com",
            password_hash=hash_password("dispatcher123"),
            role="Dispatcher",
            phone="+91 98490 33445",
            department="Logistics & Dispatch"
        ),
        User(
            name="Rajesh Verma (Senior Driver)",
            email="driver@fleetflow.com",
            password_hash=hash_password("driver123"),
            role="Driver",
            phone="+91 98490 44556",
            department="Commercial Transport"
        )
    ]
    db.add_all(users)
    db.commit()

    # 2. Drivers
    drivers = [
        Driver(
            name="Rajesh Verma",
            email="rajesh.v@fleetflow.com",
            phone="+91 98765 43210",
            license_number="DL-AP-2018-99014",
            license_type="Heavy Transport Vehicle (HTV)",
            experience_years=8,
            assigned_vehicle="AP39FF1024",
            status="On Trip",
            attendance_rate=98.5,
            performance_score=96.2,
            safety_rating=4.9,
            total_trips=218,
            total_distance_km=64500.0,
            joining_date="2021-03-10"
        ),
        Driver(
            name="Priya Nair",
            email="priya.nair@fleetflow.com",
            phone="+91 98765 43211",
            license_number="DL-TS-2019-88123",
            license_type="Commercial Goods Vehicle",
            experience_years=5,
            assigned_vehicle="TS09JK3312",
            status="Active",
            attendance_rate=97.0,
            performance_score=93.8,
            safety_rating=4.8,
            total_trips=164,
            total_distance_km=42300.0,
            joining_date="2022-06-15"
        ),
        Driver(
            name="Vikram Rathod",
            email="vikram.r@fleetflow.com",
            phone="+91 98765 43212",
            license_number="DL-KA-2017-77234",
            license_type="Heavy Transport Vehicle (HTV)",
            experience_years=10,
            assigned_vehicle="KA05MN9088",
            status="On Trip",
            attendance_rate=99.0,
            performance_score=98.0,
            safety_rating=5.0,
            total_trips=310,
            total_distance_km=89200.0,
            joining_date="2020-01-20"
        ),
        Driver(
            name="Sunil Kulkarni",
            email="sunil.k@fleetflow.com",
            phone="+91 98765 43213",
            license_number="DL-MH-2020-66345",
            license_type="Medium Transport Carrier",
            experience_years=4,
            assigned_vehicle="MH12PQ4501",
            status="Active",
            attendance_rate=94.5,
            performance_score=89.5,
            safety_rating=4.6,
            total_trips=122,
            total_distance_km=31500.0,
            joining_date="2023-04-12"
        ),
        Driver(
            name="Karthik Selvam",
            email="karthik.s@fleetflow.com",
            phone="+91 98765 43214",
            license_number="DL-TN-2021-55456",
            license_type="Heavy Multi-Axle Vehicle",
            experience_years=6,
            assigned_vehicle="TN07RT8820",
            status="Off Duty",
            attendance_rate=92.0,
            performance_score=87.0,
            safety_rating=4.5,
            total_trips=145,
            total_distance_km=39800.0,
            joining_date="2022-11-05"
        ),
        Driver(
            name="Amitabh Sen",
            email="amitabh.sen@fleetflow.com",
            phone="+91 98765 43215",
            license_number="DL-DL-2019-44567",
            license_type="Commercial Transport Vehicle",
            experience_years=7,
            assigned_vehicle="Unassigned",
            status="Active",
            attendance_rate=95.0,
            performance_score=91.0,
            safety_rating=4.7,
            total_trips=178,
            total_distance_km=48100.0,
            joining_date="2021-08-18"
        )
    ]
    db.add_all(drivers)
    db.commit()

    # 3. Vehicles
    vehicles = [
        Vehicle(
            registration_number="AP39FF1024",
            vehicle_type="Heavy Cargo Truck",
            capacity=18.5,
            fuel_type="Diesel",
            driver_name="Rajesh Verma",
            driver_id=1,
            status="On Trip",
            fuel_level=72.0,
            odometer_km=48920.0,
            current_lat=16.8920,
            current_lng=80.1240,
            speed_kmh=64.0,
            heading_deg=315.0,
            last_service_date="2026-09-15"
        ),
        Vehicle(
            registration_number="TS09JK3312",
            vehicle_type="Medium Express Van",
            capacity=4.2,
            fuel_type="Electric",
            driver_name="Priya Nair",
            driver_id=2,
            status="Available",
            fuel_level=94.0,
            odometer_km=21450.0,
            current_lat=17.3850,
            current_lng=78.4867,
            speed_kmh=0.0,
            heading_deg=0.0,
            last_service_date="2026-10-02"
        ),
        Vehicle(
            registration_number="KA05MN9088",
            vehicle_type="Refrigerated Carrier",
            capacity=12.0,
            fuel_type="Diesel",
            driver_name="Vikram Rathod",
            driver_id=3,
            status="On Trip",
            fuel_level=61.0,
            odometer_km=72300.0,
            current_lat=14.6819,
            current_lng=77.6006,
            speed_kmh=71.5,
            heading_deg=185.0,
            last_service_date="2026-08-20"
        ),
        Vehicle(
            registration_number="MH12PQ4501",
            vehicle_type="Heavy Multi-Axle",
            capacity=24.0,
            fuel_type="Diesel",
            driver_name="Sunil Kulkarni",
            driver_id=4,
            status="Available",
            fuel_level=85.0,
            odometer_km=61200.0,
            current_lat=17.3850,
            current_lng=78.4867,
            speed_kmh=0.0,
            heading_deg=90.0,
            last_service_date="2026-09-28"
        ),
        Vehicle(
            registration_number="TN07RT8820",
            vehicle_type="Mini Cargo Truck",
            capacity=3.0,
            fuel_type="CNG",
            driver_name="Karthik Selvam",
            driver_id=5,
            status="Maintenance",
            fuel_level=42.0,
            odometer_km=34500.0,
            current_lat=13.0827,
            current_lng=80.2707,
            speed_kmh=0.0,
            heading_deg=0.0,
            last_service_date="2026-07-11"
        ),
        Vehicle(
            registration_number="DL01AB9911",
            vehicle_type="Light Commercial Van",
            capacity=2.5,
            fuel_type="Electric",
            driver_name="Unassigned",
            driver_id=None,
            status="Available",
            fuel_level=100.0,
            odometer_km=11200.0,
            current_lat=17.4399,
            current_lng=78.3986,
            speed_kmh=0.0,
            heading_deg=0.0,
            last_service_date="2026-10-14"
        )
    ]
    db.add_all(vehicles)
    db.commit()

    # 4. Shipments & Milestones
    s1 = Shipment(
        tracking_code="FF-2026-1001",
        customer_name="TechPro Electronics Ltd",
        cargo_type="Server Rack Hardware",
        cargo_weight=6.8,
        priority="Urgent",
        origin="Vijayawada",
        origin_lat=16.5062,
        origin_lng=80.6480,
        destination="Hyderabad",
        destination_lat=17.3850,
        destination_lng=78.4867,
        driver_name="Rajesh Verma",
        driver_id=1,
        vehicle_reg="AP39FF1024",
        vehicle_id=1,
        status="In Transit",
        progress=68,
        eta="Today, 06:45 PM",
        distance_km=275.0,
        estimated_time_hours=5.2
    )
    s2 = Shipment(
        tracking_code="FF-2026-1002",
        customer_name="GreenPharma Bio-Solutions",
        cargo_type="Temperature Controlled Vaccines",
        cargo_weight=8.5,
        priority="Express",
        origin="Hyderabad",
        origin_lat=17.3850,
        origin_lng=78.4867,
        destination="Bengaluru",
        destination_lat=12.9716,
        destination_lng=77.5946,
        driver_name="Vikram Rathod",
        driver_id=3,
        vehicle_reg="KA05MN9088",
        vehicle_id=3,
        status="In Transit",
        progress=54,
        eta="Tomorrow, 08:30 AM",
        distance_km=570.0,
        estimated_time_hours=10.5
    )
    s3 = Shipment(
        tracking_code="FF-2026-1003",
        customer_name="Apex Automotive Fabricators",
        cargo_type="Heavy Chassis Components",
        cargo_weight=14.0,
        priority="Standard",
        origin="Guntur",
        origin_lat=16.3067,
        origin_lng=80.4365,
        destination="Chennai",
        destination_lat=13.0827,
        destination_lng=80.2707,
        driver_name="Sunil Kulkarni",
        driver_id=4,
        vehicle_reg="MH12PQ4501",
        vehicle_id=4,
        status="Assigned",
        progress=15,
        eta="Tomorrow, 02:15 PM",
        distance_km=380.0,
        estimated_time_hours=7.4
    )
    s4 = Shipment(
        tracking_code="FF-2026-1004",
        customer_name="Visakha Seafood Exports",
        cargo_type="Frozen Sea Products",
        cargo_weight=11.2,
        priority="Standard",
        origin="Visakhapatnam",
        origin_lat=17.6868,
        origin_lng=83.2185,
        destination="Vijayawada",
        destination_lat=16.5062,
        destination_lng=80.6480,
        driver_name="Priya Nair",
        driver_id=2,
        vehicle_reg="TS09JK3312",
        vehicle_id=2,
        status="Delivered",
        progress=100,
        eta="Delivered Yesterday, 04:30 PM",
        distance_km=350.0,
        estimated_time_hours=6.5
    )
    s5 = Shipment(
        tracking_code="FF-2026-1005",
        customer_name="Telangana Textiles Consortium",
        cargo_type="Export Cotton Bales",
        cargo_weight=16.5,
        priority="Low",
        origin="Hyderabad",
        origin_lat=17.3850,
        origin_lng=78.4867,
        destination="Mumbai",
        destination_lat=19.0760,
        destination_lng=72.8777,
        driver_name="Unassigned",
        driver_id=None,
        vehicle_reg="Unassigned",
        vehicle_id=None,
        status="Created",
        progress=0,
        eta="Friday, 05:00 PM",
        distance_km=710.0,
        estimated_time_hours=13.0
    )
    s6 = Shipment(
        tracking_code="FF-2026-1006",
        customer_name="South Coast Agro Millers",
        cargo_type="Raw Paddy Grain",
        cargo_weight=15.0,
        priority="Standard",
        origin="Guntur",
        origin_lat=16.3067,
        origin_lng=80.4365,
        destination="Hyderabad",
        destination_lat=17.3850,
        destination_lng=78.4867,
        driver_name="Rajesh Verma",
        driver_id=1,
        vehicle_reg="AP39FF1024",
        vehicle_id=1,
        status="Delayed",
        progress=45,
        eta="Today, 09:15 PM (Delayed)",
        distance_km=290.0,
        estimated_time_hours=5.8
    )

    db.add_all([s1, s2, s3, s4, s5, s6])
    db.commit()

    # Milestones for s1
    milestones_s1 = [
        ShipmentMilestone(shipment_id=s1.id, status="Created", location="Vijayawada Hub", notes="Shipment manifest booked and cargo weight certified."),
        ShipmentMilestone(shipment_id=s1.id, status="Assigned", location="Vijayawada Hub", notes="Assigned to Vehicle AP39FF1024 (Driver: Rajesh Verma)."),
        ShipmentMilestone(shipment_id=s1.id, status="In Transit", location="Nandigama Tollway", notes="Departed origin depot on time. Cruising speed 65 km/h."),
        ShipmentMilestone(shipment_id=s1.id, status="In Transit", location="Kodad Checkpost", notes="Geofence boundary crossed. Odometer verified.")
    ]
    db.add_all(milestones_s1)

    # 5. Route Plans
    routes = [
        RoutePlan(
            route_code="RT-101",
            name="Vijayawada → Hyderabad Corridor (Fastest)",
            origin="Vijayawada",
            destination="Hyderabad",
            optimization_type="Fastest",
            distance_km=275.0,
            eta="5h 10m",
            traffic_level="Moderate",
            fuel_estimate_liters=42.0,
            cost_estimate=4120.0,
            status="Optimized"
        ),
        RoutePlan(
            route_code="RT-102",
            name="Guntur → Chennai Coastal Highway (Fuel Efficient)",
            origin="Guntur",
            destination="Chennai",
            optimization_type="Fuel Efficient",
            distance_km=380.0,
            eta="7h 20m",
            traffic_level="Low",
            fuel_estimate_liters=52.5,
            cost_estimate=5180.0,
            status="Optimized"
        ),
        RoutePlan(
            route_code="RT-103",
            name="Hyderabad → Bengaluru NH44 (Traffic Avoidance)",
            origin="Hyderabad",
            destination="Bengaluru",
            optimization_type="Traffic Avoidance",
            distance_km=570.0,
            eta="10h 40m",
            traffic_level="Heavy",
            fuel_estimate_liters=86.0,
            cost_estimate=8470.0,
            status="Recalculated"
        ),
        RoutePlan(
            route_code="RT-104",
            name="Visakhapatnam → Vijayawada NH16 (Shortest)",
            origin="Visakhapatnam",
            destination="Vijayawada",
            optimization_type="Shortest",
            distance_km=350.0,
            eta="6h 30m",
            traffic_level="Low",
            fuel_estimate_liters=49.0,
            cost_estimate=4820.0,
            status="Optimized"
        )
    ]
    db.add_all(routes)

    # 6. Maintenance Records
    maintenance_tasks = [
        MaintenanceRecord(
            vehicle_reg="TN07RT8820",
            category="Brake Service",
            description="Brake pad wear detected below threshold during daily telematics scan.",
            scheduled_date="2026-10-18",
            cost=4200.0,
            status="Overdue",
            technician="Chennai Freight Garage"
        ),
        MaintenanceRecord(
            vehicle_reg="AP39FF1024",
            category="Oil Change",
            description="Engine oil viscosity maintenance scheduled at 50,000 km threshold.",
            scheduled_date="2026-10-25",
            cost=2800.0,
            status="Due Soon",
            technician="Vijayawada Service Hub"
        ),
        MaintenanceRecord(
            vehicle_reg="TS09JK3312",
            category="General Inspection",
            description="Quarterly EV battery health diagnostic and suspension alignment inspection.",
            scheduled_date="2026-11-02",
            cost=1500.0,
            status="Scheduled",
            technician="Hyderabad EV Tech Center"
        ),
        MaintenanceRecord(
            vehicle_reg="KA05MN9088",
            category="Tire Replacement",
            description="Rear dual axle tire set replacement due to scheduled tread depth exhaustion.",
            scheduled_date="2026-11-08",
            cost=18500.0,
            status="Scheduled",
            technician="Bengaluru Highway Workshop"
        ),
        MaintenanceRecord(
            vehicle_reg="MH12PQ4501",
            category="Engine Service",
            description="Fuel injector nozzle cleaning and turbocharger boost pressure calibration.",
            scheduled_date="2026-09-28",
            completed_date="2026-09-29",
            cost=9400.0,
            status="Completed",
            technician="Hyderabad Central Depot"
        )
    ]
    db.add_all(maintenance_tasks)

    # 7. Notifications across categories and channels
    notifications = [
        Notification(
            title="Overdue Maintenance Alert: TN07RT8820",
            message="Vehicle TN07RT8820 is overdue for Brake Service. Inspection recommended immediately.",
            category="maintenance",
            channel="email",
            severity="danger",
            is_read=False
        ),
        Notification(
            title="Shipment Delay Warning: FF-2026-1006",
            message="Heavy monsoon traffic near Suryapet corridor has caused a 45 min ETA delay.",
            category="shipment",
            channel="sms",
            severity="warning",
            is_read=False
        ),
        Notification(
            title="Driver Trip Assignment: Rajesh Verma",
            message="Rajesh Verma assigned to dispatch consignment FF-2026-1001 to Hyderabad Central.",
            category="driver",
            channel="push",
            severity="info",
            is_read=False
        ),
        Notification(
            title="Route Recalculated: RT-103",
            message="Dynamic traffic bypass rerouted vehicle away from Jadcherla bottleneck.",
            category="route",
            channel="in_app",
            severity="warning",
            is_read=True
        ),
        Notification(
            title="Delivery Success: FF-2026-1004",
            message="Shipment FF-2026-1004 successfully delivered to Visakha Seafood Exports.",
            category="delivery",
            channel="in_app",
            severity="success",
            is_read=True
        )
    ]
    db.add_all(notifications)

    db.commit()
