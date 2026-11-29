"""Background tasks. They retry with a growing delay when the database is briefly unavailable."""
import logging
from celery import shared_task
from sqlalchemy.exc import OperationalError

from .db import SessionLocal
from .jobs import run_check_maintenance, run_generate_fuel_report, run_generate_maintenance_report, run_update_analytics

log = logging.getLogger("fleetflow.tasks")
RETRY = dict(bind=True, autoretry_for=(OperationalError,), retry_backoff=True, retry_backoff_max=300, retry_jitter=True, retry_kwargs={"max_retries": 5})


def _run(fn):
    with SessionLocal() as db:
        return fn(db)


@shared_task(name="app.tasks.check_maintenance", **RETRY)
def check_maintenance(self):
    """Find upcoming and overdue servicing and notify staff."""
    result = _run(run_check_maintenance)
    log.info("maintenance check: %s", result)
    return result


@shared_task(name="app.tasks.update_analytics", **RETRY)
def update_analytics(self):
    """Recalculate fleet utilisation and operational analytics and store a snapshot."""
    return _run(run_update_analytics)


@shared_task(name="app.tasks.generate_maintenance_report", **RETRY)
def generate_maintenance_report(self):
    return _run(lambda db: {"file": run_generate_maintenance_report(db).filename})


@shared_task(name="app.tasks.generate_fuel_report", **RETRY)
def generate_fuel_report(self):
    return _run(lambda db: {"file": run_generate_fuel_report(db).filename})
