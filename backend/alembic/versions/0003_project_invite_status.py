"""Add invite_status column to project_members

Revision ID: 0003_project_invite_status
Revises: 0002_reflections_private
Create Date: 2027-01-01 14:35:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003_project_invite_status"
down_revision: str | None = "0002_reflections_private"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

invite_status_enum = postgresql.ENUM(
    "PENDING",
    "ACCEPTED",
    name="project_invite_status",
    create_type=False,
)


def upgrade() -> None:
    invite_status_enum.create(op.get_bind(), checkfirst=True)
    op.add_column(
        "project_members",
        sa.Column(
            "invite_status",
            invite_status_enum,
            nullable=False,
            server_default="ACCEPTED",
        ),
    )


def downgrade() -> None:
    op.drop_column("project_members", "invite_status")
    invite_status_enum.drop(op.get_bind(), checkfirst=True)
