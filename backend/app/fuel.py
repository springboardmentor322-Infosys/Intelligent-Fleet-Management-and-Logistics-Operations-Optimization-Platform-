from decimal import Decimal, ROUND_HALF_UP

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import require_roles
from app.database import SessionLocal
from app.models import FuelLog, User, Vehicle
from app.schemas import FuelLogCreate, FuelLogResponse, FuelSummaryResponse

router = APIRouter(prefix="/fuel", tags=["Fuel"])
MONEY_QUANTUM = Decimal("0.01")


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@router.get("/summary", response_model=FuelSummaryResponse)
def get_fuel_summary(
    vehicle_id: int | None = Query(default=None, gt=0),
    db: Session = Depends(get_db),
    _current_user: User = Depends(
        require_roles("ADMIN", "FLEET_MANAGER")
    ),
):
    query = select(
        func.count(FuelLog.id),
        func.coalesce(func.sum(FuelLog.quantity), 0),
        func.coalesce(func.sum(FuelLog.total_cost), 0),
    )
    if vehicle_id is not None:
        query = query.where(FuelLog.vehicle_id == vehicle_id)
    log_count, quantity, total_cost = db.execute(query).one()
    return {
        "log_count": log_count,
        "quantity_liters": quantity,
        "total_cost": total_cost,
        "consumption_available": False,
        "consumption_unavailable_reason": (
            "Consumption needs complete fill-to-fill odometer records; "
            "the current fuel data does not identify full-tank refills."
        ),
    }


@router.get("", response_model=list[FuelLogResponse])
def list_fuel_logs(
    vehicle_id: int | None = Query(default=None, gt=0),
    db: Session = Depends(get_db),
    _current_user: User = Depends(
        require_roles("ADMIN", "FLEET_MANAGER")
    ),
):
    query = select(FuelLog).order_by(
        FuelLog.refueled_at.desc(),
        FuelLog.id.desc(),
    )
    if vehicle_id is not None:
        query = query.where(FuelLog.vehicle_id == vehicle_id)
    return db.scalars(query.limit(200)).all()


@router.post(
    "",
    response_model=FuelLogResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_fuel_log(
    data: FuelLogCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles("ADMIN", "FLEET_MANAGER")
    ),
):
    vehicle = db.get(Vehicle, data.vehicle_id)
    if vehicle is None:
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    amount = (data.quantity * data.unit_price).quantize(
        MONEY_QUANTUM,
        rounding=ROUND_HALF_UP,
    )
    log = FuelLog(
        **data.model_dump(),
        total_cost=amount,
        created_by_user_id=current_user.id,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log
