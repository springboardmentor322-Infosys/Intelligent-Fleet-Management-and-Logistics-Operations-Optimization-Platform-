import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import Driver, Shipment, Trip, User, Vehicle
from app.schemas import TripAssignmentUpdate, TripCreate, VehicleUpdate
from app.trips import create_trip, update_trip_assignment
from app.vehicles import update_vehicle


class DriverAssignmentApiTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine)()
        self.admin = self.create_user("admin", "ADMIN")
        self.fleet_manager = self.create_user("fleet_manager", "FLEET_MANAGER")
        self.dispatcher = self.create_user("dispatcher", "DISPATCHER")
        self.driver_user = self.create_user("driver", "DRIVER")
        self.driver = self.create_driver("Assignment Driver", "ASSIGN-001", self.driver_user)
        self.other_driver = self.create_driver("Other Driver", "ASSIGN-002")
        self.vehicle = self.create_vehicle("ASSIGN-VAN-1", self.driver)
        self.other_vehicle = self.create_vehicle("ASSIGN-VAN-2")
        self.db.commit()

    async def asyncTearDown(self):
        self.db.close()
        self.engine.dispose()

    def create_user(self, name, role):
        user = User(
            email=f"{name}@assignment-test.invalid",
            full_name=name.title(),
            hashed_password="unused",
            role=role,
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(user)
        self.db.flush()
        return user

    def create_driver(self, name, license_number, user=None, available=True):
        driver = Driver(
            user_id=user.id if user else None,
            full_name=name,
            license_number=license_number,
            is_available=available,
        )
        self.db.add(driver)
        self.db.flush()
        return driver

    def create_vehicle(self, registration, driver=None, status="IDLE"):
        vehicle = Vehicle(
            registration_number=registration,
            vehicle_type="Van",
            capacity=10,
            fuel_type="Diesel",
            status=status,
            assigned_driver_id=driver.id if driver else None,
        )
        self.db.add(vehicle)
        self.db.flush()
        return vehicle

    def route_result(self):
        return {
            "distance_meters": 12000,
            "duration_seconds": 1800,
            "route_geometry": '{"type":"LineString","coordinates":[[1,2],[3,4]]}',
        }

    async def make_trip(
        self,
        driver=None,
        vehicle=None,
        shipment_id=None,
        scheduled_at=None,
    ):
        data = TripCreate(
            shipment_id=shipment_id,
            vehicle_id=(vehicle or self.vehicle).id,
            driver_id=(driver or self.driver).id,
            origin_latitude=12.9,
            origin_longitude=77.5,
            destination_latitude=13.0,
            destination_longitude=77.6,
            scheduled_at=scheduled_at or datetime.now(timezone.utc) + timedelta(hours=2),
        )
        with patch("app.trips.calculate_route", return_value=self.route_result()):
            return await create_trip(data, self.db, self.admin)

    async def test_dispatcher_can_update_trip_assignment_and_link_shipment(self):
        shipment = Shipment(
            tracking_number="ASSIGN-SHIPMENT-1",
            pickup_location="Depot",
            delivery_location="Warehouse",
            status="CREATED",
        )
        self.db.add(shipment)
        self.db.commit()
        trip = await self.make_trip()

        updated = await update_trip_assignment(
            trip.id,
            TripAssignmentUpdate(
                driver_id=self.other_driver.id,
                vehicle_id=self.other_vehicle.id,
                shipment_id=shipment.id,
            ),
            self.db,
            self.dispatcher,
        )

        self.assertEqual(updated.driver_id, self.other_driver.id)
        self.assertEqual(updated.vehicle_id, self.other_vehicle.id)
        self.assertEqual(updated.shipment_id, shipment.id)
        self.assertEqual(shipment.assigned_driver_id, self.other_driver.id)
        self.assertEqual(shipment.assigned_vehicle_id, self.other_vehicle.id)
        self.assertEqual(shipment.status, "ASSIGNED")

    async def test_admin_and_fleet_manager_can_update_trip_assignments(self):
        for index, user in enumerate((self.admin, self.fleet_manager)):
            trip = await self.make_trip(
                scheduled_at=datetime.now(timezone.utc) + timedelta(hours=2 + index * 3)
            )
            updated = await update_trip_assignment(
                trip.id,
                TripAssignmentUpdate(
                    driver_id=self.other_driver.id,
                    vehicle_id=self.other_vehicle.id,
                ),
                self.db,
                user,
            )
            self.assertEqual(updated.driver_id, self.other_driver.id)
            self.assertEqual(updated.vehicle_id, self.other_vehicle.id)

    async def test_trip_creation_records_selected_driver_and_vehicle(self):
        trip = await self.make_trip(
            driver=self.other_driver,
            vehicle=self.other_vehicle,
        )
        self.assertEqual(trip.driver_id, self.other_driver.id)
        self.assertEqual(trip.vehicle_id, self.other_vehicle.id)
        self.assertIsNone(self.other_vehicle.assigned_driver_id)

    async def test_duplicate_overlapping_driver_vehicle_assignment_is_rejected(self):
        scheduled_at = datetime.now(timezone.utc) + timedelta(hours=2)
        await self.make_trip(scheduled_at=scheduled_at)
        second_trip = await self.make_trip(
            driver=self.other_driver,
            vehicle=self.other_vehicle,
            scheduled_at=scheduled_at,
        )

        with self.assertRaises(HTTPException) as raised:
            await update_trip_assignment(
                second_trip.id,
                TripAssignmentUpdate(
                    driver_id=self.driver.id,
                    vehicle_id=self.vehicle.id,
                ),
                self.db,
                self.admin,
            )
        self.assertEqual(raised.exception.status_code, 409)

    async def test_unavailable_driver_and_occupied_vehicle_are_rejected(self):
        trip = await self.make_trip()
        self.other_driver.is_available = False
        self.db.commit()
        with self.assertRaises(HTTPException) as raised:
            await update_trip_assignment(
                trip.id,
                TripAssignmentUpdate(
                    driver_id=self.other_driver.id,
                    vehicle_id=self.other_vehicle.id,
                ),
                self.db,
                self.admin,
            )
        self.assertEqual(raised.exception.status_code, 409)
        self.other_driver.is_available = True

        occupied_vehicle = self.create_vehicle("ASSIGN-OCCUPIED", status="IN_USE")
        active_trip = Trip(
            vehicle_id=occupied_vehicle.id,
            driver_id=self.other_driver.id,
            origin_latitude=12.9,
            origin_longitude=77.5,
            destination_latitude=13.0,
            destination_longitude=77.6,
            scheduled_at=datetime.now(timezone.utc),
            status="IN_PROGRESS",
            created_by_user_id=self.admin.id,
        )
        self.db.add(active_trip)
        self.db.commit()
        with self.assertRaises(HTTPException) as raised:
            await update_trip_assignment(
                trip.id,
                TripAssignmentUpdate(
                    driver_id=self.other_driver.id,
                    vehicle_id=occupied_vehicle.id,
                ),
                self.db,
                self.admin,
            )
        self.assertEqual(raised.exception.status_code, 409)

    async def test_driver_cannot_assign_and_assignment_must_be_changed(self):
        trip = await self.make_trip()
        with self.assertRaises(HTTPException) as raised:
            await update_trip_assignment(
                trip.id,
                TripAssignmentUpdate(
                    driver_id=self.driver.id,
                    vehicle_id=self.vehicle.id,
                ),
                self.db,
                self.driver_user,
            )
        self.assertEqual(raised.exception.status_code, 403)

        with self.assertRaises(HTTPException) as raised:
            await update_trip_assignment(
                trip.id,
                TripAssignmentUpdate(
                    driver_id=self.driver.id,
                    vehicle_id=self.vehicle.id,
                ),
                self.db,
                self.admin,
            )
        self.assertEqual(raised.exception.status_code, 409)

    async def test_shipment_can_be_unassigned_from_scheduled_trip_and_vehicle(self):
        shipment = Shipment(
            tracking_number="ASSIGN-SHIPMENT-2",
            pickup_location="Depot",
            delivery_location="Warehouse",
            assigned_vehicle_id=self.vehicle.id,
            assigned_driver_id=self.driver.id,
            status="ASSIGNED",
        )
        self.db.add(shipment)
        self.db.commit()
        trip = await self.make_trip(shipment_id=shipment.id)

        updated = await update_trip_assignment(
            trip.id,
            TripAssignmentUpdate(
                driver_id=self.driver.id,
                vehicle_id=self.vehicle.id,
                shipment_id=None,
            ),
            self.db,
            self.admin,
        )
        self.assertIsNone(updated.shipment_id)
        self.assertEqual(shipment.status, "CREATED")
        self.assertIsNone(shipment.assigned_driver_id)
        self.assertIsNone(shipment.assigned_vehicle_id)

        unassigned_vehicle = self.create_vehicle("ASSIGN-UNASSIGNED", self.other_driver)
        updated_vehicle = update_vehicle(
            unassigned_vehicle.id,
            VehicleUpdate(assigned_driver_id=None),
            self.db,
            self.admin,
        )
        self.assertIsNone(updated_vehicle.assigned_driver_id)

    async def test_scheduled_trip_cannot_be_cancelled_by_unassigning_its_vehicle(self):
        trip = await self.make_trip()
        with self.assertRaises(HTTPException) as raised:
            update_vehicle(
                self.vehicle.id,
                VehicleUpdate(assigned_driver_id=None),
                self.db,
                self.admin,
            )
        self.assertEqual(raised.exception.status_code, 409)
        self.assertEqual(self.db.get(Trip, trip.id).driver_id, self.driver.id)

    async def test_vehicle_link_rejects_driver_with_trip_on_another_vehicle(self):
        await self.make_trip(driver=self.other_driver, vehicle=self.other_vehicle)
        unassigned_vehicle = self.create_vehicle("ASSIGN-EXTRA")
        self.db.commit()

        with self.assertRaises(HTTPException) as raised:
            update_vehicle(
                unassigned_vehicle.id,
                VehicleUpdate(assigned_driver_id=self.other_driver.id),
                self.db,
                self.admin,
            )
        self.assertEqual(raised.exception.status_code, 409)


if __name__ == "__main__":
    unittest.main()
