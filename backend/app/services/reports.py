from collections import defaultdict
from collections.abc import Sequence
from datetime import datetime, timedelta, timezone
import re
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import delete, func, or_, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Project,
    ProjectMember,
    ProjectStage,
    ProjectStatus,
    ProjectUpdate,
    ReportFeedback,
    ReportReminder,
    ReportStatus,
    ReportVisibility,
    ReportingPeriod,
    User,
    WaivedWeek,
    WeeklyReport,
)
from app.schemas.admin import (
    AdminAnalyticsOut,
    AdminMonthSummaryOut,
    AdminTimelineMonthGroup,
    AdminTimelineOut,
    AdminTimelineWeekItem,
    AdminWeekOverviewOut,
    AnalyticsMatrixCellOut,
    AnalyticsMatrixRowOut,
    AnalyticsProjectRowOut,
    AnalyticsWeekHeaderOut,
    EarlierOpenRequestOut,
    MemberUpdateRowOut,
    NeedsYourInputItemOut,
)
from app.schemas.reports import (
    ProjectUpdateOut,
    ReportFeedbackOut,
    ReportSaveRequest,
    StudentMonthSummaryOut,
    StudentTimelineOut,
    StudentWeekDetailOut,
    TimelineMonthGroup,
    TimelineWeekItem,
    WeeklyReportOut,
)
from app.services.audit import record_audit
from app.services.calendar import (
    TZ_SHANGHAI,
    WeekInfo,
    due_tag_for_week,
    is_within_student_window,
    now_shanghai,
    week_info_for_date,
    week_info_from_key,
    weeks_for_year,
)
from app.services.projects import (
    format_lead_names,
    load_active_stage_labels_map,
    load_creator_names_map,
    load_project_members_map,
)
from app.services.summary import (
    _is_edited_after_seen,
    build_lab_month_summary,
    build_lab_week_summary,
    build_student_4w_strip,
    build_student_month_summary,
    format_month_label,
    student_week_due_tag,
)
from app.services.users import expected_reporter_ids_for_week

_STRICT_WEEK_KEY_RE = re.compile(r"\A(\d{4})-W(\d{2})\Z")
_STRICT_YEAR_MONTH_RE = re.compile(r"\A(\d{4})-(0[1-9]|1[0-2])\Z")


def parse_week_key(raw: str) -> WeekInfo:
    if not _STRICT_WEEK_KEY_RE.match(raw):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Invalid ISO week key: {raw!r} (expected YYYY-Www)",
        )
    try:
        return week_info_from_key(raw)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc


def parse_year_month(raw: str) -> str:
    if not _STRICT_YEAR_MONTH_RE.match(raw):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Invalid year-month: {raw!r} (expected YYYY-MM)",
        )
    return raw


def _advance_utc_after(existing_ts: datetime | None) -> datetime:
    now_utc = datetime.now(timezone.utc)
    if existing_ts is not None and now_utc <= existing_ts:
        return existing_ts + timedelta(microseconds=1)
    return now_utc


def serialize_report_audit(
    report: WeeklyReport,
    project_updates: Sequence[ProjectUpdate] = (),
) -> dict[str, Any]:
    return {
        "user_id": str(report.user_id),
        "week_key": report.week_key,
        "overall_text": report.overall_text,
        "share_with_teammates": report.share_with_teammates,
        "next_goal_text": report.next_goal_text,
        "status": report.status.value,
        "blocker_text": report.blocker_text,
        "request_resolved": report.request_resolved,
        "request_resolved_at": (
            report.request_resolved_at.isoformat() if report.request_resolved_at else None
        ),
        "resolved_by_id": str(report.resolved_by_id) if report.resolved_by_id else None,
        "seen_by_admin": report.seen_by_admin,
        "seen_at": report.seen_at.isoformat() if report.seen_at else None,
        "seen_by_id": str(report.seen_by_id) if report.seen_by_id else None,
        "project_updates": [
            {
                "project_id": str(pu.project_id),
                "stage_id": str(pu.stage_id) if pu.stage_id else None,
                "stage_label": pu.stage_label,
                "body_text": pu.body_text,
            }
            for pu in sorted(project_updates, key=lambda item: str(item.project_id))
        ],
    }


def window_week_keys_ending_at(week_info: WeekInfo, count: int) -> list[WeekInfo]:
    return [
        week_info_for_date(week_info.week_start - timedelta(days=7 * offset))
        for offset in range(count - 1, -1, -1)
    ]


def month_weeks_for_year_month(year_month: str) -> list[WeekInfo]:
    year = int(year_month[:4])
    return [wi for wi in weeks_for_year(year) if wi.bucket_year_month == year_month]


async def compute_available_years(
    db: AsyncSession,
    *,
    user: User | None,
    current_year: int,
) -> list[int]:
    candidate_years = [current_year]
    if user is not None:
        candidate_years.append(user.joined_at.astimezone(TZ_SHANGHAI).year)
        earliest_ym = (
            await db.execute(
                select(func.min(WeeklyReport.bucket_year_month)).where(
                    WeeklyReport.user_id == user.id
                )
            )
        ).scalar_one_or_none()
        if earliest_ym:
            candidate_years.append(int(earliest_ym[:4]))
    else:
        earliest_joined = (await db.execute(select(func.min(User.joined_at)))).scalar_one_or_none()
        if earliest_joined:
            candidate_years.append(earliest_joined.astimezone(TZ_SHANGHAI).year)
        earliest_ym = (
            await db.execute(select(func.min(WeeklyReport.bucket_year_month)))
        ).scalar_one_or_none()
        if earliest_ym:
            candidate_years.append(int(earliest_ym[:4]))
        earliest_period_wk = (
            await db.execute(select(func.min(ReportingPeriod.started_week_key)))
        ).scalar_one_or_none()
        if earliest_period_wk:
            candidate_years.append(int(earliest_period_wk[:4]))

    min_year = min(candidate_years)
    return list(range(current_year, min_year - 1, -1))


async def load_reports_details(
    db: AsyncSession,
    reports: Sequence[WeeklyReport],
) -> tuple[
    dict[UUID, list[ProjectUpdateOut]],
    dict[UUID, list[tuple[ProjectUpdate, str]]],
    dict[UUID, list[ReportFeedbackOut]],
    dict[UUID, User],
]:
    updates_out_map: dict[UUID, list[ProjectUpdateOut]] = defaultdict(list)
    updates_raw_map: dict[UUID, list[tuple[ProjectUpdate, str]]] = defaultdict(list)
    feedback_out_map: dict[UUID, list[ReportFeedbackOut]] = defaultdict(list)
    users_map: dict[UUID, User] = {}

    if not reports:
        return updates_out_map, updates_raw_map, feedback_out_map, users_map

    report_ids = [r.id for r in reports]
    user_ids: set[UUID] = set()
    for r in reports:
        user_ids.add(r.user_id)
        if r.seen_by_id:
            user_ids.add(r.seen_by_id)
        if r.resolved_by_id:
            user_ids.add(r.resolved_by_id)

    update_rows = (
        await db.execute(
            select(ProjectUpdate, Project.title)
            .join(Project, Project.id == ProjectUpdate.project_id)
            .where(ProjectUpdate.report_id.in_(report_ids))
            .order_by(ProjectUpdate.created_at.asc(), Project.title.asc())
        )
    ).all()
    for pu, project_title in update_rows:
        updates_raw_map[pu.report_id].append((pu, project_title))
        updates_out_map[pu.report_id].append(
            ProjectUpdateOut(
                id=pu.id,
                report_id=pu.report_id,
                project_id=pu.project_id,
                project_title=project_title,
                stage_id=pu.stage_id,
                stage_label=pu.stage_label,
                body_text=pu.body_text,
                created_at=pu.created_at,
                updated_at=pu.updated_at,
            )
        )

    feedback_rows = list(
        (
            await db.execute(
                select(ReportFeedback)
                .where(ReportFeedback.report_id.in_(report_ids))
                .order_by(ReportFeedback.created_at.asc(), ReportFeedback.id.asc())
            )
        )
        .scalars()
        .all()
    )
    for fb in feedback_rows:
        user_ids.add(fb.author_id)

    if user_ids:
        user_rows = (
            await db.execute(select(User).where(User.id.in_(user_ids)))
        ).scalars().all()
        users_map = {u.id: u for u in user_rows}

    for fb in feedback_rows:
        author = users_map.get(fb.author_id)
        feedback_out_map[fb.report_id].append(
            ReportFeedbackOut(
                id=fb.id,
                report_id=fb.report_id,
                author_id=fb.author_id,
                author_name=author.name if author else "Unknown Admin",
                author_avatar_url=author.avatar_url if author else None,
                body_text=fb.body_text,
                created_at=fb.created_at,
            )
        )

    return updates_out_map, updates_raw_map, feedback_out_map, users_map


def _to_weekly_report_out(
    report: WeeklyReport,
    updates_out_map: dict[UUID, list[ProjectUpdateOut]],
    feedback_out_map: dict[UUID, list[ReportFeedbackOut]],
    users_map: dict[UUID, User],
) -> WeeklyReportOut:
    seen_user = users_map.get(report.seen_by_id) if report.seen_by_id else None
    resolved_user = users_map.get(report.resolved_by_id) if report.resolved_by_id else None
    return WeeklyReportOut(
        id=report.id,
        user_id=report.user_id,
        week_key=report.week_key,
        week_start=report.week_start,
        week_end=report.week_end,
        bucket_year_month=report.bucket_year_month,
        overall_text=report.overall_text,
        share_with_teammates=report.share_with_teammates,
        visibility=report.visibility,
        next_goal_text=report.next_goal_text,
        status=report.status,
        blocker_text=report.blocker_text,
        request_resolved=report.request_resolved,
        request_resolved_at=report.request_resolved_at,
        resolved_by_id=report.resolved_by_id,
        resolved_by_name=resolved_user.name if resolved_user else None,
        seen_by_admin=report.seen_by_admin,
        seen_at=report.seen_at,
        seen_by_id=report.seen_by_id,
        seen_by_name=seen_user.name if seen_user else None,
        edited_after_seen=_is_edited_after_seen(report),
        submitted_at=report.submitted_at,
        updated_at=report.updated_at,
        project_updates=updates_out_map.get(report.id, []),
        feedback=feedback_out_map.get(report.id, []),
    )


async def build_weekly_report_out(db: AsyncSession, report: WeeklyReport) -> WeeklyReportOut:
    updates_out_map, _, feedback_out_map, users_map = await load_reports_details(db, [report])
    return _to_weekly_report_out(report, updates_out_map, feedback_out_map, users_map)


async def expected_reporter_ids_by_week(
    db: AsyncSession,
    week_keys: Sequence[str],
    *,
    restrict_user_ids: set[UUID] | None = None,
) -> dict[str, set[UUID]]:
    result: dict[str, set[UUID]] = {wk: set() for wk in week_keys}
    if not week_keys:
        return result

    min_wk = min(week_keys)
    max_wk = max(week_keys)
    stmt = select(ReportingPeriod).where(
        ReportingPeriod.started_week_key <= max_wk,
        or_(
            ReportingPeriod.ended_week_key.is_(None),
            ReportingPeriod.ended_week_key >= min_wk,
        ),
    )
    if restrict_user_ids is not None:
        if not restrict_user_ids:
            return result
        stmt = stmt.where(ReportingPeriod.user_id.in_(restrict_user_ids))

    periods = (await db.execute(stmt)).scalars().all()
    for period in periods:
        for wk in week_keys:
            if period.started_week_key <= wk and (
                period.ended_week_key is None or period.ended_week_key >= wk
            ):
                result[wk].add(period.user_id)
    return result


async def get_report_or_404(
    db: AsyncSession,
    report_id: UUID,
    *,
    for_update: bool = False,
    exclude_private: bool = True,
) -> WeeklyReport:
    stmt = select(WeeklyReport).where(WeeklyReport.id == report_id)
    if exclude_private:
        stmt = stmt.where(WeeklyReport.visibility != ReportVisibility.PRIVATE)
    if for_update:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    report = (await db.execute(stmt)).scalar_one_or_none()
    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Weekly report not found",
        )
    return report


async def save_weekly_report(
    db: AsyncSession,
    *,
    user: User,
    week_info: WeekInfo,
    payload: ReportSaveRequest,
) -> WeeklyReport:
    now_cst = now_shanghai()
    if not is_within_student_window(week_info.week_key, now_cst):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot submit reports beyond next week",
        )

    # Validate project membership, ACTIVE status, and stage ownership in batch.
    resolved_updates: list[tuple[UUID, UUID | None, str, str]] = []
    if payload.project_updates:
        requested_project_ids = [item.project_id for item in payload.project_updates]
        project_rows = {
            p.id: p
            for p in (
                await db.execute(select(Project).where(Project.id.in_(requested_project_ids)))
            )
            .scalars()
            .all()
        }
        member_project_ids = set(
            (
                await db.execute(
                    select(ProjectMember.project_id).where(
                        ProjectMember.user_id == user.id,
                        ProjectMember.project_id.in_(requested_project_ids),
                    )
                )
            )
            .scalars()
            .all()
        )
        for item in payload.project_updates:
            project = project_rows.get(item.project_id)
            if (
                project is None
                or item.project_id not in member_project_ids
                or project.status != ProjectStatus.ACTIVE
            ):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Project updates require membership in an active project",
                )

        stage_ids = [item.stage_id for item in payload.project_updates if item.stage_id is not None]
        stages_by_id: dict[UUID, ProjectStage] = {}
        if stage_ids:
            stages_by_id = {
                s.id: s
                for s in (
                    await db.execute(select(ProjectStage).where(ProjectStage.id.in_(stage_ids)))
                )
                .scalars()
                .all()
            }
        active_stage_labels = await load_active_stage_labels_map(db, requested_project_ids)

        for item in payload.project_updates:
            if item.stage_id is not None:
                stage = stages_by_id.get(item.stage_id)
                if stage is None or stage.project_id != item.project_id:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Stage ID does not belong to this project",
                    )
                stage_label = stage.name
            else:
                stage_label = active_stage_labels.get(item.project_id) or "General"
            resolved_updates.append((item.project_id, item.stage_id, stage_label, item.body_text))

    existing = (
        await db.execute(
            select(WeeklyReport)
            .where(
                WeeklyReport.user_id == user.id,
                WeeklyReport.week_key == week_info.week_key,
            )
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()

    new_blocker = payload.blocker_text if payload.status == ReportStatus.NEED_PI else None

    if existing is None:
        now_utc = datetime.now(timezone.utc)
        candidate = WeeklyReport(
            user_id=user.id,
            week_key=week_info.week_key,
            week_start=week_info.week_start,
            week_end=week_info.week_end,
            bucket_year_month=week_info.bucket_year_month,
            overall_text=payload.overall_text,
            share_with_teammates=payload.share_with_teammates,
            visibility=payload.visibility or ReportVisibility.ADMINS,
            next_goal_text=payload.next_goal_text,
            status=payload.status,
            blocker_text=new_blocker,
            request_resolved=False,
            request_resolved_at=None,
            resolved_by_id=None,
            seen_by_admin=False,
            seen_at=None,
            seen_by_id=None,
            submitted_at=now_utc,
            updated_at=now_utc,
        )
        try:
            async with db.begin_nested():
                db.add(candidate)
                await db.flush()
            report = candidate
            before_snapshot = None
            existing_by_project: dict[UUID, ProjectUpdate] = {}
        except IntegrityError:
            if candidate in db:
                db.expunge(candidate)
            existing = (
                await db.execute(
                    select(WeeklyReport)
                    .where(
                        WeeklyReport.user_id == user.id,
                        WeeklyReport.week_key == week_info.week_key,
                    )
                    .with_for_update()
                    .execution_options(populate_existing=True)
                )
            ).scalar_one()

    if existing is not None:
        existing_updates = list(
            (
                await db.execute(
                    select(ProjectUpdate).where(ProjectUpdate.report_id == existing.id)
                )
            )
            .scalars()
            .all()
        )
        before_snapshot = serialize_report_audit(existing, existing_updates)

        transitioned_into_need_pi = (
            existing.status != ReportStatus.NEED_PI and payload.status == ReportStatus.NEED_PI
        )
        blocker_changed = (
            existing.status == ReportStatus.NEED_PI
            and payload.status == ReportStatus.NEED_PI
            and (existing.blocker_text or "") != (new_blocker or "")
        )
        smart_reset_needed = transitioned_into_need_pi or blocker_changed

        now_utc = _advance_utc_after(existing.seen_at if existing.seen_by_admin else None)
        existing.overall_text = payload.overall_text
        existing.share_with_teammates = payload.share_with_teammates
        existing.visibility = payload.visibility or ReportVisibility.ADMINS
        existing.next_goal_text = payload.next_goal_text
        existing.status = payload.status
        existing.blocker_text = new_blocker
        existing.updated_at = now_utc

        if payload.status != ReportStatus.NEED_PI:
            existing.request_resolved = False
            existing.request_resolved_at = None
            existing.resolved_by_id = None

        if smart_reset_needed:
            existing.request_resolved = False
            existing.request_resolved_at = None
            existing.resolved_by_id = None
            existing.seen_by_admin = False
            existing.seen_at = None
            existing.seen_by_id = None

        report = existing
        existing_by_project = {pu.project_id: pu for pu in existing_updates}

    keep_project_ids: set[UUID] = set()
    final_updates: list[ProjectUpdate] = []
    for project_id, stage_id, stage_label, body_text in resolved_updates:
        keep_project_ids.add(project_id)
        row = existing_by_project.get(project_id)
        if row is not None:
            row.stage_id = stage_id
            row.stage_label = stage_label
            row.body_text = body_text
            row.updated_at = now_utc
            final_updates.append(row)
        else:
            row = ProjectUpdate(
                report_id=report.id,
                project_id=project_id,
                stage_id=stage_id,
                stage_label=stage_label,
                body_text=body_text,
                created_at=now_utc,
                updated_at=now_utc,
            )
            db.add(row)
            final_updates.append(row)

    for project_id, row in existing_by_project.items():
        if project_id not in keep_project_ids:
            await db.delete(row)

    # Clear active reminder for (user, week_key) on save.
    await db.execute(
        delete(ReportReminder).where(
            ReportReminder.user_id == user.id,
            ReportReminder.week_key == week_info.week_key,
        )
    )
    await db.flush()

    record_audit(
        db,
        actor_id=user.id,
        action="report.save",
        entity_type="weekly_report",
        entity_id=report.id,
        before=before_snapshot,
        after=serialize_report_audit(report, final_updates),
    )
    return report


async def build_student_timeline(
    db: AsyncSession,
    *,
    user: User,
    year: int | None,
) -> StudentTimelineOut:
    now_cst = now_shanghai()
    current_week = week_info_for_date(now_cst.date())
    max_start = current_week.week_start + timedelta(days=7)
    max_week = week_info_for_date(max_start)
    max_year = max(current_week.bucket_year, max_week.bucket_year)
    target_year = year if year is not None else current_week.bucket_year

    available_years = await compute_available_years(
        db, user=user, current_year=max_year
    )

    year_weeks = [wi for wi in weeks_for_year(target_year) if wi.week_start <= max_start]
    week_keys = [wi.week_key for wi in year_weeks]

    reports_by_week: dict[str, WeeklyReport] = {}
    reminded_weeks: set[str] = set()
    expected_by_week: dict[str, set[UUID]] = {}
    if week_keys:
        reports = (
            await db.execute(
                select(WeeklyReport).where(
                    WeeklyReport.user_id == user.id,
                    WeeklyReport.week_key.in_(week_keys),
                )
            )
        ).scalars().all()
        reports_by_week = {r.week_key: r for r in reports}
        reminded_weeks = set(
            (
                await db.execute(
                    select(ReportReminder.week_key).where(
                        ReportReminder.user_id == user.id,
                        ReportReminder.week_key.in_(week_keys),
                    )
                )
            )
            .scalars()
            .all()
        )
        expected_by_week = await expected_reporter_ids_by_week(
            db, week_keys, restrict_user_ids={user.id}
        )

    logged_weeks_total = int(
        (
            await db.execute(
                select(func.count(WeeklyReport.id)).where(WeeklyReport.user_id == user.id)
            )
        ).scalar_one()
    )
    logged_weeks_year = len(reports_by_week)

    default_week_key = current_week.week_key
    if not user.is_active:
        latest_wk = (
            await db.execute(
                select(WeeklyReport.week_key)
                .where(WeeklyReport.user_id == user.id)
                .order_by(WeeklyReport.week_start.desc(), WeeklyReport.submitted_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if latest_wk is not None:
            default_week_key = latest_wk

    tenure_end_year = (
        user.deactivated_at.astimezone(TZ_SHANGHAI).year
        if (not user.is_active and user.deactivated_at is not None)
        else None
    )

    waived_rows = (
        await db.execute(
            select(WaivedWeek.week_key, WaivedWeek.note).where(
                WaivedWeek.week_key.in_(week_keys)
            )
        )
    ).all()
    waived_by_week: dict[str, str | None] = {wk: note for wk, note in waived_rows}

    months_map: dict[str, list[TimelineWeekItem]] = defaultdict(list)
    for wi in sorted(year_weeks, key=lambda w: w.week_start, reverse=True):
        report = reports_by_week.get(wi.week_key)
        is_private = bool(report and report.visibility == ReportVisibility.PRIVATE)
        submitted = report is not None and not is_private
        is_waived = wi.week_key in waived_by_week
        waived_note = waived_by_week.get(wi.week_key)
        is_expected = (user.id in expected_by_week.get(wi.week_key, set())) and not is_waived
        months_map[wi.bucket_year_month].append(
            TimelineWeekItem(
                week_key=wi.week_key,
                week_start=wi.week_start,
                week_end=wi.week_end,
                bucket_year_month=wi.bucket_year_month,
                submitted=submitted,
                is_private=is_private,
                is_waived=is_waived,
                waived_note=waived_note,
                expected=is_expected,
                status=report.status if submitted else None,
                due_tag=(
                    "Waived"
                    if (is_waived and not submitted)
                    else student_week_due_tag(
                        week_info=wi,
                        submitted=submitted,
                        expected=is_expected,
                        current_week_start=current_week.week_start,
                        now_dt=now_cst,
                    )
                ),
                has_reminder=(not submitted and not is_waived and wi.week_key in reminded_weeks),
                seen_by_admin=bool(report.seen_by_admin) if submitted else False,
                request_resolved=bool(report.request_resolved) if submitted else False,
                edited_after_seen=_is_edited_after_seen(report) if submitted else False,
            )
        )

    month_groups = [
        TimelineMonthGroup(
            year_month=ym,
            label=format_month_label(ym),
            weeks=months_map[ym],
        )
        for ym in sorted(months_map.keys(), reverse=True)
    ]

    joined_cst = user.joined_at.astimezone(TZ_SHANGHAI)
    tenure_months = max(
        0,
        (now_cst.year - joined_cst.year) * 12 + (now_cst.month - joined_cst.month),
    )

    return StudentTimelineOut(
        year=target_year,
        available_years=available_years,
        current_week_key=current_week.week_key,
        default_week_key=default_week_key,
        tenure_end_year=tenure_end_year,
        months=month_groups,
        joined_at=user.joined_at,
        lab_tenure_months=tenure_months,
        logged_weeks_total=logged_weeks_total,
        logged_weeks_year=logged_weeks_year,
        is_read_only=not user.is_active,
    )


async def build_student_week_detail(
    db: AsyncSession,
    *,
    user: User,
    week_info: WeekInfo,
) -> StudentWeekDetailOut:
    now_cst = now_shanghai()
    current_week = week_info_for_date(now_cst.date())
    report = (
        await db.execute(
            select(WeeklyReport).where(
                WeeklyReport.user_id == user.id,
                WeeklyReport.week_key == week_info.week_key,
            )
        )
    ).scalar_one_or_none()
    reminder = (
        await db.execute(
            select(ReportReminder).where(
                ReportReminder.user_id == user.id,
                ReportReminder.week_key == week_info.week_key,
            )
        )
    ).scalar_one_or_none()
    expected_by_week = await expected_reporter_ids_by_week(
        db, [week_info.week_key], restrict_user_ids={user.id}
    )
    is_expected = user.id in expected_by_week.get(week_info.week_key, set())

    in_window = is_within_student_window(week_info.week_key, now_cst)
    report_out = await build_weekly_report_out(db, report) if report else None

    return StudentWeekDetailOut(
        week_key=week_info.week_key,
        week_start=week_info.week_start,
        week_end=week_info.week_end,
        bucket_year_month=week_info.bucket_year_month,
        due_tag=student_week_due_tag(
            week_info=week_info,
            submitted=report is not None,
            expected=is_expected,
            current_week_start=current_week.week_start,
            now_dt=now_cst,
        ),
        has_reminder=(reminder is not None and report is None),
        reminded_at=reminder.created_at if (reminder is not None and report is None) else None,
        can_edit=bool(user.is_active and in_window),
        is_within_window=in_window,
        report=report_out,
    )


async def build_student_month_summary_view(
    db: AsyncSession,
    *,
    user: User,
    year_month: str,
) -> StudentMonthSummaryOut:
    now_cst = now_shanghai()
    month_weeks = month_weeks_for_year_month(year_month)
    week_keys = [wi.week_key for wi in month_weeks]

    reports = (
        await db.execute(
            select(WeeklyReport).where(
                WeeklyReport.user_id == user.id,
                WeeklyReport.bucket_year_month == year_month,
            )
        )
    ).scalars().all()
    reports_by_week = {r.week_key: r for r in reports}
    reports_by_id = {r.id: r for r in reports}

    reminded_weeks: set[str] = set()
    expected_weeks: set[str] = set()
    if week_keys:
        reminded_weeks = set(
            (
                await db.execute(
                    select(ReportReminder.week_key).where(
                        ReportReminder.user_id == user.id,
                        ReportReminder.week_key.in_(week_keys),
                    )
                )
            )
            .scalars()
            .all()
        )
        expected_by_week = await expected_reporter_ids_by_week(
            db, week_keys, restrict_user_ids={user.id}
        )
        expected_weeks = {wk for wk, uids in expected_by_week.items() if user.id in uids}

    project_updates_with_titles: list[tuple[ProjectUpdate, WeeklyReport, str]] = []
    feedback_with_authors: list[tuple[ReportFeedback, WeeklyReport, str]] = []
    if reports_by_id:
        pu_rows = (
            await db.execute(
                select(ProjectUpdate, Project.title)
                .join(Project, Project.id == ProjectUpdate.project_id)
                .where(ProjectUpdate.report_id.in_(reports_by_id.keys()))
            )
        ).all()
        project_updates_with_titles = [
            (pu, reports_by_id[pu.report_id], title) for pu, title in pu_rows
        ]
        fb_rows = (
            await db.execute(
                select(ReportFeedback, User.name)
                .join(User, User.id == ReportFeedback.author_id)
                .where(ReportFeedback.report_id.in_(reports_by_id.keys()))
            )
        ).all()
        feedback_with_authors = [
            (fb, reports_by_id[fb.report_id], author_name) for fb, author_name in fb_rows
        ]

    payload = build_student_month_summary(
        year_month=year_month,
        month_weeks=month_weeks,
        reports_by_week=reports_by_week,
        project_updates_with_titles=project_updates_with_titles,
        feedback_with_authors=feedback_with_authors,
        now_dt=now_cst,
        reminded_weeks=reminded_weeks,
        expected_weeks=expected_weeks,
        user_name=user.name,
    )
    return StudentMonthSummaryOut(**payload)


async def build_student_export_data(
    db: AsyncSession,
    *,
    user: User,
) -> dict[str, Any]:
    reports = list(
        (
            await db.execute(
                select(WeeklyReport)
                .where(WeeklyReport.user_id == user.id)
                .order_by(WeeklyReport.week_start.asc(), WeeklyReport.submitted_at.asc())
            )
        )
        .scalars()
        .all()
    )
    updates_out_map, _, feedback_out_map, users_map = await load_reports_details(db, reports)
    serialized_reports = [
        _to_weekly_report_out(r, updates_out_map, feedback_out_map, users_map).model_dump(
            mode="json"
        )
        for r in reports
    ]
    return {
        "exported_at": now_shanghai().isoformat(),
        "user": {
            "id": str(user.id),
            "name": user.name,
            "email": user.email,
            "role": user.role.value,
            "is_active": user.is_active,
            "enrolled_year": user.enrolled_year,
            "cohort_year": user.cohort_year,
            "degree_track": user.degree_track,
            "joined_at": user.joined_at.isoformat(),
        },
        "report_count": len(serialized_reports),
        "reports": serialized_reports,
    }


def render_student_export_markdown(data: dict[str, Any]) -> str:
    user_info = data["user"]
    lines: list[str] = [
        f"# Research Progress History — {user_info['name']}",
        "",
        f"- **Email:** {user_info['email']}",
        f"- **Status:** {'Active' if user_info['is_active'] else 'Alumni (Read-Only)'}",
    ]
    if user_info.get("degree_track"):
        lines.append(f"- **Program / Track:** {user_info['degree_track']}")
    if user_info.get("enrolled_year") or user_info.get("cohort_year"):
        lines.append(
            f"- **Cohort:** {user_info.get('enrolled_year') or '?'}–{user_info.get('cohort_year') or '?'}"
        )
    lines.append(f"- **Exported At:** {data['exported_at']}")
    lines.append(f"- **Total Reports:** {data['report_count']}")
    lines.append("")

    if not data["reports"]:
        lines.append("_No weekly reports logged yet._")
        lines.append("")
        return "\n".join(lines)

    for rep in data["reports"]:
        lines.append(
            f"## {rep['week_key']} ({rep['week_start']} to {rep['week_end']}) — {rep['status']}"
        )
        lines.append("")
        lines.append(f"**Overall Progress:** {rep['overall_text']}")
        if rep.get("blocker_text"):
            resolved_tag = "Resolved" if rep.get("request_resolved") else "Open"
            lines.append(f"**PI Request ({resolved_tag}):** {rep['blocker_text']}")
        if rep.get("next_goal_text"):
            lines.append(f"**Next Week's Goal:** {rep['next_goal_text']}")
        if rep.get("project_updates"):
            lines.append("")
            lines.append("### Project Updates")
            for pu in rep["project_updates"]:
                lines.append(f"- **{pu['project_title']}** ({pu['stage_label']}): {pu['body_text']}")
        if rep.get("feedback"):
            lines.append("")
            lines.append("### PI Feedback")
            for fb in rep["feedback"]:
                lines.append(f"- **{fb['author_name']}** ({fb['created_at']}): {fb['body_text']}")
        lines.append("")

    return "\n".join(lines)


async def build_admin_timeline(
    db: AsyncSession,
    *,
    year: int | None,
) -> AdminTimelineOut:
    now_cst = now_shanghai()
    current_week = week_info_for_date(now_cst.date())
    max_start = current_week.week_start + timedelta(days=7)
    max_week = week_info_for_date(max_start)
    max_year = max(current_week.bucket_year, max_week.bucket_year)
    target_year = year if year is not None else current_week.bucket_year

    available_years = await compute_available_years(
        db, user=None, current_year=max_year
    )
    active_tracked_members = int(
        (
            await db.execute(
                select(func.count(User.id)).where(
                    User.is_active.is_(True),
                    User.participates_in_reports.is_(True),
                )
            )
        ).scalar_one()
    )

    year_weeks = [wi for wi in weeks_for_year(target_year) if wi.week_start <= max_start]
    week_keys = [wi.week_key for wi in year_weeks]
    expected_by_week = await expected_reporter_ids_by_week(db, week_keys)
    waived_keys: set[str] = set()
    if week_keys:
        waived_keys = set(
            (
                await db.execute(
                    select(WaivedWeek.week_key).where(
                        WaivedWeek.week_key.in_(week_keys)
                    )
                )
            )
            .scalars()
            .all()
        )
        for wk in waived_keys:
            expected_by_week[wk] = set()

    submitted_ids_by_week: dict[str, set[UUID]] = defaultdict(set)
    open_need_pi_counts: dict[str, int] = defaultdict(int)
    if week_keys:
        report_rows = (
            await db.execute(
                select(
                    WeeklyReport.week_key,
                    WeeklyReport.user_id,
                    WeeklyReport.status,
                    WeeklyReport.request_resolved,
                ).where(
                    WeeklyReport.week_key.in_(week_keys),
                    WeeklyReport.visibility != ReportVisibility.PRIVATE,
                )
            )
        ).all()
        for wk, uid, rep_status, resolved in report_rows:
            submitted_ids_by_week[wk].add(uid)
            if rep_status == ReportStatus.NEED_PI and not resolved:
                open_need_pi_counts[wk] += 1

    months_map: dict[str, list[AdminTimelineWeekItem]] = defaultdict(list)
    for wi in sorted(year_weeks, key=lambda w: w.week_start, reverse=True):
        is_waived = wi.week_key in waived_keys
        exp_set = expected_by_week.get(wi.week_key, set())
        sub_ids = submitted_ids_by_week.get(wi.week_key, set())
        exp = len(exp_set)
        sub = len(exp_set & sub_ids)
        missing = len(exp_set - sub_ids)
        if is_waived:
            due_tag: str | None = "Waived"
        elif wi.week_start > current_week.week_start:
            due_tag = "Draft"
        elif missing > 0:
            due_tag = due_tag_for_week(wi.week_key, now_cst)
        else:
            due_tag = None
        months_map[wi.bucket_year_month].append(
            AdminTimelineWeekItem(
                week_key=wi.week_key,
                week_start=wi.week_start,
                week_end=wi.week_end,
                bucket_year_month=wi.bucket_year_month,
                expected_count=exp,
                submitted_count=sub,
                open_need_pi_count=open_need_pi_counts.get(wi.week_key, 0),
                due_tag=due_tag,
            )
        )

    month_groups = [
        AdminTimelineMonthGroup(
            year_month=ym,
            label=format_month_label(ym),
            weeks=months_map[ym],
        )
        for ym in sorted(months_map.keys(), reverse=True)
    ]

    return AdminTimelineOut(
        year=target_year,
        available_years=available_years,
        current_week_key=current_week.week_key,
        active_tracked_members=active_tracked_members,
        months=month_groups,
    )


def _member_urgency_key(row: MemberUpdateRowOut) -> tuple[int, str, str]:
    if not row.submitted or row.report is None:
        bucket = 4
    elif row.report.status == ReportStatus.NEED_PI and not row.report.request_resolved:
        bucket = 0
    elif row.report.status == ReportStatus.SLOW:
        bucket = 1
    elif row.report.status == ReportStatus.NEED_PI and row.report.request_resolved:
        bucket = 2
    else:
        bucket = 3
    return (bucket, row.user_name.lower(), str(row.user_id))


async def build_admin_week_overview(
    db: AsyncSession,
    *,
    week_info: WeekInfo,
) -> AdminWeekOverviewOut:
    wk = week_info.week_key
    waived_row = (
        await db.execute(select(WaivedWeek).where(WaivedWeek.week_key == wk))
    ).scalar_one_or_none()
    is_waived = waived_row is not None
    raw_expected_ids = await expected_reporter_ids_for_week(db, wk)
    effective_expected_ids = set() if is_waived else raw_expected_ids
    reports = list(
        (
            await db.execute(
                select(WeeklyReport).where(
                    WeeklyReport.week_key == wk,
                    WeeklyReport.visibility != ReportVisibility.PRIVATE,
                )
            )
        )
        .scalars()
        .all()
    )
    reports_by_user = {r.user_id: r for r in reports}
    displayed_ids = raw_expected_ids | set(reports_by_user.keys())

    displayed_users_map: dict[UUID, User] = {}
    if displayed_ids:
        displayed_users_map = {
            u.id: u
            for u in (
                await db.execute(select(User).where(User.id.in_(displayed_ids)))
            )
            .scalars()
            .all()
        }

    updates_out_map, updates_raw_map, feedback_out_map, report_users_map = (
        await load_reports_details(db, reports)
    )
    all_users_map = {**report_users_map, **displayed_users_map}

    # Load 4-week window reports and reporting periods in batch (zero N+1).
    window_infos = window_week_keys_ending_at(week_info, 4)
    window_keys = [wi.week_key for wi in window_infos]
    strip_reports_by_user: dict[UUID, dict[str, WeeklyReport]] = defaultdict(dict)
    expected_by_window_wk: dict[str, set[UUID]] = {w: set() for w in window_keys}
    reminders_by_user: dict[UUID, datetime] = {}

    if displayed_ids:
        strip_reports = (
            await db.execute(
                select(WeeklyReport).where(
                    WeeklyReport.user_id.in_(displayed_ids),
                    WeeklyReport.week_key.in_(window_keys),
                    WeeklyReport.visibility != ReportVisibility.PRIVATE,
                )
            )
        ).scalars().all()
        for sr in strip_reports:
            strip_reports_by_user[sr.user_id][sr.week_key] = sr

        expected_by_window_wk = await expected_reporter_ids_by_week(
            db, window_keys, restrict_user_ids=displayed_ids
        )
        window_waived_keys = set(
            (
                await db.execute(
                    select(WaivedWeek.week_key).where(
                        WaivedWeek.week_key.in_(window_keys)
                    )
                )
            )
            .scalars()
            .all()
        )
        for w_wk in window_waived_keys:
            expected_by_window_wk[w_wk] = set()
        reminder_rows = (
            await db.execute(
                select(ReportReminder).where(
                    ReportReminder.user_id.in_(displayed_ids),
                    ReportReminder.week_key == wk,
                )
            )
        ).scalars().all()
        reminders_by_user = {rem.user_id: rem.created_at for rem in reminder_rows}

    expected_weeks_by_user: dict[UUID, set[str]] = defaultdict(set)
    for w_key, uids in expected_by_window_wk.items():
        for uid in uids:
            expected_weeks_by_user[uid].add(w_key)

    lab_summary = build_lab_week_summary(
        week_key=wk,
        expected_ids=effective_expected_ids,
        reports=reports,
        users_by_id=all_users_map,
        project_updates_by_report=updates_raw_map,
    )

    # Needs Your Input: open and resolved NEED_PI reports (open first).
    need_pi_reports = [r for r in reports if r.status == ReportStatus.NEED_PI]
    need_pi_reports.sort(
        key=lambda r: (
            1 if r.request_resolved else 0,
            (all_users_map[r.user_id].name.lower() if r.user_id in all_users_map else ""),
        )
    )
    needs_your_input: list[NeedsYourInputItemOut] = []
    for report in need_pi_reports:
        author = all_users_map.get(report.user_id)
        seen_by = all_users_map.get(report.seen_by_id) if report.seen_by_id else None
        resolved_by = all_users_map.get(report.resolved_by_id) if report.resolved_by_id else None
        needs_your_input.append(
            NeedsYourInputItemOut(
                report_id=report.id,
                user_id=report.user_id,
                user_name=author.name if author else "Unknown Member",
                avatar_url=author.avatar_url if author else None,
                blocker_text=report.blocker_text or "",
                overall_text=report.overall_text,
                seen_by_admin=report.seen_by_admin,
                seen_by_id=report.seen_by_id,
                seen_by_name=seen_by.name if seen_by else None,
                request_resolved=report.request_resolved,
                request_resolved_at=report.request_resolved_at,
                resolved_by_id=report.resolved_by_id,
                resolved_by_name=resolved_by.name if resolved_by else None,
                submitted_at=report.submitted_at,
                updated_at=report.updated_at,
            )
        )

    member_rows: list[MemberUpdateRowOut] = []
    for uid in displayed_ids:
        member = displayed_users_map.get(uid)
        if member is None:
            continue
        report = reports_by_user.get(uid)
        strip_dict = build_student_4w_strip(
            window_week_keys=window_keys,
            reports_by_week=strip_reports_by_user.get(uid, {}),
            expected_weeks=expected_weeks_by_user.get(uid, set()),
        )
        reminded_at = (
            reminders_by_user.get(uid) if (report is None and not is_waived) else None
        )
        member_rows.append(
            MemberUpdateRowOut(
                user_id=member.id,
                user_name=member.name,
                email=member.email,
                avatar_url=member.avatar_url,
                is_active=member.is_active,
                participates_in_reports=member.participates_in_reports,
                enrolled_year=member.enrolled_year,
                cohort_year=member.cohort_year,
                degree_track=member.degree_track,
                expected_this_week=(uid in effective_expected_ids),
                submitted=(report is not None),
                has_reminder=(reminded_at is not None),
                reminded_at=reminded_at,
                report=(
                    _to_weekly_report_out(
                        report, updates_out_map, feedback_out_map, all_users_map
                    )
                    if report is not None
                    else None
                ),
                four_week_strip=strip_dict,
            )
        )

    member_rows.sort(key=_member_urgency_key)

    earlier_rows = (
        await db.execute(
            select(
                WeeklyReport.week_key,
                WeeklyReport.week_start,
                WeeklyReport.week_end,
                User.name,
            )
            .join(User, User.id == WeeklyReport.user_id)
            .where(
                WeeklyReport.week_start < week_info.week_start,
                WeeklyReport.status == ReportStatus.NEED_PI,
                WeeklyReport.request_resolved.is_(False),
                WeeklyReport.visibility != ReportVisibility.PRIVATE,
            )
            .order_by(WeeklyReport.week_start.desc(), User.name.asc(), User.id.asc())
        )
    ).all()
    earlier_grouped: dict[tuple[str, Any, Any], list[str]] = defaultdict(list)
    for e_wk, e_start, e_end, e_name in earlier_rows:
        earlier_grouped[(e_wk, e_start, e_end)].append(e_name)
    earlier_open_requests = [
        EarlierOpenRequestOut(
            week_key=e_wk,
            week_start=e_start,
            week_end=e_end,
            open_count=len(names),
            member_names=names,
        )
        for (e_wk, e_start, e_end), names in earlier_grouped.items()
    ]

    return AdminWeekOverviewOut(
        week_key=wk,
        week_start=week_info.week_start,
        week_end=week_info.week_end,
        bucket_year_month=week_info.bucket_year_month,
        is_waived=is_waived,
        waived_note=waived_row.note if waived_row is not None else None,
        lab_summary=lab_summary,
        earlier_open_requests=earlier_open_requests,
        needs_your_input=needs_your_input,
        member_updates=member_rows,
    )


async def build_admin_month_summary_view(
    db: AsyncSession,
    *,
    year_month: str,
) -> AdminMonthSummaryOut:
    month_weeks = month_weeks_for_year_month(year_month)
    week_keys = [wi.week_key for wi in month_weeks]
    expected_by_week = await expected_reporter_ids_by_week(db, week_keys)
    waived_keys: set[str] = set()
    if week_keys:
        waived_keys = set(
            (
                await db.execute(
                    select(WaivedWeek.week_key).where(
                        WaivedWeek.week_key.in_(week_keys)
                    )
                )
            )
            .scalars()
            .all()
        )
        for wk in waived_keys:
            expected_by_week[wk] = set()

    reports = list(
        (
            await db.execute(
                select(WeeklyReport).where(
                    WeeklyReport.bucket_year_month == year_month,
                    WeeklyReport.visibility != ReportVisibility.PRIVATE,
                )
            )
        )
        .scalars()
        .all()
    )
    reports_by_week: dict[str, list[WeeklyReport]] = defaultdict(list)
    reports_by_id: dict[UUID, WeeklyReport] = {}
    for report in reports:
        reports_by_week[report.week_key].append(report)
        reports_by_id[report.id] = report

    users_by_id: dict[UUID, User] = {}
    report_user_ids = {r.user_id for r in reports}
    if report_user_ids:
        users_by_id = {
            u.id: u
            for u in (
                await db.execute(select(User).where(User.id.in_(report_user_ids)))
            )
            .scalars()
            .all()
        }

    project_updates_with_context: list[tuple[ProjectUpdate, WeeklyReport, str, str]] = []
    if reports_by_id:
        pu_rows = (
            await db.execute(
                select(ProjectUpdate, Project.title, User.name)
                .join(Project, Project.id == ProjectUpdate.project_id)
                .join(WeeklyReport, WeeklyReport.id == ProjectUpdate.report_id)
                .join(User, User.id == WeeklyReport.user_id)
                .where(ProjectUpdate.report_id.in_(reports_by_id.keys()))
            )
        ).all()
        project_updates_with_context = [
            (pu, reports_by_id[pu.report_id], title, user_name)
            for pu, title, user_name in pu_rows
        ]

    payload = build_lab_month_summary(
        year_month=year_month,
        week_keys=week_keys,
        expected_by_week=expected_by_week,
        reports_by_week=reports_by_week,
        project_updates_with_context=project_updates_with_context,
        now_dt=now_shanghai(),
        users_by_id=users_by_id,
    )
    return AdminMonthSummaryOut(**payload)


async def build_admin_analytics(
    db: AsyncSession,
    *,
    weeks_window: int,
) -> AdminAnalyticsOut:
    now_cst = now_shanghai()
    current_week = week_info_for_date(now_cst.date())
    window_infos = window_week_keys_ending_at(current_week, weeks_window)
    week_keys = [wi.week_key for wi in window_infos]

    expected_by_week = await expected_reporter_ids_by_week(db, week_keys)
    waived_keys: set[str] = set()
    if week_keys:
        waived_keys = set(
            (
                await db.execute(
                    select(WaivedWeek.week_key).where(
                        WaivedWeek.week_key.in_(week_keys)
                    )
                )
            )
            .scalars()
            .all()
        )
        for wk in waived_keys:
            expected_by_week[wk] = set()
    reports = list(
        (
            await db.execute(
                select(WeeklyReport).where(
                    WeeklyReport.week_key.in_(week_keys),
                    WeeklyReport.visibility != ReportVisibility.PRIVATE,
                )
            )
        )
        .scalars()
        .all()
    )
    reports_by_user_week: dict[tuple[UUID, str], WeeklyReport] = {
        (r.user_id, r.week_key): r for r in reports
    }
    submitted_ids_by_week: dict[str, set[UUID]] = defaultdict(set)
    displayed_ids: set[UUID] = set()
    for uid_set in expected_by_week.values():
        displayed_ids |= uid_set
    for report in reports:
        displayed_ids.add(report.user_id)
        submitted_ids_by_week[report.week_key].add(report.user_id)

    users_map: dict[UUID, User] = {}
    if displayed_ids:
        users_map = {
            u.id: u
            for u in (
                await db.execute(select(User).where(User.id.in_(displayed_ids)))
            )
            .scalars()
            .all()
        }

    week_headers: list[AnalyticsWeekHeaderOut] = []
    total_expected = 0
    total_submitted = 0
    for wi in window_infos:
        exp_set = expected_by_week.get(wi.week_key, set())
        sub_ids = submitted_ids_by_week.get(wi.week_key, set())
        exp_c = len(exp_set)
        sub_c = len(exp_set & sub_ids)
        total_expected += exp_c
        total_submitted += sub_c
        week_headers.append(
            AnalyticsWeekHeaderOut(
                week_key=wi.week_key,
                week_start=wi.week_start,
                week_end=wi.week_end,
                expected_count=exp_c,
                submitted_count=sub_c,
            )
        )

    matrix_rows: list[AnalyticsMatrixRowOut] = []
    for member in sorted(
        users_map.values(),
        key=lambda u: (0 if u.is_active else 1, u.name.lower(), str(u.id)),
    ):
        cells = [
            AnalyticsMatrixCellOut(
                week_key=wi.week_key,
                expected=(member.id in expected_by_week.get(wi.week_key, set())),
                submitted=((member.id, wi.week_key) in reports_by_user_week),
                status=(
                    reports_by_user_week[(member.id, wi.week_key)].status
                    if (member.id, wi.week_key) in reports_by_user_week
                    else None
                ),
                request_resolved=(
                    reports_by_user_week[(member.id, wi.week_key)].request_resolved
                    if (member.id, wi.week_key) in reports_by_user_week
                    else False
                ),
                report_id=(
                    reports_by_user_week[(member.id, wi.week_key)].id
                    if (member.id, wi.week_key) in reports_by_user_week
                    else None
                ),
            )
            for wi in window_infos
        ]
        matrix_rows.append(
            AnalyticsMatrixRowOut(
                user_id=member.id,
                user_name=member.name,
                avatar_url=member.avatar_url,
                is_active=member.is_active,
                degree_track=member.degree_track,
                cohort_year=member.cohort_year,
                cells=cells,
            )
        )

    # Active projects overview table (batch loaded, zero N+1).
    active_projects = list(
        (
            await db.execute(
                select(Project)
                .where(Project.status == ProjectStatus.ACTIVE)
                .order_by(Project.updated_at.desc(), Project.title.asc())
            )
        )
        .scalars()
        .all()
    )
    active_project_rows: list[AnalyticsProjectRowOut] = []
    if active_projects:
        pids = [p.id for p in active_projects]
        members_map = await load_project_members_map(db, pids)
        stages_map = await load_active_stage_labels_map(db, pids)
        creators_map = await load_creator_names_map(db, [p.created_by for p in active_projects])

        cutoff_start = current_week.week_start - timedelta(days=21)
        counts_4w_rows = (
            await db.execute(
                select(ProjectUpdate.project_id, func.count(ProjectUpdate.id))
                .join(WeeklyReport, WeeklyReport.id == ProjectUpdate.report_id)
                .where(
                    ProjectUpdate.project_id.in_(pids),
                    WeeklyReport.week_start >= cutoff_start,
                    WeeklyReport.week_start <= current_week.week_start,
                    WeeklyReport.visibility != ReportVisibility.PRIVATE,
                )
                .group_by(ProjectUpdate.project_id)
            )
        ).all()
        counts_4w_map = {pid: int(cnt) for pid, cnt in counts_4w_rows}

        latest_rows = (
            await db.execute(
                select(
                    ProjectUpdate.project_id,
                    User.name,
                    WeeklyReport.week_key,
                )
                .ext(distinct_on(ProjectUpdate.project_id))
                .join(WeeklyReport, WeeklyReport.id == ProjectUpdate.report_id)
                .join(User, User.id == WeeklyReport.user_id)
                .where(
                    ProjectUpdate.project_id.in_(pids),
                    WeeklyReport.visibility != ReportVisibility.PRIVATE,
                )
                .order_by(
                    ProjectUpdate.project_id.asc(),
                    WeeklyReport.week_start.desc(),
                    ProjectUpdate.updated_at.desc(),
                    ProjectUpdate.created_at.desc(),
                )
            )
        ).all()
        latest_map: dict[UUID, tuple[str, str]] = {
            pid: (contributor_name, wk_key)
            for pid, contributor_name, wk_key in latest_rows
        }

        for project in active_projects:
            members = members_map.get(project.id, [])
            latest = latest_map.get(project.id)
            active_project_rows.append(
                AnalyticsProjectRowOut(
                    project_id=project.id,
                    title=project.title,
                    lead_names=format_lead_names(
                        members, fallback_creator_name=creators_map.get(project.created_by, "")
                    ),
                    active_stage_label=stages_map.get(project.id),
                    progress_value=project.progress_value,
                    direct_update_count_4w=counts_4w_map.get(project.id, 0),
                    latest_contributor=latest[0] if latest else None,
                    latest_week_key=latest[1] if latest else None,
                    member_count=len(members),
                )
            )

    avg_expected = round(total_expected / weeks_window, 2) if weeks_window else 0.0
    avg_submitted = round(total_submitted / weeks_window, 2) if weeks_window else 0.0
    avg_rate = round(total_submitted / total_expected, 4) if total_expected > 0 else 0.0

    return AdminAnalyticsOut(
        weeks_window=weeks_window,
        avg_submitted=avg_submitted,
        avg_expected=avg_expected,
        avg_submission_rate=avg_rate,
        weeks=week_headers,
        matrix=matrix_rows,
        active_projects=active_project_rows,
    )
