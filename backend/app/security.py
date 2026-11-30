import os, time, uuid
import bcrypt, jwt, redis
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
from . import models as m
from .db import get_db

SECRET = os.getenv("JWT_SECRET", "change-me-in-env")
if SECRET == "change-me-in-env":
    import logging
    logging.getLogger("fleetflow.security").warning("JWT_SECRET is not set, so an insecure default is used. Set it in backend/.env before any real use.")
ALGO, EXPIRE_MIN = "HS256", 60
r = redis.Redis.from_url(os.getenv("REDIS_URL", "redis://localhost:6379/0"), decode_responses=True)
bearer = HTTPBearer(auto_error=False)


def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()


def verify_password(p: str, h: str) -> bool:
    return bcrypt.checkpw(p.encode(), h.encode())


def create_token(user) -> str:
    now = int(time.time())
    claims = {"sub": str(user.id), "role": user.role, "jti": uuid.uuid4().hex, "iat": now, "exp": now + EXPIRE_MIN * 60}
    return jwt.encode(claims, SECRET, algorithm=ALGO)


def current_payload(creds: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if not creds:
        raise HTTPException(401, "Not authenticated")
    try:
        p = jwt.decode(creds.credentials, SECRET, algorithms=[ALGO])
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid or expired token")
    try:
        revoked = r.exists("bl:" + p["jti"])
    except redis.RedisError:
        revoked = False
    if revoked:
        raise HTTPException(401, "Token has been revoked")
    return p


def revoke(p: dict):
    try:
        r.setex("bl:" + p["jti"], max(1, p["exp"] - int(time.time())), "1")
    except redis.RedisError:
        pass


def get_current_user(p=Depends(current_payload), db: Session = Depends(get_db)):
    user = db.get(m.User, int(p["sub"]))
    # Account state is re-read from the database on every request, so a rejected or
    # otherwise non-approved account stops working immediately, even with an old JWT.
    if not user or user.approval_status != "approved" or not user.is_active:
        raise HTTPException(401, "Session is no longer valid")
    return user


def require_roles(*roles):
    def guard(user=Depends(get_current_user)):
        if user.role not in roles:
            raise HTTPException(403, "Your role is not allowed to do this")
        return user
    return guard
