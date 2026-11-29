import asyncio, os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .routes import admin, auth, dashboard, drivers, vehicles
from .routes_drivers import me_driver, profiles
from .routes_analytics import analytics, reports
from .routes_assign import router as assignments
from .routes_fuel import router as fuel
from .routes_gps import gps
from .routes_maintenance import router as maintenance
from .routes_settings import router as settings
from .routes_m2 import meta, shipments, trips
from .tracking import simulator

@asynccontextmanager
async def lifespan(_):
    task = asyncio.create_task(simulator())  # simulated GPS + trip lifecycle
    yield
    task.cancel()


app = FastAPI(title="FleetFlow API", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000").split(","),
                   allow_methods=["*"], allow_headers=["*"])
for router in (auth, vehicles, drivers, profiles, me_driver, dashboard, admin, shipments, trips, meta, gps, maintenance, assignments, fuel, analytics, reports, settings):
    app.include_router(router)


@app.get("/health")
def health():
    return {"status": "ok"}
