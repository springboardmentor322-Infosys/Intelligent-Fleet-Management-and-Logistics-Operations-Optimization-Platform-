"""FleetFlow Milestone 2 and Milestone 3 Schema Migration

Revision ID: 0002_milestone2_and_3_schema
Revises: 0001_initial_fleetflow_schema
Create Date: 2026-12-14 16:30:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '0002_milestone2_and_3_schema'
down_revision: Union[str, None] = '0001_initial_fleetflow_schema'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Routes Table (Milestone 2)
    op.create_table(
        'routes',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('route_code', sa.String(length=80), nullable=False, unique=True),
        sa.Column('origin', sa.String(length=255), nullable=False),
        sa.Column('destination', sa.String(length=255), nullable=False),
        sa.Column('origin_lat', sa.Float(), nullable=False),
        sa.Column('origin_lng', sa.Float(), nullable=False),
        sa.Column('dest_lat', sa.Float(), nullable=False),
        sa.Column('dest_lng', sa.Float(), nullable=False),
        sa.Column('route_type', sa.String(length=50), nullable=False),
        sa.Column('distance_km', sa.Float(), nullable=False),
        sa.Column('base_duration_min', sa.Float(), nullable=False),
        sa.Column('traffic_delay_min', sa.Float(), server_default='0', nullable=False),
        sa.Column('estimated_duration_min', sa.Float(), nullable=False),
        sa.Column('estimated_fuel_liters', sa.Float(), server_default='0', nullable=False),
        sa.Column('traffic_level', sa.String(length=50), server_default='Low', nullable=False),
        sa.Column('waypoints_json', sa.Text(), server_default='[]', nullable=False),
        sa.Column('is_recommended', sa.Boolean(), server_default='0', nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
    )

    # 2. Extend Trips Table
    op.add_column('trips', sa.Column('route_id', sa.Integer(), sa.ForeignKey('routes.id', ondelete='SET NULL'), nullable=True))
    op.add_column('trips', sa.Column('scheduled_departure', sa.DateTime(), nullable=True))
    op.add_column('trips', sa.Column('eta', sa.DateTime(), nullable=True))
    op.add_column('trips', sa.Column('distance_km', sa.Float(), server_default='0', nullable=False))
    op.add_column('trips', sa.Column('estimated_duration_min', sa.Float(), server_default='0', nullable=False))
    op.add_column('trips', sa.Column('traffic_status', sa.String(length=50), server_default='Normal', nullable=False))
    op.add_column('trips', sa.Column('notes', sa.Text(), nullable=True))

    # 3. Shipments & History Tables (Milestone 2)
    op.create_table(
        'shipments',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('shipment_code', sa.String(length=60), nullable=False, unique=True),
        sa.Column('origin', sa.String(length=255), nullable=False),
        sa.Column('destination', sa.String(length=255), nullable=False),
        sa.Column('weight_kg', sa.Float(), server_default='500', nullable=False),
        sa.Column('customer_name', sa.String(length=200), server_default='Standard Freight Client', nullable=False),
        sa.Column('trip_id', sa.Integer(), sa.ForeignKey('trips.id', ondelete='SET NULL'), nullable=True),
        sa.Column('status', sa.String(length=50), server_default='Created', nullable=False),
        sa.Column('eta', sa.DateTime(), nullable=True),
        sa.Column('actual_delivery_time', sa.DateTime(), nullable=True),
        sa.Column('delay_minutes', sa.Integer(), server_default='0', nullable=False),
        sa.Column('is_delayed', sa.Boolean(), server_default='0', nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('updated_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
    )

    op.create_table(
        'shipment_history',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('shipment_id', sa.Integer(), sa.ForeignKey('shipments.id', ondelete='CASCADE'), nullable=False),
        sa.Column('previous_status', sa.String(length=50), nullable=True),
        sa.Column('new_status', sa.String(length=50), nullable=False),
        sa.Column('changed_by', sa.String(length=150), server_default='System', nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('changed_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
    )

    # 4. GPS Location Pings & Route Changes (Milestone 2)
    op.create_table(
        'location_pings',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('vehicle_id', sa.Integer(), sa.ForeignKey('vehicles.id', ondelete='CASCADE'), nullable=False),
        sa.Column('trip_id', sa.Integer(), sa.ForeignKey('trips.id', ondelete='SET NULL'), nullable=True),
        sa.Column('latitude', sa.Float(), nullable=False),
        sa.Column('longitude', sa.Float(), nullable=False),
        sa.Column('speed_kmh', sa.Float(), server_default='0', nullable=False),
        sa.Column('heading_deg', sa.Float(), server_default='0', nullable=False),
        sa.Column('is_simulated', sa.Boolean(), server_default='1', nullable=False),
        sa.Column('recorded_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
    )

    op.create_table(
        'route_changes',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('trip_id', sa.Integer(), sa.ForeignKey('trips.id', ondelete='CASCADE'), nullable=False),
        sa.Column('old_route_id', sa.Integer(), nullable=True),
        sa.Column('new_route_id', sa.Integer(), nullable=False),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.Column('time_saved_min', sa.Float(), server_default='0', nullable=False),
        sa.Column('changed_by', sa.String(length=150), server_default='Traffic Optimizer', nullable=False),
        sa.Column('changed_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
    )

    # 5. Maintenance Records & Alerts (Milestone 3)
    op.create_table(
        'maintenance_records',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('vehicle_id', sa.Integer(), sa.ForeignKey('vehicles.id', ondelete='CASCADE'), nullable=False),
        sa.Column('category', sa.String(length=100), nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('scheduled_date', sa.String(length=30), nullable=False),
        sa.Column('completed_date', sa.String(length=30), nullable=True),
        sa.Column('service_centre', sa.String(length=200), server_default='FleetFlow Central Garage', nullable=False),
        sa.Column('estimated_cost', sa.Float(), server_default='0', nullable=False),
        sa.Column('actual_cost', sa.Float(), server_default='0', nullable=False),
        sa.Column('replacement_parts', sa.Text(), nullable=True),
        sa.Column('status', sa.String(length=50), server_default='Scheduled', nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('updated_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
    )

    op.create_table(
        'maintenance_alerts',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('maintenance_id', sa.Integer(), sa.ForeignKey('maintenance_records.id', ondelete='CASCADE'), nullable=False),
        sa.Column('vehicle_id', sa.Integer(), sa.ForeignKey('vehicles.id', ondelete='CASCADE'), nullable=False),
        sa.Column('alert_type', sa.String(length=50), nullable=False),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('due_date', sa.String(length=30), nullable=False),
        sa.Column('status', sa.String(length=50), server_default='Upcoming', nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('resolved_at', sa.DateTime(), nullable=True),
    )

    # 6. Driver Assignments, Fuel Records & Background Jobs Log (Milestone 3)
    op.create_table(
        'driver_assignments',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('driver_id', sa.Integer(), sa.ForeignKey('drivers.id', ondelete='CASCADE'), nullable=False),
        sa.Column('vehicle_id', sa.Integer(), sa.ForeignKey('vehicles.id', ondelete='CASCADE'), nullable=False),
        sa.Column('trip_id', sa.Integer(), sa.ForeignKey('trips.id', ondelete='SET NULL'), nullable=True),
        sa.Column('assigned_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('unassigned_at', sa.DateTime(), nullable=True),
        sa.Column('status', sa.String(length=50), server_default='Active', nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
    )

    op.create_table(
        'fuel_records',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('vehicle_id', sa.Integer(), sa.ForeignKey('vehicles.id', ondelete='CASCADE'), nullable=False),
        sa.Column('fuel_type', sa.String(length=50), nullable=False),
        sa.Column('quantity_liters', sa.Float(), nullable=False),
        sa.Column('price_per_liter', sa.Float(), nullable=False),
        sa.Column('total_cost', sa.Float(), nullable=False),
        sa.Column('odometer_km', sa.Float(), server_default='0', nullable=False),
        sa.Column('distance_since_last_km', sa.Float(), server_default='0', nullable=False),
        sa.Column('fuel_efficiency_kmpl', sa.Float(), server_default='0', nullable=False),
        sa.Column('refuel_date', sa.String(length=30), nullable=False),
        sa.Column('station', sa.String(length=200), server_default='Fleet Hub Fuel Station', nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
    )

    op.create_table(
        'background_jobs_log',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('job_name', sa.String(length=150), nullable=False),
        sa.Column('status', sa.String(length=50), server_default='Success', nullable=False),
        sa.Column('details', sa.Text(), nullable=True),
        sa.Column('records_processed', sa.Integer(), server_default='0', nullable=False),
        sa.Column('executed_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
    )


def downgrade() -> None:
    op.drop_table('background_jobs_log')
    op.drop_table('fuel_records')
    op.drop_table('driver_assignments')
    op.drop_table('maintenance_alerts')
    op.drop_table('maintenance_records')
    op.drop_table('route_changes')
    op.drop_table('location_pings')
    op.drop_table('shipment_history')
    op.drop_table('shipments')
    op.drop_table('routes')
