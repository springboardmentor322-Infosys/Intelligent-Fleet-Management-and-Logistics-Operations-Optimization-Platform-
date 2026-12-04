import unittest
from datetime import date, datetime, timezone
from decimal import Decimal

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import Driver, FuelLog, MaintenanceRecord, User, Vehicle
from app.schemas import VehicleCreate, VehicleUpdate
from app.vehicles import create_vehicle, delete_vehicle, update_vehicle


class VehicleManagementTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine)
        self.db = self.session_factory()
        self.admin = User(
            email="admin@vehicle-test.invalid",
            full_name="Vehicle Admin",
            hashed_password="unused",
            role="ADMIN",
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(self.admin)
        self.db.flush()
        self.driver = Driver(
            full_name="Vehicle Test Driver",
            license_number="VEHICLE-001",
            is_available=True,
        )
        self.db.add(self.driver)
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def vehicle_data(self, registration_number):
        return VehicleCreate(
            registration_number=registration_number,
            vehicle_type="Van",
            capacity=10,
            fuel_type="Diesel",
        )

    def test_vehicle_registration_is_normalized_and_editable(self):
        vehicle = create_vehicle(
            self.vehicle_data("  ff-100  "),
            self.db,
            self.admin,
        )
        self.assertEqual(vehicle.registration_number, "FF-100")

        updated = update_vehicle(
            vehicle.id,
            VehicleUpdate(registration_number="ff-101"),
            self.db,
            self.admin,
        )
        self.assertEqual(updated.registration_number, "FF-101")

    def test_case_insensitive_duplicate_registration_is_rejected(self):
        create_vehicle(self.vehicle_data("FF-100"), self.db, self.admin)
        with self.assertRaises(HTTPException) as raised:
            create_vehicle(self.vehicle_data("ff-100"), self.db, self.admin)
        self.assertEqual(raised.exception.status_code, 409)

    def test_registration_cannot_be_changed_to_an_existing_number(self):
        first = create_vehicle(self.vehicle_data("FF-100"), self.db, self.admin)
        second = create_vehicle(self.vehicle_data("FF-200"), self.db, self.admin)
        with self.assertRaises(HTTPException) as raised:
            update_vehicle(
                second.id,
                VehicleUpdate(registration_number="ff-100"),
                self.db,
                self.admin,
            )
        self.assertEqual(raised.exception.status_code, 409)
        self.assertEqual(self.db.get(Vehicle, first.id).registration_number, "FF-100")

    def test_invalid_vehicle_status_and_non_finite_capacity_are_rejected(self):
        with self.assertRaises(ValidationError):
            VehicleCreate(
                registration_number="FF-100",
                vehicle_type="Van",
                capacity=10,
                fuel_type="Diesel",
                status="BROKEN",
            )
        with self.assertRaises(ValidationError):
            VehicleCreate(
                registration_number="FF-100",
                vehicle_type="Van",
                capacity=float("inf"),
                fuel_type="Diesel",
            )

    def test_unavailable_driver_cannot_be_assigned(self):
        unavailable = Driver(
            full_name="Unavailable Driver",
            license_number="VEHICLE-UNAVAILABLE",
            is_available=False,
        )
        self.db.add(unavailable)
        self.db.commit()

        with self.assertRaises(HTTPException) as raised:
            create_vehicle(
                VehicleCreate(
                    registration_number="FF-300",
                    vehicle_type="Van",
                    capacity=10,
                    fuel_type="Diesel",
                    assigned_driver_id=unavailable.id,
                ),
                self.db,
                self.admin,
            )
        self.assertEqual(raised.exception.status_code, 409)

    def test_driver_cannot_be_assigned_to_vehicle_under_maintenance(self):
        vehicle = create_vehicle(self.vehicle_data("FF-400"), self.db, self.admin)
        update_vehicle(
            vehicle.id,
            VehicleUpdate(status="MAINTENANCE"),
            self.db,
            self.admin,
        )

        with self.assertRaises(HTTPException) as raised:
            update_vehicle(
                vehicle.id,
                VehicleUpdate(assigned_driver_id=self.driver.id),
                self.db,
                self.admin,
            )
        self.assertEqual(raised.exception.status_code, 409)
        self.assertIsNone(self.db.get(Vehicle, vehicle.id).assigned_driver_id)

    def test_vehicle_with_maintenance_or_fuel_history_cannot_be_deleted(self):
        maintenance_vehicle = create_vehicle(
            self.vehicle_data("FF-MAINT"),
            self.db,
            self.admin,
        )
        self.db.add(
            MaintenanceRecord(
                vehicle_id=maintenance_vehicle.id,
                maintenance_type="Inspection",
                description="Service record",
                service_date=date.today(),
                due_date=date.today(),
                status="SCHEDULED",
                created_by_user_id=self.admin.id,
            )
        )
        fuel_vehicle = Vehicle(
            registration_number="FF-FUEL",
            vehicle_type="Van",
            capacity=10,
            fuel_type="Diesel",
            status="IDLE",
        )
        self.db.add(fuel_vehicle)
        self.db.flush()
        self.db.add(
            FuelLog(
                vehicle_id=fuel_vehicle.id,
                refueled_at=datetime.now(timezone.utc),
                quantity=Decimal("10.000"),
                quantity_unit="LITERS",
                unit_price=Decimal("1.0000"),
                total_cost=Decimal("10.00"),
                created_by_user_id=self.admin.id,
            )
        )
        self.db.commit()

        for vehicle_id in (maintenance_vehicle.id, fuel_vehicle.id):
            with self.subTest(vehicle_id=vehicle_id):
                with self.assertRaises(HTTPException) as raised:
                    delete_vehicle(vehicle_id, self.db, self.admin)
                self.assertEqual(raised.exception.status_code, 409)


if __name__ == "__main__":
    unittest.main()
