import datetime
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from ..database import get_db
from ..models import MaintenanceRecord, Vehicle, Notification
from ..schemas import MaintenanceCreate, MaintenanceResponse
from ..auth import get_current_user

router = APIRouter(prefix="/maintenance", tags=["Vehicle Maintenance Module"])

VALID_CATEGORIES = [
    "Oil Change",
    "Tire Replacement",
    "Engine Service",
    "Brake Service",
    "General Inspection"
]

@router.get("", response_model=List[MaintenanceResponse])
def get_maintenance_records(
    category: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    vehicle_reg: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user = Depends(get_current_user)
):
    query = db.query(MaintenanceRecord)
    if category:
        query = query.filter(MaintenanceRecord.category == category)
    if status_filter:
        query = query.filter(MaintenanceRecord.status == status_filter)
    if vehicle_reg:
        query = query.filter(MaintenanceRecord.vehicle_reg == vehicle_reg)
    return query.order_by(MaintenanceRecord.id.desc()).all()

@router.post("", response_model=MaintenanceResponse, status_code=status.HTTP_201_CREATED)
def schedule_maintenance(
    payload: MaintenanceCreate,
    db: Session = Depends(get_db),
    user = Depends(get_current_user)
):
    if payload.category not in VALID_CATEGORIES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid maintenance category. Must be one of: {VALID_CATEGORIES}"
        )

    # Find vehicle
    vehicle = db.query(Vehicle).filter(Vehicle.registration_number == payload.vehicle_reg).first()
    v_id = vehicle.id if vehicle else None

    record = MaintenanceRecord(
        vehicle_reg=payload.vehicle_reg,
        vehicle_id=v_id,
        category=payload.category,
        description=payload.description or f"Routine scheduled {payload.category}",
        scheduled_date=payload.scheduled_date,
        cost=payload.cost or 0.0,
        status=payload.status or "Scheduled",
        technician=payload.technician or "Fleet Service Depot"
    )
    db.add(record)

    # If vehicle found and marked Overdue or Due Soon, update vehicle status
    if vehicle and payload.status in ["Overdue", "Due Soon"]:
        vehicle.status = "Maintenance"

    # Maintenance Alert
    severity = "danger" if payload.status == "Overdue" else ("warning" if payload.status == "Due Soon" else "info")
    notif = Notification(
        title=f"Maintenance {payload.status}: {payload.vehicle_reg}",
        message=f"{payload.category} scheduled for {payload.vehicle_reg} on {payload.scheduled_date}.",
        category="maintenance",
        severity=severity
    )
    db.add(notif)
    db.commit()
    db.refresh(record)
    return record

@router.put("/{record_id}/complete", response_model=MaintenanceResponse)
def complete_maintenance(
    record_id: int,
    actual_cost: float = Query(..., examples=[3500.0]),
    technician_notes: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user = Depends(get_current_user)
):
    r = db.query(MaintenanceRecord).filter(MaintenanceRecord.id == record_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Maintenance record not found")

    r.status = "Completed"
    r.completed_date = datetime.datetime.utcnow().strftime("%Y-%m-%d")
    r.cost = actual_cost
    if technician_notes:
        r.description = f"{r.description or ''} | Service Notes: {technician_notes}"

    # Return vehicle to Available if it was in Maintenance
    if r.vehicle_id:
        v = db.query(Vehicle).filter(Vehicle.id == r.vehicle_id).first()
        if v and v.status == "Maintenance":
            v.status = "Available"
            v.last_service_date = r.completed_date

    notif = Notification(
        title=f"Maintenance Completed: {r.vehicle_reg}",
        message=f"{r.category} completed successfully. Vehicle returned to Available pool.",
        category="maintenance",
        severity="success"
    )
    db.add(notif)
    db.commit()
    db.refresh(r)
    return r

@router.get("/health-overview")
def get_fleet_health_overview(db: Session = Depends(get_db), user = Depends(get_current_user)):
    total = db.query(Vehicle).count()
    maintenance_count = db.query(Vehicle).filter(Vehicle.status == "Maintenance").count()
    overdue = db.query(MaintenanceRecord).filter(MaintenanceRecord.status == "Overdue").count()
    due_soon = db.query(MaintenanceRecord).filter(MaintenanceRecord.status == "Due Soon").count()
    completed = db.query(MaintenanceRecord).filter(MaintenanceRecord.status == "Completed").count()

    categories_breakdown = {}
    for cat in VALID_CATEGORIES:
        cnt = db.query(MaintenanceRecord).filter(MaintenanceRecord.category == cat).count()
        categories_breakdown[cat] = cnt

    return {
        "total_vehicles": total,
        "vehicles_in_maintenance": maintenance_count,
        "overdue_tasks": overdue,
        "due_soon_tasks": due_soon,
        "completed_services": completed,
        "category_distribution": categories_breakdown,
        "fleet_health_index": round(max(0, 100 - (overdue * 8 + due_soon * 3)), 1)
    }
