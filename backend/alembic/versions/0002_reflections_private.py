"""add reflections module and private report visibility

Revision ID: 0002_reflections_private
Revises: 0001_initial
Create Date: 2027-01-01 00:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002_reflections_private"
down_revision: str | None = "0001_initial"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

report_visibility = postgresql.ENUM(
    "PRIVATE", "ADMINS", "TEAMMATES", name="report_visibility", create_type=False
)
reflection_visibility = postgresql.ENUM(
    "ADMINS", "LAB", name="reflection_visibility", create_type=False
)
reflection_status = postgresql.ENUM(
    "DRAFT", "OPEN", "CLOSED", name="reflection_status", create_type=False
)
reflection_response_visibility = postgresql.ENUM(
    "PRIVATE", "ADMINS", "LAB", name="reflection_response_visibility", create_type=False
)


def upgrade() -> None:
    bind = op.get_bind()
    for enum_type in (
        report_visibility,
        reflection_visibility,
        reflection_status,
        reflection_response_visibility,
    ):
        enum_type.create(bind, checkfirst=True)

    # 1. Extend weekly_reports with visibility enum (backfilled from share_with_teammates)
    op.add_column(
        "weekly_reports",
        sa.Column("visibility", report_visibility, nullable=True),
    )
    op.execute(
        """
        UPDATE weekly_reports
        SET visibility = CASE
            WHEN share_with_teammates IS TRUE THEN 'TEAMMATES'::report_visibility
            ELSE 'ADMINS'::report_visibility
        END
        WHERE visibility IS NULL
        """
    )
    op.alter_column(
        "weekly_reports",
        "visibility",
        existing_type=report_visibility,
        nullable=False,
        server_default="ADMINS",
    )
    op.create_index("ix_weekly_reports_visibility", "weekly_reports", ["visibility"])

    # 2. Standalone reflections module tables
    op.create_table(
        "reflections",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), server_default="", nullable=False),
        sa.Column(
            "visibility",
            reflection_visibility,
            server_default="ADMINS",
            nullable=False,
        ),
        sa.Column(
            "status",
            reflection_status,
            server_default="DRAFT",
            nullable=False,
        ),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_reflections_status", "reflections", ["status"])

    op.create_table(
        "reflection_questions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reflection_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("position", sa.Integer(), server_default="0", nullable=False),
        sa.Column("prompt_text", sa.Text(), nullable=False),
        sa.Column("helper_text", sa.Text(), nullable=True),
        sa.Column("is_required", sa.Boolean(), server_default="true", nullable=False),
        sa.ForeignKeyConstraint(["reflection_id"], ["reflections.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_reflection_questions_reflection_id",
        "reflection_questions",
        ["reflection_id"],
    )

    op.create_table(
        "reflection_recipients",
        sa.Column("reflection_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reminded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reminded_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("seen_by_admin", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("seen_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.ForeignKeyConstraint(["reflection_id"], ["reflections.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["reminded_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["seen_by_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("reflection_id", "user_id"),
    )

    op.create_table(
        "reflection_responses",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reflection_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "visibility",
            reflection_response_visibility,
            server_default="ADMINS",
            nullable=False,
        ),
        sa.Column(
            "submitted_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["reflection_id"], ["reflections.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "reflection_id", "user_id", name="uq_reflection_responses_reflection_user"
        ),
    )
    op.create_index(
        "ix_reflection_responses_reflection_id",
        "reflection_responses",
        ["reflection_id"],
    )
    op.create_index(
        "ix_reflection_responses_user_id",
        "reflection_responses",
        ["user_id"],
    )

    op.create_table(
        "reflection_answers",
        sa.Column("response_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("question_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("body_text", sa.Text(), server_default="", nullable=False),
        sa.ForeignKeyConstraint(
            ["response_id"], ["reflection_responses.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["question_id"], ["reflection_questions.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("response_id", "question_id"),
    )

    op.create_table(
        "reflection_feedback_notes",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("response_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("author_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("body_text", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["response_id"], ["reflection_responses.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["author_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_reflection_feedback_notes_response_id",
        "reflection_feedback_notes",
        ["response_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_reflection_feedback_notes_response_id", table_name="reflection_feedback_notes")
    op.drop_table("reflection_feedback_notes")
    op.drop_table("reflection_answers")
    op.drop_index("ix_reflection_responses_user_id", table_name="reflection_responses")
    op.drop_index("ix_reflection_responses_reflection_id", table_name="reflection_responses")
    op.drop_table("reflection_responses")
    op.drop_table("reflection_recipients")
    op.drop_index("ix_reflection_questions_reflection_id", table_name="reflection_questions")
    op.drop_table("reflection_questions")
    op.drop_index("ix_reflections_status", table_name="reflections")
    op.drop_table("reflections")

    op.drop_index("ix_weekly_reports_visibility", table_name="weekly_reports")
    op.drop_column("weekly_reports", "visibility")

    bind = op.get_bind()
    for enum_type in (
        reflection_response_visibility,
        reflection_status,
        reflection_visibility,
        report_visibility,
    ):
        enum_type.drop(bind, checkfirst=True)
