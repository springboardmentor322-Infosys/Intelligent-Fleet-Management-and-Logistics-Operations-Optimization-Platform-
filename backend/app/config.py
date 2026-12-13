import os
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    PROJECT_NAME: str = "FleetFlow Management Platform"
    VERSION: str = "2.0.0"
    API_V1_STR: str = "/api"
    
    # Database: fallback to SQLite if PostgreSQL not specified or unavailable
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./fleetflow.db")
    
    # JWT Security
    JWT_SECRET: str = os.getenv("JWT_SECRET", "fleetflow-super-secret-enterprise-key-2026")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 hours
    
    # CORS
    CORS_ORIGINS: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "*"
    ]

settings = Settings()
