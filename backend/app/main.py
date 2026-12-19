import asyncio
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from .config import settings
from .database import Base, engine, get_db, SessionLocal
from .seed import seed_database
from .websocket_manager import manager
from .services.simulator import get_simulated_telemetry

from .routers.auth import router as auth_router
from .routers.vehicles import router as vehicles_router
from .routers.drivers import router as drivers_router
from .routers.shipments import router as shipments_router
from .routers.routes import router as routes_router
from .routers.maintenance import router as maintenance_router
from .routers.analytics import router as analytics_router
from .routers.notifications import router as notifications_router
from .routers.reports import router as reports_router

# Background telematics simulation task
async def telemetry_broadcaster():
    step = 0
    while True:
        try:
            await asyncio.sleep(3)
            step = (step + 2) % 100
            
            # Simulate real-time updates for active vehicles
            v1_data = get_simulated_telemetry("AP39FF1024", progress_percent=step, corridor_key=("Vijayawada", "Hyderabad"))
            v2_data = get_simulated_telemetry("KA05MN9088", progress_percent=(step + 40) % 100, corridor_key=("Hyderabad", "Bengaluru"))
            
            payload = {
                "type": "TELEMATICS_UPDATE",
                "timestamp": asyncio.get_event_loop().time(),
                "fleet": [v1_data, v2_data]
            }
            await manager.broadcast_json(payload)
        except asyncio.CancelledError:
            break
        except Exception as e:
            await asyncio.sleep(5)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: create tables and seed
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()

    # Launch background telematics task
    sim_task = asyncio.create_task(telemetry_broadcaster())
    yield
    # Shutdown
    sim_task.cancel()

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Enterprise-grade Centralized Fleet Management & Logistics Tracking Platform with Real-Time Telematics, Route Optimization, and Multi-Role RBAC.",
    lifespan=lifespan
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include Routers
app.include_router(auth_router, prefix="/api")
app.include_router(vehicles_router, prefix="/api")
app.include_router(drivers_router, prefix="/api")
app.include_router(shipments_router, prefix="/api")
app.include_router(routes_router, prefix="/api")
app.include_router(maintenance_router, prefix="/api")
app.include_router(analytics_router, prefix="/api")
app.include_router(notifications_router, prefix="/api")
app.include_router(reports_router, prefix="/api")

@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "system": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "database": "connected"
    }

@app.get("/")
def root():
    return {
        "platform": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "docs_url": "/docs",
        "redoc_url": "/redoc",
        "status": "online"
    }

@app.websocket("/ws/telematics")
async def websocket_telematics_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            # Keep receiving or pinging
            data = await websocket.receive_text()
            # client can send ping or custom request
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)
