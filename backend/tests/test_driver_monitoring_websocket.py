import json
import socket
import threading
import time
import unittest
from datetime import datetime, timedelta, timezone
from urllib.request import Request, urlopen
from unittest.mock import patch

import jwt
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
import uvicorn
from websockets.sync.client import connect

from app import auth, gps_simulator, trips
from app.auth import JWT_ALGORITHM, JWT_SECRET
from app.database import Base
from app.main import app as fastapi_app
from app.models import Driver, Trip, User, Vehicle


class DriverMonitoringWebSocketTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine)
        self.db = self.session_factory()
        self.user = User(
            email="monitor-driver@websocket-test.invalid",
            full_name="Monitoring Driver",
            hashed_password="unused",
            role="DRIVER",
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(self.user)
        self.db.flush()
        self.admin = User(
            email="monitor-admin@websocket-test.invalid",
            full_name="Monitoring Admin",
            hashed_password="unused",
            role="ADMIN",
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(self.admin)
        self.db.flush()
        self.driver = Driver(
            user_id=self.user.id,
            full_name=self.user.full_name,
            license_number="MONITOR-WS-001",
            is_available=False,
        )
        self.db.add(self.driver)
        self.db.flush()
        self.vehicle = Vehicle(
            registration_number="MONITOR-WS-VEHICLE",
            vehicle_type="Van",
            capacity=10,
            fuel_type="Diesel",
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
            scheduled_at=datetime.now(timezone.utc) - timedelta(minutes=10),
            status="IN_PROGRESS",
            route_preference="fastest",
            duration_seconds=1800,
            estimated_arrival=datetime.now(timezone.utc) + timedelta(minutes=20),
            created_by_user_id=self.user.id,
        )
        self.db.add(self.trip)
        self.db.commit()
        self.token = jwt.encode(
            {
                "sub": str(self.admin.id),
                "purpose": "websocket",
                "iat": datetime.now(timezone.utc),
                "exp": datetime.now(timezone.utc) + timedelta(minutes=1),
            },
            JWT_SECRET,
            algorithm=JWT_ALGORITHM,
        )

    def tearDown(self):
        fastapi_app.dependency_overrides.clear()
        if hasattr(self, "server"):
            self.server.should_exit = True
            self.server_thread.join(timeout=5)
        if hasattr(self, "session_patch"):
            self.session_patch.stop()
        if hasattr(self, "simulation_session_patch"):
            self.simulation_session_patch.stop()
        self.db.close()
        self.engine.dispose()

    def test_authenticated_socket_receives_persisted_location_event(self):
        def override_user():
            return self.admin

        def override_db():
            db = self.session_factory()
            try:
                yield db
            finally:
                db.close()

        fastapi_app.dependency_overrides[auth.get_current_user] = override_user
        fastapi_app.dependency_overrides[trips.get_db] = override_db
        fastapi_app.dependency_overrides[gps_simulator.get_db] = override_db

        listener = socket.socket()
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        listener.close()
        self.session_patch = patch.object(trips, "SessionLocal", self.session_factory)
        self.session_patch.start()
        self.simulation_session_patch = patch.object(
            gps_simulator,
            "SessionLocal",
            self.session_factory,
        )
        self.simulation_session_patch.start()
        self.server = uvicorn.Server(
            uvicorn.Config(
                fastapi_app,
                host="127.0.0.1",
                port=port,
                log_level="critical",
            )
        )
        self.server_thread = threading.Thread(target=self.server.run, daemon=True)
        self.server_thread.start()
        deadline = time.monotonic() + 5
        while not self.server.started and time.monotonic() < deadline:
            time.sleep(0.01)
        self.assertTrue(self.server.started, "Local API server did not start.")

        with connect(f"ws://127.0.0.1:{port}/ws/updates?ticket={self.token}") as websocket:
            self.assertEqual(json.loads(websocket.recv())["type"], "connected")
            def post_json(path, body):
                request = Request(
                    f"http://127.0.0.1:{port}{path}",
                    data=json.dumps(body).encode(),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urlopen(request, timeout=5) as response:
                    return response.status, json.loads(response.read())

            status, location = post_json(
                f"/trips/{self.trip.id}/locations",
                {
                    "latitude": 12.91,
                    "longitude": 77.51,
                    "source": "GPS",
                },
            )
            self.assertEqual(status, 201)
            self.assertEqual(json.loads(websocket.recv(timeout=5))["type"], "location.updated")

            status, _ = post_json(
                f"/gps-simulation/vehicles/{self.vehicle.id}/start",
                {
                    "trip_id": self.trip.id,
                    "interval_seconds": 1,
                    "simulation_duration_seconds": 300,
                },
            )
            self.assertEqual(status, 200)
            for _ in range(5):
                event = json.loads(websocket.recv(timeout=5))
                if event["type"] == "location.updated":
                    break
            self.assertEqual(event["type"], "location.updated")
            self.assertEqual(event["source"], "SIMULATED")
            self.assertEqual(event["vehicle_id"], self.vehicle.id)

            status, _ = post_json(
                f"/gps-simulation/vehicles/{self.vehicle.id}/stop",
                {},
            )
            self.assertEqual(status, 200)

        self.assertEqual(location["source"], "GPS")
