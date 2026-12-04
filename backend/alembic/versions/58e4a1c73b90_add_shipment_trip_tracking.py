"""Add shipment, trip, history, and vehicle location tables.

Revision ID: 58e4a1c73b90
Revises: c91f4b2e7a60
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "58e4a1c73b90"
down_revision: Union[str, Sequence[str], None] = "c91f4b2e7a60"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "shipments",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("tracking_number", sa.String(length=50), nullable=False),
        sa.Column("pickup_location", sa.String(length=255), nullable=False),
        sa.Column("delivery_location", sa.String(length=255), nullable=False),
        sa.Column("pickup_latitude", sa.Float(), nullable=True),
        sa.Column("pickup_longitude", sa.Float(), nullable=True),
        sa.Column("delivery_latitude", sa.Float(), nullable=True),
        sa.Column("delivery_longitude", sa.Float(), nullable=True),
        sa.Column("assigned_vehicle_id", sa.Integer(), nullable=True),
        sa.Column("assigned_driver_id", sa.Integer(), nullable=True),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("estimated_arrival", sa.DateTime(timezone=True), nullable=True),
        sa.Column("delivery_notes", sa.String(length=1000), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["assigned_driver_id"], ["drivers.id"]),
        sa.ForeignKeyConstraint(["assigned_vehicle_id"], ["vehicles.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_shipments_id", "shipments", ["id"], unique=False)
    op.create_index(
        "ix_shipments_tracking_number", "shipments", ["tracking_number"], unique=True
    )
    op.create_index(
        "ix_shipments_assigned_vehicle_id",
        "shipments",
        ["assigned_vehicle_id"],
        unique=False,
    )
    op.create_index(
        "ix_shipments_assigned_driver_id",
        "shipments",
        ["assigned_driver_id"],
        unique=False,
    )
    op.create_index("ix_shipments_status", "shipments", ["status"], unique=False)

    op.create_table(
        "shipment_status_history",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("shipment_id", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("notes", sa.String(length=1000), nullable=True),
        sa.Column("changed_by_user_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["changed_by_user_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["shipment_id"], ["shipments.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_shipment_status_history_id",
        "shipment_status_history",
        ["id"],
        unique=False,
    )
    op.create_index(
        "ix_shipment_status_history_shipment_id",
        "shipment_status_history",
        ["shipment_id"],
        unique=False,
    )

    op.create_table(
        "trips",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("shipment_id", sa.Integer(), nullable=True),
        sa.Column("vehicle_id", sa.Integer(), nullable=False),
        sa.Column("driver_id", sa.Integer(), nullable=False),
        sa.Column("origin_latitude", sa.Float(), nullable=False),
        sa.Column("origin_longitude", sa.Float(), nullable=False),
        sa.Column("destination_latitude", sa.Float(), nullable=False),
        sa.Column("destination_longitude", sa.Float(), nullable=False),
        sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("route_preference", sa.String(length=20), nullable=False),
        sa.Column("distance_meters", sa.Float(), nullable=True),
        sa.Column("duration_seconds", sa.Float(), nullable=True),
        sa.Column("route_geometry", sa.String(), nullable=True),
        sa.Column("estimated_arrival", sa.DateTime(timezone=True), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by_user_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "route_preference IN ('fastest', 'shortest')",
            name="ck_trips_route_preference",
        ),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["driver_id"], ["drivers.id"]),
        sa.ForeignKeyConstraint(["shipment_id"], ["shipments.id"]),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("shipment_id"),
    )
    op.create_index("ix_trips_id", "trips", ["id"], unique=False)
    op.create_index("ix_trips_vehicle_id", "trips", ["vehicle_id"], unique=False)
    op.create_index("ix_trips_driver_id", "trips", ["driver_id"], unique=False)
    op.create_index("ix_trips_scheduled_at", "trips", ["scheduled_at"], unique=False)
    op.create_index("ix_trips_status", "trips", ["status"], unique=False)

    op.create_table(
        "vehicle_locations",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("vehicle_id", sa.Integer(), nullable=False),
        sa.Column("trip_id", sa.Integer(), nullable=True),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("source", sa.String(length=20), nullable=False),
        sa.Column("recorded_by_user_id", sa.Integer(), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "latitude >= -90 AND latitude <= 90",
            name="ck_vehicle_locations_latitude",
        ),
        sa.CheckConstraint(
            "longitude >= -180 AND longitude <= 180",
            name="ck_vehicle_locations_longitude",
        ),
        sa.CheckConstraint(
            "source IN ('GPS', 'SIMULATED')",
            name="ck_vehicle_locations_source",
        ),
        sa.ForeignKeyConstraint(["recorded_by_user_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["trip_id"], ["trips.id"]),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_vehicle_locations_id", "vehicle_locations", ["id"], unique=False)
    op.create_index(
        "ix_vehicle_locations_vehicle_id",
        "vehicle_locations",
        ["vehicle_id"],
        unique=False,
    )
    op.create_index(
        "ix_vehicle_locations_trip_id",
        "vehicle_locations",
        ["trip_id"],
        unique=False,
    )
    op.create_index(
        "ix_vehicle_locations_recorded_at",
        "vehicle_locations",
        ["recorded_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_vehicle_locations_recorded_at", table_name="vehicle_locations")
    op.drop_index("ix_vehicle_locations_trip_id", table_name="vehicle_locations")
    op.drop_index("ix_vehicle_locations_vehicle_id", table_name="vehicle_locations")
    op.drop_index("ix_vehicle_locations_id", table_name="vehicle_locations")
    op.drop_table("vehicle_locations")

    op.drop_index("ix_trips_status", table_name="trips")
    op.drop_index("ix_trips_scheduled_at", table_name="trips")
    op.drop_index("ix_trips_driver_id", table_name="trips")
    op.drop_index("ix_trips_vehicle_id", table_name="trips")
    op.drop_index("ix_trips_id", table_name="trips")
    op.drop_table("trips")

    op.drop_index(
        "ix_shipment_status_history_shipment_id",
        table_name="shipment_status_history",
    )
    op.drop_index("ix_shipment_status_history_id", table_name="shipment_status_history")
    op.drop_table("shipment_status_history")

    op.drop_index("ix_shipments_status", table_name="shipments")
    op.drop_index("ix_shipments_assigned_driver_id", table_name="shipments")
    op.drop_index("ix_shipments_assigned_vehicle_id", table_name="shipments")
    op.drop_index("ix_shipments_tracking_number", table_name="shipments")
    op.drop_index("ix_shipments_id", table_name="shipments")
    op.drop_table("shipments")
