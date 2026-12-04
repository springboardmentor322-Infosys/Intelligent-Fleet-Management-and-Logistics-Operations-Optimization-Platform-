import unittest
from datetime import date, datetime, timedelta, timezone
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.auth import require_roles
from app.database import Base
from app.drivers import (
    get_driver,
    get_driver_performance,
    get_my_attendance,
    list_drivers,
    read_driver_attendance,
    reassign_driver_vehicle,
    record_my_attendance,
    router as drivers_router,
    update_driver,
)
from app.maintenance import list_my_vehicle_maintenance
from app.models import Driver, MaintenanceRecord, Shipment, Trip, User, Vehicle, VehicleLocation
from app.schemas import (
    AttendanceAction,
    DriverUpdate,
    DriverVehicleAssignmentUpdate,
    VehicleUpdate,
)
from app.vehicles import update_vehicle


class DriverDashboardApiTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine)()
        self.driver_user = User(
            email="driver@driver-dashboard.invalid",
            full_name="Dashboard Driver",
            hashed_password="unused",
            role="DRIVER",
            approval_status="APPROVED",
            is_active=True,
        )
        self.other_user = User(
            email="other@driver-dashboard.invalid",
            full_name="Other Driver",
            hashed_password="unused",
            role="DRIVER",
            approval_status="APPROVED",
            is_active=True,
        )
        self.manager = User(
            email="manager@driver-dashboard.invalid",
            full_name="Fleet Manager",
            hashed_password="unused",
            role="FLEET_MANAGER",
            approval_status="APPROVED",
            is_active=True,
        )
        self.admin = User(
            email="admin@driver-dashboard.invalid",
            full_name="Fleet Admin",
            hashed_password="unused",
            role="ADMIN",
            approval_status="APPROVED",
            is_active=True,
        )
        self.dispatcher = User(
            email="dispatcher@driver-dashboard.invalid",
            full_name="Dispatcher",
            hashed_password="unused",
            role="DISPATCHER",
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add_all([
            self.driver_user,
            self.other_user,
            self.manager,
            self.admin,
            self.dispatcher,
        ])
        self.db.flush()
        self.driver = Driver(
            user_id=self.driver_user.id,
            full_name="Dashboard Driver",
            license_number="DASHBOARD-DRIVER",
            phone="555-0101",
        )
        self.other_driver = Driver(
            user_id=self.other_user.id,
            full_name="Other Driver",
            license_number="DASHBOARD-OTHER",
        )
        self.db.add_all([self.driver, self.other_driver])
        self.db.flush()
        self.vehicle = Vehicle(
            registration_number="DASHBOARD-VEHICLE",
            vehicle_type="Van",
            capacity=10,
            fuel_type="Diesel",
            status="IDLE",
            assigned_driver_id=self.driver.id,
        )
        self.other_vehicle = Vehicle(
            registration_number="OTHER-VEHICLE",
            vehicle_type="Truck",
            capacity=20,
            fuel_type="Diesel",
            status="IDLE",
            assigned_driver_id=self.other_driver.id,
        )
        self.db.add_all([self.vehicle, self.other_vehicle])
        self.db.flush()
        self.own_maintenance = MaintenanceRecord(
            vehicle_id=self.vehicle.id,
            maintenance_type="Inspection",
            description="Scheduled inspection",
            service_date=date.today(),
            due_date=date.today(),
            status="SCHEDULED",
            created_by_user_id=self.manager.id,
        )
        self.other_maintenance = MaintenanceRecord(
            vehicle_id=self.other_vehicle.id,
            maintenance_type="Oil change",
            description="Other vehicle service",
            service_date=date.today(),
            due_date=date.today(),
            status="SCHEDULED",
            created_by_user_id=self.manager.id,
        )
        self.db.add_all([self.own_maintenance, self.other_maintenance])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_driver_attendance_check_in_and_check_out_are_recorded(self):
        checked_in = record_my_attendance(
            AttendanceAction(status="CHECKED_IN"),
            self.db,
            self.driver_user,
        )
        self.assertEqual(checked_in["status"], "CHECKED_IN")
        self.assertEqual(checked_in["events"][0].status, "CHECKED_IN")

        with self.assertRaises(HTTPException) as raised:
            record_my_attendance(
                AttendanceAction(status="CHECKED_IN"),
                self.db,
                self.driver_user,
            )
        self.assertEqual(raised.exception.status_code, 409)

        checked_out = record_my_attendance(
            AttendanceAction(status="CHECKED_OUT"),
            self.db,
            self.driver_user,
        )
        self.assertEqual(checked_out["status"], "CHECKED_OUT")
        self.assertEqual(
            [event.status for event in checked_out["events"][:2]],
            ["CHECKED_OUT", "CHECKED_IN"],
        )

    def test_attendance_is_driver_scoped_and_rejects_non_driver(self):
        own_summary = get_my_attendance(self.db, self.driver_user)
        other_summary = get_my_attendance(self.db, self.other_user)
        self.assertEqual(own_summary["events"], [])
        self.assertEqual(other_summary["events"], [])

        with self.assertRaises(HTTPException) as raised:
            record_my_attendance(
                AttendanceAction(status="CHECKED_OUT"),
                self.db,
                self.driver_user,
            )
        self.assertEqual(raised.exception.status_code, 409)

        with self.assertRaises(HTTPException) as raised:
            get_my_attendance(self.db, self.manager)
        self.assertEqual(raised.exception.status_code, 403)

    def test_driver_attendance_monitoring_respects_all_roles(self):
        for user in (self.admin, self.manager, self.dispatcher):
            summary = read_driver_attendance(self.driver.id, self.db, user)
            self.assertEqual(summary["events"], [])

        own_summary = read_driver_attendance(self.driver.id, self.db, self.driver_user)
        self.assertEqual(own_summary["events"], [])

        with self.assertRaises(HTTPException) as raised:
            read_driver_attendance(self.driver.id, self.db, self.other_user)
        self.assertEqual(raised.exception.status_code, 404)

    def test_driver_profile_is_scoped_and_dispatcher_personal_fields_are_redacted(self):
        admin_profile = get_driver(self.driver.id, self.db, self.admin)
        manager_profile = get_driver(self.driver.id, self.db, self.manager)
        driver_profile = get_driver(self.driver.id, self.db, self.driver_user)
        dispatcher_profile = get_driver(self.driver.id, self.db, self.dispatcher)

        self.assertEqual(admin_profile["license_number"], self.driver.license_number)
        self.assertEqual(manager_profile["phone"], self.driver.phone)
        self.assertEqual(driver_profile["license_number"], self.driver.license_number)
        self.assertIsNone(dispatcher_profile["license_number"])
        self.assertIsNone(dispatcher_profile["phone"])

        with self.assertRaises(HTTPException) as raised:
            get_driver(self.other_driver.id, self.db, self.driver_user)
        self.assertEqual(raised.exception.status_code, 404)

    def test_driver_performance_uses_all_driver_records_and_enforces_profile_scope(self):
        now = datetime.now(timezone.utc)
        delivered_early = Shipment(
            tracking_number="PERFORMANCE-EARLY",
            pickup_location="Origin A",
            delivery_location="Destination A",
            assigned_vehicle_id=self.vehicle.id,
            assigned_driver_id=self.driver.id,
            status="DELIVERED",
        )
        delivered_late = Shipment(
            tracking_number="PERFORMANCE-LATE",
            pickup_location="Origin B",
            delivery_location="Destination B",
            assigned_vehicle_id=self.vehicle.id,
            assigned_driver_id=self.driver.id,
            status="DELIVERED",
        )
        delayed = Shipment(
            tracking_number="PERFORMANCE-DELAYED",
            pickup_location="Origin C",
            delivery_location="Destination C",
            assigned_vehicle_id=self.vehicle.id,
            assigned_driver_id=self.driver.id,
            status="DELAYED",
        )
        other_delivery = Shipment(
            tracking_number="PERFORMANCE-OTHER",
            pickup_location="Other Origin",
            delivery_location="Other Destination",
            assigned_vehicle_id=self.other_vehicle.id,
            assigned_driver_id=self.other_driver.id,
            status="DELIVERED",
        )
        self.db.add_all([delivered_early, delivered_late, delayed, other_delivery])
        self.db.flush()

        def completed_trip(shipment_id=None, eta=None, completed=None):
            return Trip(
                shipment_id=shipment_id,
                vehicle_id=self.vehicle.id,
                driver_id=self.driver.id,
                origin_latitude=0,
                origin_longitude=0,
                destination_latitude=1,
                destination_longitude=1,
                scheduled_at=now,
                status="COMPLETED",
                estimated_arrival=eta,
                completed_at=completed,
                created_by_user_id=self.manager.id,
            )

        self.db.add_all([
            completed_trip(delivered_early.id, now, now - timedelta(minutes=5)),
            completed_trip(delivered_late.id, now - timedelta(minutes=5), now),
            completed_trip(),
        ])
        self.db.commit()

        expected = {
            "completed_trips": 3,
            "successful_deliveries": 2,
            "delayed_deliveries": 1,
            "on_time_delivery_percentage": 50.0,
            "on_time_delivery_sample_size": 2,
        }
        for user in (self.admin, self.manager, self.dispatcher, self.driver_user):
            self.assertEqual(
                get_driver_performance(self.driver.id, self.db, user),
                expected,
            )

        with self.assertRaises(HTTPException) as raised:
            get_driver_performance(self.other_driver.id, self.db, self.driver_user)
        self.assertEqual(raised.exception.status_code, 404)

    def test_driver_directory_redacts_dispatcher_and_handles_missing_profile_data(self):
        dispatcher_directory = list_drivers(self.db, self.dispatcher)
        dispatcher_entry = next(item for item in dispatcher_directory if item["id"] == self.driver.id)
        admin_directory = list_drivers(self.db, self.admin)
        admin_entry = next(item for item in admin_directory if item["id"] == self.driver.id)

        self.assertIsNone(dispatcher_entry["license_number"])
        self.assertIsNone(dispatcher_entry["phone"])
        self.assertEqual(admin_entry["license_number"], self.driver.license_number)
        self.assertEqual(admin_entry["phone"], self.driver.phone)
        self.assertIsNone(self.other_driver.phone)
        unassigned_driver = Driver(
            full_name="Unassigned Driver",
            license_number="UNASSIGNED-DRIVER",
            is_available=True,
        )
        self.db.add(unassigned_driver)
        self.db.commit()
        self.assertIsNone(self.db.query(Vehicle).filter_by(
            assigned_driver_id=unassigned_driver.id
        ).first())
        self.assertIsNone(self.db.query(VehicleLocation).first())
        self.assertIsNone(self.db.query(Trip).filter_by(
            driver_id=unassigned_driver.id
        ).first())
        self.assertIsNone(self.db.query(Shipment).filter_by(
            assigned_driver_id=unassigned_driver.id
        ).first())

    def test_unrecognized_role_cannot_read_driver_profiles(self):
        unknown_user = User(
            email="unknown@driver-dashboard.invalid",
            full_name="Unknown Role",
            hashed_password="unused",
            role="AUDITOR",
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(unknown_user)
        self.db.commit()

        with self.assertRaises(HTTPException) as raised:
            list_drivers(self.db, unknown_user)
        self.assertEqual(raised.exception.status_code, 403)

    def test_admin_and_fleet_manager_profile_updates_use_existing_driver_fields(self):
        updated = update_driver(
            self.driver.id,
            DriverUpdate(full_name="Updated Driver", phone="555-0199"),
            self.db,
            self.manager,
        )
        self.assertEqual(updated.full_name, "Updated Driver")
        self.assertEqual(updated.phone, "555-0199")

        updated = update_driver(
            self.driver.id,
            DriverUpdate(is_available=False),
            self.db,
            self.admin,
        )
        self.assertFalse(updated.is_available)

    def test_profile_vehicle_assignment_uses_existing_availability_validation(self):
        self.other_driver.is_available = False
        self.db.commit()
        with self.assertRaises(HTTPException) as raised:
            update_vehicle(
                self.vehicle.id,
                VehicleUpdate(assigned_driver_id=self.other_driver.id),
                self.db,
                self.admin,
            )
        self.assertEqual(raised.exception.status_code, 409)

    def test_driver_vehicle_reassignment_commits_both_sides_once(self):
        target = Vehicle(
            registration_number="REASSIGN-TARGET",
            vehicle_type="Van",
            capacity=8,
            fuel_type="Diesel",
            status="IDLE",
        )
        self.db.add(target)
        self.db.commit()

        with patch.object(self.db, "commit", wraps=self.db.commit) as commit:
            result = reassign_driver_vehicle(
                self.driver.id,
                DriverVehicleAssignmentUpdate(vehicle_id=target.id),
                self.db,
                self.manager,
            )

        commit.assert_called_once()
        self.db.expire_all()
        self.assertEqual(result, {"driver_id": self.driver.id, "vehicle_id": target.id})
        self.assertIsNone(self.db.get(Vehicle, self.vehicle.id).assigned_driver_id)
        self.assertEqual(
            self.db.get(Vehicle, target.id).assigned_driver_id,
            self.driver.id,
        )

    def test_driver_vehicle_reassignment_can_unassign_without_a_second_request(self):
        result = reassign_driver_vehicle(
            self.driver.id,
            DriverVehicleAssignmentUpdate(vehicle_id=None),
            self.db,
            self.manager,
        )

        self.assertEqual(result, {"driver_id": self.driver.id, "vehicle_id": None})
        self.assertIsNone(self.db.get(Vehicle, self.vehicle.id).assigned_driver_id)

    def test_failed_driver_vehicle_reassignment_rolls_back_both_assignments(self):
        target = Vehicle(
            registration_number="REASSIGN-ROLLBACK",
            vehicle_type="Van",
            capacity=8,
            fuel_type="Diesel",
            status="IDLE",
        )
        self.db.add(target)
        self.db.commit()

        def fail_commit():
            self.db.flush()
            raise IntegrityError("assignment transaction", {}, RuntimeError("forced failure"))

        with patch.object(self.db, "commit", side_effect=fail_commit):
            with self.assertRaises(HTTPException) as raised:
                reassign_driver_vehicle(
                    self.driver.id,
                    DriverVehicleAssignmentUpdate(vehicle_id=target.id),
                    self.db,
                    self.manager,
                )

        self.assertEqual(raised.exception.status_code, 409)
        self.db.expire_all()
        self.assertEqual(
            self.db.get(Vehicle, self.vehicle.id).assigned_driver_id,
            self.driver.id,
        )
        self.assertIsNone(self.db.get(Vehicle, target.id).assigned_driver_id)

    def test_driver_vehicle_reassignment_rejects_unavailable_resources(self):
        maintenance_vehicle = Vehicle(
            registration_number="REASSIGN-MAINTENANCE",
            vehicle_type="Van",
            capacity=8,
            fuel_type="Diesel",
            status="MAINTENANCE",
        )
        unavailable_vehicle = Vehicle(
            registration_number="REASSIGN-UNAVAILABLE-DRIVER",
            vehicle_type="Van",
            capacity=8,
            fuel_type="Diesel",
            status="IDLE",
        )
        self.db.add_all([maintenance_vehicle, unavailable_vehicle])
        self.db.commit()

        with self.assertRaises(HTTPException) as raised:
            reassign_driver_vehicle(
                self.driver.id,
                DriverVehicleAssignmentUpdate(vehicle_id=self.other_vehicle.id),
                self.db,
                self.manager,
            )
        self.assertEqual(raised.exception.status_code, 409)

        with self.assertRaises(HTTPException) as raised:
            reassign_driver_vehicle(
                self.driver.id,
                DriverVehicleAssignmentUpdate(vehicle_id=maintenance_vehicle.id),
                self.db,
                self.manager,
            )
        self.assertEqual(raised.exception.status_code, 409)
        self.assertEqual(
            self.db.get(Vehicle, self.vehicle.id).assigned_driver_id,
            self.driver.id,
        )

        self.driver.is_available = False
        self.db.commit()
        with self.assertRaises(HTTPException) as raised:
            reassign_driver_vehicle(
                self.driver.id,
                DriverVehicleAssignmentUpdate(vehicle_id=unavailable_vehicle.id),
                self.db,
                self.manager,
            )
        self.assertEqual(raised.exception.status_code, 409)
        self.assertIsNone(
            self.db.get(Vehicle, unavailable_vehicle.id).assigned_driver_id
        )

    def test_driver_vehicle_reassignment_is_limited_to_management_roles(self):
        route = next(
            route
            for route in drivers_router.routes
            if getattr(route, "path", None) == "/drivers/{driver_id}/vehicle"
        )
        role_check = next(
            dependency.call
            for dependency in route.dependant.dependencies
            if dependency.name == "current_user"
        )

        role_check(self.admin)
        role_check(self.manager)
        for user in (self.dispatcher, self.driver_user):
            with self.subTest(role=user.role):
                with self.assertRaises(HTTPException) as raised:
                    role_check(user)
                self.assertEqual(raised.exception.status_code, 403)

    def test_profile_management_roles_exclude_dispatcher_and_driver(self):
        require_roles("ADMIN", "FLEET_MANAGER")(self.admin)
        require_roles("ADMIN", "FLEET_MANAGER")(self.manager)
        for user in (self.dispatcher, self.driver_user):
            with self.assertRaises(HTTPException) as raised:
                require_roles("ADMIN", "FLEET_MANAGER")(user)
            self.assertEqual(raised.exception.status_code, 403)

    def test_driver_maintenance_returns_only_assigned_vehicle_records(self):
        records = list_my_vehicle_maintenance(self.db, self.driver_user)
        self.assertEqual([record.id for record in records], [self.own_maintenance.id])

        with self.assertRaises(HTTPException) as raised:
            list_my_vehicle_maintenance(self.db, self.manager)
        self.assertEqual(raised.exception.status_code, 403)


if __name__ == "__main__":
    unittest.main()
