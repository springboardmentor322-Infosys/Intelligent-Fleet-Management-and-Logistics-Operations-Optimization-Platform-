from typing import Callable
from datetime import datetime, timedelta, timezone
import os

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import User
from app.schemas import (
    UserCreate,
    UserResponse,
    UserRoleUpdate,
    TokenResponse,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])

password_hash = PasswordHash.recommended()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")

JWT_SECRET = os.getenv("JWT_SECRET")
if not JWT_SECRET:
    raise RuntimeError("JWT_SECRET is missing from backend/.env")

JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = 30


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def create_access_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "role": user.role,
        "iat": now,
        "exp": now + timedelta(minutes=ACCESS_TOKEN_MINUTES),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
):
    try:
        payload = jwt.decode(
            token,
            JWT_SECRET,
            algorithms=[JWT_ALGORITHM],
        )
        subject = payload.get("sub")
        if subject is None:
            raise HTTPException(status_code=401, detail="Invalid token.")
        user_id = int(subject)
    except (jwt.InvalidTokenError, ValueError):
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=401, detail="User not found.")
    if not user.is_active:
        raise HTTPException(status_code=401, detail="This account is inactive.")
    if user.approval_status != "APPROVED":
        raise HTTPException(
            status_code=401,
            detail=f"This account is {user.approval_status.lower()} and cannot access the system.",
        )

    return user


def require_roles(*allowed_roles: str) -> Callable:
    def role_checker(
        current_user: User = Depends(get_current_user),
    ) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action.",
            )
        return current_user

    return role_checker


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
)
def register_user(
    data: UserCreate,
    db: Session = Depends(get_db),
):
    normalized_email = data.email.strip().lower()
    existing_user = db.scalar(
        select(User).where(User.email == normalized_email)
    )
    if existing_user:
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists.",
        )

    requested_role = data.requested_role
    user = User(
        full_name=data.full_name,
        email=normalized_email,
        hashed_password=password_hash.hash(data.password),
        role=requested_role,
        requested_role=requested_role,
        approval_status="PENDING",
        is_active=False,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists.",
        )
    db.refresh(user)
    return user


@router.get("/users", response_model=list[UserResponse])
def list_users(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("ADMIN")),
):
    return db.scalars(select(User).order_by(User.id)).all()


@router.patch("/users/{user_id}", response_model=UserResponse)
def update_user(
    user_id: int,
    data: UserRoleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("ADMIN")),
):
    active_admin_accounts = db.scalars(
        select(User)
        .where(User.role == "ADMIN")
        .order_by(User.id)
        .with_for_update()
    ).all()
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User account not found.")

    changes = data.model_dump(exclude_unset=True)
    next_role = changes.get("role", user.role)
    next_is_active = changes.get("is_active", user.is_active)
    next_approval_status = changes.get("approval_status", user.approval_status)
    next_requested_role = changes.get("requested_role", user.requested_role)

    if "requested_role" in changes and next_requested_role not in {"FLEET_MANAGER", "DISPATCHER", "DRIVER", None}:
        raise HTTPException(status_code=400, detail="Invalid requested role.")
    if "approval_status" in changes and next_approval_status not in {"PENDING", "APPROVED", "REJECTED"}:
        raise HTTPException(status_code=400, detail="Invalid approval status.")
    if "role" in changes and next_role not in {"ADMIN", "FLEET_MANAGER", "DISPATCHER", "DRIVER"}:
        raise HTTPException(status_code=400, detail="Invalid role.")

    if next_approval_status == "APPROVED":
        next_is_active = True
        if (
            next_role in {"FLEET_MANAGER", "DISPATCHER", "DRIVER"}
            and next_requested_role is not None
        ):
            next_role = next_requested_role
    elif next_approval_status in {"REJECTED", "PENDING"}:
        next_is_active = False

    if "role" in changes:
        next_role = changes["role"]
    if "is_active" in changes:
        next_is_active = changes["is_active"]

    remains_active_admin = (
        next_role == "ADMIN"
        and next_is_active
        and next_approval_status == "APPROVED"
    )

    if user.id == current_user.id and not remains_active_admin:
        raise HTTPException(
            status_code=400,
            detail="You cannot deactivate, suspend, or remove Administrator access from your own account.",
        )

    was_active_admin = (
        user.role == "ADMIN"
        and user.is_active
        and user.approval_status == "APPROVED"
    )
    if was_active_admin and not remains_active_admin:
        other_active_admins = [
            account
            for account in active_admin_accounts
            if account.id != user.id
            and account.is_active
            and account.approval_status == "APPROVED"
        ]
        if not other_active_admins:
            raise HTTPException(
                status_code=400,
                detail="The last active Administrator cannot be demoted, deactivated, or suspended.",
            )

    if next_approval_status == "APPROVED":
        user.is_active = True
        user.approval_status = "APPROVED"
        if next_requested_role is not None:
            user.requested_role = next_requested_role
        if user.role in {"FLEET_MANAGER", "DISPATCHER", "DRIVER"} and next_requested_role is not None:
            user.role = next_requested_role
    elif next_approval_status == "REJECTED":
        user.is_active = False
        user.approval_status = "REJECTED"
    elif next_approval_status == "PENDING":
        user.is_active = False
        user.approval_status = "PENDING"

    if "role" in changes:
        user.role = next_role
    if "is_active" in changes:
        user.is_active = next_is_active
    if "approval_status" in changes:
        user.approval_status = next_approval_status
    if "requested_role" in changes:
        user.requested_role = next_requested_role

    db.commit()
    db.refresh(user)
    return user


@router.post("/login", response_model=TokenResponse)
def login_user(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    user = db.scalar(
        select(User).where(User.email == form_data.username.lower().strip())
    )

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if user.approval_status != "APPROVED":
        if user.approval_status == "PENDING":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account is pending administrator approval.",
            )
        if user.approval_status == "REJECTED":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account has been rejected. Contact an administrator.",
            )

    if not user.is_active or not password_hash.verify(
        form_data.password,
        user.hashed_password,
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return {
        "access_token": create_access_token(user),
        "token_type": "bearer",
    }


@router.get("/me", response_model=UserResponse)
def read_current_user(
    current_user: User = Depends(get_current_user),
):
    return current_user


@router.post("/ws-ticket")
def create_websocket_ticket(
    current_user: User = Depends(get_current_user),
):
    now = datetime.now(timezone.utc)
    return {
        "ticket": jwt.encode(
            {
                "sub": str(current_user.id),
                "purpose": "websocket",
                "iat": now,
                "exp": now + timedelta(seconds=60),
            },
            JWT_SECRET,
            algorithm=JWT_ALGORITHM,
        ),
        "expires_in": 60,
    }
