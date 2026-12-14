"""
FleetFlow - Milestones 2 & 3 Automated Verification Suite
Verifies:
- Milestone 2: Shipments, Status Transitions, History, Delayed Monitor, Route Optimization (4 strategies),
  Traffic-Aware Rerouting, Trip Scheduling + Conflict Checks, GPS LocationPing, Live RFC 6455 WebSocket, ETA
- Milestone 3: Maintenance Scheduling + Vehicle Lock/Release, Service History, Upcoming/Overdue Alerts,
  CSV Export, Driver Assignment Conflicts, Fuel Monitoring + km/L Efficiency, Operational Analytics & Scheduler
"""
import base64
import hashlib
import json
import socket
import struct
import threading
import time
import unittest
from datetime import datetime, timedelta, timezone

from backend.app import create_app
from backend.database import init_db
from backend.seed_data import seed_database
from backend.services.realtime_service import (
    _handle_ws_client,
    _encode_ws_frame,
    broadcast_tracking_event,
    subscribe_sse,
    unsubscribe_sse,
    WS_GUID
)


class FleetFlowMilestones2And3Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_db()
        seed_database(force=True)
        app = create_app()
        app.config["TESTING"] = True
        cls.client = app.test_client()

    def get_headers(self, role="Administrator"):
        res = self.client.post("/api/auth/quick-login", json={"role": role})
        data = res.get_json()
        self.assertTrue(data["success"])
        return {"Authorization": f"Bearer {data['token']}"}, data["token"]

    # -------------------------------------------------------------
    # MILESTONE 2 TESTS
    # -------------------------------------------------------------
    def test_01_shipment_lifecycle_and_history(self):
        """Verify shipment creation, trip assignment, valid/invalid transitions, and history."""
        headers, _ = self.get_headers("Dispatcher")

        # Create unassigned shipment
        res = self.client.post(
            "/api/shipments",
            json={
                "origin": "Denver Hub",
                "destination": "Salt Lake City",
                "weight_kg": 1800,
                "customer_name": "Mountain Supply Co."
            },
            headers=headers
        )
        self.assertEqual(res.status_code, 201)
        shp_id = res.get_json()["shipment_id"]

        # Invalid transition: Created -> Delivered must fail (400)
        bad_res = self.client.put(
            f"/api/shipments/{shp_id}/status",
            json={"status": "Delivered"},
            headers=headers
        )
        self.assertEqual(bad_res.status_code, 400)

        # Pick an open trip to assign
        trips = self.client.get("/api/trips", headers=headers).get_json()["trips"]
        open_trip = next(t for t in trips if t["status"] in ("Scheduled", "In Transit"))

        assign_res = self.client.post(
            f"/api/shipments/{shp_id}/assign-trip",
            json={"trip_id": open_trip["id"]},
            headers=headers
        )
        self.assertEqual(assign_res.status_code, 200)
        self.assertEqual(assign_res.get_json()["status"], "Assigned")

        # Move Assigned -> In Transit -> Delivered
        res_transit = self.client.put(f"/api/shipments/{shp_id}/status", json={"status": "In Transit"}, headers=headers)
        self.assertEqual(res_transit.status_code, 200)

        res_deliv = self.client.put(f"/api/shipments/{shp_id}/status", json={"status": "Delivered"}, headers=headers)
        self.assertEqual(res_deliv.status_code, 200)

        # Verify shipment history timeline
        detail = self.client.get(f"/api/shipments/{shp_id}", headers=headers).get_json()
        statuses = [h["new_status"] for h in detail["history"]]
        self.assertEqual(statuses, ["Created", "Assigned", "In Transit", "Delivered"])

    def test_02_delayed_shipments_endpoint(self):
        """Verify delayed shipments are listed cleanly."""
        headers, _ = self.get_headers("Fleet Manager")
        res = self.client.get("/api/shipments/delayed", headers=headers)
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertGreater(data["count"], 0)

    def test_03_route_optimization_four_options_and_traffic_reroute(self):
        """Verify 4 route strategies and traffic-aware rerouting + ETA update."""
        headers, _ = self.get_headers("Dispatcher")

        plan_res = self.client.post(
            "/api/routes/plan",
            json={"origin": "New York", "destination": "Boston"},
            headers=headers
        )
        self.assertEqual(plan_res.status_code, 200)
        routes = plan_res.get_json()["routes"]
        self.assertEqual(len(routes), 4)
        route_types = {r["route_type"] for r in routes}
        self.assertEqual(
            route_types,
            {"Shortest Route", "Fastest Route", "Traffic-Avoidance Route", "Fuel-Efficient Route"}
        )

        # Traffic refresh on an active trip
        trips = self.client.get("/api/trips", headers=headers).get_json()["trips"]
        active_trip = next(t for t in trips if t["status"] == "In Transit")

        ref_res = self.client.post(
            "/api/routes/traffic-refresh",
            json={"trip_id": active_trip["id"], "traffic_spike": 45},
            headers=headers
        )
        self.assertEqual(ref_res.status_code, 200)
        ev = ref_res.get_json()["evaluation"]
        alt_id = ev["recommended_alternative"]["id"]

        # Apply reroute and verify ETA updated
        apply_res = self.client.post(
            "/api/routes/apply-reroute",
            json={
                "trip_id": active_trip["id"],
                "new_route_id": alt_id,
                "time_saved_min": ev["time_saved_min"]
            },
            headers=headers
        )
        self.assertEqual(apply_res.status_code, 200)
        self.assertTrue(apply_res.get_json()["new_eta"])

    def test_04_trip_scheduling_and_conflict_validation(self):
        """Verify trip scheduling prevents maintenance vehicles and overlapping drivers/vehicles."""
        headers, _ = self.get_headers("Fleet Manager")
        vehicles = self.client.get("/api/vehicles", headers=headers).get_json()["vehicles"]
        drivers = self.client.get("/api/drivers", headers=headers).get_json()["drivers"]

        maint_vehicle = next(v for v in vehicles if v["operational_status"] == "In Maintenance")
        avail_driver = next(d for d in drivers if d["status"] == "Available")

        # 1. Maintenance vehicle must be rejected (409)
        bad_trip = self.client.post(
            "/api/trips",
            json={
                "vehicle_id": maint_vehicle["id"],
                "driver_id": avail_driver["id"],
                "origin": "Houston",
                "destination": "Austin"
            },
            headers=headers
        )
        self.assertEqual(bad_trip.status_code, 409)

        # 2. Schedule valid trip with idle vehicle & available driver
        idle_vehicle = next(v for v in vehicles if v["operational_status"] == "Idle")
        good_trip = self.client.post(
            "/api/trips",
            json={
                "vehicle_id": idle_vehicle["id"],
                "driver_id": avail_driver["id"],
                "origin": "Houston",
                "destination": "Austin",
                "status": "Scheduled"
            },
            headers=headers
        )
        self.assertEqual(good_trip.status_code, 201)
        new_trip_id = good_trip.get_json()["trip_id"]

        # 3. Conflicting second trip with same vehicle must be rejected (409)
        conflict_trip = self.client.post(
            "/api/trips",
            json={
                "vehicle_id": idle_vehicle["id"],
                "driver_id": avail_driver["id"],
                "origin": "Austin",
                "destination": "Dallas"
            },
            headers=headers
        )
        self.assertEqual(conflict_trip.status_code, 409)

        # Clean up trip status to Completed so later tests have clean pool
        self.client.put(f"/api/trips/{new_trip_id}/status", json={"status": "Completed"}, headers=headers)

    def test_05_gps_location_ping_and_websocket_realtime(self):
        """Verify GPS LocationPing persistence, validation, simulator, SSE & RFC 6455 WebSocket."""
        headers, token = self.get_headers("Administrator")
        vehicles = self.client.get("/api/vehicles", headers=headers).get_json()["vehicles"]
        v_id = vehicles[0]["id"]

        # Invalid coordinate check
        bad_ping = self.client.post(
            "/api/tracking/ping",
            json={"vehicle_id": v_id, "latitude": 199.0, "longitude": -87.6, "speed_kmh": 70},
            headers=headers
        )
        self.assertEqual(bad_ping.status_code, 400)

        # Valid simulated GPS ping
        good_ping = self.client.post(
            "/api/tracking/ping",
            json={"vehicle_id": v_id, "latitude": 41.9123, "longitude": -87.6543, "speed_kmh": 81.4, "is_simulated": True},
            headers=headers
        )
        self.assertEqual(good_ping.status_code, 201)

        # Verify latest locations endpoint
        latest = self.client.get("/api/tracking/latest", headers=headers)
        self.assertEqual(latest.status_code, 200)
        self.assertTrue(any(v["vehicle_id"] == v_id and v["latitude"] == 41.9123 for v in latest.get_json()["vehicles"]))

        # Verify simulated GPS step endpoint
        sim_res = self.client.post("/api/tracking/simulate-step", headers=headers)
        self.assertEqual(sim_res.status_code, 200)

        # Verify SSE auth & stream broadcast
        unauth_sse = self.client.get("/api/tracking/stream")
        self.assertEqual(unauth_sse.status_code, 401)
        sse_q = subscribe_sse()
        broadcast_tracking_event("location_update", {"vehicle_id": v_id, "speed_kmh": 82.0})
        queued_msg = sse_q.get(timeout=2)
        self.assertIn("location_update", queued_msg)
        unsubscribe_sse(sse_q)

        # Verify RFC 6455 WebSocket handshake & auth via in-memory socket stub
        class FakeSocket:
            def __init__(self, req_bytes):
                self._chunks = [req_bytes, b""]
                self.sent = bytearray()
            def settimeout(self, _):
                pass
            def recv(self, _n):
                return self._chunks.pop(0) if self._chunks else b""
            def sendall(self, data):
                self.sent.extend(data)
            def close(self):
                pass

        ws_key = base64.b64encode(b"fleetflow-ws-test-key").decode("utf-8")
        expected_accept = base64.b64encode(hashlib.sha1((ws_key + WS_GUID).encode("utf-8")).digest()).decode("utf-8")
        valid_req = (
            f"GET /ws/tracking?token={token} HTTP/1.1\r\n"
            "Host: localhost:5001\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {ws_key}\r\n\r\n"
        ).encode("utf-8")
        fake_sock = FakeSocket(valid_req)
        _handle_ws_client(fake_sock)
        sent_bytes = bytes(fake_sock.sent)
        self.assertIn(b"101 Switching Protocols", sent_bytes)
        self.assertIn(expected_accept.encode("utf-8"), sent_bytes)
        self.assertIn(b"connected", sent_bytes)

        # Verify unauthorized WebSocket connection is rejected with 401
        bad_sock = FakeSocket(b"GET /ws/tracking?token=invalid.jwt.token HTTP/1.1\r\n\r\n")
        _handle_ws_client(bad_sock)
        self.assertIn(b"401 Unauthorized", bytes(bad_sock.sent))

    # -------------------------------------------------------------
    # MILESTONE 3 TESTS
    # -------------------------------------------------------------
    def test_06_maintenance_lifecycle_vehicle_lock_and_alerts(self):
        """Verify maintenance scheduling locks vehicle, generates alerts, and releases on completion."""
        headers, _ = self.get_headers("Fleet Manager")
        vehicles = self.client.get("/api/vehicles", headers=headers).get_json()["vehicles"]
        idle_v = next(v for v in vehicles if v["operational_status"] == "Idle")
        vid = idle_v["id"]

        yesterday = (datetime.now(timezone.utc).date() - timedelta(days=1)).strftime("%Y-%m-%d")
        res = self.client.post(
            "/api/maintenance",
            json={
                "vehicle_id": vid,
                "category": "Brake Inspection",
                "description": "Emergency pad inspection",
                "scheduled_date": yesterday,
                "estimated_cost": 600.0,
                "status": "In Progress"
            },
            headers=headers
        )
        self.assertEqual(res.status_code, 201)
        m_id = res.get_json()["maintenance_id"]

        # Vehicle must now be locked In Maintenance
        v_check = self.client.get(f"/api/vehicles/{vid}", headers=headers).get_json()["vehicle"]
        self.assertEqual(v_check["operational_status"], "In Maintenance")

        # Overdue alert must exist
        alerts = self.client.get("/api/maintenance/alerts", headers=headers).get_json()["alerts"]
        self.assertTrue(any(a["maintenance_id"] == m_id and a["status"] == "Overdue" for a in alerts))

        # Complete maintenance -> vehicle returns to Idle & alert resolves
        comp = self.client.put(
            f"/api/maintenance/{m_id}/status",
            json={"status": "Completed", "actual_cost": 580.0},
            headers=headers
        )
        self.assertEqual(comp.status_code, 200)

        v_after = self.client.get(f"/api/vehicles/{vid}", headers=headers).get_json()["vehicle"]
        self.assertEqual(v_after["operational_status"], "Idle")

        # CSV export check
        csv_res = self.client.get("/api/maintenance/export", headers=headers)
        self.assertEqual(csv_res.status_code, 200)
        self.assertIn("Vehicle Plate", csv_res.data.decode("utf-8"))

    def test_07_driver_assignment_and_conflict_prevention(self):
        """Verify Milestone 3 driver assignment prevents double-booking and updates statuses."""
        headers, _ = self.get_headers("Administrator")
        vehicles = self.client.get("/api/vehicles", headers=headers).get_json()["vehicles"]
        drivers = self.client.get("/api/drivers", headers=headers).get_json()["drivers"]

        idle_v = next(v for v in vehicles if v["operational_status"] == "Idle")
        avail_d = next(d for d in drivers if d["status"] == "Available")

        res = self.client.post(
            "/api/assignments",
            json={"driver_id": avail_d["id"], "vehicle_id": idle_v["id"], "notes": "Regional shift"},
            headers=headers
        )
        self.assertEqual(res.status_code, 201)
        a_id = res.get_json()["assignment_id"]

        # Conflict check: assigning same driver again fails with 409
        dup = self.client.post(
            "/api/assignments",
            json={"driver_id": avail_d["id"], "vehicle_id": idle_v["id"]},
            headers=headers
        )
        self.assertEqual(dup.status_code, 409)

        # Complete assignment releases driver & vehicle
        rel = self.client.put(f"/api/assignments/{a_id}/complete", headers=headers)
        self.assertEqual(rel.status_code, 200)

    def test_08_fuel_monitoring_analytics_and_background_jobs(self):
        """Verify fuel cost/efficiency math, operational analytics, and background job execution."""
        headers, _ = self.get_headers("Administrator")
        vehicles = self.client.get("/api/vehicles", headers=headers).get_json()["vehicles"]
        vid = vehicles[0]["id"]

        fuel_res = self.client.post(
            "/api/fuel",
            json={
                "vehicle_id": vid,
                "fuel_type": "Diesel",
                "quantity_liters": 100.0,
                "price_per_liter": 1.50,
                "distance_since_last_km": 450.0,
                "refuel_date": datetime.now(timezone.utc).strftime("%Y-%m-%d")
            },
            headers=headers
        )
        self.assertEqual(fuel_res.status_code, 201)
        f_data = fuel_res.get_json()
        self.assertEqual(f_data["total_cost"], 150.0)
        self.assertEqual(f_data["fuel_efficiency_kmpl"], 4.5)

        # Operational Analytics Dashboard
        an_res = self.client.get("/api/analytics/dashboard", headers=headers)
        self.assertEqual(an_res.status_code, 200)
        an = an_res.get_json()["analytics"]
        self.assertIn("fleet_summary", an)
        self.assertIn("trip_performance", an)
        self.assertIn("driver_performance", an)
        self.assertIn("fuel_analytics", an)
        self.assertGreater(an["fuel_analytics"]["total_cost"], 0)

        # Background jobs manual run
        job_res = self.client.post(
            "/api/analytics/jobs/run",
            json={"job_name": "generate_periodic_reports"},
            headers=headers
        )
        self.assertEqual(job_res.status_code, 200)
        self.assertEqual(job_res.get_json()["result"]["status"], "Success")


if __name__ == "__main__":
    unittest.main()
