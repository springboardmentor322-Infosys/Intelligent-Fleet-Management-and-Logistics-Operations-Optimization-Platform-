import copy
import sys
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
import main  # noqa: E402


class FleetFlowAPITestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._orig_db = copy.deepcopy(main.db)
        cls._orig_data_bytes = main.DATA_FILE.read_bytes() if main.DATA_FILE.exists() else None
        cls.client = TestClient(main.app)

    @classmethod
    def tearDownClass(cls):
        main.db.clear()
        main.db.update(cls._orig_db)
        if cls._orig_data_bytes is not None:
            main.DATA_FILE.write_bytes(cls._orig_data_bytes)

    def _register_and_auth(self, email: str, role: str = "admin", name: str = "Test Admin"):
        resp = self.client.post(
            "/api/auth/register",
            json={"name": name, "email": email, "password": "Password123!", "role": role},
        )
        self.assertEqual(resp.status_code, 201, resp.text)
        data = resp.json()
        self.assertEqual(data["token"].count("."), 2)  # Signed JWT format
        self.assertEqual(data["token_type"], "bearer")
        return data["token"], {"Authorization": f"Bearer {data['token']}"}

    def test_01_health_and_root_endpoint(self):
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.json().get("ok"))

    def test_02_jwt_oauth2_password_change_and_reset(self):
        token, headers = self._register_and_auth("jwt-user@fleetflow.test", role="admin", name="JWT Tester")

        # Verify /api/auth/me works with JWT
        me = self.client.get("/api/auth/me", headers=headers)
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()["user"]["email"], "jwt-user@fleetflow.test")

        # Verify OAuth2 password grant /api/auth/token
        oauth = self.client.post(
            "/api/auth/token",
            data={"username": "jwt-user@fleetflow.test", "password": "Password123!"},
        )
        self.assertEqual(oauth.status_code, 200)
        self.assertIn("access_token", oauth.json())

        # Change password
        chg = self.client.post(
            "/api/auth/change-password",
            headers=headers,
            json={"currentPassword": "Password123!", "newPassword": "NewPassword456!"},
        )
        self.assertEqual(chg.status_code, 200)

        # Reset password
        rst = self.client.post(
            "/api/auth/reset-password",
            json={"email": "jwt-user@fleetflow.test", "newPassword": "ResetPassword789!"},
        )
        self.assertEqual(rst.status_code, 200)

        # Login with reset password
        login = self.client.post(
            "/api/auth/login",
            json={"email": "jwt-user@fleetflow.test", "password": "ResetPassword789!"},
        )
        self.assertEqual(login.status_code, 200)

        # Logout revokes JWT
        self.client.post("/api/auth/logout", headers=headers)
        revoked = self.client.get("/api/auth/me", headers=headers)
        self.assertEqual(revoked.status_code, 401)

    def test_03_rbac_driver_cannot_create_vehicle(self):
        _, driver_headers = self._register_and_auth("rbac-driver@fleetflow.test", role="driver", name="RBAC Driver")
        resp = self.client.post(
            "/api/vehicles",
            headers=driver_headers,
            json={"name": "Blocked Truck", "plate": "KA 99 ZZ 0001", "type": "Truck"},
        )
        self.assertEqual(resp.status_code, 403)

    def test_04_driver_attendance_and_activity_logs(self):
        _, admin_headers = self._register_and_auth("att-admin@fleetflow.test", role="admin", name="Attendance Admin")
        drivers = self.client.get("/api/drivers", headers=admin_headers).json()
        self.assertTrue(len(drivers) > 0)
        driver_id = drivers[0]["id"]

        clock_in = self.client.post(
            f"/api/drivers/{driver_id}/attendance",
            headers=admin_headers,
            json={"action": "Clock In", "notes": "Morning hub shift"},
        )
        self.assertEqual(clock_in.status_code, 201)
        self.assertEqual(clock_in.json()["attendance"]["status"], "Present")

        logs = self.client.get(f"/api/drivers/{driver_id}/logs", headers=admin_headers)
        self.assertEqual(logs.status_code, 200)
        self.assertTrue(len(logs.json()["attendance"]) >= 1)
        self.assertTrue(len(logs.json()["activities"]) >= 1)

    def test_05_notifications_dispatch_and_reports_export(self):
        _, admin_headers = self._register_and_auth("ops-admin@fleetflow.test", role="admin", name="Ops Admin")

        # Multi-channel notification dispatch
        disp = self.client.post(
            "/api/notifications/dispatch",
            headers=admin_headers,
            json={
                "title": "Route Delay Alert",
                "message": "TRK-101 delayed by 15 mins",
                "channels": ["in_app", "email", "sms", "push"],
                "recipient": "ops@fleetflow.test",
            },
        )
        self.assertEqual(disp.status_code, 201)
        self.assertEqual(len(disp.json()["dispatched"]), 4)

        notif_list = self.client.get("/api/notifications", headers=admin_headers)
        self.assertEqual(notif_list.status_code, 200)
        self.assertTrue(len(notif_list.json()["logs"]) >= 4)

        # General Reports PDF & Excel export
        pdf_resp = self.client.get("/api/reports/export?format=pdf", headers=admin_headers)
        self.assertEqual(pdf_resp.status_code, 200)
        self.assertEqual(pdf_resp.headers["content-type"], "application/pdf")

        xlsx_resp = self.client.get("/api/reports/export?format=xlsx", headers=admin_headers)
        self.assertEqual(xlsx_resp.status_code, 200)
        self.assertIn("spreadsheetml", xlsx_resp.headers["content-type"])

    def test_06_route_optimization_and_dashboard(self):
        _, mgr_headers = self._register_and_auth("mgr@fleetflow.test", role="fleet_manager", name="Fleet Mgr")
        dash = self.client.get("/api/dashboard", headers=mgr_headers)
        self.assertEqual(dash.status_code, 200)
        self.assertIn("vehicles", dash.json())

        route_resp = self.client.post(
            "/api/routes/optimize",
            headers=mgr_headers,
            json={"origin": "Whitefield", "destination": "Electronic City"},
        )
        self.assertEqual(route_resp.status_code, 200)
        self.assertIn("routes", route_resp.json())


if __name__ == "__main__":
    unittest.main()
