"""
FleetFlow - Pure-Python Background Job Worker & Periodic Scheduler (Milestone 3)
Uses Python standard libraries (threading, time, datetime, json, random) as an
in-process equivalent to Celery + Celery Beat with automatic error handling & retries.
Also integrates with Milestone 2's simulated GPS tracking broadcaster.
"""
import json
import random
import threading
import time
from datetime import datetime, timedelta, timezone
from backend.config import MAINTENANCE_UPCOMING_DAYS, SCHEDULER_INTERVAL_SECONDS
from backend.database import query_all, query_one, execute_write
from backend.services.analytics_service import compute_operational_analytics
from backend.services.realtime_service import broadcast_tracking_event
from backend.services.routing_service import calculate_eta_timestamp

_scheduler_started = False
_scheduler_lock = threading.Lock()
_gps_auto_sim_enabled = False


def set_auto_gps_simulation(enabled: bool):
    """Toggle background simulated GPS ticks."""
    global _gps_auto_sim_enabled
    _gps_auto_sim_enabled = bool(enabled)
    return _gps_auto_sim_enabled


def get_scheduler_status():
    """Return current scheduler state and recent job runs."""
    logs = query_all("SELECT * FROM background_jobs_log ORDER BY id DESC LIMIT 20")
    return {
        "scheduler_active": _scheduler_started,
        "interval_seconds": SCHEDULER_INTERVAL_SECONDS,
        "auto_gps_simulation": _gps_auto_sim_enabled,
        "recent_jobs": logs
    }


def _run_with_retry(job_name: str, fn, retries: int = 2):
    """Execute a background task with error handling, retry, and DB logging."""
    last_err = None
    for attempt in range(retries + 1):
        try:
            result = fn()
            processed = result.get("processed", 0)
            details = result.get("details", "Completed successfully")
            execute_write(
                """
                INSERT INTO background_jobs_log (job_name, status, details, records_processed)
                VALUES (?, ?, ?, ?)
                """,
                (job_name, "Success", details, processed)
            )
            return {"job_name": job_name, "status": "Success", "details": details, "records_processed": processed}
        except Exception as exc:
            last_err = str(exc)
            time.sleep(0.2)

    try:
        execute_write(
            """
            INSERT INTO background_jobs_log (job_name, status, details, records_processed)
            VALUES (?, ?, ?, 0)
            """,
            (job_name, "Failed", f"Error after retries: {last_err}")
        )
    except Exception:
        pass
    return {"job_name": job_name, "status": "Failed", "details": last_err, "records_processed": 0}


def check_maintenance_schedules():
    """
    Scan maintenance_records and generate Upcoming (<=7 days) or Overdue (< today)
    alerts in maintenance_alerts without duplicating unresolved alerts.
    """
    def _task():
        today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        upcoming_cutoff = (datetime.now(timezone.utc) + timedelta(days=MAINTENANCE_UPCOMING_DAYS)).strftime("%Y-%m-%d")

        pending_records = query_all(
            """
            SELECT m.*, v.registration_number
            FROM maintenance_records m
            JOIN vehicles v ON m.vehicle_id = v.id
            WHERE m.status IN ('Scheduled', 'In Progress')
            """
        )

        created_or_updated = 0
        for rec in pending_records:
            sched_date = rec["scheduled_date"][:10]
            if sched_date < today_str:
                alert_type = "Overdue"
                message = f"OVERDUE: {rec['registration_number']} missed scheduled {rec['category']} on {sched_date}."
            elif sched_date <= upcoming_cutoff:
                alert_type = "Upcoming"
                message = f"UPCOMING: {rec['registration_number']} requires {rec['category']} on {sched_date}."
            else:
                continue

            existing = query_one(
                """
                SELECT id, status FROM maintenance_alerts
                WHERE maintenance_id = ? AND status != 'Resolved'
                """,
                (rec["id"],)
            )
            if existing:
                if existing["status"] != alert_type:
                    execute_write(
                        """
                        UPDATE maintenance_alerts
                        SET alert_type = ?, status = ?, message = ?
                        WHERE id = ?
                        """,
                        (alert_type, alert_type, message, existing["id"])
                    )
                    created_or_updated += 1
            else:
                execute_write(
                    """
                    INSERT INTO maintenance_alerts (maintenance_id, vehicle_id, alert_type, message, due_date, status)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (rec["id"], rec["vehicle_id"], alert_type, message, sched_date, alert_type)
                )
                created_or_updated += 1

        # Auto-resolve alerts whose maintenance record is now Completed or Cancelled
        completed_alerts = query_all(
            """
            SELECT a.id FROM maintenance_alerts a
            JOIN maintenance_records m ON a.maintenance_id = m.id
            WHERE a.status != 'Resolved' AND m.status IN ('Completed', 'Cancelled')
            """
        )
        for ca in completed_alerts:
            execute_write(
                "UPDATE maintenance_alerts SET status = 'Resolved', resolved_at = CURRENT_TIMESTAMP WHERE id = ?",
                (ca["id"],)
            )
            created_or_updated += 1

        return {
            "processed": created_or_updated,
            "details": f"Scanned {len(pending_records)} maintenance schedule(s); updated/created {created_or_updated} alert(s)."
        }

    return _run_with_retry("check_maintenance_schedules", _task)


def generate_periodic_reports():
    """Generate a periodic summary snapshot of maintenance expenses and fuel usage."""
    def _task():
        analytics = compute_operational_analytics()
        m_cost = analytics["maintenance_analytics"]["total_expense"]
        f_cost = analytics["fuel_analytics"]["total_cost"]
        util = analytics["fleet_summary"]["fleet_utilisation_pct"]
        summary = (
            f"Periodic Snapshot | Utilisation: {util}% | "
            f"Maintenance Expense: ${m_cost:,.2f} | Fuel Spend: ${f_cost:,.2f}"
        )
        return {"processed": 1, "details": summary}

    return _run_with_retry("generate_periodic_reports", _task)


def simulate_gps_step():
    """
    Advance each 'In Transit' trip along its assigned route waypoints (or default coordinates),
    save a simulated LocationPing record, recalculate remaining ETA, and broadcast via WebSocket & SSE.
    """
    def _task():
        active_trips = query_all(
            """
            SELECT t.id AS trip_id, t.trip_code, t.vehicle_id, t.driver_id,
                   t.origin, t.destination, t.distance_km, t.estimated_duration_min,
                   v.registration_number, d.full_name AS driver_name,
                   r.waypoints_json, r.origin_lat, r.origin_lng, r.dest_lat, r.dest_lng
            FROM trips t
            JOIN vehicles v ON t.vehicle_id = v.id
            JOIN drivers d ON t.driver_id = d.id
            LEFT JOIN routes r ON t.route_id = r.id
            WHERE t.status = 'In Transit'
            """
        )

        updated_count = 0
        for trip in active_trips:
            # Determine waypoint path
            waypoints = []
            if trip.get("waypoints_json"):
                try:
                    waypoints = json.loads(trip["waypoints_json"])
                except Exception:
                    waypoints = []

            if len(waypoints) < 2:
                o_lat = trip.get("origin_lat") or 41.8781
                o_lng = trip.get("origin_lng") or -87.6298
                d_lat = trip.get("dest_lat") or 42.3314
                d_lng = trip.get("dest_lng") or -83.0458
                waypoints = [
                    [o_lat + (d_lat - o_lat) * (i / 5.0), o_lng + (d_lng - o_lng) * (i / 5.0)]
                    for i in range(6)
                ]

            # Count previous pings for this trip to step along waypoints
            ping_count_row = query_one(
                "SELECT COUNT(*) AS cnt FROM location_pings WHERE vehicle_id = ? AND trip_id = ?",
                (trip["vehicle_id"], trip["trip_id"])
            )
            ping_cnt = (ping_count_row or {}).get("cnt", 0)
            idx = ping_cnt % len(waypoints)
            base_lat, base_lng = waypoints[idx]

            # Small realistic jitter so consecutive ticks show live motion
            lat = round(float(base_lat) + random.uniform(-0.015, 0.015), 5)
            lng = round(float(base_lng) + random.uniform(-0.015, 0.015), 5)
            speed_kmh = round(random.uniform(62.0, 94.0), 1)
            heading_deg = round(random.uniform(0.0, 359.0), 1)

            execute_write(
                """
                INSERT INTO location_pings (vehicle_id, trip_id, latitude, longitude, speed_kmh, heading_deg, is_simulated)
                VALUES (?, ?, ?, ?, ?, ?, 1)
                """,
                (trip["vehicle_id"], trip["trip_id"], lat, lng, speed_kmh, heading_deg)
            )

            # Calculate updated remaining ETA based on progress along waypoints
            progress_ratio = (idx + 1) / float(len(waypoints))
            total_dur = float(trip.get("estimated_duration_min") or 180.0)
            remaining_min = max(5.0, round(total_dur * (1.0 - progress_ratio * 0.85), 1))
            new_eta = calculate_eta_timestamp(remaining_min)

            execute_write("UPDATE trips SET eta = ? WHERE id = ?", (new_eta, trip["trip_id"]))
            execute_write(
                "UPDATE shipments SET eta = ?, updated_at = CURRENT_TIMESTAMP WHERE trip_id = ? AND status IN ('Assigned', 'In Transit', 'Delayed')",
                (new_eta, trip["trip_id"])
            )

            # Broadcast real-time update over WebSocket + SSE
            broadcast_tracking_event(
                "location_update",
                {
                    "vehicle_id": trip["vehicle_id"],
                    "registration_number": trip["registration_number"],
                    "driver_name": trip["driver_name"],
                    "trip_id": trip["trip_id"],
                    "trip_code": trip["trip_code"],
                    "latitude": lat,
                    "longitude": lng,
                    "speed_kmh": speed_kmh,
                    "heading_deg": heading_deg,
                    "eta": new_eta,
                    "remaining_min": remaining_min,
                    "is_simulated": True,
                    "recorded_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
                }
            )
            updated_count += 1

        return {
            "processed": updated_count,
            "details": f"Published simulated GPS updates for {updated_count} active trip(s)."
        }

    return _run_with_retry("simulate_gps_step", _task)


def run_job_by_name(job_name: str):
    """Manually trigger one of the registered background jobs."""
    if job_name == "check_maintenance_schedules":
        return check_maintenance_schedules()
    if job_name == "generate_periodic_reports":
        return generate_periodic_reports()
    if job_name == "simulate_gps_step":
        return simulate_gps_step()
    raise ValueError(f"Unknown background job: {job_name}")


def start_background_scheduler():
    """Start daemon thread executing periodic FleetFlow maintenance & GPS tasks."""
    global _scheduler_started
    with _scheduler_lock:
        if _scheduler_started:
            return True
        _scheduler_started = True

    def _loop():
        # Run initial check on startup
        time.sleep(2)
        check_maintenance_schedules()
        tick = 0
        while True:
            time.sleep(SCHEDULER_INTERVAL_SECONDS)
            tick += 1
            try:
                if tick % 2 == 0:
                    check_maintenance_schedules()
                if tick % 4 == 0:
                    generate_periodic_reports()
                if _gps_auto_sim_enabled:
                    simulate_gps_step()
            except Exception:
                pass

    t = threading.Thread(target=_loop, daemon=True)
    t.start()
    return True
