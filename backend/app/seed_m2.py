from sqlalchemy import select, text
from . import models as m
from .db import SessionLocal

SAMPLES = [("Hyderabad", "Bangalore", "Electronics", 4200), ("Vijayawada", "Chennai", "FMCG goods", 1200),
           ("Pune", "Hyderabad", "Auto parts", 8000), ("Hyderabad", "Visakhapatnam", "Textiles", 2500), ("Mumbai", "Pune", "Pharma", 900)]

with SessionLocal() as db:
    if db.scalar(select(m.Shipment.id)):
        print("Shipments already exist.")
    else:
        for o, d, cargo, kg in SAMPLES:
            sh = m.Shipment(origin=o, destination=d, cargo=cargo, weight_kg=kg)
            db.add(sh); db.flush()
            sh.tracking_code = f"SH-{sh.id:04d}"
            db.add(m.ShipmentEvent(shipment_id=sh.id, status="Created", note=f"Shipment created: {o} to {d}"))
        print("Seeded sample shipments.")

    # Give the demo driver login a driver record, and a small vehicle, so the "My trips" page can be tried.
    user = db.scalar(select(m.User).where(m.User.role == "driver").order_by(m.User.id).limit(1))
    if user and not db.scalar(select(m.Driver.id).where(m.Driver.user_id == user.id)):
        # Older seed data used fixed driver ids, which leaves the id counter behind. Catch it up first.
        db.execute(text("SELECT setval(pg_get_serial_sequence('drivers', 'id'), COALESCE((SELECT MAX(id) FROM drivers), 1))"))
        drv = db.scalar(select(m.Driver).where(m.Driver.license_number == "TS-DL-2001")) or m.Driver(full_name=user.full_name, license_number="TS-DL-2001")
        drv.user_id = user.id
        db.add(drv); db.flush()
        v = db.scalar(select(m.Vehicle).where(m.Vehicle.registration_number == "TS07 GH 6612"))
        if v and v.driver_id is None:
            v.driver_id = drv.id
        print(f"Linked {user.email} to driver {drv.full_name}.")
    db.commit()
