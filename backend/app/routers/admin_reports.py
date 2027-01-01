from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import (
    ReportFeedback,
    ReportReminder,
    ReportStatus,
    ReportVisibility,
    User,
    WaivedWeek,
    WeeklyReport,
)
from app.schemas.admin import (
    AdminAnalyticsOut,
    AdminFeedbackCreateRequest,
    AdminMonthSummaryOut,
    AdminRemindRequest,
    AdminRemindResponse,
    AdminResolvePatchRequest,
    AdminSeenPatchRequest,
    AdminTimelineOut,
    AdminWaiveWeekRequest,
    AdminWeekOverviewOut,
)
from app.schemas.reports import WeeklyReportOut
from app.services.audit import record_audit
from app.services.auth import require_active_admin
from app.services.events import event_hub
from app.services.reports import (
    build_admin_analytics,
    build_admin_month_summary_view,
    build_admin_timeline,
    build_admin_week_overview,
    build_weekly_report_out,
    get_report_or_404,
    parse_week_key,
    parse_year_month,
    serialize_report_audit,
)
from app.services.users import expected_reporter_ids_for_week

router = APIRouter(prefix="/api/v1/admin", tags=["admin-reports"])


@router.get("/timeline", response_model=AdminTimelineOut)
async def get_admin_timeline(
    year: int | None = Query(default=None, ge=1990, le=2100),
    _: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminTimelineOut:
    return await build_admin_timeline(db, year=year)


@router.get("/weeks/{week_key}", response_model=AdminWeekOverviewOut)
async def get_admin_week_overview(
    week_key: str,
    _: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminWeekOverviewOut:
    week_info = parse_week_key(week_key)
    return await build_admin_week_overview(db, week_info=week_info)


@router.put("/weeks/{week_key}/waive", response_model=AdminWeekOverviewOut)
async def set_week_waived(
    week_key: str,
    payload: AdminWaiveWeekRequest,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminWeekOverviewOut:
    week_info = parse_week_key(week_key)
    wk = week_info.week_key
    existing = await db.get(WaivedWeek, wk)
    cleaned_note = (payload.note or "").strip() or None

    if payload.waived:
        if existing is None:
            db.add(WaivedWeek(week_key=wk, note=cleaned_note, waived_by=admin.id))
        else:
            existing.note = cleaned_note
            existing.waived_by = admin.id
            existing.waived_at = datetime.now(timezone.utc)
        record_audit(
            db,
            actor_id=admin.id,
            action="week.waive",
            entity_type="waived_week",
            entity_id=admin.id,
            before={"week_key": wk, "waived": existing is not None},
            after={"week_key": wk, "waived": True, "note": cleaned_note},
        )
    elif existing is not None:
        await db.delete(existing)
        record_audit(
            db,
            actor_id=admin.id,
            action="week.unwaive",
            entity_type="waived_week",
            entity_id=admin.id,
            before={"week_key": wk, "waived": True, "note": existing.note},
            after={"week_key": wk, "waived": False},
        )

    await db.commit()
    event_hub.publish("report.updated", week_key=wk)
    return await build_admin_week_overview(db, week_info=week_info)


@router.get("/months/{year_month}", response_model=AdminMonthSummaryOut)
async def get_admin_month_summary(
    year_month: str,
    _: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminMonthSummaryOut:
    valid_ym = parse_year_month(year_month)
    return await build_admin_month_summary_view(db, year_month=valid_ym)


@router.patch("/reports/{report_id}/seen", response_model=WeeklyReportOut)
async def patch_report_seen(
    report_id: UUID,
    payload: AdminSeenPatchRequest,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> WeeklyReportOut:
    report = await get_report_or_404(db, report_id, for_update=True)
    before = serialize_report_audit(report)

    if payload.seen:
        report.seen_by_admin = True
        report.seen_at = datetime.now(timezone.utc)
        report.seen_by_id = admin.id
    else:
        report.seen_by_admin = False
        report.seen_at = None
        report.seen_by_id = None

    await db.flush()
    record_audit(
        db,
        actor_id=admin.id,
        action="report.seen",
        entity_type="weekly_report",
        entity_id=report.id,
        before=before,
        after=serialize_report_audit(report),
    )
    await db.commit()
    await db.refresh(report)
    return await build_weekly_report_out(db, report)


@router.patch("/reports/{report_id}/resolve", response_model=WeeklyReportOut)
async def patch_report_resolve(
    report_id: UUID,
    payload: AdminResolvePatchRequest,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> WeeklyReportOut:
    report = await get_report_or_404(db, report_id, for_update=True)
    if report.status != ReportStatus.NEED_PI:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only NEED_PI reports can be resolved or reopened",
        )

    before = serialize_report_audit(report)
    if payload.resolved:
        report.request_resolved = True
        report.request_resolved_at = datetime.now(timezone.utc)
        report.resolved_by_id = admin.id
    else:
        report.request_resolved = False
        report.request_resolved_at = None
        report.resolved_by_id = None

    await db.flush()
    record_audit(
        db,
        actor_id=admin.id,
        action="report.resolve",
        entity_type="weekly_report",
        entity_id=report.id,
        before=before,
        after=serialize_report_audit(report),
    )
    await db.commit()
    await db.refresh(report)
    return await build_weekly_report_out(db, report)


@router.post("/reports/{report_id}/feedback", response_model=WeeklyReportOut)
async def post_report_feedback(
    report_id: UUID,
    payload: AdminFeedbackCreateRequest,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> WeeklyReportOut:
    report = await get_report_or_404(db, report_id, for_update=True)
    before = serialize_report_audit(report)
    now_utc = datetime.now(timezone.utc)

    fb = ReportFeedback(
        report_id=report.id,
        author_id=admin.id,
        body_text=payload.body_text,
        created_at=now_utc,
    )
    db.add(fb)

    report.seen_by_admin = True
    report.seen_at = now_utc
    report.seen_by_id = admin.id

    if payload.also_resolve and report.status == ReportStatus.NEED_PI:
        report.request_resolved = True
        report.request_resolved_at = now_utc
        report.resolved_by_id = admin.id

    await db.flush()
    record_audit(
        db,
        actor_id=admin.id,
        action="report.feedback",
        entity_type="weekly_report",
        entity_id=report.id,
        before=before,
        after={
            **serialize_report_audit(report),
            "feedback_id": str(fb.id),
            "feedback_body_text": fb.body_text,
            "also_resolve": payload.also_resolve,
        },
    )
    await db.commit()
    await db.refresh(report)
    return await build_weekly_report_out(db, report)


@router.post("/weeks/{week_key}/remind", response_model=AdminRemindResponse)
async def post_week_reminders(
    week_key: str,
    payload: AdminRemindRequest | None = None,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminRemindResponse:
    week_info = parse_week_key(week_key)
    wk = week_info.week_key
    if await db.get(WaivedWeek, wk) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This week is waived; reminders are disabled",
        )
    expected_ids = await expected_reporter_ids_for_week(db, wk)
    submitted_ids = set(
        (
            await db.execute(
                select(WeeklyReport.user_id).where(
                    WeeklyReport.week_key == wk,
                    WeeklyReport.visibility != ReportVisibility.PRIVATE,
                )
            )
        )
        .scalars()
        .all()
    )

    skipped_submitted: list[UUID] = []
    if payload is not None and payload.user_id is not None:
        target_id = payload.user_id
        if target_id in submitted_ids:
            skipped_submitted.append(target_id)
            target_ids: set[UUID] = set()
        elif target_id not in expected_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="User is not an expected reporter for this week",
            )
        else:
            target_ids = {target_id}
    else:
        target_ids = expected_ids - submitted_ids

    reminded: list[UUID] = []
    already_reminded: list[UUID] = []
    if target_ids:
        now_utc = datetime.now(timezone.utc)
        for uid in sorted(target_ids, key=str):
            stmt = (
                pg_insert(ReportReminder)
                .values(
                    user_id=uid,
                    week_key=wk,
                    reminded_by=admin.id,
                    created_at=now_utc,
                )
                .on_conflict_do_nothing(index_elements=["user_id", "week_key"])
                .returning(ReportReminder.id, ReportReminder.user_id)
            )
            inserted = (await db.execute(stmt)).first()
            if inserted is None:
                already_reminded.append(uid)
                continue
            rem_id, inserted_uid = inserted
            record_audit(
                db,
                actor_id=admin.id,
                action="report.remind",
                entity_type="report_reminder",
                entity_id=rem_id,
                before=None,
                after={
                    "user_id": str(inserted_uid),
                    "week_key": wk,
                    "reminded_by": str(admin.id),
                },
            )
            reminded.append(inserted_uid)

    if reminded:
        await db.commit()

    return AdminRemindResponse(
        week_key=wk,
        reminded_user_ids=reminded,
        already_reminded_user_ids=already_reminded,
        skipped_submitted_user_ids=skipped_submitted,
        count_created=len(reminded),
    )


@router.get("/analytics", response_model=AdminAnalyticsOut)
async def get_admin_analytics(
    weeks: int = Query(default=8),
    _: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminAnalyticsOut:
    if weeks not in (4, 8):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="weeks must be 4 or 8",
        )
    return await build_admin_analytics(db, weeks_window=weeks)
