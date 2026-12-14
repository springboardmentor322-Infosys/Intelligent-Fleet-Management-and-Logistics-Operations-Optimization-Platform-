"""Initial FleetFlow Schema Migration

Revision ID: 0001_initial_fleetflow_schema
Revises: 
Create Date: 2026-10-22 18:30:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '0001_initial_fleetflow_schema'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

def upgrade() -> None:
    # 1. Users Table
    op.create_table(
        'users',
        sa.Column('id', sa.Integer(), nullable=False, primary_key=True, autoincrement=True),
        sa.Column('username', sa.String(length=100), nullable=False, unique=True),
        sa.Column('email', sa.String(length=255), nullable=False, unique=True),
        sa.Column('password_hash', sa.Text(), nullable=False),
        sa.Column('role', sa.String(length=50), nullable=False),
        sa.Column('full_name', sa.String(length=200), nullable=False),
        sa.Column('is_active', sa.Boolean(), server_default='1', nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('updated_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False)
    )
    op.create_index('ix_users_email', 'users', ['email'], unique=True)
    op.create_index('ix_users_role', 'users', ['role'], unique=False)

    # 2. Drivers Table
    op.create_table(
        'drivers',
        sa.Column('id', sa.Integer(), nullable=False, primary_key=True, autoincrement=True),
        sa.Column('full_name', sa.String(length=200), nullable=False),
        sa.Column('email', sa.String(length=255), nullable=False, unique=True),
        sa.Column('phone', sa.String(length=50), nullable=False),
        sa.Column('license_number', sa.String(length=100), nullable=False, unique=True),
        sa.Column('license_type', sa.String(length=100), nullable=False),
        sa.Column('status', sa.String(length=50), server_default='Available', nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False)
    )
    op.create_index('ix_drivers_status', 'drivers', ['status'], unique=False)

    # 3. Vehicles Table
    op.create_table(
        'vehicles',
        sa.Column('id', sa.Integer(), nullable=False, primary_key=True, autoincrement=True),
        sa.Column('registration_number', sa.String(length=50), nullable=False, unique=True),
        sa.Column('vehicle_type', sa.String(length=100), nullable=False),
        sa.Column('load_capacity_kg', sa.Float(), nullable=False),
        sa.Column('fuel_type', sa.String(length=50), nullable=False),
        sa.Column('assigned_driver_id', sa.Integer(), sa.ForeignKey('drivers.id', ondelete='SET NULL'), nullable=True),
        sa.Column('operational_status', sa.String(length=50), server_default='Idle', nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('updated_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False)
    )
    op.create_index('ix_vehicles_status', 'vehicles', ['operational_status'], unique=False)
    op.create_index('ix_vehicles_type', 'vehicles', ['vehicle_type'], unique=False)

    # 4. Trips Table
    op.create_table(
        'trips',
        sa.Column('id', sa.Integer(), nullable=False, primary_key=True, autoincrement=True),
        sa.Column('trip_code', sa.String(length=50), nullable=False, unique=True),
        sa.Column('vehicle_id', sa.Integer(), sa.ForeignKey('vehicles.id', ondelete='CASCADE'), nullable=False),
        sa.Column('driver_id', sa.Integer(), sa.ForeignKey('drivers.id', ondelete='CASCADE'), nullable=False),
        sa.Column('origin', sa.String(length=255), nullable=False),
        sa.Column('destination', sa.String(length=255), nullable=False),
        sa.Column('status', sa.String(length=50), server_default='Scheduled', nullable=False),
        sa.Column('departure_time', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('arrival_time', sa.DateTime(), nullable=True)
    )

def downgrade() -> None:
    op.drop_table('trips')
    op.drop_table('vehicles')
    op.drop_table('drivers')
    op.drop_table('users')
