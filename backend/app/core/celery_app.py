
import os

from celery import Celery
from dotenv import load_dotenv
from celery.schedules import crontab

load_dotenv()

redis_url = os.getenv(
    "REDIS_URL",
    "redis://localhost:6379/0",
)

result_backend = os.getenv(
    "CELERY_RESULT_BACKEND",
    "redis://localhost:6379/1",
)

celery_app = Celery(
    "fleetflow",
    broker=redis_url,
    backend=result_backend,
    include=[
        "app.tasks.maintenance_notifications",
    ],
)

celery_app.conf.update(
    timezone="Asia/Kolkata",
    enable_utc=True,
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    task_track_started=True,
    beat_schedule={
        "daily-maintenance-notifications": {
            "task": "app.tasks.maintenance_notifications.send_maintenance_notifications",
            "schedule": crontab(hour=8, minute=0),
        },
    },
)
