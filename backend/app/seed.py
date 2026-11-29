import os
import secrets
from sqlalchemy import select
from . import models as m
from .db import SessionLocal
from .security import hash_password

# email, name, role, and the environment variable that can hold this account's password
USERS = [("admin@fleetflow.com", "Admin User", "administrator", "SEED_ADMIN_PASSWORD"), ("manager@fleetflow.com", "Vikram Rao", "fleet_manager", "SEED_MANAGER_PASSWORD"),
         ("dispatcher@fleetflow.com", "Suresh Reddy", "dispatcher", "SEED_DISPATCHER_PASSWORD"), ("driver@fleetflow.com", "Priya Singh", "driver", "SEED_DRIVER_PASSWORD")]
DRIVERS = ["Ravi Kumar", "Anita Rao", "Imran Shaikh", "Suresh Reddy", "Meera Nair", "Karthik Varma", "Lakshmi Devi"]
VEHICLES = [("TS09 EA 4821", "Truck", 12000, "Diesel", 1, "Active"), ("TS08 UB 1190", "Van", 1500, "Diesel", 2, "Active"),
            ("TS10 CD 7734", "Truck", 9000, "Diesel", None, "Maintenance"), ("TS09 FK 2250", "Van", 1200, "Electric", 3, "Active"),
            ("TS07 GH 6612", "Pickup", 1000, "Petrol", None, "Idle"), ("TS11 JL 3308", "Truck", 15000, "Diesel", 4, "Active"),
            ("TS09 MN 9047", "Van", 1800, "CNG", None, "Idle"), ("TS12 PQ 5521", "Trailer", 20000, "Diesel", None, "Maintenance"),
            ("TS08 RS 8176", "Pickup", 900, "Petrol", 5, "Idle"), ("TS10 TU 4403", "Van", 1400, "Electric", None, "Idle")]

def password_for(var):
    """The password from the environment (this account's variable, or SEED_PASSWORD for all), or a random one shown once."""
    value = os.getenv(var) or os.getenv("SEED_PASSWORD")
    if value:
        if len(value) < 8:
            raise SystemExit(f"{var} (or SEED_PASSWORD) must be at least 8 characters.")
        return value, False
    return secrets.token_urlsafe(12), True


with SessionLocal() as db:
    if db.scalar(select(m.User.id)):
        print("Already seeded.")
    else:
        generated = []
        for email, name, role, var in USERS:
            password, was_generated = password_for(var)
            if was_generated:
                generated.append((email, password))
            db.add(m.User(email=email, full_name=name, role=role, hashed_password=hash_password(password)))
        for i, name in enumerate(DRIVERS, 1):
            db.add(m.Driver(full_name=name, license_number=f"TS-DL-{1000 + i}"))
        db.flush()
        for reg, t, cap, fuel, drv, st in VEHICLES:
            db.add(m.Vehicle(registration_number=reg, vehicle_type=t, capacity_kg=cap, fuel_type=fuel, driver_id=drv, status=st))
        db.commit()
        print("Seeded.")
        if generated:
            print("\nRandom passwords were created. They are shown only now, so save them (and change them in Settings):")
            for email, password in generated:
                print(f"  {email}  {password}")
