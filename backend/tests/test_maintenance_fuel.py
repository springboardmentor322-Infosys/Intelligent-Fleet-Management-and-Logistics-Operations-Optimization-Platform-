import asyncio
import unittest
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.auth import require_roles
from app.database import Base
from app.fuel import create_fuel_log, get_fuel_summary, list_fuel_logs
from app.maintenance import (
    create_maintenance_record,
    get_maintenance_alerts,
    get_maintenance_record,
    list_maintenance_records,
    update_maintenance_record,
)
from app.models import Driver, FuelLog, MaintenanceRecord, Trip, User, Vehicle
from app.schemas import FuelLogCreate, MaintenanceCreate, MaintenanceUpdate, TripCreate
from app.trips import create_trip


class MaintenanceFuelApiTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine)
        self.db = self.session_factory()
        self.admin = self.create_user("admin", "ADMIN")
        self.manager = self.create_user("manager", "FLEET_MANAGER")
        self.dispatcher = self.create_user("dispatcher", "DISPATCHER")
        self.driver = self.create_user("driver", "DRIVER")
        self.vehicle = Vehicle(
            registration_number="TEST-FUEL-001",
            vehicle_type="Van",
            capacity=10,
            fuel_type="Diesel",
            status="IDLE",
        )
        self.db.add(self.vehicle)
        self.driver_profile = Driver(
            user_id=self.driver.id,
            full_name="Test Driver",
            license_number="TEST-MAINT-DRIVER",
            is_available=True,
        )
        self.db.add(self.driver_profile)
        self.db.flush()
        self.vehicle.assigned_driver_id = self.driver_profile.id
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def create_user(self, name, role):
        user = User(
            email=f"{name}@test.invalid",
            full_name=name.title(),
            hashed_password="not-used",
            role=role,
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)
        return user

    def test_maintenance_and_fuel_records_persist_and_summarize(self):
        maintenance = create_maintenance_record(
            MaintenanceCreate(
                vehicle_id=self.vehicle.id,
                maintenance_type="Oil change",
                description="Replace engine oil and filter",
                service_date=date(2026, 10, 22),
                due_date=date(2026, 11, 22),
                cost=Decimal("125.50"),
            ),
            self.db,
            self.admin,
        )
        self.assertEqual(
            self.db.get(MaintenanceRecord, maintenance.id).status,
            "SCHEDULED",
        )

        fuel_log = create_fuel_log(
            FuelLogCreate(
                vehicle_id=self.vehicle.id,
                refueled_at=datetime(2026, 10, 22, 10, tzinfo=timezone.utc),
                quantity=Decimal("42.125"),
                quantity_unit="LITERS",
                unit_price=Decimal("1.2399"),
                odometer_km=Decimal("1250"),
                notes="Fleet card",
            ),
            self.db,
            self.admin,
        )
        stored_log = self.db.get(FuelLog, fuel_log.id)
        self.assertEqual(stored_log.total_cost, Decimal("52.23"))
        self.assertEqual(len(list_fuel_logs(None, self.db, self.admin)), 1)

        summary = get_fuel_summary(None, self.db, self.admin)
        self.assertEqual(summary["log_count"], 1)
        self.assertEqual(summary["quantity_liters"], Decimal("42.125"))
        self.assertEqual(summary["total_cost"], Decimal("52.23"))
        self.assertFalse(summary["consumption_available"])
        self.assertIn("fill-to-fill", summary["consumption_unavailable_reason"])

        updated = update_maintenance_record(
            maintenance.id,
            MaintenanceUpdate(status="IN_PROGRESS"),
            self.db,
            self.admin,
        )
        self.assertEqual(updated.status, "IN_PROGRESS")
        self.assertEqual(get_maintenance_alerts(self.db, self.admin)["upcoming_count"], 0)

    def test_fuel_and_maintenance_operations_are_restricted_to_fleet_roles(self):
        for user in (self.dispatcher, self.driver):
            with self.subTest(role=user.role):
                with self.assertRaises(HTTPException) as raised:
                    require_roles("ADMIN", "FLEET_MANAGER")(user)
                self.assertEqual(raised.exception.status_code, 403)

        for user in (self.admin, self.manager):
            require_roles("ADMIN", "FLEET_MANAGER")(user)

    def test_invalid_values_and_status_transitions_are_rejected(self):
        with self.assertRaises(ValidationError):
            MaintenanceCreate(
                vehicle_id=self.vehicle.id,
                maintenance_type="Inspection",
                description="Annual inspection",
                service_date=date(2026, 11, 22),
                due_date=date(2026, 10, 22),
                cost=Decimal("-1"),
            )

        with self.assertRaises(ValidationError):
            FuelLogCreate(
                vehicle_id=self.vehicle.id,
                refueled_at=datetime(2026, 10, 22, 10, tzinfo=timezone.utc),
                quantity=Decimal("0"),
                quantity_unit="LITERS",
                unit_price=Decimal("1.00"),
            )

        record = create_maintenance_record(
            MaintenanceCreate(
                vehicle_id=self.vehicle.id,
                maintenance_type="Inspection",
                description="Completed inspection",
                service_date=date(2026, 10, 1),
                due_date=date(2026, 11, 1),
                status="COMPLETED",
            ),
            self.db,
            self.admin,
        )
        with self.assertRaises(HTTPException) as raised:
            update_maintenance_record(
                record.id,
                MaintenanceUpdate(status="IN_PROGRESS"),
                self.db,
                self.admin,
            )
        self.assertEqual(raised.exception.status_code, 409)

    def test_dispatcher_can_read_records_but_cannot_update_them(self):
        record = self.create_maintenance()
        visible = list_maintenance_records(None, None, self.db, self.dispatcher)
        self.assertEqual([item.id for item in visible], [record.id])

        with self.assertRaises(HTTPException) as raised:
            require_roles("ADMIN", "FLEET_MANAGER")(self.dispatcher)
        self.assertEqual(raised.exception.status_code, 403)

    def test_driver_reads_only_records_for_their_assigned_vehicle(self):
        own_record = self.create_maintenance()
        other_vehicle = Vehicle(
            registration_number="TEST-MAINT-OTHER",
            vehicle_type="Van",
            capacity=10,
            fuel_type="Diesel",
            status="IDLE",
        )
        self.db.add(other_vehicle)
        self.db.flush()
        other_record = MaintenanceRecord(
            vehicle_id=other_vehicle.id,
            maintenance_type="Inspection",
            description="Other vehicle record",
            service_date=date(2026, 10, 22),
            due_date=date(2026, 11, 22),
            status="SCHEDULED",
            created_by_user_id=self.admin.id,
        )
        self.db.add(other_record)
        self.db.commit()

        visible = list_maintenance_records(None, None, self.db, self.driver)
        self.assertEqual([item.id for item in visible], [own_record.id])
        with self.assertRaises(HTTPException) as raised:
            get_maintenance_record(other_record.id, self.db, self.driver)
        self.assertEqual(raised.exception.status_code, 404)

    def test_starting_maintenance_marks_vehicle_unavailable_and_completion_does_not_restore_it(self):
        record = self.create_maintenance()
        update_maintenance_record(
            record.id,
            MaintenanceUpdate(status="IN_PROGRESS"),
            self.db,
            self.manager,
        )
        self.assertEqual(self.db.get(Vehicle, self.vehicle.id).status, "MAINTENANCE")

        update_maintenance_record(
            record.id,
            MaintenanceUpdate(status="COMPLETED"),
            self.db,
            self.manager,
        )
        self.assertEqual(self.db.get(Vehicle, self.vehicle.id).status, "MAINTENANCE")

    def test_maintenance_cannot_start_while_vehicle_has_scheduled_trip(self):
        self.db.add(
            Trip(
                vehicle_id=self.vehicle.id,
                driver_id=self.driver_profile.id,
                origin_latitude=0,
                origin_longitude=0,
                destination_latitude=1,
                destination_longitude=1,
                scheduled_at=datetime(2026, 10, 23, tzinfo=timezone.utc),
                status="SCHEDULED",
                created_by_user_id=self.admin.id,
            )
        )
        self.db.commit()
        record = self.create_maintenance()

        with self.assertRaises(HTTPException) as raised:
            update_maintenance_record(
                record.id,
                MaintenanceUpdate(status="IN_PROGRESS"),
                self.db,
                self.manager,
            )
        self.assertEqual(raised.exception.status_code, 409)
        self.assertEqual(self.db.get(Vehicle, self.vehicle.id).status, "IDLE")

    def test_driver_assignment_api_rejects_vehicle_after_maintenance_starts(self):
        record = self.create_maintenance()
        update_maintenance_record(
            record.id,
            MaintenanceUpdate(status="IN_PROGRESS"),
            self.db,
            self.manager,
        )
        trip_data = TripCreate(
            vehicle_id=self.vehicle.id,
            driver_id=self.driver_profile.id,
            origin_latitude=0,
            origin_longitude=0,
            destination_latitude=1,
            destination_longitude=1,
            scheduled_at=datetime.now(timezone.utc) + timedelta(days=1),
        )
        route = {
            "distance_meters": 1000,
            "duration_seconds": 3600,
            "route_geometry": "[]",
        }
        with patch("app.trips.calculate_route", return_value=route):
            with self.assertRaises(HTTPException) as raised:
                asyncio.run(create_trip(trip_data, self.db, self.manager))
        self.assertEqual(raised.exception.status_code, 409)

    def test_alert_counts_follow_role_scoping_and_keep_date_window(self):
        today = date.today()
        records = [
            MaintenanceRecord(
                vehicle_id=self.vehicle.id,
                maintenance_type="Inspection",
                description=f"Alert record {offset}",
                service_date=today - timedelta(days=20),
                due_date=today + timedelta(days=offset),
                status="SCHEDULED",
                created_by_user_id=self.admin.id,
            )
            for offset in (-1, 10)
        ]
        other_vehicle = Vehicle(
            registration_number="TEST-ALERT-OTHER",
            vehicle_type="Van",
            capacity=10,
            fuel_type="Diesel",
            status="IDLE",
        )
        self.db.add(other_vehicle)
        self.db.flush()
        records.append(
            MaintenanceRecord(
                vehicle_id=other_vehicle.id,
                maintenance_type="Inspection",
                description="Another driver's overdue alert",
                service_date=today - timedelta(days=30),
                due_date=today - timedelta(days=2),
                status="SCHEDULED",
                created_by_user_id=self.admin.id,
            )
        )
        self.db.add_all(records)
        self.db.commit()

        dispatcher_alerts = get_maintenance_alerts(self.db, self.dispatcher)
        driver_alerts = get_maintenance_alerts(self.db, self.driver)
        self.assertEqual(dispatcher_alerts["overdue_count"], 2)
        self.assertEqual(dispatcher_alerts["upcoming_count"], 1)
        self.assertEqual(driver_alerts["overdue_count"], 1)
        self.assertEqual(driver_alerts["upcoming_count"], 1)

    def create_maintenance(self):
        return create_maintenance_record(
            MaintenanceCreate(
                vehicle_id=self.vehicle.id,
                maintenance_type="General Servicing",
                description="Scheduled preventive maintenance",
                service_center="Fleet Service Centre",
                service_date=date(2026, 10, 22),
                due_date=date(2026, 11, 22),
                cost=Decimal("125.50"),
            ),
            self.db,
            self.admin,
        )


if __name__ == "__main__":
    unittest.main()
