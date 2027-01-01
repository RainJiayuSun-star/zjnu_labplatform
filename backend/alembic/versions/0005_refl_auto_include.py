"""Add auto_include_new_members to reflections

Revision ID: 0005_refl_auto_include
Revises: 0004_waived_weeks
Create Date: 2027-01-01 15:18:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_refl_auto_include"
down_revision: str | None = "0004_waived_weeks"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "reflections",
        sa.Column(
            "auto_include_new_members",
            sa.Boolean(),
            nullable=False,
            server_default="false",
        ),
    )


def downgrade() -> None:
    op.drop_column("reflections", "auto_include_new_members")
