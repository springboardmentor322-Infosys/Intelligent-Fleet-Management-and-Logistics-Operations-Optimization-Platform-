
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.auth import router as auth_router
from app.config import get_cors_origins
from app.dashboard import router as dashboard_router
from app.drivers import router as drivers_router
from app.fuel import router as fuel_router
from app.gps_simulator import router as gps_simulator_router
from app.maintenance import router as maintenance_router
from app.shipments import router as shipments_router
from app.trips import router as trips_router
from app.vehicles import router as vehicles_router

app = FastAPI(
    title="FleetFlow API",
    version="1.0.0",
    description="Fleet and Logistics Management System API",
)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(
    request: Request,
    exc: RequestValidationError,
):
    sanitized_errors = [
        {
            "loc": error["loc"],
            "msg": error["msg"],
            "type": error["type"],
        }
        for error in exc.errors()
    ]
    return JSONResponse(
        status_code=422,
        content={"detail": sanitized_errors},
    )


app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register the existing API routers.
app.include_router(auth_router)
app.include_router(dashboard_router)
app.include_router(drivers_router)
app.include_router(vehicles_router)
app.include_router(shipments_router)
app.include_router(trips_router)
app.include_router(maintenance_router)
app.include_router(fuel_router)
app.include_router(gps_simulator_router)


@app.get("/")
def root():
    return {
        "message": "FleetFlow API is running",
        "docs": "/docs",
    }


@app.get("/health")
def health():
    return {"status": "ok"}
