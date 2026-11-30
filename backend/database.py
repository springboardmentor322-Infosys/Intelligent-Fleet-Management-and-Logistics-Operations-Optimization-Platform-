import os

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://fleetflow:fleetflow@localhost:5432/fleetflow",
)

# Hosts such as Render hand out "postgres://..." or "postgresql://..." URLs. This project uses the
# psycopg 3 driver, so rewrite the scheme to "postgresql+psycopg://" when it has no driver part.
for _prefix in ("postgres://", "postgresql://"):
    if DATABASE_URL.startswith(_prefix):
        DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL[len(_prefix):]
        break

# Connection pool for PostgreSQL
engine = create_engine(
    DATABASE_URL, pool_size=5, max_overflow=10, pool_pre_ping=True
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
