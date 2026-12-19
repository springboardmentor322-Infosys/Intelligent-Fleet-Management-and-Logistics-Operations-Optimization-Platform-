from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from ..database import get_db
from ..models import Vehicle, Driver
from ..schemas import VehicleCreate, VehicleUpdate, VehicleResponse
from ..auth import get_current_user

router = APIRouter(prefix="/vehicles", tags=["Fleet Management Module"])

@router.get("", response_model=List[VehicleResponse])
def get_vehicles(
    status_filter: Optional[str] = Query(None, alias="status"),
    type_filter: Optional[str] = Query(None, alias="type"),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user = Depends(get_current_user)
):
    query = db.query(Vehicle)
    if status_filter:
        query = query.filter(Vehicle.status == status_filter)
    if type_filter:
        query = query.filter(Vehicle.vehicle_type == type_filter)
    if search:
        search_fmt = f"%{search}%"
        query = query.filter(
            (Vehicle.registration_number.ilike(search_fmt)) |
            (Vehicle.driver_name.ilike(search_fmt)) |
            (Vehicle.vehicle_type.ilike(search_fmt))
        )
    return query.order_by(Vehicle.id.desc()).all()

@router.get("/{vehicle_id}", response_model=VehicleResponse)
def get_vehicle(vehicle_id: int, db: Session = Depends(get_db), user = Depends(get_current_user)):
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    return v

@router.post("", response_model=VehicleResponse, status_code=status.HTTP_201_CREATED)
def register_vehicle(payload: VehicleCreate, db: Session = Depends(get_db), user = Depends(get_current_user)):
    existing = db.query(Vehicle).filter(Vehicle.registration_number == payload.registration_number).first()
    if existing:
        raise HTTPException(status_code=400, detail="Vehicle with this registration number already exists")
    
    v = Vehicle(**payload.dict())
    db.add(v)
    db.commit()
    db.refresh(v)
    return v

@router.put("/{vehicle_id}", response_model=VehicleResponse)
def update_vehicle(vehicle_id: int, payload: VehicleUpdate, db: Session = Depends(get_db), user = Depends(get_current_user)):
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    
    update_data = payload.dict(exclude_unset=True)
    for key, value in update_data.items():
        setattr(v, key, value)
    
    db.commit()
    db.refresh(v)
    return v

@router.post("/{vehicle_id}/assign-driver", response_model=VehicleResponse)
def assign_driver(vehicle_id: int, driver_id: int, db: Session = Depends(get_db), user = Depends(get_current_user)):
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    
    d = db.query(Driver).filter(Driver.id == driver_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Driver not found")
    
    v.driver_id = d.id
    v.driver_name = d.name
    d.assigned_vehicle = v.registration_number
    db.commit()
    db.refresh(v)
    return v

@router.delete("/{vehicle_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_vehicle(vehicle_id: int, db: Session = Depends(get_db), user = Depends(get_current_user)):
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    db.delete(v)
    db.commit()
    return None
