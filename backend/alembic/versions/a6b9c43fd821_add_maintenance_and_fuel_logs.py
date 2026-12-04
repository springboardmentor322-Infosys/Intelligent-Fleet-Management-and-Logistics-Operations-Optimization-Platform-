"""Add maintenance records and fuel logs.

Revision ID: a6b9c43fd821
Revises: 58e4a1c73b90
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a6b9c43fd821"
down_revision: Union[str, Sequence[str], None] = "58e4a1c73b90"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "maintenance_records",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("vehicle_id", sa.Integer(), nullable=False),
        sa.Column("maintenance_type", sa.String(length=80), nullable=False),
        sa.Column("description", sa.String(length=1000), nullable=False),
        sa.Column("service_date", sa.Date(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("cost", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("created_by_user_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')",
            name="ck_maintenance_records_status",
        ),
        sa.CheckConstraint(
            "cost IS NULL OR cost >= 0",
            name="ck_maintenance_records_cost_nonnegative",
        ),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_maintenance_records_id", "maintenance_records", ["id"])
    op.create_index(
        "ix_maintenance_records_vehicle_id",
        "maintenance_records",
        ["vehicle_id"],
    )
    op.create_index(
        "ix_maintenance_records_due_date",
        "maintenance_records",
        ["due_date"],
    )
    op.create_index(
        "ix_maintenance_records_status",
        "maintenance_records",
        ["status"],
    )

    op.create_table(
        "fuel_logs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("vehicle_id", sa.Integer(), nullable=False),
        sa.Column("refueled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("quantity", sa.Numeric(precision=12, scale=3), nullable=False),
        sa.Column("quantity_unit", sa.String(length=12), nullable=False),
        sa.Column("unit_price", sa.Numeric(precision=12, scale=4), nullable=False),
        sa.Column("total_cost", sa.Numeric(precision=20, scale=2), nullable=False),
        sa.Column("odometer_km", sa.Numeric(precision=12, scale=1), nullable=True),
        sa.Column("notes", sa.String(length=500), nullable=True),
        sa.Column("created_by_user_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "quantity > 0",
            name="ck_fuel_logs_quantity_positive",
        ),
        sa.CheckConstraint(
            "quantity_unit = 'LITERS'",
            name="ck_fuel_logs_quantity_unit",
        ),
        sa.CheckConstraint(
            "unit_price >= 0",
            name="ck_fuel_logs_unit_price_nonnegative",
        ),
        sa.CheckConstraint(
            "total_cost >= 0",
            name="ck_fuel_logs_total_cost_nonnegative",
        ),
        sa.CheckConstraint(
            "odometer_km IS NULL OR odometer_km >= 0",
            name="ck_fuel_logs_odometer_nonnegative",
        ),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_fuel_logs_id", "fuel_logs", ["id"])
    op.create_index("ix_fuel_logs_vehicle_id", "fuel_logs", ["vehicle_id"])
    op.create_index("ix_fuel_logs_refueled_at", "fuel_logs", ["refueled_at"])


def downgrade() -> None:
    op.drop_index("ix_fuel_logs_refueled_at", table_name="fuel_logs")
    op.drop_index("ix_fuel_logs_vehicle_id", table_name="fuel_logs")
    op.drop_index("ix_fuel_logs_id", table_name="fuel_logs")
    op.drop_table("fuel_logs")
    op.drop_index(
        "ix_maintenance_records_status",
        table_name="maintenance_records",
    )
    op.drop_index(
        "ix_maintenance_records_due_date",
        table_name="maintenance_records",
    )
    op.drop_index(
        "ix_maintenance_records_vehicle_id",
        table_name="maintenance_records",
    )
    op.drop_index("ix_maintenance_records_id", table_name="maintenance_records")
    op.drop_table("maintenance_records")
