"""Read-only system information for administrators."""
from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from . import models as m
from .analytics import FREQUENT_MAINTENANCE, ON_TIME_GRACE_MIN, POOR_ROUTE_RATE, REPEAT_DELAYS
from .db import get_db
from .maintenance_logic import UPCOMING_DAYS
from .routes_gps import TRACCAR_KEY
from .security import r, require_roles
from .tracking import DELAY_THRESHOLD, SIM_SPEED
from . import ors

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("/system")
def system_info(db: Session = Depends(get_db), _=Depends(require_roles("administrator"))):
    try:
        redis_ok = bool(r.ping())
    except Exception:  # noqa: BLE001
        redis_ok = False
    snap = db.scalars(select(m.AnalyticsSnapshot).order_by(m.AnalyticsSnapshot.id.desc())).first()
    return {
        "rules": [
            {"label": "Shipment delay threshold", "value": f"{DELAY_THRESHOLD * 100:g}% of the planned trip time", "how": "environment variable DELAY_THRESHOLD"},
            {"label": "Demo clock for simulated trips", "value": f"{SIM_SPEED:g}x real time", "how": "environment variable SIM_SPEED"},
            {"label": "Maintenance alert window", "value": f"{UPCOMING_DAYS} days before the date", "how": "maintenance_logic.py"},
            {"label": "On-time delivery grace", "value": f"{ON_TIME_GRACE_MIN} minutes after the original ETA", "how": "analytics.py"},
            {"label": "Frequent maintenance flag", "value": f"{FREQUENT_MAINTENANCE} or more services in 90 days", "how": "analytics.py"},
            {"label": "Repeated delay flag", "value": f"{REPEAT_DELAYS} or more delayed deliveries", "how": "analytics.py"},
            {"label": "Poor route flag", "value": f"{POOR_ROUTE_RATE}% or more of trips delayed", "how": "analytics.py"},
        ],
        "users": dict(db.execute(select(m.User.role, func.count()).group_by(m.User.role)).all()),
        "services": {"redis": redis_ok, "traccar": bool(TRACCAR_KEY), "openrouteservice": bool(ors.KEY)},
        "last_analytics_snapshot": snap.created_at if snap else None,
    }
