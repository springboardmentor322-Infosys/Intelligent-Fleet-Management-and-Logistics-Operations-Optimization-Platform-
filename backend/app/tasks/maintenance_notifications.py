
import os

from datetime import date, timedelta
from email.message import EmailMessage
import smtplib

from sqlalchemy.orm import Session

from app.core.celery_app import celery_app
from app.db.database import SessionLocal
from app.models.maintenance import Maintenance
from app.models.vehicle import Vehicle
from app.models.user import User


def send_email(recipient: str, subject: str, body: str):

    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_username = os.getenv("SMTP_USERNAME")
    smtp_password = os.getenv("SMTP_PASSWORD")

    if not smtp_username or not smtp_password:
        raise RuntimeError("SMTP credentials are not configured.")

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = smtp_username
    message["To"] = recipient
    message.set_content(body)

    with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
        server.ehlo()
        server.starttls()
        server.ehlo()
        server.login(smtp_username, smtp_password)
        server.send_message(message)


@celery_app.task(
    name="app.tasks.maintenance_notifications.send_maintenance_notifications",
    autoretry_for=(Exception,),
    retry_backoff=True,
    max_retries=3,
)
def send_maintenance_notifications():

    db: Session = SessionLocal()

    try:
        today = date.today()
        upcoming_limit = today + timedelta(days=7)

        records = (
            db.query(
                Maintenance,
                Vehicle.registration_number,
            )
            .join(
                Vehicle,
                Maintenance.vehicle_id == Vehicle.id,
            )
            .filter(
                Maintenance.status == "scheduled",
                Maintenance.scheduled_date <= upcoming_limit,
            )
            .order_by(Maintenance.scheduled_date.asc())
            .all()
        )

        upcoming = []
        overdue = []

        for maintenance, registration_number in records:

            details = (
                f"Vehicle: {registration_number}\n"
                f"Category: {maintenance.maintenance_type}\n"
                f"Scheduled Date: {maintenance.scheduled_date}\n"
                f"Service Centre: {maintenance.service_center}\n"
                f"Estimated Cost: Rs. {maintenance.estimated_cost}\n"
            )

            if maintenance.scheduled_date < today:
                overdue.append(details)

            else:
                upcoming.append(details)

        if not upcoming and not overdue:
            return {
                "message": "No upcoming or overdue maintenance."
            }

        subject = "FleetFlow - Daily Maintenance Alert"

        body = f"""
Hello Fleet Manager,

Here is your daily FleetFlow maintenance report.

REPORT DATE: {today}

UPCOMING MAINTENANCE (NEXT 7 DAYS)
---------------------------------

{"".join(upcoming) if upcoming else "No upcoming maintenance."}

OVERDUE MAINTENANCE
-------------------

{"".join(overdue) if overdue else "No overdue maintenance."}

Please review the maintenance records
and take the necessary action.

FleetFlow Logistics Platform
"""

        recipients = (
            db.query(User)
            .filter(
                User.is_active.is_(True),
                User.approval_status == "approved",
                User.role.in_([
                    "administrator",
                    "fleet_manager",
                ]),
            )
            .all()
        )

        sent_count = 0

        for user in recipients:
            send_email(user.email, subject, body)
            sent_count += 1

        return {
            "message": "Maintenance notifications processed.",
            "upcoming_count": len(upcoming),
            "overdue_count": len(overdue),
            "emails_sent": sent_count,
        }

    finally:
        db.close()
