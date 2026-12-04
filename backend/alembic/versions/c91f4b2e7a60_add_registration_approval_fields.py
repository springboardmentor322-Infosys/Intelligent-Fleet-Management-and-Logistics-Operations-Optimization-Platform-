"""Add approval state and requested roles to existing user tables.

Revision ID: c91f4b2e7a60
Revises: a47c1d8ef932
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c91f4b2e7a60"
down_revision: Union[str, Sequence[str], None] = "a47c1d8ef932"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    user_columns = {
        column["name"] for column in sa.inspect(op.get_bind()).get_columns("users")
    }

    if "approval_status" not in user_columns:
        op.add_column(
            "users",
            sa.Column(
                "approval_status",
                sa.String(length=30),
                nullable=False,
                server_default="PENDING",
            ),
        )
        if "is_active" in user_columns:
            op.execute(
                sa.text(
                    "UPDATE users SET approval_status = "
                    "CASE WHEN is_active THEN 'APPROVED' ELSE 'PENDING' END"
                )
            )

    if "requested_role" not in user_columns:
        op.add_column(
            "users",
            sa.Column("requested_role", sa.String(length=30), nullable=True),
        )


def downgrade() -> None:
    user_columns = {
        column["name"] for column in sa.inspect(op.get_bind()).get_columns("users")
    }

    if "requested_role" in user_columns:
        op.drop_column("users", "requested_role")
    if "approval_status" in user_columns:
        op.drop_column("users", "approval_status")
