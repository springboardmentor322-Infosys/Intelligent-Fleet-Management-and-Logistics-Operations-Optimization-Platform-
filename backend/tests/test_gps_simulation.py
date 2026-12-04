import asyncio
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app import gps_simulator
from app.auth import require_roles
from app.database import Base
from app.models import Driver, Trip, User, Vehicle, VehicleLocation
from app.schemas import VehicleSimulationStart


class GpsSimulationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine)
        self.db = self.session_factory()
        self.admin = self.create_user("admin", "ADMIN")
        self.manager = self.create_user("manager", "FLEET_MANAGER")
        self.dispatcher = self.create_user("dispatcher", "DISPATCHER")
        self.driver_user = self.create_user("driver", "DRIVER")
        self.driver = Driver(
            full_name="Simulated Driver",
            license_number="SIM-DRIVER-1",
            user_id=self.driver_user.id,
            is_available=False,
        )
        self.db.add(self.driver)
        self.db.flush()
        self.vehicle = Vehicle(
            registration_number="SIM-VEHICLE-1",
            vehicle_type="Van",
            capacity=10,
            fuel_type="Electric",
            status="IN_USE",
            assigned_driver_id=self.driver.id,
        )
        self.db.add(self.vehicle)
        self.db.flush()
        self.trip = Trip(
            vehicle_id=self.vehicle.id,
            driver_id=self.driver.id,
            origin_latitude=12.9,
            origin_longitude=77.5,
            destination_latitude=13.0,
            destination_longitude=77.6,
            scheduled_at=datetime.now(timezone.utc) - timedelta(minutes=5),
            status="IN_PROGRESS",
            route_preference="fastest",
            duration_seconds=1800,
            route_geometry='{"type":"LineString","coordinates":[[77.5,12.9],[77.55,12.95],[77.6,13.0]]}',
            estimated_arrival=datetime.now(timezone.utc) + timedelta(minutes=25),
            created_by_user_id=self.admin.id,
        )
        self.db.add(self.trip)
        self.db.commit()
        self.session_patch = patch.object(
            gps_simulator,
            "SessionLocal",
            self.session_factory,
        )
        self.session_patch.start()
        gps_simulator.simulations.clear()
        self.publish_patch = patch.object(
            gps_simulator.updates,
            "publish",
            new_callable=AsyncMock,
        )
        self.publish_mock = self.publish_patch.start()

    async def asyncTearDown(self):
        for vehicle_id in list(gps_simulator.simulations):
            await gps_simulator.stop_simulation(vehicle_id, self.admin)
        gps_simulator.simulations.clear()
        self.publish_patch.stop()
        self.session_patch.stop()
        self.db.close()
        self.engine.dispose()

    def create_user(self, name, role):
        user = User(
            email=f"{name}@gps-simulation.invalid",
            full_name=name.title(),
            hashed_password="unused",
            role=role,
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(user)
        self.db.flush()
        return user

    async def test_start_stop_persists_route_locations_and_publishes_simulated_event(self):
        started = await gps_simulator.start_simulation(
            self.vehicle.id,
            VehicleSimulationStart(
                trip_id=self.trip.id,
                interval_seconds=1,
                simulation_duration_seconds=300,
            ),
            self.db,
            self.admin,
        )
        self.assertEqual(started["status"], "RUNNING")
        self.assertEqual(started["vehicle_id"], self.vehicle.id)

        await asyncio.sleep(0.05)
        stopped = await gps_simulator.stop_simulation(self.vehicle.id, self.admin)
        self.assertEqual(stopped["status"], "STOPPED")
        records = self.db.scalars(
            select(VehicleLocation).where(
                VehicleLocation.vehicle_id == self.vehicle.id,
                VehicleLocation.trip_id == self.trip.id,
            )
        ).all()
        self.assertGreaterEqual(len(records), 1)
        self.assertEqual(records[0].source, "SIMULATED")
        self.assertTrue(self.publish_mock.await_args_list)
        location_events = [
            call.args[0]
            for call in self.publish_mock.await_args_list
            if call.args[0]["type"] == "location.updated"
        ]
        event = location_events[0]
        self.assertEqual(event["type"], "location.updated")
        self.assertEqual(event["source"], "SIMULATED")
        self.assertEqual(event["vehicle_id"], self.vehicle.id)

    async def test_vehicle_trip_mismatch_and_inactive_trip_are_rejected(self):
        other_vehicle = Vehicle(
            registration_number="SIM-VEHICLE-2",
            vehicle_type="Van",
            capacity=10,
            fuel_type="Electric",
            status="IDLE",
        )
        self.db.add(other_vehicle)
        self.db.commit()

        with self.assertRaises(HTTPException) as mismatch:
            await gps_simulator.start_simulation(
                other_vehicle.id,
                VehicleSimulationStart(trip_id=self.trip.id),
                self.db,
                self.admin,
            )
        self.assertEqual(mismatch.exception.status_code, 409)

        self.trip.status = "SCHEDULED"
        self.db.commit()
        with self.assertRaises(HTTPException) as inactive:
            await gps_simulator.start_simulation(
                self.vehicle.id,
                VehicleSimulationStart(trip_id=self.trip.id),
                self.db,
                self.admin,
            )
        self.assertEqual(inactive.exception.status_code, 409)

    async def test_simulation_controls_are_restricted_to_admin_and_manager(self):
        require_roles(*gps_simulator.SIMULATOR_ROLES)(self.admin)
        require_roles(*gps_simulator.SIMULATOR_ROLES)(self.manager)
        for user in (self.dispatcher, self.driver_user):
            with self.assertRaises(HTTPException) as denied:
                require_roles(*gps_simulator.SIMULATOR_ROLES)(user)
            self.assertEqual(denied.exception.status_code, 403)

    async def test_interval_and_duration_are_validated(self):
        with self.assertRaises(ValidationError):
            VehicleSimulationStart(trip_id=self.trip.id, interval_seconds=0)
        with self.assertRaises(ValidationError):
            VehicleSimulationStart(trip_id=self.trip.id, simulation_duration_seconds=1)

    async def test_route_interpolation_follows_saved_route_without_coordinate_jumps(self):
        route = gps_simulator._validated_route(self.trip)
        midpoint = gps_simulator._point_at_progress(route, 0.5)
        self.assertGreaterEqual(midpoint[0], route[0][0])
        self.assertLessEqual(midpoint[0], route[-1][0])
        self.assertGreaterEqual(midpoint[1], route[0][1])
        self.assertLessEqual(midpoint[1], route[-1][1])
        self.assertEqual(gps_simulator._point_at_progress(route, 0), route[0])
        self.assertEqual(gps_simulator._point_at_progress(route, 1), route[-1])

    async def test_identical_location_updates_are_not_inserted_twice(self):
        self.trip.route_geometry = (
            '{"type":"LineString","coordinates":[[77.5,12.9],[77.5,12.9]]}'
        )
        self.db.commit()
        started = await gps_simulator.start_simulation(
            self.vehicle.id,
            VehicleSimulationStart(
                trip_id=self.trip.id,
                interval_seconds=1,
                simulation_duration_seconds=300,
            ),
            self.db,
            self.admin,
        )
        self.assertEqual(started["status"], "RUNNING")
        await asyncio.sleep(0.05)
        await gps_simulator.stop_simulation(self.vehicle.id, self.admin)
        records = self.db.scalars(
            select(VehicleLocation).where(
                VehicleLocation.vehicle_id == self.vehicle.id,
                VehicleLocation.trip_id == self.trip.id,
            )
        ).all()
        self.assertEqual(len(records), 1)


if __name__ == "__main__":
    unittest.main()
