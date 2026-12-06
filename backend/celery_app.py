import os
from pathlib import Path
from celery import Celery
from celery.schedules import crontab


def _load_local_env_files() -> None:
    root = Path(__file__).resolve().parent
    initial_env = set(os.environ.keys())
    for env_path in (root.parent / ".env", root / ".env"):
        if not env_path.exists():
            continue
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in initial_env:
                os.environ[key] = val


_load_local_env_files()

REDIS_URL = os.environ.get("REDIS_URL", "redis://localhost:6379/0")
CELERY_BROKER_URL = os.environ.get("CELERY_BROKER_URL", REDIS_URL)
CELERY_RESULT_BACKEND = os.environ.get("CELERY_RESULT_BACKEND", REDIS_URL)

celery_app = Celery(
    "fleetflow_worker",
    broker=CELERY_BROKER_URL,
    backend=CELERY_RESULT_BACKEND,
    include=["tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="Asia/Kolkata",
    enable_utc=True,
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    broker_connection_retry_on_startup=True,
    beat_schedule={
        "daily-maintenance-schedule-check": {
            "task": "tasks.check_maintenance_schedules_task",
            "schedule": crontab(hour=7, minute=0),
        },
        "hourly-maintenance-notifications": {
            "task": "tasks.generate_maintenance_notifications_task",
            "schedule": crontab(minute=0),
        },
        "daily-periodic-reports": {
            "task": "tasks.generate_periodic_reports_task",
            "schedule": crontab(hour=22, minute=0),
        },
        "periodic-operational-analytics-update": {
            "task": "tasks.update_operational_analytics_task",
            "schedule": crontab(minute="*/30"),
        },
    },
)
