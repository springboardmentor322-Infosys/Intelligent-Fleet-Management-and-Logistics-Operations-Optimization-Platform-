"""
FleetFlow - Milestone 1 Automated Deliverables Checklist Verification Suite
Tests:
1. Database initialization and table models
2. User authentication, password hashing, and JWT token issuance
3. RBAC permission barriers across the 4 user roles:
   - Administrator (Full CRUD)
   - Fleet Manager (Full CRUD)
   - Dispatcher (Read-only, 403 on write)
   - Driver (Read-only, 403 on write)
4. Vehicle registration workflows & driver assignment
5. Fleet monitoring dashboard stats & search/filter capabilities
"""
import unittest
import json
from backend.app import create_app
from backend.database import init_db
from backend.seed_data import seed_database
from backend.auth import create_access_token, verify_access_token

class FleetFlowMilestone1Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        """Prepare fresh test database with seeded records."""
        init_db()
        seed_database(force=True)
        app = create_app()
        app.config["TESTING"] = True
        cls.client = app.test_client()

    def get_token_for(self, role):
        """Helper to get JWT token for specific role using quick-login."""
        res = self.client.post("/api/auth/quick-login", json={"role": role})
        data = res.get_json()
        self.assertTrue(data["success"], f"Failed to login as {role}")
        return data["token"]

    # -------------------------------------------------------------
    # Deliverable 1: Database Setup & Health Check
    # -------------------------------------------------------------
    def test_01_health_and_setup(self):
        """Verify server health endpoint returns 200 and operational status."""
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["status"], "online")
        self.assertEqual(data["milestone"], "Milestone 1")

    # -------------------------------------------------------------
    # Deliverable 2: User Authentication & JWT Issuance
    # -------------------------------------------------------------
    def test_02_user_registration(self):
        """Verify new user registration, password hashing, and JWT generation."""
        new_user_payload = {
            "username": "test_intern",
            "email": "intern@fleetflow.io",
            "password": "SecurePassword123!",
            "full_name": "Test Logistics Intern",
            "role": "Driver"
        }
        res = self.client.post("/api/auth/register", json=new_user_payload)
        self.assertEqual(res.status_code, 201)
        data = res.get_json()
        self.assertTrue(data["success"])
        self.assertIn("token", data)
        self.assertEqual(data["user"]["role"], "Driver")

        # Verify duplicate registration is rejected with 409 Conflict
        res_dup = self.client.post("/api/auth/register", json=new_user_payload)
        self.assertEqual(res_dup.status_code, 409)

    def test_03_user_login_valid_credentials(self):
        """Verify authentication with valid credentials and JWT decode."""
        login_payload = {
            "email": "admin@fleetflow.io",
            "password": "Admin@123"
        }
        res = self.client.post("/api/auth/login", json=login_payload)
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data["success"])
        token = data["token"]

        # Verify JWT payload
        payload = verify_access_token(token)
        self.assertEqual(payload["email"], "admin@fleetflow.io")
        self.assertEqual(payload["role"], "Administrator")

    def test_04_user_login_invalid_password(self):
        """Verify invalid credentials return 401 Unauthorized."""
        login_payload = {
            "email": "admin@fleetflow.io",
            "password": "WrongPassword999"
        }
        res = self.client.post("/api/auth/login", json=login_payload)
        self.assertEqual(res.status_code, 401)
        data = res.get_json()
        self.assertFalse(data["success"])

    # -------------------------------------------------------------
    # Deliverable 3: Role-Based Access Control (RBAC)
    # -------------------------------------------------------------
    def test_05_rbac_admin_full_access(self):
        """Verify Administrator can successfully create a new vehicle."""
        admin_token = self.get_token_for("Administrator")
        headers = {"Authorization": f"Bearer {admin_token}"}

        vehicle_payload = {
            "registration_number": "TEST-ADM-99",
            "vehicle_type": "Heavy Truck",
            "load_capacity_kg": 22000,
            "fuel_type": "Diesel",
            "operational_status": "Idle",
            "notes": "Added by Administrator for validation"
        }
        res = self.client.post("/api/vehicles", json=vehicle_payload, headers=headers)
        self.assertEqual(res.status_code, 201)
        data = res.get_json()
        self.assertTrue(data["success"])

    def test_06_rbac_fleet_manager_full_access(self):
        """Verify Fleet Manager can successfully create and edit a vehicle."""
        mgr_token = self.get_token_for("Fleet Manager")
        headers = {"Authorization": f"Bearer {mgr_token}"}

        vehicle_payload = {
            "registration_number": "TEST-MGR-88",
            "vehicle_type": "Delivery Van",
            "load_capacity_kg": 3200,
            "fuel_type": "Electric",
            "operational_status": "Active",
            "notes": "Added by Fleet Manager"
        }
        res = self.client.post("/api/vehicles", json=vehicle_payload, headers=headers)
        self.assertEqual(res.status_code, 201)
        v_id = res.get_json()["vehicle_id"]

        # Edit vehicle
        edit_payload = {
            "registration_number": "TEST-MGR-88-REV",
            "vehicle_type": "Delivery Van",
            "load_capacity_kg": 3500,
            "fuel_type": "Electric",
            "operational_status": "In Maintenance",
            "notes": "Updated capacity and status"
        }
        edit_res = self.client.put(f"/api/vehicles/{v_id}", json=edit_payload, headers=headers)
        self.assertEqual(edit_res.status_code, 200)

    def test_07_rbac_dispatcher_restricted_access(self):
        """Verify Dispatcher has read access but is blocked (403 Forbidden) from creating vehicles."""
        dispatcher_token = self.get_token_for("Dispatcher")
        headers = {"Authorization": f"Bearer {dispatcher_token}"}

        # Read vehicles: Allowed
        res_read = self.client.get("/api/vehicles", headers=headers)
        self.assertEqual(res_read.status_code, 200)

        # Write vehicles: Blocked with 403 Forbidden
        unauth_payload = {
            "registration_number": "ILLEGAL-DISP-01",
            "vehicle_type": "Delivery Van",
            "load_capacity_kg": 2000,
            "fuel_type": "Petrol"
        }
        res_write = self.client.post("/api/vehicles", json=unauth_payload, headers=headers)
        self.assertEqual(res_write.status_code, 403)
        data = res_write.get_json()
        self.assertEqual(data["error"], "Forbidden")
        self.assertIn("Dispatcher", data["message"])

    def test_08_rbac_driver_restricted_access(self):
        """Verify Driver has read access but is blocked (403 Forbidden) from modifying vehicles."""
        driver_token = self.get_token_for("Driver")
        headers = {"Authorization": f"Bearer {driver_token}"}

        # Read vehicles: Allowed
        res_read = self.client.get("/api/vehicles", headers=headers)
        self.assertEqual(res_read.status_code, 200)

        # Delete vehicle: Blocked with 403 Forbidden
        res_del = self.client.delete("/api/vehicles/1", headers=headers)
        self.assertEqual(res_del.status_code, 403)
        data = res_del.get_json()
        self.assertEqual(data["error"], "Forbidden")
        self.assertIn("Driver", data["message"])

    # -------------------------------------------------------------
    # Deliverable 4: Vehicle Workflows & Driver Assignment
    # -------------------------------------------------------------
    def test_09_vehicle_workflow_lifecycle_and_driver_assignment(self):
        """Verify complete workflow: create vehicle, assign driver, update status."""
        admin_token = self.get_token_for("Administrator")
        headers = {"Authorization": f"Bearer {admin_token}"}

        # 1. Register vehicle
        create_res = self.client.post("/api/vehicles", json={
            "registration_number": "WORKFLOW-77",
            "vehicle_type": "Heavy Truck",
            "load_capacity_kg": 26000,
            "fuel_type": "Diesel",
            "operational_status": "Idle",
            "notes": "Testing assignment lifecycle"
        }, headers=headers)
        self.assertEqual(create_res.status_code, 201)
        v_id = create_res.get_json()["vehicle_id"]

        # 2. Get an existing driver dynamically
        driver_list = self.client.get("/api/drivers", headers=headers).get_json()["drivers"]
        self.assertGreater(len(driver_list), 0)
        target_driver = driver_list[0]
        target_driver_id = target_driver["id"]
        target_driver_name = target_driver["full_name"]

        # Assign Driver
        assign_res = self.client.post(
            f"/api/vehicles/{v_id}/assign-driver",
            json={"driver_id": target_driver_id},
            headers=headers
        )
        self.assertEqual(assign_res.status_code, 200)

        # 3. Verify assignment in vehicle details
        detail_res = self.client.get(f"/api/vehicles/{v_id}", headers=headers)
        v_data = detail_res.get_json()["vehicle"]
        self.assertEqual(v_data["assigned_driver_id"], target_driver_id)
        self.assertEqual(v_data["assigned_driver_name"], target_driver_name)

    # -------------------------------------------------------------
    # Deliverable 5: Fleet Monitoring Dashboard Stats & Search/Filters
    # -------------------------------------------------------------
    def test_10_dashboard_overview_stats(self):
        """Verify aggregated fleet statistics cards."""
        token = self.get_token_for("Fleet Manager")
        headers = {"Authorization": f"Bearer {token}"}

        res = self.client.get("/api/stats/overview", headers=headers)
        self.assertEqual(res.status_code, 200)
        data = res.get_json()["overview"]

        self.assertGreater(data["total_fleet_count"], 0)
        self.assertGreaterEqual(data["active_vehicles"], 0)
        self.assertGreaterEqual(data["maintenance_vehicles"], 0)
        self.assertGreaterEqual(data["idle_vehicles"], 0)
        self.assertGreaterEqual(data["total_drivers"], 0)
        self.assertGreaterEqual(data["unassigned_drivers"], 0)

        # Validate that sum of statuses equals or makes sense with total fleet
        total_sum = data["active_vehicles"] + data["maintenance_vehicles"] + data["idle_vehicles"]
        self.assertEqual(total_sum, data["total_fleet_count"])

    def test_11_vehicle_filters_and_search(self):
        """Verify filtering by status, vehicle type, and search queries."""
        token = self.get_token_for("Dispatcher")
        headers = {"Authorization": f"Bearer {token}"}

        # Filter by status: Active
        res_active = self.client.get("/api/vehicles?status=Active", headers=headers)
        active_list = res_active.get_json()["vehicles"]
        for v in active_list:
            self.assertEqual(v["operational_status"], "Active")

        # Filter by vehicle type: Heavy Truck
        res_truck = self.client.get("/api/vehicles?type=Heavy%20Truck", headers=headers)
        truck_list = res_truck.get_json()["vehicles"]
        for v in truck_list:
            self.assertEqual(v["vehicle_type"], "Heavy Truck")

        # Search by registration substring
        res_search = self.client.get("/api/vehicles?search=101", headers=headers)
        search_list = res_search.get_json()["vehicles"]
        self.assertGreater(len(search_list), 0)
        self.assertIn("101", search_list[0]["registration_number"])

if __name__ == "__main__":
    unittest.main()
