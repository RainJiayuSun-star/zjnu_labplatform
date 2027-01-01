"""Add waived_weeks table

Revision ID: 0004_waived_weeks
Revises: 0003_project_invite_status
Create Date: 2027-01-01 15:10:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004_waived_weeks"
down_revision: str | None = "0004_user_activated_at"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "waived_weeks",
        sa.Column("week_key", sa.Text(), primary_key=True, nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "waived_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id"),
            nullable=False,
        ),
        sa.Column(
            "waived_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )


def downgrade() -> None:
    op.drop_table("waived_weeks")
