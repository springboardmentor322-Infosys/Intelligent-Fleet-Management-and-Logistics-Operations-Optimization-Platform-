"""Celery setup. Start the worker and the scheduler (Celery Beat) from the backend folder:

    celery -A app.celery_app worker --loglevel=info --pool=solo
    celery -A app.celery_app beat --loglevel=info

(--pool=solo is needed on Windows.) Redis is the message broker. Set CELERY_BEAT_FAST=1 to run every job each minute while testing.
"""
import os
from celery import Celery
from celery.schedules import crontab

BROKER = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/1")
BACKEND = os.getenv("CELERY_RESULT_BACKEND", "redis://localhost:6379/2")

celery_app = Celery("fleetflow", broker=BROKER, backend=BACKEND, include=["app.tasks"])
fast = os.getenv("CELERY_BEAT_FAST") == "1"
celery_app.conf.update(
    timezone="UTC", enable_utc=True, task_acks_late=True, worker_prefetch_multiplier=1, broker_connection_retry_on_startup=True,
    beat_schedule={
        # times are UTC: 00:30 UTC is 06:00 in India
        "check-maintenance": {"task": "app.tasks.check_maintenance", "schedule": 60.0 if fast else crontab(hour=0, minute=30)},
        "update-analytics": {"task": "app.tasks.update_analytics", "schedule": 60.0 if fast else crontab(minute=5)},
        "maintenance-report": {"task": "app.tasks.generate_maintenance_report", "schedule": 60.0 if fast else crontab(hour=1, minute=0)},
        "fuel-report": {"task": "app.tasks.generate_fuel_report", "schedule": 60.0 if fast else crontab(day_of_week="mon", hour=1, minute=15)},
    },
)
