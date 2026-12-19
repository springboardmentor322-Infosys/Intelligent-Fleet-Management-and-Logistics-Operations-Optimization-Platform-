import datetime
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from ..database import get_db
from ..models import Shipment, ShipmentMilestone, Vehicle, Driver, Notification
from ..schemas import ShipmentCreate, ShipmentResponse, ShipmentStatusUpdate
from ..auth import get_current_user

router = APIRouter(prefix="/shipments", tags=["Shipment Tracking Module"])

@router.get("", response_model=List[ShipmentResponse])
def get_shipments(
    status_filter: Optional[str] = Query(None, alias="status"),
    priority_filter: Optional[str] = Query(None, alias="priority"),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user = Depends(get_current_user)
):
    query = db.query(Shipment)
    if status_filter:
        query = query.filter(Shipment.status == status_filter)
    if priority_filter:
        query = query.filter(Shipment.priority == priority_filter)
    if search:
        search_fmt = f"%{search}%"
        query = query.filter(
            (Shipment.tracking_code.ilike(search_fmt)) |
            (Shipment.origin.ilike(search_fmt)) |
            (Shipment.destination.ilike(search_fmt)) |
            (Shipment.customer_name.ilike(search_fmt)) |
            (Shipment.driver_name.ilike(search_fmt))
        )
    return query.order_by(Shipment.id.desc()).all()

@router.get("/{shipment_id}", response_model=ShipmentResponse)
def get_shipment(shipment_id: int, db: Session = Depends(get_db), user = Depends(get_current_user)):
    s = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Shipment not found")
    return s

@router.get("/track/{tracking_code}", response_model=ShipmentResponse)
def track_shipment_by_code(tracking_code: str, db: Session = Depends(get_db)):
    # Public tracking endpoint for consignees/clients
    s = db.query(Shipment).filter(Shipment.tracking_code == tracking_code).first()
    if not s:
        raise HTTPException(status_code=404, detail="Shipment not found with given tracking code")
    return s

@router.post("", response_model=ShipmentResponse, status_code=status.HTTP_201_CREATED)
def create_shipment(payload: ShipmentCreate, db: Session = Depends(get_db), user = Depends(get_current_user)):
    existing = db.query(Shipment).filter(Shipment.tracking_code == payload.tracking_code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Shipment with this tracking code already exists")
    
    s = Shipment(**payload.dict())
    db.add(s)
    db.commit()
    db.refresh(s)

    # Initial milestone
    initial_milestone = ShipmentMilestone(
        shipment_id=s.id,
        status="Created",
        location=s.origin,
        notes=f"Shipment booked and initial freight manifest created for {s.customer_name}."
    )
    db.add(initial_milestone)
    
    # Create notification
    notif = Notification(
        title="New Shipment Created",
        message=f"Consignment {s.tracking_code} booked: {s.origin} → {s.destination}",
        category="shipment",
        severity="info"
    )
    db.add(notif)
    db.commit()
    db.refresh(s)
    return s

@router.put("/{shipment_id}/status", response_model=ShipmentResponse)
def update_shipment_status(
    shipment_id: int,
    payload: ShipmentStatusUpdate,
    db: Session = Depends(get_db),
    user = Depends(get_current_user)
):
    s = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Shipment not found")
    
    s.status = payload.status
    if payload.progress is not None:
        s.progress = payload.progress
    
    if payload.status == "Delivered":
        s.progress = 100
        s.eta = "Delivered Successfully"

    # Add milestone
    m = ShipmentMilestone(
        shipment_id=s.id,
        status=payload.status,
        location=payload.location or (s.destination if payload.status == "Delivered" else s.origin),
        notes=payload.notes or f"Status updated to {payload.status}."
    )
    db.add(m)

    # Notification
    severity = "success" if payload.status == "Delivered" else ("warning" if payload.status == "Delayed" else "info")
    notif = Notification(
        title=f"Shipment {payload.status}",
        message=f"Shipment {s.tracking_code} status changed to {payload.status}. {payload.notes or ''}",
        category="shipment",
        severity=severity
    )
    db.add(notif)
    
    db.commit()
    db.refresh(s)
    return s

@router.delete("/{shipment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_shipment(shipment_id: int, db: Session = Depends(get_db), user = Depends(get_current_user)):
    s = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Shipment not found")
    db.delete(s)
    db.commit()
    return None
