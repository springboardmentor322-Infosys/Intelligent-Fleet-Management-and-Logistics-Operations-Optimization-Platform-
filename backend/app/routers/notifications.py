from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from ..database import get_db
from ..models import Notification
from ..schemas import NotificationResponse, NotificationCreate
from ..auth import get_current_user

router = APIRouter(prefix="/notifications", tags=["Notification Module"])

@router.get("", response_model=List[NotificationResponse])
def get_notifications(
    category: Optional[str] = Query(None),
    unread_only: bool = Query(False),
    db: Session = Depends(get_db),
    user = Depends(get_current_user)
):
    query = db.query(Notification)
    if category:
        query = query.filter(Notification.category == category)
    if unread_only:
        query = query.filter(Notification.is_read == False)
    return query.order_by(Notification.id.desc()).limit(50).all()

@router.get("/unread-count")
def get_unread_count(db: Session = Depends(get_db), user = Depends(get_current_user)):
    cnt = db.query(Notification).filter(Notification.is_read == False).count()
    return {"unread_count": cnt}

@router.put("/{notif_id}/read", response_model=NotificationResponse)
def mark_notification_as_read(notif_id: int, db: Session = Depends(get_db), user = Depends(get_current_user)):
    n = db.query(Notification).filter(Notification.id == notif_id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found")
    n.is_read = True
    db.commit()
    db.refresh(n)
    return n

@router.post("/mark-all-read")
def mark_all_notifications_read(db: Session = Depends(get_db), user = Depends(get_current_user)):
    db.query(Notification).filter(Notification.is_read == False).update({"is_read": True})
    db.commit()
    return {"message": "All notifications marked as read"}

@router.post("/simulate-alert", response_model=NotificationResponse)
def simulate_fleet_alert(payload: NotificationCreate, db: Session = Depends(get_db), user = Depends(get_current_user)):
    # Allows operator or simulator to trigger simulated SMS, Email or Push alerts
    n = Notification(
        title=payload.title,
        message=payload.message,
        category=payload.category or "system",
        channel=payload.channel or "push",
        severity=payload.severity or "warning",
        is_read=False
    )
    db.add(n)
    db.commit()
    db.refresh(n)
    return n
