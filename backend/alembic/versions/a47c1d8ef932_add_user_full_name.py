"""Add an optional profile name to existing user accounts.

Revision ID: a47c1d8ef932
Revises: d9a42cd4600b
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a47c1d8ef932"
down_revision: Union[str, Sequence[str], None] = "d9a42cd4600b"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("full_name", sa.String(length=150), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "full_name")
