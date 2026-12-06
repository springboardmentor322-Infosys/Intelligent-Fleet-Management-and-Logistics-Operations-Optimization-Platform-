"""Milestone 3 maintenance, driver assignments, alerts, fuel, and analytics tables

Revision ID: 001_milestone3
Revises:
Create Date: 2026-11-28 10:15:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "001_milestone3"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = set(inspector.get_table_names())

    if "vehicles" not in existing:
        op.create_table(
            "vehicles",
            sa.Column("id", sa.String(32), primary_key=True),
            sa.Column("name", sa.String(120)),
            sa.Column("plate", sa.String(32)),
            sa.Column("type", sa.String(40)),
            sa.Column("capacity", sa.String(40)),
            sa.Column("fuel_type", sa.String(32)),
            sa.Column("driver", sa.String(80)),
            sa.Column("status", sa.String(32)),
            sa.Column("fuel", sa.Float),
            sa.Column("mileage", sa.Float),
            sa.Column("location", sa.String(120)),
            sa.Column("lat", sa.Float),
            sa.Column("lng", sa.Float),
            sa.Column("speed", sa.Float),
            sa.Column("service_due", sa.String(32), nullable=True),
        )
    if "drivers" not in existing:
        op.create_table(
            "drivers",
            sa.Column("id", sa.String(32), primary_key=True),
            sa.Column("name", sa.String(80)),
            sa.Column("phone", sa.String(40)),
            sa.Column("email", sa.String(120)),
            sa.Column("license", sa.String(64)),
            sa.Column("license_type", sa.String(64)),
            sa.Column("vehicle_id", sa.String(32), nullable=True),
            sa.Column("status", sa.String(32)),
            sa.Column("account_active", sa.Boolean),
            sa.Column("completed_trips", sa.Integer),
            sa.Column("successful_deliveries", sa.Integer),
            sa.Column("delayed_deliveries", sa.Integer),
            sa.Column("total_distance_km", sa.Float),
        )
    if "maintenance_records" not in existing:
        op.create_table(
            "maintenance_records",
            sa.Column("id", sa.String(32), primary_key=True),
            sa.Column("vehicle_id", sa.String(32)),
            sa.Column("vehicle_name", sa.String(120)),
            sa.Column("vehicle_plate", sa.String(32)),
            sa.Column("category", sa.String(64)),
            sa.Column("description", sa.Text),
            sa.Column("scheduled_date", sa.String(32)),
            sa.Column("completed_date", sa.String(32), nullable=True),
            sa.Column("service_centre", sa.String(120)),
            sa.Column("estimated_cost", sa.Float),
            sa.Column("actual_cost", sa.Float),
            sa.Column("replacement_parts", sa.Text),
            sa.Column("status", sa.String(32)),
        )
    if "driver_assignments" not in existing:
        op.create_table(
            "driver_assignments",
            sa.Column("id", sa.String(32), primary_key=True),
            sa.Column("driver_id", sa.String(32)),
            sa.Column("driver_name", sa.String(80)),
            sa.Column("vehicle_id", sa.String(32)),
            sa.Column("vehicle_plate", sa.String(32)),
            sa.Column("trip_id", sa.String(32)),
            sa.Column("assignment_date", sa.String(64)),
            sa.Column("status", sa.String(32)),
            sa.Column("notes", sa.Text),
        )
    if "maintenance_alerts" not in existing:
        op.create_table(
            "maintenance_alerts",
            sa.Column("id", sa.String(32), primary_key=True),
            sa.Column("maintenance_id", sa.String(32)),
            sa.Column("vehicle_id", sa.String(32)),
            sa.Column("vehicle_plate", sa.String(32)),
            sa.Column("category", sa.String(64)),
            sa.Column("scheduled_date", sa.String(32)),
            sa.Column("alert_category", sa.String(32)),
            sa.Column("status", sa.String(32)),
            sa.Column("created_at", sa.String(64)),
            sa.Column("resolved_at", sa.String(64), nullable=True),
        )
    if "fuel_transactions" not in existing:
        op.create_table(
            "fuel_transactions",
            sa.Column("id", sa.String(32), primary_key=True),
            sa.Column("vehicle_id", sa.String(32)),
            sa.Column("vehicle_plate", sa.String(32)),
            sa.Column("fuel_type", sa.String(32)),
            sa.Column("quantity_liters", sa.Float),
            sa.Column("price_per_litre", sa.Float),
            sa.Column("total_expenditure", sa.Float),
            sa.Column("refuelling_date", sa.String(32)),
            sa.Column("odometer_km", sa.Float),
            sa.Column("notes", sa.Text),
        )
    if "analytics_snapshots" not in existing:
        op.create_table(
            "analytics_snapshots",
            sa.Column("id", sa.String(32), primary_key=True),
            sa.Column("generated_at", sa.String(64)),
            sa.Column("fleet_utilisation_pct", sa.Float),
            sa.Column("on_time_delivery_pct", sa.Float),
            sa.Column("total_maintenance_cost", sa.Float),
            sa.Column("total_fuel_cost", sa.Float),
            sa.Column("payload_json", sa.Text),
        )


def downgrade() -> None:
    for tbl in (
        "analytics_snapshots",
        "fuel_transactions",
        "maintenance_alerts",
        "driver_assignments",
        "maintenance_records",
        "drivers",
        "vehicles",
    ):
        op.drop_table(tbl)
