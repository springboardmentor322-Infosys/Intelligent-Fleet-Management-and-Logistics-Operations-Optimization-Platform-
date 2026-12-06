import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

from celery_app import celery_app
from database import DATA_DIR, SessionLocal, AnalyticsSnapshotORM

logger = logging.getLogger("fleetflow.tasks")
DATA_FILE = DATA_DIR / "fleet.json"


def _load_json_db() -> Dict[str, Any]:
    if not DATA_FILE.exists():
        return {}
    return json.loads(DATA_FILE.read_text(encoding="utf-8"))


def _save_json_db(data: Dict[str, Any]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    DATA_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")


def run_maintenance_sync_logic() -> Dict[str, Any]:
    data = _load_json_db()
    if not data:
        return {"checked": 0, "upcoming": 0, "overdue": 0}
    today = datetime.now(timezone.utc).date()
    alerts = data.setdefault("maintenanceAlerts", [])
    existing_by_maint = {a.get("maintenanceId"): a for a in alerts}
    vehicles_by_id = {v["id"]: v for v in data.get("vehicles", [])}

    upcoming_count = 0
    overdue_count = 0
    now_iso = datetime.now(timezone.utc).isoformat()

    for m in data.get("maintenance", []):
        m_status = m.get("status", "Scheduled")
        due_str = m.get("scheduledDate") or m.get("due")
        if not due_str:
            continue
        try:
            due_dt = datetime.strptime(due_str[:10], "%Y-%m-%d").date()
        except ValueError:
            continue

        veh = vehicles_by_id.get(m.get("vehicle"), {})
        plate = m.get("vehiclePlate") or veh.get("plate") or m.get("vehicle")

        if m_status in ("Completed", "Cancelled"):
            if m["id"] in existing_by_maint and existing_by_maint[m["id"]].get("status") != "Resolved":
                existing_by_maint[m["id"]]["status"] = "Resolved"
                existing_by_maint[m["id"]]["resolvedAt"] = now_iso
            continue

        delta_days = (due_dt - today).days
        if delta_days < 0:
            alert_cat = "Overdue"
            overdue_count += 1
        elif delta_days <= 7:
            alert_cat = "Upcoming"
            upcoming_count += 1
        else:
            continue

        if m["id"] in existing_by_maint:
            existing = existing_by_maint[m["id"]]
            if existing.get("status") != "Resolved":
                existing["alertCategory"] = alert_cat
                existing["status"] = alert_cat
                existing["scheduledDate"] = due_str[:10]
        else:
            alerts.insert(
                0,
                {
                    "id": f"ALT-{m['id'].replace('WO-', '')}",
                    "maintenanceId": m["id"],
                    "vehicleId": m.get("vehicle"),
                    "vehiclePlate": plate,
                    "vehicleName": m.get("name") or veh.get("name", "Vehicle"),
                    "category": m.get("category") or m.get("service", "General Servicing"),
                    "scheduledDate": due_str[:10],
                    "alertCategory": alert_cat,
                    "status": alert_cat,
                    "createdAt": now_iso,
                    "resolvedAt": None,
                },
            )

    _save_json_db(data)
    return {
        "checked": len(data.get("maintenance", [])),
        "upcoming": upcoming_count,
        "overdue": overdue_count,
        "timestamp": now_iso,
    }


def run_periodic_report_logic() -> Dict[str, Any]:
    data = _load_json_db()
    maintenance = data.get("maintenance", [])
    fuel = data.get("fuelTransactions", [])
    total_maint = sum(float(m.get("actualCost") or m.get("estimatedCost") or 0) for m in maintenance)
    total_fuel = sum(float(f.get("totalExpenditure") or 0) for f in fuel)
    report = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "maintenanceCount": len(maintenance),
        "totalMaintenanceCost": round(total_maint, 2),
        "fuelTransactionsCount": len(fuel),
        "totalFuelExpenditure": round(total_fuel, 2),
    }
    reports_log = data.setdefault("periodicReports", [])
    reports_log.insert(0, report)
    del reports_log[20:]
    _save_json_db(data)
    return report


def run_analytics_update_logic() -> Dict[str, Any]:
    data = _load_json_db()
    vehicles = data.get("vehicles", [])
    trips = data.get("trips", [])
    maintenance = data.get("maintenance", [])
    fuel = data.get("fuelTransactions", [])

    operational = [v for v in vehicles if v.get("status") != "In service"]
    in_use = [v for v in operational if v.get("status") in ("On route", "Assigned")]
    util_pct = round((len(in_use) / len(operational) * 100.0), 1) if operational else 0.0

    delivered = [t for t in trips if t.get("status") == "Delivered"]
    on_time_pct = round((len(delivered) / len(trips) * 100.0), 1) if trips else 0.0

    maint_cost = round(sum(float(m.get("actualCost") or m.get("estimatedCost") or 0) for m in maintenance), 2)
    fuel_cost = round(sum(float(f.get("totalExpenditure") or 0) for f in fuel), 2)
    now_iso = datetime.now(timezone.utc).isoformat()

    snap = {
        "id": f"SNAP-{int(datetime.now(timezone.utc).timestamp())}",
        "generatedAt": now_iso,
        "fleetUtilisationPct": util_pct,
        "onTimeDeliveryPct": on_time_pct,
        "totalMaintenanceCost": maint_cost,
        "totalFuelCost": fuel_cost,
    }
    try:
        with SessionLocal() as session:
            session.add(
                AnalyticsSnapshotORM(
                    id=snap["id"],
                    generated_at=now_iso,
                    fleet_utilisation_pct=util_pct,
                    on_time_delivery_pct=on_time_pct,
                    total_maintenance_cost=maint_cost,
                    total_fuel_cost=fuel_cost,
                    payload_json=json.dumps(snap),
                )
            )
            session.commit()
    except Exception as exc:
        logger.warning("Snapshot DB write skipped: %s", exc)
    return snap


@celery_app.task(
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    retry_kwargs={"max_retries": 3},
)
def check_maintenance_schedules_task(self) -> Dict[str, Any]:
    return run_maintenance_sync_logic()


@celery_app.task(
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    retry_kwargs={"max_retries": 3},
)
def generate_maintenance_notifications_task(self) -> Dict[str, Any]:
    return run_maintenance_sync_logic()


@celery_app.task(
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    retry_kwargs={"max_retries": 3},
)
def generate_periodic_reports_task(self) -> Dict[str, Any]:
    return run_periodic_report_logic()


@celery_app.task(
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    retry_kwargs={"max_retries": 3},
)
def update_operational_analytics_task(self) -> Dict[str, Any]:
    return run_analytics_update_logic()
