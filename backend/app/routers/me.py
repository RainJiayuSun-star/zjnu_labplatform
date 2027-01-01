import json
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import User
from app.schemas.reports import (
    ReportSaveRequest,
    StudentMonthSummaryOut,
    StudentTimelineOut,
    StudentWeekDetailOut,
    WeeklyReportOut,
)
from app.services.auth import allow_password_change_only_if_forced, require_active_user
from app.services.events import event_hub
from app.services.reports import (
    build_student_export_data,
    build_student_month_summary_view,
    build_student_timeline,
    build_student_week_detail,
    build_weekly_report_out,
    parse_week_key,
    parse_year_month,
    render_student_export_markdown,
    save_weekly_report,
)

router = APIRouter(prefix="/api/v1/me", tags=["me"])


@router.get("/timeline", response_model=StudentTimelineOut)
async def get_my_timeline(
    year: int | None = Query(default=None, ge=1990, le=2100),
    user: User = Depends(allow_password_change_only_if_forced),
    db: AsyncSession = Depends(get_db),
) -> StudentTimelineOut:
    return await build_student_timeline(db, user=user, year=year)


@router.get("/reports/{week_key}", response_model=StudentWeekDetailOut)
async def get_my_report(
    week_key: str,
    user: User = Depends(allow_password_change_only_if_forced),
    db: AsyncSession = Depends(get_db),
) -> StudentWeekDetailOut:
    week_info = parse_week_key(week_key)
    return await build_student_week_detail(db, user=user, week_info=week_info)


@router.put("/reports/{week_key}", response_model=WeeklyReportOut)
async def put_my_report(
    week_key: str,
    payload: ReportSaveRequest,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> WeeklyReportOut:
    week_info = parse_week_key(week_key)
    report = await save_weekly_report(
        db,
        user=user,
        week_info=week_info,
        payload=payload,
    )
    await db.commit()
    await db.refresh(report)
    event_hub.publish("report.updated", week_key=week_info.week_key)
    return await build_weekly_report_out(db, report)


@router.get("/months/{year_month}", response_model=StudentMonthSummaryOut)
async def get_my_month_summary(
    year_month: str,
    user: User = Depends(allow_password_change_only_if_forced),
    db: AsyncSession = Depends(get_db),
) -> StudentMonthSummaryOut:
    valid_ym = parse_year_month(year_month)
    return await build_student_month_summary_view(db, user=user, year_month=valid_ym)


@router.get("/export")
async def export_my_history(
    export_format: Literal["md", "json"] = Query(default="json", alias="format"),
    user: User = Depends(allow_password_change_only_if_forced),
    db: AsyncSession = Depends(get_db),
) -> Response:
    data = await build_student_export_data(db, user=user)
    if export_format == "md":
        content = render_student_export_markdown(data)
        return Response(
            content=content,
            media_type="text/markdown; charset=utf-8",
            headers={
                "Content-Disposition": 'attachment; filename="lab-history.md"',
                "X-Content-Type-Options": "nosniff",
            },
        )
    return Response(
        content=json.dumps(data, ensure_ascii=False, indent=2),
        media_type="application/json; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="lab-history.json"',
            "X-Content-Type-Options": "nosniff",
        },
    )
