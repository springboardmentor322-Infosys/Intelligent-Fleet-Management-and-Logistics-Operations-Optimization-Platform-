import json
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from urllib.error import URLError

from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import (
    Driver,
    ShipmentStatusHistory,
    User,
    Vehicle,
)
from app.route_planner import calculate_route
from app.schemas import (
    ShipmentCreate,
    ShipmentUpdate,
    TripCreate,
    TripStatusUpdate,
    VehicleLocationCreate,
)
from app.shipments import create_shipment, update_shipment
from app.trips import (
    create_trip,
    get_authorized_trip,
    record_location,
    update_trip_status,
)
from pydantic import ValidationError


class RoutingTests(unittest.TestCase):
    def setUp(self):
        self.routes = [
            {
                "distance": 12000,
                "duration": 1500,
                "geometry": {"type": "LineString", "coordinates": [[1, 2], [3, 4]]},
            },
            {
                "distance": 10000,
                "duration": 1800,
                "geometry": {"type": "LineString", "coordinates": [[1, 2], [4, 5]]},
            },
        ]

    @patch("app.route_planner.urlopen")
    def test_fastest_selects_shortest_duration(self, mock_urlopen):
        mock_urlopen.return_value.__enter__.return_value.read.return_value = json.dumps(
            {"code": "Ok", "routes": self.routes}
        ).encode()

        result = calculate_route(1, 2, 3, 4, "fastest")

        self.assertEqual(result["duration_seconds"], 1500)
        self.assertEqual(result["distance_meters"], 12000)

    @patch("app.route_planner.urlopen")
    def test_shortest_selects_shortest_distance_among_alternatives(self, mock_urlopen):
        mock_urlopen.return_value.__enter__.return_value.read.return_value = json.dumps(
            {"code": "Ok", "routes": self.routes}
        ).encode()

        result = calculate_route(1, 2, 3, 4, "shortest")

        self.assertEqual(result["distance_meters"], 10000)
        self.assertEqual(result["duration_seconds"], 1800)

    @patch("app.route_planner.urlopen")
    def test_shortest_does_not_claim_unprovided_alternatives(self, mock_urlopen):
        mock_urlopen.return_value.__enter__.return_value.read.return_value = json.dumps(
            {"code": "Ok", "routes": self.routes[:1]}
        ).encode()

        with self.assertRaises(HTTPException) as raised:
            calculate_route(1, 2, 3, 4, "shortest")

        self.assertEqual(raised.exception.status_code, 422)

    @patch("app.route_planner.urlopen", side_effect=URLError("offline"))
    def test_provider_failure_does_not_return_fabricated_estimate(self, _mock_urlopen):
        with self.assertRaises(HTTPException) as raised:
            calculate_route(1, 2, 3, 4, "fastest")

        self.assertEqual(raised.exception.status_code, 503)

    @patch("app.route_planner.urlopen")
    def test_invalid_route_estimate_is_rejected(self, mock_urlopen):
        malformed_route = {**self.routes[0], "distance": float("nan")}
        mock_urlopen.return_value.__enter__.return_value.read.return_value = json.dumps(
            {"code": "Ok", "routes": [malformed_route]}
        ).encode()

        with self.assertRaises(HTTPException) as raised:
            calculate_route(1, 2, 3, 4, "fastest")

        self.assertEqual(raised.exception.status_code, 503)


class RequestValidationTests(unittest.TestCase):
    def test_shipment_coordinates_must_be_pairs(self):
        with self.assertRaises(ValidationError):
            ShipmentCreate(
                tracking_number="FF-100",
                pickup_location="Depot",
                delivery_location="Warehouse",
                pickup_latitude=12.9,
            )

    def test_trip_schedule_requires_timezone(self):
        with self.assertRaises(ValidationError):
            TripCreate(
                vehicle_id=1,
                driver_id=1,
                origin_latitude=12.9,
                origin_longitude=77.5,
                destination_latitude=13.0,
                destination_longitude=77.6,
                scheduled_at="2026-10-23T10:00:00",
            )

    def test_trip_coordinates_must_be_finite(self):
        with self.assertRaises(ValidationError):
            TripCreate(
                vehicle_id=1,
                driver_id=1,
                origin_latitude=float("nan"),
                origin_longitude=77.5,
                destination_latitude=13.0,
                destination_longitude=77.6,
                scheduled_at=datetime.now(timezone.utc) + timedelta(hours=1),
            )


class ShipmentTripWorkflowTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine)
        self.db = self.session_factory()
        self.admin = User(
            email="admin@test.invalid",
            full_name="Test Admin",
            hashed_password="unused",
            role="ADMIN",
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(self.admin)
        self.db.flush()
        self.driver = Driver(
            full_name="Test Driver",
            license_number="TEST-001",
            user_id=None,
            is_available=True,
        )
        self.db.add(self.driver)
        self.db.flush()
        self.vehicle = Vehicle(
            registration_number="TEST-TRUCK",
            vehicle_type="Truck",
            capacity=10,
            fuel_type="Diesel",
            status="IDLE",
            assigned_driver_id=self.driver.id,
        )
        self.db.add(self.vehicle)
        self.db.commit()

    async def asyncTearDown(self):
        self.db.close()
        self.engine.dispose()

    async def test_shipment_assignment_trip_location_and_delivery_persist(self):
        shipment = await create_shipment(
            ShipmentCreate(
                tracking_number="TEST-SHIPMENT-1",
                pickup_location="Origin",
                delivery_location="Destination",
            ),
            self.db,
            self.admin,
        )
        shipment = await update_shipment(
            shipment.id,
            ShipmentUpdate(
                assigned_vehicle_id=self.vehicle.id,
                assigned_driver_id=self.driver.id,
            ),
            self.db,
            self.admin,
        )
        self.assertEqual(shipment.status, "ASSIGNED")

        with patch(
            "app.trips.calculate_route",
            return_value={
                "distance_meters": 25000,
                "duration_seconds": 1800,
                "route_geometry": '{"type":"LineString","coordinates":[[1,2],[3,4]]}',
            },
        ):
            trip = await create_trip(
                TripCreate(
                    shipment_id=shipment.id,
                    vehicle_id=self.vehicle.id,
                    driver_id=self.driver.id,
                    origin_latitude=12.9,
                    origin_longitude=77.5,
                    destination_latitude=13.0,
                    destination_longitude=77.6,
                    scheduled_at=datetime.now(timezone.utc) + timedelta(hours=1),
                ),
                self.db,
                self.admin,
            )
        self.assertEqual(trip.distance_meters, 25000)
        self.assertIsNotNone(trip.estimated_arrival)

        trip = await update_trip_status(
            trip.id,
            TripStatusUpdate(status="IN_PROGRESS"),
            self.db,
            self.admin,
        )
        self.assertEqual(trip.status, "IN_PROGRESS")
        self.assertEqual(self.db.get(Vehicle, self.vehicle.id).status, "IN_USE")

        location = await record_location(
            trip.id,
            VehicleLocationCreate(
                latitude=12.91,
                longitude=77.51,
                source="SIMULATED",
            ),
            self.db,
            self.admin,
        )
        self.assertEqual(location.source, "SIMULATED")
        self.assertEqual(location.trip_id, trip.id)

        trip = await update_trip_status(
            trip.id,
            TripStatusUpdate(status="COMPLETED"),
            self.db,
            self.admin,
        )
        self.assertEqual(trip.status, "COMPLETED")
        self.assertEqual(self.db.get(type(shipment), shipment.id).status, "DELIVERED")
        recorded_statuses = self.db.scalars(
            select(ShipmentStatusHistory.status)
            .where(ShipmentStatusHistory.shipment_id == shipment.id)
            .order_by(ShipmentStatusHistory.id)
        ).all()
        self.assertEqual(
            recorded_statuses,
            ["CREATED", "ASSIGNED", "IN_TRANSIT", "DELIVERED"],
        )

    async def test_driver_cannot_read_another_drivers_trip(self):
        with patch(
            "app.trips.calculate_route",
            return_value={
                "distance_meters": 25000,
                "duration_seconds": 1800,
                "route_geometry": '{"type":"LineString","coordinates":[[1,2],[3,4]]}',
            },
        ):
            trip = await create_trip(
                TripCreate(
                    vehicle_id=self.vehicle.id,
                    driver_id=self.driver.id,
                    origin_latitude=12.9,
                    origin_longitude=77.5,
                    destination_latitude=13.0,
                    destination_longitude=77.6,
                    scheduled_at=datetime.now(timezone.utc) + timedelta(hours=1),
                ),
                self.db,
                self.admin,
            )
        other_user = User(
            email="other-driver@test.invalid",
            full_name="Other Driver",
            hashed_password="unused",
            role="DRIVER",
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(other_user)
        self.db.flush()
        other_driver = Driver(
            full_name="Other Driver",
            license_number="TEST-002",
            user_id=other_user.id,
        )
        self.db.add(other_driver)
        self.db.commit()

        with self.assertRaises(HTTPException) as raised:
            get_authorized_trip(self.db, trip.id, other_user)
        self.assertEqual(raised.exception.status_code, 404)

    async def test_driver_cannot_submit_simulated_location(self):
        driver_user = User(
            email="linked-driver@test.invalid",
            full_name="Linked Driver",
            hashed_password="unused",
            role="DRIVER",
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(driver_user)
        self.db.flush()
        self.driver.user_id = driver_user.id
        self.db.commit()

        with patch(
            "app.trips.calculate_route",
            return_value={
                "distance_meters": 25000,
                "duration_seconds": 1800,
                "route_geometry": '{"type":"LineString","coordinates":[[1,2],[3,4]]}',
            },
        ):
            trip = await create_trip(
                TripCreate(
                    vehicle_id=self.vehicle.id,
                    driver_id=self.driver.id,
                    origin_latitude=12.9,
                    origin_longitude=77.5,
                    destination_latitude=13.0,
                    destination_longitude=77.6,
                    scheduled_at=datetime.now(timezone.utc) + timedelta(hours=1),
                ),
                self.db,
                self.admin,
            )

        trip.status = "IN_PROGRESS"
        self.db.commit()

        with self.assertRaises(HTTPException) as raised:
            await record_location(
                trip.id,
                VehicleLocationCreate(
                    latitude=12.91,
                    longitude=77.51,
                    source="SIMULATED",
                ),
                self.db,
                driver_user,
            )
        self.assertEqual(raised.exception.status_code, 403)

        location = await record_location(
            trip.id,
            VehicleLocationCreate(
                latitude=12.91,
                longitude=77.51,
                source="GPS",
            ),
            self.db,
            driver_user,
        )
        self.assertEqual(location.recorded_by_user_id, driver_user.id)
        self.assertEqual(location.source, "GPS")


if __name__ == "__main__":
    unittest.main()
