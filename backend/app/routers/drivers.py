from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from ..database import get_db
from ..models import Driver, Vehicle, Shipment
from ..schemas import DriverCreate, DriverUpdate, DriverResponse
from ..auth import get_current_user

router = APIRouter(prefix="/drivers", tags=["Driver Management Module"])

@router.get("", response_model=List[DriverResponse])
def get_drivers(
    status_filter: Optional[str] = Query(None, alias="status"),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user = Depends(get_current_user)
):
    query = db.query(Driver)
    if status_filter:
        query = query.filter(Driver.status == status_filter)
    if search:
        search_fmt = f"%{search}%"
        query = query.filter(
            (Driver.name.ilike(search_fmt)) |
            (Driver.license_number.ilike(search_fmt)) |
            (Driver.assigned_vehicle.ilike(search_fmt))
        )
    return query.order_by(Driver.id.desc()).all()

@router.get("/{driver_id}", response_model=DriverResponse)
def get_driver(driver_id: int, db: Session = Depends(get_db), user = Depends(get_current_user)):
    d = db.query(Driver).filter(Driver.id == driver_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Driver not found")
    return d

@router.post("", response_model=DriverResponse, status_code=status.HTTP_201_CREATED)
def register_driver(payload: DriverCreate, db: Session = Depends(get_db), user = Depends(get_current_user)):
    existing = db.query(Driver).filter(Driver.license_number == payload.license_number).first()
    if existing:
        raise HTTPException(status_code=400, detail="Driver with this license number already exists")
    
    d = Driver(**payload.dict())
    db.add(d)
    db.commit()
    db.refresh(d)
    return d

@router.put("/{driver_id}", response_model=DriverResponse)
def update_driver(driver_id: int, payload: DriverUpdate, db: Session = Depends(get_db), user = Depends(get_current_user)):
    d = db.query(Driver).filter(Driver.id == driver_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Driver not found")
    
    for key, value in payload.dict(exclude_unset=True).items():
        setattr(d, key, value)
        
    db.commit()
    db.refresh(d)
    return d

@router.post("/{driver_id}/assign-vehicle", response_model=DriverResponse)
def assign_vehicle_to_driver(driver_id: int, vehicle_id: int, db: Session = Depends(get_db), user = Depends(get_current_user)):
    d = db.query(Driver).filter(Driver.id == driver_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Driver not found")
    
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    
    d.assigned_vehicle = v.registration_number
    v.driver_id = d.id
    v.driver_name = d.name
    db.commit()
    db.refresh(d)
    return d

@router.get("/{driver_id}/activity-logs")
def get_driver_activity_logs(driver_id: int, db: Session = Depends(get_db), user = Depends(get_current_user)):
    d = db.query(Driver).filter(Driver.id == driver_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Driver not found")
    
    recent_shipments = db.query(Shipment).filter(Shipment.driver_id == driver_id).order_by(Shipment.id.desc()).limit(10).all()
    return {
        "driver": d.name,
        "license": d.license_number,
        "attendance": d.attendance_rate,
        "performance_score": d.performance_score,
        "safety_rating": d.safety_rating,
        "total_distance_km": d.total_distance_km,
        "completed_trips": d.total_trips,
        "recent_shipments": [
            {
                "tracking": s.tracking_code,
                "route": f"{s.origin} → {s.destination}",
                "status": s.status,
                "eta": s.eta
            } for s in recent_shipments
        ]
    }

@router.delete("/{driver_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_driver(driver_id: int, db: Session = Depends(get_db), user = Depends(get_current_user)):
    d = db.query(Driver).filter(Driver.id == driver_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Driver not found")
    db.delete(d)
    db.commit()
    return None
