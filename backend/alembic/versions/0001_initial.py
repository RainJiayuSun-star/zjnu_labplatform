"""initial schema

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-29 00:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

user_role = postgresql.ENUM("STUDENT", "ADMIN", name="user_role", create_type=False)
project_status = postgresql.ENUM(
    "ACTIVE", "COMPLETED", "DEMOTED", "ARCHIVED", name="project_status", create_type=False
)
member_role = postgresql.ENUM(
    "LEAD", "COLLABORATOR", "ADMIN", name="member_role", create_type=False
)
stage_status = postgresql.ENUM("DONE", "ACTIVE", "PLANNED", name="stage_status", create_type=False)
direction_visibility = postgresql.ENUM(
    "PRIVATE", "ADMINS", "LAB", name="direction_visibility", create_type=False
)
direction_status = postgresql.ENUM(
    "OPEN", "PROMOTED", "ARCHIVED", name="direction_status", create_type=False
)
report_status = postgresql.ENUM(
    "ON_TRACK", "SLOW", "NEED_PI", name="report_status", create_type=False
)


def upgrade() -> None:
    bind = op.get_bind()
    for enum_type in (
        user_role,
        project_status,
        member_role,
        stage_status,
        direction_visibility,
        direction_status,
        report_status,
    ):
        enum_type.create(bind, checkfirst=True)

    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column(
            "must_change_password", sa.Boolean(), server_default="false", nullable=False
        ),
        sa.Column("password_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("avatar_url", sa.Text(), nullable=True),
        sa.Column("role", user_role, nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column(
            "participates_in_reports", sa.Boolean(), server_default="true", nullable=False
        ),
        sa.Column("enrolled_year", sa.Integer(), nullable=True),
        sa.Column("cohort_year", sa.Integer(), nullable=True),
        sa.Column("degree_track", sa.Text(), nullable=True),
        sa.Column(
            "joined_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("deactivated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_users")),
    )
    op.create_index(op.f("ix_users_email"), "users", ["email"], unique=True)

    op.create_table(
        "reporting_periods",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("started_week_key", sa.Text(), nullable=False),
        sa.Column("ended_week_key", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_reporting_periods_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_reporting_periods")),
    )
    op.create_index(
        op.f("ix_reporting_periods_user_id"), "reporting_periods", ["user_id"], unique=False
    )
    op.create_index(
        "ix_reporting_periods_user_started",
        "reporting_periods",
        ["user_id", "started_week_key"],
        unique=False,
    )

    op.create_table(
        "sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("token_hash", sa.Text(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_sessions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sessions")),
    )
    op.create_index(op.f("ix_sessions_token_hash"), "sessions", ["token_hash"], unique=True)
    op.create_index(op.f("ix_sessions_user_id"), "sessions", ["user_id"], unique=False)

    op.create_table(
        "projects",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("thesis", sa.Text(), server_default="", nullable=False),
        sa.Column("proposal_note", sa.Text(), server_default="", nullable=False),
        sa.Column("status", project_status, server_default="ACTIVE", nullable=False),
        sa.Column("completed_at", sa.Date(), nullable=True),
        sa.Column("progress_value", sa.Integer(), server_default="15", nullable=False),
        sa.Column("origin_direction_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=False),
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
        sa.CheckConstraint(
            "progress_value >= 0 AND progress_value <= 100",
            name=op.f("ck_projects_progress_value_range"),
        ),
        sa.ForeignKeyConstraint(
            ["created_by"], ["users.id"], name=op.f("fk_projects_created_by_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_projects")),
    )

    op.create_table(
        "project_members",
        sa.Column("project_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("member_role", member_role, nullable=False),
        sa.Column("invited_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "joined_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["invited_by"], ["users.id"], name=op.f("fk_project_members_invited_by_users")
        ),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            name=op.f("fk_project_members_project_id_projects"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_project_members_user_id_users")
        ),
        sa.PrimaryKeyConstraint("project_id", "user_id", name=op.f("pk_project_members")),
    )

    op.create_table(
        "project_stages",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("project_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("timeframe_label", sa.Text(), server_default="", nullable=False),
        sa.Column("status", stage_status, server_default="PLANNED", nullable=False),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            name=op.f("fk_project_stages_project_id_projects"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_project_stages")),
    )
    op.create_index(
        op.f("ix_project_stages_project_id"), "project_stages", ["project_id"], unique=False
    )

    op.create_table(
        "project_references",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("project_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("citation_text", sa.Text(), nullable=False),
        sa.Column("url", sa.Text(), nullable=True),
        sa.Column("added_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["added_by"], ["users.id"], name=op.f("fk_project_references_added_by_users")
        ),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            name=op.f("fk_project_references_project_id_projects"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_project_references")),
    )
    op.create_index(
        op.f("ix_project_references_project_id"),
        "project_references",
        ["project_id"],
        unique=False,
    )

    op.create_table(
        "research_directions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("methods", sa.Text(), server_default="", nullable=False),
        sa.Column("description", sa.Text(), server_default="", nullable=False),
        sa.Column("visibility", direction_visibility, server_default="ADMINS", nullable=False),
        sa.Column("status", direction_status, server_default="OPEN", nullable=False),
        sa.Column("source_project_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("promoted_project_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("proposed_by", postgresql.UUID(as_uuid=True), nullable=False),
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
        sa.ForeignKeyConstraint(
            ["promoted_project_id"],
            ["projects.id"],
            name=op.f("fk_research_directions_promoted_project_id_projects"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["proposed_by"], ["users.id"], name=op.f("fk_research_directions_proposed_by_users")
        ),
        sa.ForeignKeyConstraint(
            ["source_project_id"],
            ["projects.id"],
            name=op.f("fk_research_directions_source_project_id_projects"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_research_directions")),
    )

    op.create_table(
        "direction_interests",
        sa.Column("direction_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["direction_id"],
            ["research_directions.id"],
            name=op.f("fk_direction_interests_direction_id_research_directions"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_direction_interests_user_id_users")
        ),
        sa.PrimaryKeyConstraint("direction_id", "user_id", name=op.f("pk_direction_interests")),
    )

    op.create_table(
        "weekly_reports",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("week_key", sa.Text(), nullable=False),
        sa.Column("week_start", sa.Date(), nullable=False),
        sa.Column("week_end", sa.Date(), nullable=False),
        sa.Column("bucket_year_month", sa.Text(), nullable=False),
        sa.Column("overall_text", sa.Text(), nullable=False),
        sa.Column(
            "share_with_teammates", sa.Boolean(), server_default="false", nullable=False
        ),
        sa.Column("next_goal_text", sa.Text(), nullable=True),
        sa.Column("status", report_status, nullable=False),
        sa.Column("blocker_text", sa.Text(), nullable=True),
        sa.Column("request_resolved", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("request_resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolved_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("seen_by_admin", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("seen_by_id", postgresql.UUID(as_uuid=True), nullable=True),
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
        sa.ForeignKeyConstraint(
            ["resolved_by_id"], ["users.id"], name=op.f("fk_weekly_reports_resolved_by_id_users")
        ),
        sa.ForeignKeyConstraint(
            ["seen_by_id"], ["users.id"], name=op.f("fk_weekly_reports_seen_by_id_users")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_weekly_reports_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_weekly_reports")),
        sa.UniqueConstraint("user_id", "week_key", name="uq_weekly_reports_user_week"),
    )
    op.create_index(
        op.f("ix_weekly_reports_bucket_year_month"),
        "weekly_reports",
        ["bucket_year_month"],
        unique=False,
    )
    op.create_index(op.f("ix_weekly_reports_user_id"), "weekly_reports", ["user_id"], unique=False)
    op.create_index(
        op.f("ix_weekly_reports_week_key"), "weekly_reports", ["week_key"], unique=False
    )

    op.create_table(
        "project_updates",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("report_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("project_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("stage_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("stage_label", sa.Text(), nullable=False),
        sa.Column("body_text", sa.Text(), nullable=False),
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
        sa.ForeignKeyConstraint(
            ["project_id"], ["projects.id"], name=op.f("fk_project_updates_project_id_projects")
        ),
        sa.ForeignKeyConstraint(
            ["report_id"],
            ["weekly_reports.id"],
            name=op.f("fk_project_updates_report_id_weekly_reports"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["stage_id"],
            ["project_stages.id"],
            name=op.f("fk_project_updates_stage_id_project_stages"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_project_updates")),
        sa.UniqueConstraint("report_id", "project_id", name="uq_project_updates_report_project"),
    )
    op.create_index(
        op.f("ix_project_updates_project_id"), "project_updates", ["project_id"], unique=False
    )
    op.create_index(
        op.f("ix_project_updates_report_id"), "project_updates", ["report_id"], unique=False
    )

    op.create_table(
        "report_feedback",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("report_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("author_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("body_text", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["author_id"], ["users.id"], name=op.f("fk_report_feedback_author_id_users")
        ),
        sa.ForeignKeyConstraint(
            ["report_id"],
            ["weekly_reports.id"],
            name=op.f("fk_report_feedback_report_id_weekly_reports"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_report_feedback")),
    )
    op.create_index(
        op.f("ix_report_feedback_report_id"), "report_feedback", ["report_id"], unique=False
    )

    op.create_table(
        "report_reminders",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("week_key", sa.Text(), nullable=False),
        sa.Column("reminded_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["reminded_by"], ["users.id"], name=op.f("fk_report_reminders_reminded_by_users")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_report_reminders_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_report_reminders")),
        sa.UniqueConstraint("user_id", "week_key", name="uq_report_reminders_user_week"),
    )
    op.create_index(
        op.f("ix_report_reminders_week_key"), "report_reminders", ["week_key"], unique=False
    )

    op.create_table(
        "audit_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("actor_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column("entity_type", sa.Text(), nullable=False),
        sa.Column("entity_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("before_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("after_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"], ["users.id"], name=op.f("fk_audit_logs_actor_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_audit_logs")),
    )
    op.create_index(op.f("ix_audit_logs_action"), "audit_logs", ["action"], unique=False)
    op.create_index(
        "ix_audit_logs_entity", "audit_logs", ["entity_type", "entity_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index("ix_audit_logs_entity", table_name="audit_logs")
    op.drop_index(op.f("ix_audit_logs_action"), table_name="audit_logs")
    op.drop_table("audit_logs")

    op.drop_index(op.f("ix_report_reminders_week_key"), table_name="report_reminders")
    op.drop_table("report_reminders")

    op.drop_index(op.f("ix_report_feedback_report_id"), table_name="report_feedback")
    op.drop_table("report_feedback")

    op.drop_index(op.f("ix_project_updates_report_id"), table_name="project_updates")
    op.drop_index(op.f("ix_project_updates_project_id"), table_name="project_updates")
    op.drop_table("project_updates")

    op.drop_index(op.f("ix_weekly_reports_week_key"), table_name="weekly_reports")
    op.drop_index(op.f("ix_weekly_reports_user_id"), table_name="weekly_reports")
    op.drop_index(op.f("ix_weekly_reports_bucket_year_month"), table_name="weekly_reports")
    op.drop_table("weekly_reports")

    op.drop_table("direction_interests")
    op.drop_table("research_directions")

    op.drop_index(op.f("ix_project_references_project_id"), table_name="project_references")
    op.drop_table("project_references")

    op.drop_index(op.f("ix_project_stages_project_id"), table_name="project_stages")
    op.drop_table("project_stages")

    op.drop_table("project_members")
    op.drop_table("projects")

    op.drop_index(op.f("ix_sessions_user_id"), table_name="sessions")
    op.drop_index(op.f("ix_sessions_token_hash"), table_name="sessions")
    op.drop_table("sessions")

    op.drop_index("ix_reporting_periods_user_started", table_name="reporting_periods")
    op.drop_index(op.f("ix_reporting_periods_user_id"), table_name="reporting_periods")
    op.drop_table("reporting_periods")

    op.drop_index(op.f("ix_users_email"), table_name="users")
    op.drop_table("users")

    bind = op.get_bind()
    for enum_type in (
        report_status,
        direction_status,
        direction_visibility,
        stage_status,
        member_role,
        project_status,
        user_role,
    ):
        enum_type.drop(bind, checkfirst=True)
