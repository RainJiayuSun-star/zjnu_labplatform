from datetime import timedelta
import secrets
from typing import Any
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ReportingPeriod, User, UserRole
from app.services.auth import normalize_email
from app.services.calendar import now_shanghai, week_info_for_date, week_info_from_key


def generate_temp_password() -> str:
    return secrets.token_urlsafe(12)


def default_participates_in_reports(role: UserRole) -> bool:
    return role == UserRole.STUDENT


def current_week_key_shanghai() -> str:
    return week_info_for_date(now_shanghai().date()).week_key


def previous_week_key_for(week_key: str) -> str:
    current = week_info_from_key(week_key)
    return week_info_for_date(current.week_start - timedelta(days=7)).week_key


def escape_ilike_pattern(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def serialize_user_audit(user: User) -> dict[str, Any]:
    return {
        "email": user.email,
        "name": user.name,
        "role": user.role.value,
        "is_active": user.is_active,
        "participates_in_reports": user.participates_in_reports,
        "enrolled_year": user.enrolled_year,
        "cohort_year": user.cohort_year,
        "degree_track": user.degree_track,
        "must_change_password": user.must_change_password,
        "joined_at": user.joined_at.isoformat() if user.joined_at else None,
        "activated_at": user.activated_at.isoformat() if user.activated_at else None,
        "deactivated_at": user.deactivated_at.isoformat() if user.deactivated_at else None,
    }


async def sync_reporting_period(
    db: AsyncSession,
    user: User,
    current_week_key: str | None = None,
) -> None:
    week_key = (
        current_week_key_shanghai()
        if current_week_key is None
        else week_info_from_key(current_week_key).week_key
    )
    effective_tracked = bool(
        user.is_active and user.activated_at is not None and user.participates_in_reports
    )

    open_periods = list(
        (
            await db.execute(
                select(ReportingPeriod)
                .where(
                    ReportingPeriod.user_id == user.id,
                    ReportingPeriod.ended_week_key.is_(None),
                )
                .order_by(ReportingPeriod.started_week_key.asc())
            )
        )
        .scalars()
        .all()
    )

    if effective_tracked:
        if not open_periods:
            db.add(
                ReportingPeriod(
                    user_id=user.id,
                    started_week_key=week_key,
                    ended_week_key=None,
                )
            )
            await db.flush()
        return

    if not open_periods:
        return

    prev_week_key = previous_week_key_for(week_key)
    for period in open_periods:
        if period.started_week_key > prev_week_key:
            # Toggled off in the same week (or before any full week elapsed); avoid inverted ranges.
            await db.delete(period)
        else:
            period.ended_week_key = prev_week_key
    await db.flush()


async def expected_reporter_ids_for_week(db: AsyncSession, week_key: str) -> set[UUID]:
    normalized_key = week_info_from_key(week_key).week_key
    result = await db.execute(
        select(ReportingPeriod.user_id)
        .where(
            ReportingPeriod.started_week_key <= normalized_key,
            or_(
                ReportingPeriod.ended_week_key.is_(None),
                ReportingPeriod.ended_week_key >= normalized_key,
            ),
        )
        .distinct()
    )
    return set(result.scalars().all())


async def create_user_with_period(
    db: AsyncSession,
    *,
    email: str,
    name: str,
    password_hash: str,
    role: UserRole = UserRole.STUDENT,
    participates_in_reports: bool | None = None,
    enrolled_year: int | None = None,
    cohort_year: int | None = None,
    degree_track: str | None = None,
    must_change_password: bool = True,
    is_active: bool = True,
    activated: bool = True,
    current_week_key: str | None = None,
) -> User:
    resolved_participates = (
        default_participates_in_reports(role)
        if participates_in_reports is None
        else participates_in_reports
    )
    now = now_shanghai()
    user = User(
        email=normalize_email(email),
        password_hash=password_hash,
        name=name,
        role=role,
        is_active=is_active,
        participates_in_reports=resolved_participates,
        enrolled_year=enrolled_year,
        cohort_year=cohort_year,
        degree_track=degree_track,
        must_change_password=must_change_password,
        password_updated_at=None,
        joined_at=now,
        activated_at=now if activated else None,
        deactivated_at=None if is_active else now,
    )
    db.add(user)
    await db.flush()
    await sync_reporting_period(db, user, current_week_key)
    return user
