"""Add activated_at column to users

Revision ID: 0004_user_activated_at
Revises: 0003_project_invite_status
Create Date: 2027-01-01 15:08:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004_user_activated_at"
down_revision: str | None = "0003_project_invite_status"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "activated_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )
    op.execute(
        sa.text(
            "UPDATE users SET activated_at = joined_at"
            " WHERE activated_at IS NULL AND must_change_password IS FALSE"
        )
    )


def downgrade() -> None:
    op.drop_column("users", "activated_at")
