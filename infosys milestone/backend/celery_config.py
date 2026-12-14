"""
FleetFlow - Celery & Redis Production Configuration (Milestone 3 & Deployment)
Used when deploying separate Celery Worker / Celery Beat services with Redis
(e.g., on Render or Docker Compose). Locally, FleetFlow uses the built-in
pure-Python scheduler in backend/services/scheduler_service.py without requiring Redis.
"""
from backend.config import REDIS_URL

CELERY_BROKER_URL = REDIS_URL
CELERY_RESULT_BACKEND = REDIS_URL
CELERY_TIMEZONE = "UTC"
CELERY_TASK_SERIALIZER = "json"
CELERY_ACCEPT_CONTENT = ["json"]

CELERY_BEAT_SCHEDULE = {
    "daily-maintenance-check": {
        "task": "fleetflow.tasks.check_maintenance_schedules",
        "schedule": 86400.0,  # Daily
    },
    "hourly-analytics-refresh": {
        "task": "fleetflow.tasks.generate_periodic_reports",
        "schedule": 3600.0,  # Hourly
    },
}
