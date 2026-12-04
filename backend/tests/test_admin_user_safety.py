import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.auth import update_user
from app.database import Base
from app.models import User
from app.schemas import UserRoleUpdate


class AdminUserSafetyTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine)
        self.db = self.session_factory()
        self.admin = self.create_user(
            "admin@example.test",
            "ADMIN",
            is_active=True,
            approval_status="APPROVED",
        )

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def create_user(self, email, role, is_active, approval_status):
        user = User(
            email=email,
            full_name=email.split("@")[0],
            hashed_password="not-used",
            role=role,
            is_active=is_active,
            approval_status=approval_status,
        )
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)
        return user

    def test_last_admin_cannot_suspend_self(self):
        with self.assertRaises(HTTPException) as raised:
            update_user(
                self.admin.id,
                UserRoleUpdate(approval_status="PENDING"),
                self.db,
                self.admin,
            )

        self.assertEqual(raised.exception.status_code, 400)
        self.assertTrue(self.admin.is_active)
        self.assertEqual(self.admin.approval_status, "APPROVED")

    def test_last_admin_cannot_reject_self(self):
        with self.assertRaises(HTTPException) as raised:
            update_user(
                self.admin.id,
                UserRoleUpdate(approval_status="REJECTED"),
                self.db,
                self.admin,
            )

        self.assertEqual(raised.exception.status_code, 400)
        self.assertTrue(self.admin.is_active)
        self.assertEqual(self.admin.approval_status, "APPROVED")

    def test_pending_admin_does_not_count_as_an_active_admin(self):
        self.create_user(
            "pending-admin@example.test",
            "ADMIN",
            is_active=False,
            approval_status="PENDING",
        )

        with self.assertRaises(HTTPException) as raised:
            update_user(
                self.admin.id,
                UserRoleUpdate(role="FLEET_MANAGER"),
                self.db,
                self.admin,
            )

        self.assertEqual(raised.exception.status_code, 400)

    def test_admin_can_suspend_another_when_an_active_admin_remains(self):
        second_admin = self.create_user(
            "second-admin@example.test",
            "ADMIN",
            is_active=True,
            approval_status="APPROVED",
        )

        result = update_user(
            second_admin.id,
            UserRoleUpdate(approval_status="PENDING"),
            self.db,
            self.admin,
        )

        self.assertFalse(result.is_active)
        self.assertEqual(result.approval_status, "PENDING")
        self.assertTrue(self.admin.is_active)
        self.assertEqual(self.admin.approval_status, "APPROVED")


if __name__ == "__main__":
    unittest.main()
