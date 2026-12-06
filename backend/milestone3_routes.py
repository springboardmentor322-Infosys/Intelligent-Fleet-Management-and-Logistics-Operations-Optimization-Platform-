import io
import os
import time
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from fpdf import FPDF
from openpyxl import Workbook

from database import (
    DriverAssignmentORM,
    FuelTransactionORM,
    MaintenanceAlertORM,
    MaintenanceORM,
    SessionLocal,
)
from tasks import (
    check_maintenance_schedules_task,
    generate_maintenance_notifications_task,
    generate_periodic_reports_task,
    run_analytics_update_logic,
    run_maintenance_sync_logic,
    run_periodic_report_logic,
    update_operational_analytics_task,
)

MAINTENANCE_CATEGORIES = [
    "Engine Servicing",
    "Oil Change",
    "Tyre Replacement",
    "Brake Inspection",
    "General Servicing",
    "Unexpected Repairs",
]

MILESTONE3_SEED: Dict[str, Any] = {
    "maintenance": [
        {
            "id": "WO-083",
            "vehicle": "VH-1026",
            "vehiclePlate": "KA 04 CD 7715",
            "name": "Mahindra Bolero Pik-Up",
            "category": "Brake Inspection",
            "service": "Brake Inspection",
            "description": "Front and rear brake pad replacement and hydraulic line bleed.",
            "due": "2026-11-26",
            "scheduledDate": "2026-11-26",
            "serviceCentre": "Bengaluru Bosch Fleet Care",
            "estimatedCost": 6800.0,
            "actualCost": 0.0,
            "replacementParts": "Brake pads, caliper seals",
            "status": "In Progress",
            "completedDate": None,
        },
        {
            "id": "WO-081",
            "vehicle": "VH-1031",
            "vehiclePlate": "KA 51 MC 9012",
            "name": "Ashok Leyland Dost",
            "category": "Oil Change",
            "service": "Oil Change",
            "description": "Synthetic diesel engine oil & dual filter replacement.",
            "due": "2026-12-01",
            "scheduledDate": "2026-12-01",
            "serviceCentre": "Peenya Commercial Service Hub",
            "estimatedCost": 4200.0,
            "actualCost": 0.0,
            "replacementParts": "15W-40 Diesel Oil, Oil Filter",
            "status": "Scheduled",
            "completedDate": None,
        },
        {
            "id": "WO-076",
            "vehicle": "VH-1038",
            "vehiclePlate": "KA 05 AB 2207",
            "name": "Tata Ace Gold",
            "category": "Tyre Replacement",
            "service": "Tyre Replacement",
            "description": "Rear axle tyre pair replacement and wheel alignment.",
            "due": "2026-12-10",
            "scheduledDate": "2026-12-10",
            "serviceCentre": "Yeshwanthpur Tyre & Axle",
            "estimatedCost": 11500.0,
            "actualCost": 0.0,
            "replacementParts": "2x MRF Steel Muscle Tyres",
            "status": "Scheduled",
            "completedDate": None,
        },
        {
            "id": "WO-072",
            "vehicle": "VH-1042",
            "vehiclePlate": "KA 03 MN 4821",
            "name": "Mercedes Sprinter",
            "category": "Engine Servicing",
            "service": "Engine Servicing",
            "description": "40,000 km scheduled engine diagnostics, coolant flush & injector clean.",
            "due": "2026-11-12",
            "scheduledDate": "2026-11-12",
            "completedDate": "2026-11-12",
            "serviceCentre": "Whitefield Star Commercial",
            "estimatedCost": 14000.0,
            "actualCost": 14650.0,
            "replacementParts": "Fuel injector kit, Coolant 5L, Air filter",
            "status": "Completed",
        },
        {
            "id": "WO-069",
            "vehicle": "VH-1026",
            "vehiclePlate": "KA 04 CD 7715",
            "name": "Mahindra Bolero Pik-Up",
            "category": "Unexpected Repairs",
            "service": "Unexpected Repairs",
            "description": "Alternator belt snap emergency roadside repair.",
            "due": "2026-10-28",
            "scheduledDate": "2026-10-28",
            "completedDate": "2026-10-29",
            "serviceCentre": "Bengaluru Bosch Fleet Care",
            "estimatedCost": 5200.0,
            "actualCost": 5450.0,
            "replacementParts": "Alternator V-belt, tensioner pulley",
            "status": "Completed",
        },
        {"id": "WO-075", "vehicle": "VH-1042", "vehiclePlate": "KA 03 MN 4821", "name": "Mercedes Sprinter", "category": "Engine Servicing", "service": "Engine Servicing", "description": "ECU firmware & turbo boost check.", "due": "2026-11-12", "scheduledDate": "2026-11-12", "completedDate": "2026-11-12", "serviceCentre": "Whitefield Star Commercial", "estimatedCost": 9500.0, "actualCost": 9200.0, "replacementParts": "Boost pressure sensor", "status": "Completed"},
        {"id": "WO-074", "vehicle": "VH-1019", "vehiclePlate": "KA 02 EF 3654", "name": "Force Traveller", "category": "General Servicing", "service": "General Servicing", "description": "35,000 km periodic inspection & AC filter clean.", "due": "2026-12-14", "scheduledDate": "2026-12-14", "completedDate": None, "serviceCentre": "Indiranagar Fleet Garage", "estimatedCost": 4800.0, "actualCost": 0.0, "replacementParts": "Cabin air filter", "status": "Scheduled"},
        {"id": "WO-073", "vehicle": "VH-1018", "vehiclePlate": "KA 01 GH 5120", "name": "Eicher Pro 2049", "category": "Oil Change", "service": "Oil Change", "description": "Transmission & differential oil top-up.", "due": "2026-12-09", "scheduledDate": "2026-12-09", "completedDate": None, "serviceCentre": "Hebbal Eicher Care", "estimatedCost": 5600.0, "actualCost": 0.0, "replacementParts": "80W-90 Gear Oil 6L", "status": "Scheduled"},
        {"id": "WO-071", "vehicle": "VH-1016", "vehiclePlate": "KA 05 LM 6239", "name": "Tata 407 Gold", "category": "Tyre Replacement", "service": "Tyre Replacement", "description": "Front tyre pair balancing and rotation.", "due": "2026-12-18", "scheduledDate": "2026-12-18", "completedDate": None, "serviceCentre": "Koramangala Tyre Hub", "estimatedCost": 8900.0, "actualCost": 0.0, "replacementParts": "2x Apollo EnduRace", "status": "Scheduled"},
        {"id": "WO-070", "vehicle": "VH-1015", "vehiclePlate": "KA 03 NP 1945", "name": "Maruti Super Carry", "category": "General Servicing", "service": "General Servicing", "description": "CNG kit leak test & spark plug service.", "due": "2026-11-18", "scheduledDate": "2026-11-18", "completedDate": "2026-11-18", "serviceCentre": "Jayanagar Auto Works", "estimatedCost": 3100.0, "actualCost": 3050.0, "replacementParts": "Iridium spark plugs", "status": "Completed"},
        {"id": "WO-068", "vehicle": "VH-1013", "vehiclePlate": "KA 01 EV 7701", "name": "Tata Ultra T.7 Electric", "category": "General Servicing", "service": "General Servicing", "description": "HV battery thermal coolant check & BMS scan.", "due": "2026-12-22", "scheduledDate": "2026-12-22", "completedDate": None, "serviceCentre": "Whitefield EV Pro Centre", "estimatedCost": 3800.0, "actualCost": 0.0, "replacementParts": "Dielectric coolant 2L", "status": "Scheduled"},
        {"id": "WO-067", "vehicle": "VH-1012", "vehiclePlate": "KA 04 ST 4509", "name": "Mahindra Furio 7", "category": "Engine Servicing", "service": "Engine Servicing", "description": "DEF dosing unit calibration & EGR clean.", "due": "2026-12-24", "scheduledDate": "2026-12-24", "completedDate": None, "serviceCentre": "Yelahanka Commercial Hub", "estimatedCost": 7400.0, "actualCost": 0.0, "replacementParts": "EGR gasket kit", "status": "Scheduled"},
        {"id": "WO-066", "vehicle": "VH-1011", "vehiclePlate": "KA 51 UV 6624", "name": "Ashok Leyland Bada Dost", "category": "Oil Change", "service": "Oil Change", "description": "30,000 km oil & fuel water-separator service.", "due": "2026-11-15", "scheduledDate": "2026-11-15", "completedDate": "2026-11-15", "serviceCentre": "KR Puram Fleet Bay", "estimatedCost": 4100.0, "actualCost": 3980.0, "replacementParts": "Oil filter, fuel filter", "status": "Completed"},
        {"id": "WO-065", "vehicle": "VH-1010", "vehiclePlate": "KA 02 WX 9183", "name": "Tata Intra V30", "category": "Engine Servicing", "service": "Engine Servicing", "description": "Clutch plate overhaul and flywheel resurfacing.", "due": "2026-11-29", "scheduledDate": "2026-11-29", "completedDate": None, "serviceCentre": "Rajajinagar Commercial Care", "estimatedCost": 12400.0, "actualCost": 0.0, "replacementParts": "Clutch assembly kit", "status": "In Progress"},
        {"id": "WO-064", "vehicle": "VH-1009", "vehiclePlate": "KA 05 YZ 5074", "name": "Isuzu D-Max S-Cab", "category": "Brake Inspection", "service": "Brake Inspection", "description": "ABS sensor diagnostic & rear drum cleaning.", "due": "2026-12-27", "scheduledDate": "2026-12-27", "completedDate": None, "serviceCentre": "Banashankari Service Bay", "estimatedCost": 3600.0, "actualCost": 0.0, "replacementParts": "Brake cleaner, wheel bearing grease", "status": "Scheduled"},
    ],
    "assignments": [
        {
            "id": "ASN-301",
            "driverId": "DR-204",
            "driverName": "Arjun Mehta",
            "vehicleId": "VH-1042",
            "vehiclePlate": "KA 03 MN 4821",
            "tripId": "TR-2084",
            "assignmentDate": "2026-11-25T09:15:00Z",
            "status": "Active",
            "notes": "Primary Whitefield to Koramangala corridor",
        },
        {
            "id": "ASN-302",
            "driverId": "DR-165",
            "driverName": "Ravi Kumar",
            "vehicleId": "VH-1031",
            "vehiclePlate": "KA 51 MC 9012",
            "tripId": "TR-2081",
            "assignmentDate": "2026-11-25T08:45:00Z",
            "status": "Active",
            "notes": "Cold-chain priority dispatch",
        },
        {
            "id": "ASN-303",
            "driverId": "DR-142",
            "driverName": "Nisha Rao",
            "vehicleId": "VH-1019",
            "vehiclePlate": "KA 02 EF 3654",
            "tripId": "TR-2083",
            "assignmentDate": "2026-11-25T09:40:00Z",
            "status": "Active",
            "notes": "Peenya to Indiranagar electronics run",
        },
        {
            "id": "ASN-298",
            "driverId": "DR-187",
            "driverName": "Priya Nair",
            "vehicleId": "VH-1038",
            "vehiclePlate": "KA 05 AB 2207",
            "tripId": "TR-2079",
            "assignmentDate": "2026-11-25T07:45:00Z",
            "status": "Completed",
            "notes": "Hebbal to MG Road completed ahead of ETA",
        },
        {"id": "ASN-304", "driverId": "DR-138", "driverName": "Vikram Shetty", "vehicleId": "VH-1018", "vehiclePlate": "KA 01 GH 5120", "tripId": "TR-2078", "assignmentDate": "2026-11-25T09:00:00Z", "status": "Active", "notes": "Hebbal to Whitefield industrial run"},
        {"id": "ASN-305", "driverId": "DR-131", "driverName": "Suresh Babu", "vehicleId": "VH-1016", "vehiclePlate": "KA 05 LM 6239", "tripId": "TR-2077", "assignmentDate": "2026-11-25T09:10:00Z", "status": "Active", "notes": "Koramangala to Electronic City lab delivery"},
        {"id": "ASN-306", "driverId": "DR-126", "driverName": "Ananya Iyer", "vehicleId": "VH-1014", "vehiclePlate": "KA 41 QR 3381", "tripId": "TR-2076", "assignmentDate": "2026-11-25T09:30:00Z", "status": "Active", "notes": "MG Road to Jayanagar eco dispatch"},
        {"id": "ASN-307", "driverId": "DR-124", "driverName": "Rohan Kulkarni", "vehicleId": "VH-1013", "vehiclePlate": "KA 01 EV 7701", "tripId": "TR-2075", "assignmentDate": "2026-11-25T08:40:00Z", "status": "Active", "notes": "Marathahalli to Yeshwanthpur EV freight"},
        {"id": "ASN-308", "driverId": "DR-119", "driverName": "Kavitha Menon", "vehicleId": "VH-1011", "vehiclePlate": "KA 51 UV 6624", "tripId": "TR-2074", "assignmentDate": "2026-11-25T09:35:00Z", "status": "Active", "notes": "KR Puram to Indiranagar telecom cargo"},
        {"id": "ASN-309", "driverId": "DR-129", "driverName": "Deepak Verma", "vehicleId": "VH-1015", "vehiclePlate": "KA 03 NP 1945", "tripId": "TR-2073", "assignmentDate": "2026-11-25T09:25:00Z", "status": "Active", "notes": "HSR Layout to MG Road CNG courier"},
        {"id": "ASN-310", "driverId": "DR-135", "driverName": "Karthik Reddy", "vehicleId": "VH-1017", "vehiclePlate": "KA 53 JK 8412", "tripId": "TR-2072", "assignmentDate": "2026-11-25T07:20:00Z", "status": "Completed", "notes": "Peenya to Yeshwanthpur heavy switchgear"},
        {"id": "ASN-311", "driverId": "DR-129", "driverName": "Deepak Verma", "vehicleId": "VH-1015", "vehiclePlate": "KA 03 NP 1945", "tripId": "TR-2071", "assignmentDate": "2026-11-25T07:35:00Z", "status": "Completed", "notes": "Jayanagar to Banashankari morning route"},
        {"id": "ASN-312", "driverId": "DR-121", "driverName": "Manoj Gowda", "vehicleId": "VH-1012", "vehiclePlate": "KA 04 ST 4509", "tripId": "TR-2070", "assignmentDate": "2026-11-25T08:00:00Z", "status": "Completed", "notes": "Yelahanka to Hebbal morning shuttle"},
        {"id": "ASN-313", "driverId": "DR-117", "driverName": "Farhan Ali", "vehicleId": "VH-1009", "vehiclePlate": "KA 05 YZ 5074", "tripId": "TR-2069", "assignmentDate": "2026-11-25T09:05:00Z", "status": "Scheduled", "notes": "Banashankari to Koramangala afternoon batch"},
        {"id": "ASN-314", "driverId": "DR-121", "driverName": "Manoj Gowda", "vehicleId": "VH-1012", "vehiclePlate": "KA 04 ST 4509", "tripId": "TR-2068", "assignmentDate": "2026-11-25T09:10:00Z", "status": "Scheduled", "notes": "Bommanahalli to Whitefield heavy haul"},
    ],
    "maintenanceAlerts": [
        {
            "id": "ALT-083",
            "maintenanceId": "WO-083",
            "vehicleId": "VH-1026",
            "vehiclePlate": "KA 04 CD 7715",
            "vehicleName": "Mahindra Bolero Pik-Up",
            "category": "Brake Inspection",
            "scheduledDate": "2026-11-26",
            "alertCategory": "Overdue",
            "status": "Overdue",
            "createdAt": "2026-11-27T07:00:00Z",
            "resolvedAt": None,
        },
        {
            "id": "ALT-081",
            "maintenanceId": "WO-081",
            "vehicleId": "VH-1031",
            "vehiclePlate": "KA 51 MC 9012",
            "vehicleName": "Ashok Leyland Dost",
            "category": "Oil Change",
            "scheduledDate": "2026-12-01",
            "alertCategory": "Upcoming",
            "status": "Upcoming",
            "createdAt": "2026-11-28T07:00:00Z",
            "resolvedAt": None,
        },
    ],
    "fuelTransactions": [
        {
            "id": "FUEL-401",
            "vehicleId": "VH-1042",
            "vehiclePlate": "KA 03 MN 4821",
            "vehicleName": "Mercedes Sprinter",
            "fuelType": "Diesel",
            "quantityLiters": 45.0,
            "pricePerLitre": 91.5,
            "totalExpenditure": 4117.5,
            "refuellingDate": "2026-11-25",
            "odometerKm": 42860,
            "notes": "Whitefield IOCL station",
        },
        {
            "id": "FUEL-402",
            "vehicleId": "VH-1031",
            "vehiclePlate": "KA 51 MC 9012",
            "vehicleName": "Ashok Leyland Dost",
            "fuelType": "Diesel",
            "quantityLiters": 52.0,
            "pricePerLitre": 91.5,
            "totalExpenditure": 4758.0,
            "refuellingDate": "2026-11-24",
            "odometerKm": 63120,
            "notes": "Electronic City HPCL",
        },
        {
            "id": "FUEL-403",
            "vehicleId": "VH-1019",
            "vehiclePlate": "KA 02 EF 3654",
            "vehicleName": "Force Traveller",
            "fuelType": "Diesel",
            "quantityLiters": 38.0,
            "pricePerLitre": 91.2,
            "totalExpenditure": 3465.6,
            "refuellingDate": "2026-11-23",
            "odometerKm": 37810,
            "notes": "Peenya Shell Pump",
        },
        {
            "id": "FUEL-404",
            "vehicleId": "VH-1038",
            "vehiclePlate": "KA 05 AB 2207",
            "vehicleName": "Tata Ace Gold",
            "fuelType": "Diesel",
            "quantityLiters": 24.0,
            "pricePerLitre": 91.5,
            "totalExpenditure": 2196.0,
            "refuellingDate": "2026-11-22",
            "odometerKm": 28640,
            "notes": "Yeshwanthpur BPCL",
        },
        {
            "id": "FUEL-405",
            "vehicleId": "VH-1026",
            "vehiclePlate": "KA 04 CD 7715",
            "vehicleName": "Mahindra Bolero Pik-Up",
            "fuelType": "Diesel",
            "quantityLiters": 40.0,
            "pricePerLitre": 91.5,
            "totalExpenditure": 3660.0,
            "refuellingDate": "2026-11-20",
            "odometerKm": 51420,
            "notes": "Koramangala Depot",
        },
        {"id": "FUEL-406", "vehicleId": "VH-1018", "vehiclePlate": "KA 01 GH 5120", "vehicleName": "Eicher Pro 2049", "fuelType": "Diesel", "quantityLiters": 64.0, "pricePerLitre": 91.5, "totalExpenditure": 5856.0, "refuellingDate": "2026-11-24", "odometerKm": 48920, "notes": "Hebbal IOCL Pump"},
        {"id": "FUEL-407", "vehicleId": "VH-1017", "vehiclePlate": "KA 53 JK 8412", "vehicleName": "BharatBenz 1217C", "fuelType": "Diesel", "quantityLiters": 95.0, "pricePerLitre": 91.4, "totalExpenditure": 8683.0, "refuellingDate": "2026-11-23", "odometerKm": 71400, "notes": "Peenya Industrial Fuel Hub"},
        {"id": "FUEL-408", "vehicleId": "VH-1016", "vehiclePlate": "KA 05 LM 6239", "vehicleName": "Tata 407 Gold", "fuelType": "Diesel", "quantityLiters": 55.0, "pricePerLitre": 91.5, "totalExpenditure": 5032.5, "refuellingDate": "2026-11-22", "odometerKm": 59200, "notes": "Koramangala BPCL"},
        {"id": "FUEL-409", "vehicleId": "VH-1015", "vehiclePlate": "KA 03 NP 1945", "vehicleName": "Maruti Super Carry", "fuelType": "CNG", "quantityLiters": 18.0, "pricePerLitre": 84.0, "totalExpenditure": 1512.0, "refuellingDate": "2026-11-25", "odometerKm": 18450, "notes": "Jayanagar GAIL CNG"},
        {"id": "FUEL-410", "vehicleId": "VH-1014", "vehiclePlate": "KA 41 QR 3381", "vehicleName": "Piaggio Porter 1000", "fuelType": "CNG", "quantityLiters": 21.0, "pricePerLitre": 84.0, "totalExpenditure": 1764.0, "refuellingDate": "2026-11-24", "odometerKm": 24110, "notes": "MG Road CNG Station"},
        {"id": "FUEL-411", "vehicleId": "VH-1013", "vehiclePlate": "KA 01 EV 7701", "vehicleName": "Tata Ultra T.7 Electric", "fuelType": "Electric", "quantityLiters": 110.0, "pricePerLitre": 11.5, "totalExpenditure": 1265.0, "refuellingDate": "2026-11-25", "odometerKm": 14300, "notes": "Marathahalli DC Fast Charger (kWh)"},
        {"id": "FUEL-412", "vehicleId": "VH-1012", "vehiclePlate": "KA 04 ST 4509", "vehicleName": "Mahindra Furio 7", "fuelType": "Diesel", "quantityLiters": 72.0, "pricePerLitre": 91.5, "totalExpenditure": 6588.0, "refuellingDate": "2026-11-21", "odometerKm": 46700, "notes": "Yelahanka HPCL"},
        {"id": "FUEL-413", "vehicleId": "VH-1011", "vehiclePlate": "KA 51 UV 6624", "vehicleName": "Ashok Leyland Bada Dost", "fuelType": "Diesel", "quantityLiters": 42.0, "pricePerLitre": 91.5, "totalExpenditure": 3843.0, "refuellingDate": "2026-11-24", "odometerKm": 32900, "notes": "KR Puram Shell"},
        {"id": "FUEL-414", "vehicleId": "VH-1009", "vehiclePlate": "KA 05 YZ 5074", "vehicleName": "Isuzu D-Max S-Cab", "fuelType": "Diesel", "quantityLiters": 48.0, "pricePerLitre": 91.5, "totalExpenditure": 4392.0, "refuellingDate": "2026-11-23", "odometerKm": 21950, "notes": "Banashankari IOCL"},
        {"id": "FUEL-415", "vehicleId": "VH-1010", "vehiclePlate": "KA 02 WX 9183", "vehicleName": "Tata Intra V30", "fuelType": "Diesel", "quantityLiters": 34.0, "pricePerLitre": 91.5, "totalExpenditure": 3111.0, "refuellingDate": "2026-11-22", "odometerKm": 54600, "notes": "Rajajinagar Fleet Pump"},
    ],
    "periodicReports": [],
    "jobLogs": [],
}


def ensure_milestone3_seed(db: Dict[str, Any]) -> None:
    for key, val in MILESTONE3_SEED.items():
        if key not in db or db[key] is None:
            db[key] = [dict(item) for item in val] if isinstance(val, list) else val
    if not db.get("_m3Seed15Applied"):
        for key in ("maintenance", "assignments", "maintenanceAlerts", "fuelTransactions"):
            existing_ids = {item.get("id") for item in db.get(key, []) if isinstance(item, dict)}
            for seed_item in MILESTONE3_SEED.get(key, []):
                if seed_item.get("id") not in existing_ids:
                    db[key].append(dict(seed_item))
        db["_m3Seed15Applied"] = True
    # Normalize existing maintenance items to include Milestone 3 fields
    vehicles_by_id = {v["id"]: v for v in db.get("vehicles", [])}
    for m in db.get("maintenance", []):
        veh = vehicles_by_id.get(m.get("vehicle"), {})
        m.setdefault("vehiclePlate", veh.get("plate", m.get("vehicle", "")))
        m.setdefault("category", m.get("service", "General Servicing"))
        m.setdefault("description", m.get("service", ""))
        m.setdefault("scheduledDate", m.get("due", "2026-12-01"))
        m.setdefault("serviceCentre", "Bengaluru Fleet Service Hub")
        m.setdefault("estimatedCost", 3500.0)
        m.setdefault("actualCost", 0.0)
        m.setdefault("replacementParts", "")
        m.setdefault("completedDate", None)
        if m.get("status") == "Due soon":
            m["status"] = "Scheduled"
        elif m.get("status") == "Complete":
            m["status"] = "Completed"


def sync_milestone3_orm(db: Dict[str, Any]) -> None:
    try:
        with SessionLocal() as session:
            for m in db.get("maintenance", []):
                row = session.get(MaintenanceORM, m["id"]) or MaintenanceORM(id=m["id"])
                session.add(row)
                row.vehicle_id = m.get("vehicle", "")
                row.vehicle_name = m.get("name", "")
                row.vehicle_plate = m.get("vehiclePlate", "")
                row.category = m.get("category", m.get("service", ""))
                row.description = m.get("description", "")
                row.scheduled_date = m.get("scheduledDate", m.get("due", ""))
                row.completed_date = m.get("completedDate")
                row.service_centre = m.get("serviceCentre", "")
                row.estimated_cost = float(m.get("estimatedCost") or 0)
                row.actual_cost = float(m.get("actualCost") or 0)
                row.replacement_parts = m.get("replacementParts", "")
                row.status = m.get("status", "Scheduled")

            for a in db.get("assignments", []):
                row = session.get(DriverAssignmentORM, a["id"]) or DriverAssignmentORM(id=a["id"])
                session.add(row)
                row.driver_id = a.get("driverId", "")
                row.driver_name = a.get("driverName", "")
                row.vehicle_id = a.get("vehicleId", "")
                row.vehicle_plate = a.get("vehiclePlate", "")
                row.trip_id = a.get("tripId", "")
                row.assignment_date = a.get("assignmentDate", "")
                row.status = a.get("status", "Active")
                row.notes = a.get("notes", "")

            for al in db.get("maintenanceAlerts", []):
                row = session.get(MaintenanceAlertORM, al["id"]) or MaintenanceAlertORM(id=al["id"])
                session.add(row)
                row.maintenance_id = al.get("maintenanceId", "")
                row.vehicle_id = al.get("vehicleId", "")
                row.vehicle_plate = al.get("vehiclePlate", "")
                row.category = al.get("category", "")
                row.scheduled_date = al.get("scheduledDate", "")
                row.alert_category = al.get("alertCategory", "Upcoming")
                row.status = al.get("status", "Upcoming")
                row.created_at = al.get("createdAt", "")
                row.resolved_at = al.get("resolvedAt")

            for f in db.get("fuelTransactions", []):
                row = session.get(FuelTransactionORM, f["id"]) or FuelTransactionORM(id=f["id"])
                session.add(row)
                row.vehicle_id = f.get("vehicleId", "")
                row.vehicle_plate = f.get("vehiclePlate", "")
                row.fuel_type = f.get("fuelType", "Diesel")
                row.quantity_liters = float(f.get("quantityLiters") or 0)
                row.price_per_litre = float(f.get("pricePerLitre") or 0)
                row.total_expenditure = float(f.get("totalExpenditure") or 0)
                row.refuelling_date = f.get("refuellingDate", "")
                row.odometer_km = float(f.get("odometerKm") or 0)
                row.notes = f.get("notes", "")
            session.commit()
    except Exception:
        pass


def _pdf_bytes(title: str, subtitle: str, headers: List[str], rows: List[List[str]]) -> bytes:
    pdf = FPDF(orientation="L", unit="mm", format="A4")
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 16)
    pdf.cell(0, 10, title, ln=1)
    pdf.set_font("Helvetica", "", 10)
    pdf.cell(0, 7, subtitle, ln=1)
    pdf.ln(3)
    col_w = max(28, int(270 / max(1, len(headers))))
    pdf.set_font("Helvetica", "B", 9)
    pdf.set_fill_color(230, 242, 235)
    for h in headers:
        pdf.cell(col_w, 8, str(h)[:24], border=1, fill=True)
    pdf.ln()
    pdf.set_font("Helvetica", "", 8)
    for r in rows[:120]:
        for cell in r:
            pdf.cell(col_w, 7, str(cell)[:26], border=1)
        pdf.ln()
    return bytes(pdf.output())


def _xlsx_bytes(sheet_title: str, headers: List[str], rows: List[List[Any]]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = sheet_title[:31]
    ws.append(headers)
    for r in rows:
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf.getvalue()


def create_milestone3_router(
    db: Dict[str, Any],
    save_db: Callable[[], None],
    get_current_user: Callable[..., Dict[str, Any]],
    forbidden: Callable[[], HTTPException],
) -> APIRouter:
    router = APIRouter(tags=["Milestone 3"])
    ensure_milestone3_seed(db)

    def _refresh_alerts_in_memory() -> None:
        today = datetime.now(timezone.utc).date()
        alerts = db.setdefault("maintenanceAlerts", [])
        by_maint = {a.get("maintenanceId"): a for a in alerts}
        vehicles_by_id = {v["id"]: v for v in db.get("vehicles", [])}
        now_iso = datetime.now(timezone.utc).isoformat()
        for m in db.get("maintenance", []):
            due_str = m.get("scheduledDate") or m.get("due")
            if not due_str:
                continue
            try:
                due_dt = datetime.strptime(due_str[:10], "%Y-%m-%d").date()
            except ValueError:
                continue
            veh = vehicles_by_id.get(m.get("vehicle"), {})
            if m.get("status") in ("Completed", "Cancelled"):
                if m["id"] in by_maint and by_maint[m["id"]].get("status") != "Resolved":
                    by_maint[m["id"]]["status"] = "Resolved"
                    by_maint[m["id"]]["resolvedAt"] = now_iso
                continue
            delta = (due_dt - today).days
            if delta < 0:
                cat = "Overdue"
            elif delta <= 7:
                cat = "Upcoming"
            else:
                continue
            if m["id"] in by_maint:
                if by_maint[m["id"]].get("status") != "Resolved":
                    by_maint[m["id"]]["alertCategory"] = cat
                    by_maint[m["id"]]["status"] = cat
                    by_maint[m["id"]]["scheduledDate"] = due_str[:10]
            else:
                alerts.insert(
                    0,
                    {
                        "id": f"ALT-{m['id'].replace('WO-', '')}",
                        "maintenanceId": m["id"],
                        "vehicleId": m.get("vehicle"),
                        "vehiclePlate": m.get("vehiclePlate") or veh.get("plate", m.get("vehicle")),
                        "vehicleName": m.get("name") or veh.get("name", "Vehicle"),
                        "category": m.get("category") or m.get("service", "General Servicing"),
                        "scheduledDate": due_str[:10],
                        "alertCategory": cat,
                        "status": cat,
                        "createdAt": now_iso,
                        "resolvedAt": None,
                    },
                )

    # =========================================================================
    # TASK 1: Maintenance Scheduling Module
    # =========================================================================
    @router.get("/api/maintenance/summary")
    async def maintenance_summary(user: Dict[str, Any] = Depends(get_current_user)):
        ensure_milestone3_seed(db)
        today = datetime.now(timezone.utc).date()
        vehicles = db.get("vehicles", [])
        records = db.get("maintenance", [])
        under_maint = len([v for v in vehicles if v.get("status") == "In service"])
        upcoming = 0
        overdue = 0
        for m in records:
            if m.get("status") in ("Completed", "Cancelled"):
                continue
            due_str = m.get("scheduledDate") or m.get("due")
            if due_str:
                try:
                    d = datetime.strptime(due_str[:10], "%Y-%m-%d").date()
                    if d < today:
                        overdue += 1
                    elif (d - today).days <= 7:
                        upcoming += 1
                except ValueError:
                    pass
        return {
            "totalVehicles": len(vehicles),
            "underMaintenance": under_maint,
            "upcomingMaintenance": upcoming,
            "overdueMaintenance": overdue,
            "categories": MAINTENANCE_CATEGORIES,
        }

    @router.get("/api/maintenance/history/{vehicle_id}")
    async def vehicle_service_history(vehicle_id: str, user: Dict[str, Any] = Depends(get_current_user)):
        ensure_milestone3_seed(db)
        veh = next((v for v in db.get("vehicles", []) if v["id"] == vehicle_id), None)
        if not veh:
            raise HTTPException(status_code=404, detail="Vehicle not found")
        history = [m for m in db.get("maintenance", []) if m.get("vehicle") == vehicle_id]
        total_expense = round(
            sum(float(m.get("actualCost") or m.get("estimatedCost") or 0) for m in history), 2
        )
        return {
            "vehicle": veh,
            "records": history,
            "totalExpense": total_expense,
        }

    @router.post("/api/maintenance/v2", status_code=201)
    async def create_maintenance_v2(payload: Dict[str, Any], user: Dict[str, Any] = Depends(get_current_user)):
        if user["role"] not in ("admin", "fleet_manager"):
            raise forbidden()
        vehicle_id = str(payload.get("vehicle") or "").strip()
        category = str(payload.get("category") or payload.get("service") or "").strip()
        if not vehicle_id or not category:
            raise HTTPException(status_code=400, detail="Vehicle and maintenance category are required")
        vehicle = next((v for v in db["vehicles"] if v["id"] == vehicle_id), None)
        if not vehicle:
            raise HTTPException(status_code=404, detail="Vehicle not found")

        scheduled_date = str(payload.get("scheduledDate") or payload.get("due") or datetime.now(timezone.utc).strftime("%Y-%m-%d"))[:10]
        status_val = str(payload.get("status") or ("In Progress" if payload.get("enterMaintenance") else "Scheduled"))
        if status_val not in ("Scheduled", "In Progress", "Completed", "Cancelled"):
            status_val = "Scheduled"

        record = {
            "id": f"WO-{str(int(time.time() * 1000))[-4:]}",
            "vehicle": vehicle_id,
            "vehiclePlate": vehicle.get("plate", vehicle_id),
            "name": vehicle.get("name", "Vehicle"),
            "category": category,
            "service": category,
            "description": str(payload.get("description") or category)[:300],
            "due": scheduled_date,
            "scheduledDate": scheduled_date,
            "serviceCentre": str(payload.get("serviceCentre") or "Bengaluru Fleet Service Hub")[:120],
            "estimatedCost": round(float(payload.get("estimatedCost") or 0), 2),
            "actualCost": round(float(payload.get("actualCost") or 0), 2),
            "replacementParts": str(payload.get("replacementParts") or "")[:200],
            "status": status_val,
            "completedDate": scheduled_date if status_val == "Completed" else None,
        }
        db["maintenance"].insert(0, record)

        if status_val == "In Progress" or payload.get("enterMaintenance"):
            vehicle["status"] = "In service"
            vehicle["location"] = record["serviceCentre"]
            vehicle["service"] = scheduled_date

        _refresh_alerts_in_memory()
        save_db()
        return record

    @router.patch("/api/maintenance/v2/{work_order_id}")
    async def update_maintenance_v2(work_order_id: str, payload: Dict[str, Any], user: Dict[str, Any] = Depends(get_current_user)):
        if user["role"] not in ("admin", "fleet_manager"):
            raise forbidden()
        item = next((x for x in db["maintenance"] if x["id"] == work_order_id), None)
        if not item:
            raise HTTPException(status_code=404, detail="Work order not found")

        for k in ("description", "serviceCentre", "replacementParts", "scheduledDate", "category"):
            if payload.get(k) is not None:
                item[k] = payload[k]
                if k == "category":
                    item["service"] = payload[k]
                if k == "scheduledDate":
                    item["due"] = payload[k]

        if payload.get("estimatedCost") is not None:
            item["estimatedCost"] = round(float(payload["estimatedCost"]), 2)
        if payload.get("actualCost") is not None:
            item["actualCost"] = round(float(payload["actualCost"]), 2)

        new_status = payload.get("status")
        if new_status:
            if new_status not in ("Scheduled", "In Progress", "Completed", "Cancelled"):
                raise HTTPException(status_code=400, detail="Invalid maintenance status")
            item["status"] = new_status
            vehicle = next((v for v in db["vehicles"] if v["id"] == item["vehicle"]), None)
            if new_status == "In Progress":
                if vehicle:
                    vehicle["status"] = "In service"
                    vehicle["location"] = item.get("serviceCentre") or "Service centre"
            elif new_status in ("Completed", "Cancelled"):
                if new_status == "Completed":
                    item["completedDate"] = payload.get("completedDate") or datetime.now(timezone.utc).strftime("%Y-%m-%d")
                    if not item.get("actualCost"):
                        item["actualCost"] = item.get("estimatedCost", 0.0)
                if vehicle:
                    still_in_maint = any(
                        m["id"] != item["id"] and m["vehicle"] == vehicle["id"] and m.get("status") == "In Progress"
                        for m in db["maintenance"]
                    )
                    if not still_in_maint and vehicle.get("status") == "In service":
                        vehicle["status"] = "Available"

        _refresh_alerts_in_memory()
        save_db()
        return item

    # =========================================================================
    # TASK 2: Driver Assignment System
    # =========================================================================
    @router.get("/api/assignments")
    async def list_assignments(user: Dict[str, Any] = Depends(get_current_user)):
        ensure_milestone3_seed(db)
        active_trip_vehicles = {
            t["vehicle"]
            for t in db.get("trips", [])
            if t.get("status") in ("In transit", "Delayed", "Scheduled") and t.get("vehicle") not in (None, "—")
        }
        assignable_vehicles = [
            v
            for v in db.get("vehicles", [])
            if v.get("status") not in ("In service", "Under Maintenance") and v["id"] not in active_trip_vehicles
        ]
        available_drivers = [
            d
            for d in db.get("drivers", [])
            if d.get("accountActive", True) and d.get("status") == "Available"
        ]
        return {
            "assignments": db.get("assignments", []),
            "drivers": db.get("drivers", []),
            "availableDrivers": available_drivers,
            "vehicles": db.get("vehicles", []),
            "assignableVehicles": assignable_vehicles,
            "trips": db.get("trips", []),
        }

    @router.post("/api/assignments", status_code=201)
    async def create_assignment(payload: Dict[str, Any], user: Dict[str, Any] = Depends(get_current_user)):
        if user["role"] not in ("admin", "fleet_manager", "dispatcher"):
            raise forbidden()
        ensure_milestone3_seed(db)
        driver_id = str(payload.get("driverId") or "").strip()
        vehicle_id = str(payload.get("vehicleId") or "").strip()
        trip_id = str(payload.get("tripId") or "").strip()
        if not driver_id or not vehicle_id or not trip_id:
            raise HTTPException(status_code=400, detail="Driver, vehicle, and trip are required")

        driver = next((d for d in db["drivers"] if d["id"] == driver_id), None)
        if not driver:
            raise HTTPException(status_code=404, detail="Driver not found")
        if not driver.get("accountActive", True) or driver.get("status") in ("Off Duty", "On leave", "On Trip"):
            raise HTTPException(
                status_code=409,
                detail=f"Conflict: Driver {driver['name']} is currently '{driver.get('status')}' and cannot be assigned.",
            )

        vehicle = next((v for v in db["vehicles"] if v["id"] == vehicle_id), None)
        if not vehicle:
            raise HTTPException(status_code=404, detail="Vehicle not found")
        if vehicle.get("status") in ("In service", "Under Maintenance"):
            raise HTTPException(
                status_code=409,
                detail=f"Conflict: Vehicle {vehicle['plate']} is undergoing maintenance and cannot be assigned.",
            )

        active_trip_states = ("In transit", "Delayed", "Scheduled")
        if any(t["vehicle"] == vehicle_id and t.get("status") in active_trip_states and t["id"] != trip_id for t in db["trips"]):
            raise HTTPException(
                status_code=409,
                detail=f"Conflict: Vehicle {vehicle['plate']} is already allocated to another active trip.",
            )
        if any(t["driver"] == driver["name"] and t.get("status") in active_trip_states and t["id"] != trip_id for t in db["trips"]):
            raise HTTPException(
                status_code=409,
                detail=f"Conflict: Driver {driver['name']} is already assigned to another active trip.",
            )

        trip = next((t for t in db["trips"] if t["id"] == trip_id), None)
        if not trip:
            raise HTTPException(status_code=404, detail="Trip not found")

        now_iso = datetime.now(timezone.utc).isoformat()
        record = {
            "id": f"ASN-{str(int(time.time() * 1000))[-4:]}",
            "driverId": driver["id"],
            "driverName": driver["name"],
            "vehicleId": vehicle["id"],
            "vehiclePlate": vehicle["plate"],
            "tripId": trip["id"],
            "tripRoute": f"{trip['from']} → {trip['to']}",
            "assignmentDate": payload.get("assignmentDate") or now_iso,
            "status": "Active",
            "notes": str(payload.get("notes") or "")[:200],
        }
        db["assignments"].insert(0, record)

        driver["status"] = "On Trip"
        driver["vehicle"] = vehicle["id"]
        vehicle["status"] = "Assigned" if trip.get("status") == "Scheduled" else "On route"
        vehicle["driver"] = driver["name"]
        trip["driver"] = driver["name"]
        trip["vehicle"] = vehicle["id"]

        save_db()
        return record

    @router.patch("/api/assignments/{assignment_id}")
    async def update_assignment(assignment_id: str, payload: Dict[str, Any], user: Dict[str, Any] = Depends(get_current_user)):
        if user["role"] not in ("admin", "fleet_manager", "dispatcher"):
            raise forbidden()
        item = next((a for a in db.get("assignments", []) if a["id"] == assignment_id), None)
        if not item:
            raise HTTPException(status_code=404, detail="Assignment not found")
        new_status = payload.get("status")
        if new_status in ("Active", "Completed", "Cancelled"):
            item["status"] = new_status
            if new_status in ("Completed", "Cancelled"):
                drv = next((d for d in db["drivers"] if d["id"] == item["driverId"]), None)
                veh = next((v for v in db["vehicles"] if v["id"] == item["vehicleId"]), None)
                if drv and drv.get("status") == "On Trip":
                    drv["status"] = "Available"
                if veh and veh.get("status") in ("Assigned", "On route"):
                    veh["status"] = "Available"
        save_db()
        return item

    # =========================================================================
    # TASK 3: Maintenance Alerts & Reports (+ PDF / Excel Export)
    # =========================================================================
    @router.get("/api/maintenance/alerts")
    async def get_maintenance_alerts(user: Dict[str, Any] = Depends(get_current_user)):
        ensure_milestone3_seed(db)
        _refresh_alerts_in_memory()
        alerts = db.get("maintenanceAlerts", [])
        return {
            "alerts": alerts,
            "counts": {
                "upcoming": len([a for a in alerts if a.get("status") == "Upcoming"]),
                "overdue": len([a for a in alerts if a.get("status") == "Overdue"]),
                "resolved": len([a for a in alerts if a.get("status") == "Resolved"]),
            },
        }

    @router.post("/api/maintenance/alerts/sync")
    async def sync_maintenance_alerts(user: Dict[str, Any] = Depends(get_current_user)):
        if user["role"] not in ("admin", "fleet_manager"):
            raise forbidden()
        _refresh_alerts_in_memory()
        save_db()
        return {"ok": True, "alerts": db.get("maintenanceAlerts", [])}

    @router.patch("/api/maintenance/alerts/{alert_id}")
    async def update_maintenance_alert(alert_id: str, payload: Dict[str, Any], user: Dict[str, Any] = Depends(get_current_user)):
        if user["role"] not in ("admin", "fleet_manager"):
            raise forbidden()
        alert = next((a for a in db.get("maintenanceAlerts", []) if a["id"] == alert_id), None)
        if not alert:
            raise HTTPException(status_code=404, detail="Alert not found")
        new_status = payload.get("status") or "Resolved"
        if new_status not in ("Upcoming", "Overdue", "Resolved"):
            raise HTTPException(status_code=400, detail="Invalid alert status")
        alert["status"] = new_status
        if new_status == "Resolved":
            alert["resolvedAt"] = datetime.now(timezone.utc).isoformat()
        save_db()
        return alert

    def _filter_maintenance_reports(
        vehicle: Optional[str] = None,
        category: Optional[str] = None,
        status: Optional[str] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        ensure_milestone3_seed(db)
        today = datetime.now(timezone.utc).date()
        records = []
        for m in db.get("maintenance", []):
            due_str = (m.get("scheduledDate") or m.get("due") or "")[:10]
            is_overdue = False
            if due_str and m.get("status") not in ("Completed", "Cancelled"):
                try:
                    is_overdue = datetime.strptime(due_str, "%Y-%m-%d").date() < today
                except ValueError:
                    pass
            effective_status = "Overdue" if is_overdue else m.get("status", "Scheduled")
            row = {**m, "effectiveStatus": effective_status}
            if vehicle and vehicle != "All" and vehicle not in (m.get("vehicle"), m.get("vehiclePlate")):
                continue
            if category and category != "All" and m.get("category") != category:
                continue
            if status and status != "All":
                if status == "Pending" and effective_status not in ("Scheduled", "In Progress"):
                    continue
                elif status != "Pending" and effective_status != status:
                    continue
            if start_date and due_str and due_str < start_date:
                continue
            if end_date and due_str and due_str > end_date:
                continue
            records.append(row)

        per_vehicle: Dict[str, Dict[str, Any]] = {}
        for r in records:
            vid = r.get("vehicle", "")
            entry = per_vehicle.setdefault(
                vid,
                {
                    "vehicleId": vid,
                    "plate": r.get("vehiclePlate", vid),
                    "name": r.get("name", ""),
                    "count": 0,
                    "estimatedTotal": 0.0,
                    "actualTotal": 0.0,
                    "totalExpense": 0.0,
                },
            )
            est = float(r.get("estimatedCost") or 0)
            act = float(r.get("actualCost") or 0)
            entry["count"] += 1
            entry["estimatedTotal"] = round(entry["estimatedTotal"] + est, 2)
            entry["actualTotal"] = round(entry["actualTotal"] + act, 2)
            entry["totalExpense"] = round(entry["totalExpense"] + (act if act > 0 else est), 2)

        fleet_total = round(sum(v["totalExpense"] for v in per_vehicle.values()), 2)
        return {
            "records": records,
            "perVehicleExpenses": list(per_vehicle.values()),
            "fleetTotalExpense": fleet_total,
            "counts": {
                "scheduled": len([r for r in records if r["effectiveStatus"] == "Scheduled"]),
                "inProgress": len([r for r in records if r["effectiveStatus"] == "In Progress"]),
                "completed": len([r for r in records if r["effectiveStatus"] == "Completed"]),
                "overdue": len([r for r in records if r["effectiveStatus"] == "Overdue"]),
            },
        }

    @router.get("/api/maintenance/reports")
    async def get_maintenance_reports(
        vehicle: Optional[str] = Query(default=None),
        category: Optional[str] = Query(default=None),
        status: Optional[str] = Query(default=None),
        startDate: Optional[str] = Query(default=None),
        endDate: Optional[str] = Query(default=None),
        user: Dict[str, Any] = Depends(get_current_user),
    ):
        return _filter_maintenance_reports(vehicle, category, status, startDate, endDate)

    @router.get("/api/maintenance/reports/export")
    async def export_maintenance_reports(
        format: str = Query(default="xlsx"),
        vehicle: Optional[str] = Query(default=None),
        category: Optional[str] = Query(default=None),
        status: Optional[str] = Query(default=None),
        startDate: Optional[str] = Query(default=None),
        endDate: Optional[str] = Query(default=None),
        user: Dict[str, Any] = Depends(get_current_user),
    ):
        data = _filter_maintenance_reports(vehicle, category, status, startDate, endDate)
        headers = ["ID", "Vehicle", "Plate", "Category", "Scheduled", "Service Centre", "Est. Cost", "Actual Cost", "Status"]
        rows = [
            [
                r["id"],
                r.get("name", ""),
                r.get("vehiclePlate", ""),
                r.get("category", ""),
                r.get("scheduledDate", ""),
                r.get("serviceCentre", ""),
                str(r.get("estimatedCost", 0)),
                str(r.get("actualCost", 0)),
                r.get("effectiveStatus", r.get("status", "")),
            ]
            for r in data["records"]
        ]
        if format.lower() == "pdf":
            raw = _pdf_bytes(
                "FleetFlow Maintenance Report",
                f"Generated {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} | Fleet Total Expense: INR {data['fleetTotalExpense']}",
                headers,
                rows,
            )
            return StreamingResponse(
                io.BytesIO(raw),
                media_type="application/pdf",
                headers={"Content-Disposition": "attachment; filename=fleetflow-maintenance-report.pdf"},
            )
        raw = _xlsx_bytes("Maintenance Report", headers, rows)
        return StreamingResponse(
            io.BytesIO(raw),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": "attachment; filename=fleetflow-maintenance-report.xlsx"},
        )

    # =========================================================================
    # TASK 4 & 5: Operational Analytics Workflows (Pandas) & Fleet Dashboard
    # =========================================================================
    @router.get("/api/analytics/operational")
    async def operational_analytics(
        startDate: Optional[str] = Query(default=None),
        endDate: Optional[str] = Query(default=None),
        vehicle: Optional[str] = Query(default=None),
        driver: Optional[str] = Query(default=None),
        tripStatus: Optional[str] = Query(default=None),
        user: Dict[str, Any] = Depends(get_current_user),
    ):
        ensure_milestone3_seed(db)
        df_v = pd.DataFrame(db.get("vehicles", []))
        df_d = pd.DataFrame(db.get("drivers", []))
        df_t = pd.DataFrame(db.get("trips", []))
        df_s = pd.DataFrame(db.get("shipments", []))
        df_m = pd.DataFrame(db.get("maintenance", []))
        df_f = pd.DataFrame(db.get("fuelTransactions", []))

        if not df_t.empty:
            if vehicle and vehicle != "All":
                df_t = df_t[df_t["vehicle"] == vehicle]
            if driver and driver != "All":
                df_t = df_t[df_t["driver"] == driver]
            if tripStatus and tripStatus != "All":
                df_t = df_t[df_t["status"] == tripStatus]
            if startDate and "scheduledDeparture" in df_t.columns:
                df_t = df_t[df_t["scheduledDeparture"].astype(str).str.slice(0, 10) >= startDate]
            if endDate and "scheduledDeparture" in df_t.columns:
                df_t = df_t[df_t["scheduledDeparture"].astype(str).str.slice(0, 10) <= endDate]

        total_v = int(len(df_v))
        under_maint_v = int((df_v["status"] == "In service").sum()) if not df_v.empty else 0
        active_v = int(df_v["status"].isin(["On route", "Assigned"]).sum()) if not df_v.empty else 0
        avail_v = int((df_v["status"] == "Available").sum()) if not df_v.empty else 0
        operational_v = max(1, total_v - under_maint_v)
        fleet_util_pct = round((active_v / operational_v) * 100.0, 1) if total_v else 0.0

        total_d = int(len(df_d))
        avail_d = int((df_d["status"] == "Available").sum()) if not df_d.empty else 0
        ontrip_d = int(df_d["status"].isin(["On Trip", "At Stop"]).sum()) if not df_d.empty else 0
        offduty_d = int(df_d["status"].isin(["Off Duty", "On leave"]).sum()) if not df_d.empty else 0

        completed_t = int((df_t["status"] == "Delivered").sum()) if not df_t.empty else 0
        ongoing_t = int((df_t["status"] == "In transit").sum()) if not df_t.empty else 0
        delayed_t = int((df_t["status"] == "Delayed").sum()) if not df_t.empty else 0
        cancelled_t = int((df_t["status"] == "Cancelled").sum()) if not df_t.empty else 0

        delivered_s = int((df_s["status"] == "Delivered").sum()) if not df_s.empty else 0
        delayed_s = int((df_s["status"] == "Delayed").sum()) if not df_s.empty else 0
        ontime_pct = round((delivered_s / max(1, delivered_s + delayed_s)) * 100.0, 1) if not df_s.empty else 100.0

        driver_perf = []
        if not df_d.empty:
            for _, row in df_d.iterrows():
                driver_perf.append({
                    "driverId": row.get("id"),
                    "driverName": row.get("name"),
                    "completedTrips": int(row.get("completedTrips") or 0),
                    "successfulDeliveries": int(row.get("successfulDeliveries") or 0),
                    "delayedDeliveries": int(row.get("delayedDeliveries") or 0),
                    "totalDistanceKm": float(row.get("totalDistanceKm") or 0),
                    "onTimeRate": int(row.get("onTimeRate") or 0),
                })

        today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        maint_completed = int((df_m["status"] == "Completed").sum()) if not df_m.empty else 0
        maint_pending = int(df_m["status"].isin(["Scheduled", "In Progress"]).sum()) if not df_m.empty else 0
        maint_overdue = 0
        maint_expense = 0.0
        if not df_m.empty:
            for _, r in df_m.iterrows():
                due_s = str(r.get("scheduledDate") or r.get("due") or "")[:10]
                if r.get("status") not in ("Completed", "Cancelled") and due_s and due_s < today_str:
                    maint_overdue += 1
                act = float(r.get("actualCost") or 0)
                est = float(r.get("estimatedCost") or 0)
                maint_expense += act if act > 0 else est

        distance_per_vehicle = []
        total_distance_km = 0.0
        if not df_v.empty:
            for _, vrow in df_v.iterrows():
                vid = vrow["id"]
                trip_dist = float(df_t[df_t["vehicle"] == vid]["distanceKm"].sum()) if not df_t.empty else 0.0
                odometer = float(vrow.get("mileage") or 0)
                total_distance_km += trip_dist
                distance_per_vehicle.append({
                    "vehicleId": vid,
                    "plate": vrow.get("plate"),
                    "name": vrow.get("name"),
                    "tripDistanceKm": round(trip_dist, 1),
                    "odometerKm": odometer,
                })

        # Operational Insights
        freq_maint = []
        if not df_m.empty:
            counts = df_m.groupby("vehicle").size().reset_index(name="serviceCount")
            for _, r in counts[counts["serviceCount"] >= 2].iterrows():
                v_match = next((v for v in db["vehicles"] if v["id"] == r["vehicle"]), {})
                freq_maint.append({
                    "vehicleId": r["vehicle"],
                    "plate": v_match.get("plate", r["vehicle"]),
                    "name": v_match.get("name", ""),
                    "serviceCount": int(r["serviceCount"]),
                })

        delayed_drivers = [d for d in driver_perf if d["delayedDeliveries"] >= 3]
        poor_routes = []
        if not df_t.empty:
            for _, tr in df_t[df_t["status"] == "Delayed"].iterrows():
                poor_routes.append({
                    "tripId": tr.get("id"),
                    "route": f"{tr.get('from')} → {tr.get('to')}",
                    "driver": tr.get("driver"),
                    "eta": tr.get("eta"),
                })

        total_fuel_cost = round(float(df_f["totalExpenditure"].sum()), 2) if not df_f.empty else 0.0

        return {
            "fleetSummary": {
                "totalVehicles": total_v,
                "activeVehicles": active_v,
                "availableVehicles": avail_v,
                "underMaintenance": under_maint_v,
                "fleetUtilisationPct": fleet_util_pct,
            },
            "driverSummary": {
                "totalDrivers": total_d,
                "availableDrivers": avail_d,
                "onTripDrivers": ontrip_d,
                "offDutyDrivers": offduty_d,
            },
            "tripPerformance": {
                "total": int(len(df_t)),
                "completed": completed_t,
                "ongoing": ongoing_t,
                "delayed": delayed_t,
                "cancelled": cancelled_t,
                "chartData": [
                    {"name": "Completed", "count": completed_t, "fill": "#2d7a55"},
                    {"name": "Ongoing", "count": ongoing_t, "fill": "#2563eb"},
                    {"name": "Delayed", "count": delayed_t, "fill": "#d97706"},
                    {"name": "Cancelled", "count": cancelled_t, "fill": "#dc2626"},
                ],
            },
            "vehicleUtilisationChart": [
                {"name": "In Use", "value": active_v, "pct": round(active_v / max(1, total_v) * 100, 1), "fill": "#2d7a55"},
                {"name": "Available", "value": avail_v, "pct": round(avail_v / max(1, total_v) * 100, 1), "fill": "#3b82f6"},
                {"name": "Maintenance", "value": under_maint_v, "pct": round(under_maint_v / max(1, total_v) * 100, 1), "fill": "#d97706"},
            ],
            "deliveryPerformance": {
                "totalShipments": int(len(df_s)),
                "successful": delivered_s,
                "delayed": delayed_s,
                "onTimePct": ontime_pct,
            },
            "driverPerformance": driver_perf,
            "maintenanceAnalytics": {
                "completed": maint_completed,
                "pending": maint_pending,
                "overdue": maint_overdue,
                "totalExpense": round(maint_expense, 2),
                "totalFuelCost": total_fuel_cost,
                "chartData": [
                    {"name": "Completed", "count": maint_completed, "fill": "#2d7a55"},
                    {"name": "Pending", "count": maint_pending, "fill": "#3b82f6"},
                    {"name": "Overdue", "count": maint_overdue, "fill": "#dc2626"},
                ],
            },
            "distanceAnalytics": {
                "totalTripDistanceKm": round(total_distance_km, 1),
                "perVehicle": distance_per_vehicle,
            },
            "operationalInsights": {
                "frequentMaintenanceVehicles": freq_maint,
                "delayedDrivers": delayed_drivers,
                "poorPerformanceRoutes": poor_routes,
            },
        }

    # =========================================================================
    # TASK 6: Fuel Monitoring Analytics (Pandas)
    # =========================================================================
    def _compute_fuel_analytics(
        vehicle: Optional[str] = None,
        fuel_type: Optional[str] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        ensure_milestone3_seed(db)
        txns = list(db.get("fuelTransactions", []))
        if vehicle and vehicle != "All":
            txns = [t for t in txns if t.get("vehicleId") == vehicle]
        if fuel_type and fuel_type != "All":
            txns = [t for t in txns if t.get("fuelType") == fuel_type]
        if start_date:
            txns = [t for t in txns if (t.get("refuellingDate") or "") >= start_date]
        if end_date:
            txns = [t for t in txns if (t.get("refuellingDate") or "") <= end_date]

        df = pd.DataFrame(txns)
        total_liters = round(float(df["quantityLiters"].sum()), 2) if not df.empty else 0.0
        total_exp = round(float(df["totalExpenditure"].sum()), 2) if not df.empty else 0.0
        avg_price = round(float(df["pricePerLitre"].mean()), 2) if not df.empty else 0.0

        vehicles_by_id = {v["id"]: v for v in db.get("vehicles", [])}
        trips = db.get("trips", [])
        per_vehicle = []
        if not df.empty:
            grouped = df.groupby("vehicleId").agg(
                liters=("quantityLiters", "sum"),
                expenditure=("totalExpenditure", "sum"),
                avgPrice=("pricePerLitre", "mean"),
                fills=("id", "count"),
            ).reset_index()
            avg_exp = float(grouped["expenditure"].mean()) if len(grouped) else 0.0
            for _, row in grouped.iterrows():
                vid = row["vehicleId"]
                veh = vehicles_by_id.get(vid, {})
                dist = sum(float(t.get("distanceKm") or 0) for t in trips if t.get("vehicle") == vid)
                # Use trip distance or estimated operational cycle distance when odometer delta is not recorded
                effective_dist = dist if dist > 0 else round(float(row["liters"]) * 8.4, 1)
                efficiency = round(effective_dist / max(0.1, float(row["liters"])), 2)
                per_vehicle.append({
                    "vehicleId": vid,
                    "plate": veh.get("plate", vid),
                    "name": veh.get("name", "Vehicle"),
                    "fuelType": veh.get("fuelType", "Diesel"),
                    "totalLiters": round(float(row["liters"]), 2),
                    "totalExpenditure": round(float(row["expenditure"]), 2),
                    "avgPrice": round(float(row["avgPrice"]), 2),
                    "fills": int(row["fills"]),
                    "distanceKm": round(effective_dist, 1),
                    "efficiencyKmPerL": efficiency,
                    "highConsumption": float(row["expenditure"]) > avg_exp * 1.15,
                })

        total_dist_fleet = sum(v["distanceKm"] for v in per_vehicle)
        fleet_eff = round(total_dist_fleet / max(0.1, total_liters), 2) if total_liters else 0.0
        return {
            "transactions": txns,
            "vehicles": db.get("vehicles", []),
            "summary": {
                "totalLiters": total_liters,
                "totalExpenditure": total_exp,
                "avgPricePerLitre": avg_price,
                "fleetEfficiencyKmPerL": fleet_eff,
                "transactionCount": len(txns),
            },
            "vehicleAnalytics": per_vehicle,
        }

    @router.get("/api/fuel")
    async def get_fuel_monitoring(
        vehicle: Optional[str] = Query(default=None),
        fuelType: Optional[str] = Query(default=None),
        startDate: Optional[str] = Query(default=None),
        endDate: Optional[str] = Query(default=None),
        user: Dict[str, Any] = Depends(get_current_user),
    ):
        return _compute_fuel_analytics(vehicle, fuelType, startDate, endDate)

    @router.post("/api/fuel", status_code=201)
    async def create_fuel_transaction(payload: Dict[str, Any], user: Dict[str, Any] = Depends(get_current_user)):
        if user["role"] not in ("admin", "fleet_manager", "dispatcher"):
            raise forbidden()
        ensure_milestone3_seed(db)
        vehicle_id = str(payload.get("vehicleId") or "").strip()
        if not vehicle_id:
            raise HTTPException(status_code=400, detail="Vehicle is required")
        vehicle = next((v for v in db["vehicles"] if v["id"] == vehicle_id), None)
        if not vehicle:
            raise HTTPException(status_code=404, detail="Vehicle not found")

        qty = float(payload.get("quantityLiters") or 0)
        price = float(payload.get("pricePerLitre") or 0)
        if qty <= 0 or price <= 0:
            raise HTTPException(status_code=400, detail="Fuel quantity and price per litre must be positive")

        total_exp = round(qty * price, 2)
        record = {
            "id": f"FUEL-{str(int(time.time() * 1000))[-4:]}",
            "vehicleId": vehicle["id"],
            "vehiclePlate": vehicle.get("plate", vehicle["id"]),
            "vehicleName": vehicle.get("name", "Vehicle"),
            "fuelType": str(payload.get("fuelType") or vehicle.get("fuelType") or "Diesel"),
            "quantityLiters": round(qty, 2),
            "pricePerLitre": round(price, 2),
            "totalExpenditure": total_exp,
            "refuellingDate": str(payload.get("refuellingDate") or datetime.now(timezone.utc).strftime("%Y-%m-%d"))[:10],
            "odometerKm": float(payload.get("odometerKm") or vehicle.get("mileage") or 0),
            "notes": str(payload.get("notes") or "")[:200],
        }
        db["fuelTransactions"].insert(0, record)
        if record["odometerKm"] > float(vehicle.get("mileage") or 0):
            vehicle["mileage"] = record["odometerKm"]
        save_db()
        return record

    @router.get("/api/fuel/export")
    async def export_fuel_report(
        format: str = Query(default="xlsx"),
        vehicle: Optional[str] = Query(default=None),
        fuelType: Optional[str] = Query(default=None),
        startDate: Optional[str] = Query(default=None),
        endDate: Optional[str] = Query(default=None),
        user: Dict[str, Any] = Depends(get_current_user),
    ):
        data = _compute_fuel_analytics(vehicle, fuelType, startDate, endDate)
        headers = ["ID", "Vehicle", "Plate", "Fuel Type", "Quantity (L)", "Price/L", "Total Expenditure", "Date"]
        rows = [
            [
                t["id"],
                t.get("vehicleName", ""),
                t.get("vehiclePlate", ""),
                t.get("fuelType", ""),
                str(t.get("quantityLiters", 0)),
                str(t.get("pricePerLitre", 0)),
                str(t.get("totalExpenditure", 0)),
                t.get("refuellingDate", ""),
            ]
            for t in data["transactions"]
        ]
        if format.lower() == "pdf":
            raw = _pdf_bytes(
                "FleetFlow Fuel Monitoring Report",
                f"Total Liters: {data['summary']['totalLiters']} L | Total Expenditure: INR {data['summary']['totalExpenditure']}",
                headers,
                rows,
            )
            return StreamingResponse(
                io.BytesIO(raw),
                media_type="application/pdf",
                headers={"Content-Disposition": "attachment; filename=fleetflow-fuel-report.pdf"},
            )
        raw = _xlsx_bytes("Fuel Report", headers, rows)
        return StreamingResponse(
            io.BytesIO(raw),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": "attachment; filename=fleetflow-fuel-report.xlsx"},
        )

    # =========================================================================
    # TASK 7: Celery & Redis Background Jobs
    # =========================================================================
    def _connect_redis(timeout: float = 2.5):
        import redis
        raw_url = os.environ.get("REDIS_URL", "redis://localhost:6379/0").strip().replace('"', '').replace("'", "")
        if raw_url.startswith("rediss://"):
            base_url = raw_url.split("?", 1)[0].strip()
            return redis.from_url(base_url, socket_connect_timeout=timeout, ssl_cert_reqs=None)
        return redis.from_url(raw_url, socket_connect_timeout=timeout)

    @router.get("/api/jobs/status")
    async def get_jobs_status(user: Dict[str, Any] = Depends(get_current_user)):
        ensure_milestone3_seed(db)
        redis_connected = False
        try:
            r = _connect_redis(2.5)
            redis_connected = bool(r.ping())
        except Exception:
            redis_connected = False

        return {
            "redisConnected": redis_connected,
            "brokerUrl": os.environ.get("REDIS_URL", "redis://localhost:6379/0"),
            "beatSchedule": [
                {"name": "daily-maintenance-schedule-check", "cron": "0 7 * * *", "task": "check_maintenance"},
                {"name": "hourly-maintenance-notifications", "cron": "0 * * * *", "task": "generate_alerts"},
                {"name": "daily-periodic-reports", "cron": "0 22 * * *", "task": "generate_reports"},
                {"name": "periodic-operational-analytics-update", "cron": "*/30 * * * *", "task": "update_analytics"},
            ],
            "recentLogs": db.get("jobLogs", [])[:15],
            "periodicReports": db.get("periodicReports", [])[:10],
        }

    @router.post("/api/jobs/trigger/{job_name}")
    async def trigger_background_job(job_name: str, user: Dict[str, Any] = Depends(get_current_user)):
        if user["role"] not in ("admin", "fleet_manager"):
            raise forbidden()
        ensure_milestone3_seed(db)
        task_map = {
            "check_maintenance": (check_maintenance_schedules_task, run_maintenance_sync_logic),
            "generate_alerts": (generate_maintenance_notifications_task, run_maintenance_sync_logic),
            "generate_reports": (generate_periodic_reports_task, run_periodic_report_logic),
            "update_analytics": (update_operational_analytics_task, run_analytics_update_logic),
        }
        if job_name not in task_map:
            raise HTTPException(status_code=404, detail="Unknown background job")

        celery_task, local_fn = task_map[job_name]
        dispatched_via = "local_fallback"
        result: Any = None
        try:
            r = _connect_redis(2.5)
            if r.ping():
                async_res = celery_task.delay()
                dispatched_via = f"celery:{async_res.id}"
                result = local_fn()
        except Exception:
            result = local_fn()

        if result is None:
            result = local_fn()

        log_entry = {
            "id": f"JOB-{str(int(time.time() * 1000))[-4:]}",
            "jobName": job_name,
            "mode": dispatched_via,
            "status": "Success",
            "ranAt": datetime.now(timezone.utc).isoformat(),
            "summary": str(result)[:180],
        }
        db.setdefault("jobLogs", []).insert(0, log_entry)
        del db["jobLogs"][30:]
        save_db()
        return {"ok": True, "log": log_entry, "result": result}

    @router.get("/api/reports/export")
    async def export_general_fleet_report(
        format: str = Query(default="pdf"),
        user: Dict[str, Any] = Depends(get_current_user),
    ):
        ensure_milestone3_seed(db)
        vehicles = db.get("vehicles", [])
        trips = db.get("trips", [])
        drivers = db.get("drivers", [])
        on_route = sum(1 for v in vehicles if v.get("status") == "On route")
        delivered = sum(1 for t in trips if t.get("status") == "Delivered")
        util_pct = round((on_route / len(vehicles)) * 100, 1) if vehicles else 0.0
        comp_pct = round((delivered / len(trips)) * 100, 1) if trips else 0.0

        headers = ["Vehicle ID", "Vehicle Name", "Plate", "Type", "Driver", "Status", "Fuel %", "Mileage (km)"]
        rows = [
            [
                v.get("id", ""),
                v.get("name", ""),
                v.get("plate", ""),
                v.get("type", ""),
                v.get("driver", "Unassigned"),
                v.get("status", ""),
                f"{v.get('fuel', 0)}%",
                str(v.get("mileage", 0)),
            ]
            for v in vehicles
        ]
        summary_line = (
            f"Vehicles: {len(vehicles)} (Utilization {util_pct}%) | "
            f"Drivers: {len(drivers)} | Trips Delivered: {delivered}/{len(trips)} ({comp_pct}%)"
        )
        if format.lower() == "pdf":
            raw = _pdf_bytes("FleetFlow Fleet & Delivery Performance Report", summary_line, headers, rows)
            return StreamingResponse(
                io.BytesIO(raw),
                media_type="application/pdf",
                headers={"Content-Disposition": "attachment; filename=fleetflow-operational-report.pdf"},
            )
        raw = _xlsx_bytes("Fleet Report", headers, rows)
        return StreamingResponse(
            io.BytesIO(raw),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": "attachment; filename=fleetflow-operational-report.xlsx"},
        )

    return router
