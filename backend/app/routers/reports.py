import io
import csv
from datetime import datetime
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Vehicle, Driver, Shipment, MaintenanceRecord
from ..auth import get_current_user

router = APIRouter(prefix="/reports", tags=["Reports & Export Module"])

@router.get("/export")
def export_report(
    report_type: Literal["fleet", "fuel", "drivers", "deliveries", "maintenance"] = Query(...),
    export_format: Literal["csv", "json", "pdf", "excel"] = Query("csv"),
    db: Session = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Generates and downloads reports for:
    - fleet utilization
    - fuel consumption
    - driver performance
    - delivery performance
    - maintenance logs
    Supports CSV, Excel (CSV-compatible MIME), JSON, and formatted printable HTML/PDF.
    """
    data = []
    headers = []
    filename = f"FleetFlow_{report_type.capitalize()}_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}"

    if report_type == "fleet":
        headers = ["Vehicle ID", "Registration Number", "Type", "Capacity (Tons)", "Fuel Type", "Driver", "Status", "Fuel %", "Odometer (km)"]
        vehicles = db.query(Vehicle).all()
        for v in vehicles:
            data.append([v.id, v.registration_number, v.vehicle_type, v.capacity, v.fuel_type, v.driver_name, v.status, f"{v.fuel_level}%", v.odometer_km])

    elif report_type == "fuel":
        headers = ["Vehicle Registration", "Vehicle Type", "Fuel Level (%)", "Fuel Type", "Estimated Range (km)", "Odometer (km)"]
        vehicles = db.query(Vehicle).all()
        for v in vehicles:
            est_range = round((v.fuel_level / 100.0) * (450 if v.fuel_type == "Diesel" else 300), 1)
            data.append([v.registration_number, v.vehicle_type, f"{v.fuel_level}%", v.fuel_type, est_range, v.odometer_km])

    elif report_type == "drivers":
        headers = ["Driver ID", "Name", "License Number", "Assigned Vehicle", "Attendance (%)", "Performance Score (%)", "Safety Rating", "Total Trips", "Distance (km)"]
        drivers = db.query(Driver).all()
        for d in drivers:
            data.append([d.id, d.name, d.license_number, d.assigned_vehicle, f"{d.attendance_rate}%", f"{d.performance_score}%", f"{d.safety_rating}/5.0", d.total_trips, d.total_distance_km])

    elif report_type == "deliveries":
        headers = ["Tracking Code", "Customer", "Cargo Type", "Origin", "Destination", "Assigned Driver", "Status", "Progress (%)", "ETA"]
        shipments = db.query(Shipment).all()
        for s in shipments:
            data.append([s.tracking_code, s.customer_name, s.cargo_type, s.origin, s.destination, s.driver_name, s.status, f"{s.progress}%", s.eta])

    elif report_type == "maintenance":
        headers = ["Record ID", "Vehicle Reg", "Category", "Scheduled Date", "Completed Date", "Cost (INR)", "Status", "Technician"]
        records = db.query(MaintenanceRecord).all()
        for r in records:
            data.append([r.id, r.vehicle_reg, r.category, r.scheduled_date, r.completed_date or "Pending", f"₹{r.cost}", r.status, r.technician])

    if export_format in ["csv", "excel"]:
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(headers)
        writer.writerows(data)
        output.seek(0)
        
        media_type = "application/vnd.ms-excel" if export_format == "excel" else "text/csv"
        ext = "xlsx" if export_format == "excel" else "csv"
        return Response(
            content=output.getvalue(),
            media_type=media_type,
            headers={"Content-Disposition": f"attachment; filename={filename}.{ext}"}
        )

    elif export_format == "pdf":
        # Formatted printable HTML document with corporate styling
        rows_html = "".join(["<tr>" + "".join([f"<td>{cell}</td>" for cell in row]) + "</tr>" for row in data])
        headers_html = "".join([f"<th>{h}</th>" for h in headers])
        html = f"""<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>{filename}</title>
<style>
  body {{ font-family: 'Helvetica Neue', Arial, sans-serif; margin: 30px; color: #1e293b; }}
  .header {{ border-bottom: 2px solid #2563eb; padding-bottom: 12px; margin-bottom: 20px; }}
  h1 {{ margin: 0; color: #0f172a; font-size: 24px; }}
  .meta {{ color: #64748b; font-size: 12px; margin-top: 4px; }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 13px; }}
  th {{ background: #f1f5f9; color: #475569; text-align: left; padding: 10px; border: 1px solid #cbd5e1; font-weight: 600; }}
  td {{ padding: 9px 10px; border: 1px solid #e2e8f0; }}
  tr:nth-child(even) {{ background: #f8fafc; }}
  .footer {{ margin-top: 30px; font-size: 11px; color: #94a3b8; text-align: right; }}
</style>
</head>
<body onload="window.print()">
  <div class="header">
    <h1>FleetFlow Logistics Platform — {report_type.upper()} REPORT</h1>
    <div class="meta">Generated by FleetFlow Enterprise Analytics Engine on {datetime.utcnow().strftime('%B %d, %Y %H:%M:%S UTC')}</div>
  </div>
  <table>
    <thead><tr>{headers_html}</tr></thead>
    <tbody>{rows_html}</tbody>
  </table>
  <div class="footer">FleetFlow Fleet Management &amp; Logistics Tracking Platform &bull; Confidential</div>
</body>
</html>"""
        return Response(
            content=html,
            media_type="text/html",
            headers={"Content-Disposition": f"inline; filename={filename}.html"}
        )

    else:  # JSON
        dict_data = [dict(zip(headers, row)) for row in data]
        return {
            "report_title": f"FleetFlow {report_type.capitalize()} Report",
            "generated_at": datetime.utcnow().isoformat(),
            "record_count": len(dict_data),
            "records": dict_data
        }
