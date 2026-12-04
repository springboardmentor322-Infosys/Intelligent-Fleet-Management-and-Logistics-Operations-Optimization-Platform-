import os
import sys

from sqlalchemy import select
from pydantic import ValidationError

from app.auth import password_hash
from app.database import SessionLocal
from app.models import User
from app.schemas import UserCreate


def main() -> int:
    if os.getenv("BOOTSTRAP_ADMIN_ENABLED", "").lower() != "true":
        print("Refusing to run: set BOOTSTRAP_ADMIN_ENABLED=true for this one-time setup.")
        return 1

    raw_name = os.getenv("ADMIN_FULL_NAME", "")
    raw_email = os.getenv("ADMIN_EMAIL", "")
    raw_password = os.getenv("ADMIN_PASSWORD", "")
    try:
        details = UserCreate(
            full_name=raw_name,
            email=raw_email,
            password=raw_password,
            confirm_password=raw_password,
        )
    except ValidationError as exc:
        issues = "; ".join(
            f"{'.'.join(str(part) for part in error['loc'])}: {error['msg']}"
            for error in exc.errors(include_input=False)
        )
        print(f"Administrator configuration is invalid: {issues}")
        return 1

    with SessionLocal() as db:
        if db.scalar(select(User.id).where(User.role == "ADMIN")) is not None:
            print("Refusing to run: an Administrator account already exists.")
            return 1

        if db.scalar(select(User.id).where(User.email == details.email)) is not None:
            print("Refusing to run: this email already belongs to an account. The bootstrap only creates a new account.")
            return 1

        db.add(
            User(
                full_name=details.full_name,
                email=details.email,
                hashed_password=password_hash.hash(details.password),
                role="ADMIN",
                approval_status="APPROVED",
                requested_role=None,
                is_active=True,
            )
        )
        db.commit()

    print(f"Administrator account created for {details.email}. Remove bootstrap credentials from the environment now.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
