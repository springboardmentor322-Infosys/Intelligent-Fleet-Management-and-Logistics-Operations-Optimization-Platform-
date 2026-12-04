import unittest
from datetime import datetime, time, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.dashboard import get_dashboard_stats
from app.database import Base
from app.models import Driver, Trip, User, Vehicle


class DashboardStatsTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine)()
        self.driver_users = [
            User(
                email=f"driver{index}@dashboard-test.invalid",
                full_name=f"Driver {index}",
                hashed_password="unused",
                role="DRIVER",
                approval_status="APPROVED",
                is_active=True,
            )
            for index in range(2)
        ]
        self.db.add_all(self.driver_users)
        self.db.flush()
        self.drivers = [
            Driver(
                user_id=user.id,
                full_name=f"Driver {index}",
                license_number=f"DASHBOARD-{index}",
                is_available=True,
            )
            for index, user in enumerate(self.driver_users)
        ]
        self.db.add_all(self.drivers)
        self.db.flush()
        vehicles = [
            Vehicle(
                registration_number=f"DASH-{index}",
                vehicle_type="Van",
                capacity=5,
                fuel_type="Diesel",
                status="IDLE",
                assigned_driver_id=driver.id,
            )
            for index, driver in enumerate(self.drivers)
        ]
        self.db.add_all(vehicles)
        self.db.flush()

        scheduled_at = datetime.combine(
            datetime.now(timezone.utc).date(),
            time(12),
            tzinfo=timezone.utc,
        )
        self.db.add_all([
            Trip(
                vehicle_id=vehicles[index].id,
                driver_id=self.drivers[index].id,
                origin_latitude=0,
                origin_longitude=0,
                destination_latitude=1,
                destination_longitude=1,
                scheduled_at=scheduled_at,
                status="SCHEDULED" if index == 0 else "IN_PROGRESS",
                created_by_user_id=self.driver_users[index].id,
            )
            for index in range(2)
        ])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_driver_stats_and_activity_only_include_signed_in_driver(self):
        stats = get_dashboard_stats(self.db, self.driver_users[0])

        self.assertEqual(stats["total_trips"], 1)
        self.assertEqual(stats["trip_status_counts"], {"SCHEDULED": 1})
        self.assertEqual(sum(day["count"] for day in stats["daily_trip_counts"]), 1)
        self.assertEqual(stats["total_vehicles"], 1)
        self.assertIsNone(stats["total_users"])
        self.assertEqual(stats["today_trip_count"], 1)

    def test_manager_stats_include_real_trip_and_vehicle_status_distributions(self):
        manager = User(
            email="manager@dashboard-test.invalid",
            full_name="Manager",
            hashed_password="unused",
            role="FLEET_MANAGER",
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(manager)
        self.db.commit()

        stats = get_dashboard_stats(self.db, manager)

        self.assertEqual(stats["trip_status_counts"], {"SCHEDULED": 1, "IN_PROGRESS": 1})
        self.assertEqual(stats["vehicle_status_counts"], {"IDLE": 2})
        self.assertEqual(sum(day["count"] for day in stats["daily_trip_counts"]), 2)
        self.assertIsNone(stats["total_users"])

    def test_dispatcher_stats_do_not_disclose_maintenance_totals(self):
        dispatcher = User(
            email="dispatcher@dashboard-test.invalid",
            full_name="Dispatcher",
            hashed_password="unused",
            role="DISPATCHER",
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(dispatcher)
        self.db.commit()

        stats = get_dashboard_stats(self.db, dispatcher)

        self.assertIsNone(stats["overdue_maintenance_records"])
        self.assertIsNone(stats["upcoming_maintenance_records"])

    def test_dashboard_aggregates_remain_complete_beyond_the_trip_list_limit(self):
        manager = User(
            email="manager-large@dashboard-test.invalid",
            full_name="Manager",
            hashed_password="unused",
            role="FLEET_MANAGER",
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(manager)
        now = datetime.now(timezone.utc)
        self.db.add_all([
            Trip(
                vehicle_id=self.db.query(Vehicle).filter_by(
                    assigned_driver_id=self.drivers[0].id
                ).one().id,
                driver_id=self.drivers[0].id,
                origin_latitude=0,
                origin_longitude=0,
                destination_latitude=1,
                destination_longitude=1,
                scheduled_at=now,
                status="COMPLETED",
                started_at=now - timedelta(hours=2),
                completed_at=now - timedelta(hours=1),
                duration_seconds=3600,
                estimated_arrival=now,
                created_by_user_id=self.driver_users[0].id,
            )
            for _ in range(205)
        ])
        self.db.commit()

        stats = get_dashboard_stats(self.db, manager)
        driver_stats = get_dashboard_stats(self.db, self.driver_users[0])

        self.assertEqual(stats["total_trips"], 207)
        self.assertEqual(stats["completed_trips"], 205)
        self.assertEqual(stats["active_trips"], 1)
        self.assertEqual(stats["active_trip_vehicle_count"], 1)
        self.assertEqual(len(stats["recent_trip_performance"]), 8)
        self.assertEqual(
            sum(day["count"] for day in stats["daily_trip_creation_counts"]),
            207,
        )
        self.assertEqual(driver_stats["completed_trips"], 205)
        self.assertEqual(driver_stats["today_trip_count"], 206)
        self.assertEqual(stats["monitoring_summary"]["on_route"], 1)
        self.assertEqual(stats["monitoring_summary"]["gps_unavailable"], 2)

    def test_dashboard_rejects_unrecognized_timezone_names(self):
        manager = User(
            email="manager-timezone@dashboard-test.invalid",
            full_name="Manager",
            hashed_password="unused",
            role="FLEET_MANAGER",
            approval_status="APPROVED",
            is_active=True,
        )
        self.db.add(manager)
        self.db.commit()

        with self.assertRaises(HTTPException) as raised:
            get_dashboard_stats(self.db, manager, timezone_name="Not/A_Timezone")

        self.assertEqual(raised.exception.status_code, 422)


if __name__ == "__main__":
    unittest.main()
