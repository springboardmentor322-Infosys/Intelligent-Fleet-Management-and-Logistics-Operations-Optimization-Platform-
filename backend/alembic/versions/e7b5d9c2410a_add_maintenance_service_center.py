"""Add an optional service centre to maintenance records."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e7b5d9c2410a"
down_revision: Union[str, Sequence[str], None] = "a6b9c43fd821"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "maintenance_records",
        sa.Column("service_center", sa.String(length=200), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("maintenance_records", "service_center")
