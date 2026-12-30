"""Deterministic fixed-format summary engine (v1).

Phase 2 LLM plug-in seam: replace or augment these functions with a cached
domestic OpenAI-compatible adapter (DeepSeek / Qwen / Ollama) without altering
API contracts or frontend components.
"""

from collections.abc import Sequence
from datetime import date, datetime
from typing import Any
from uuid import UUID

from app.models import ProjectUpdate, ReportFeedback, ReportStatus, User, WeeklyReport
from app.services.calendar import (
    WeekInfo,
    due_tag_for_week,
    week_info_for_now,
    week_info_from_key,
)


def format_month_label(year_month: str) -> str:
    year_str, month_str = year_month.split("-", 1)
    return date(int(year_str), int(month_str), 1).strftime("%B %Y")


def _truncate_text(text: str, max_chars: int = 120) -> str:
    collapsed = " ".join(text.split())
    if len(collapsed) <= max_chars:
        return collapsed
    return collapsed[: max_chars - 1].rstrip() + "…"


def student_week_due_tag(
    *,
    week_info: WeekInfo,
    submitted: bool,
    expected: bool,
    current_week_start: date,
    now_dt: datetime | None,
) -> str | None:
    if submitted:
        return None
    if not expected and week_info.week_start <= current_week_start:
        return None
    return due_tag_for_week(week_info.week_key, now_dt)


def _build_overall_updates(
    reports: Sequence[WeeklyReport],
    *,
    user_name_for: Any,
) -> list[dict[str, Any]]:
    entries: list[tuple[tuple[date, str, datetime, str], dict[str, Any]]] = []
    for report in reports:
        if not report.overall_text or not report.overall_text.strip():
            continue
        user_name = user_name_for(report.user_id)
        sort_key = (
            report.week_start,
            user_name.lower(),
            report.submitted_at,
            str(report.id),
        )
        entries.append(
            (
                sort_key,
                {
                    "report_id": report.id,
                    "week_key": report.week_key,
                    "week_start": report.week_start,
                    "week_end": report.week_end,
                    "user_id": report.user_id,
                    "user_name": user_name,
                    "status": report.status,
                    "request_resolved": report.request_resolved,
                    "overall_text": report.overall_text,
                },
            )
        )
    entries.sort(key=lambda pair: pair[0])
    return [payload for _, payload in entries]


def _is_edited_after_seen(report: WeeklyReport) -> bool:
    return bool(
        report.seen_by_admin
        and report.seen_at is not None
        and report.updated_at is not None
        and report.updated_at > report.seen_at
    )


def _count_statuses(reports: Sequence[WeeklyReport]) -> dict[str, int]:
    on_track = 0
    slow = 0
    need_pi = 0
    open_need_pi = 0
    resolved_need_pi = 0
    for report in reports:
        if report.status == ReportStatus.ON_TRACK:
            on_track += 1
        elif report.status == ReportStatus.SLOW:
            slow += 1
        elif report.status == ReportStatus.NEED_PI:
            need_pi += 1
            if report.request_resolved:
                resolved_need_pi += 1
            else:
                open_need_pi += 1
    return {
        "on_track": on_track,
        "slow": slow,
        "need_pi": need_pi,
        "open_need_pi": open_need_pi,
        "resolved_need_pi": resolved_need_pi,
    }


def build_lab_week_summary(
    *,
    week_key: str,
    expected_ids: set[UUID],
    reports: Sequence[WeeklyReport],
    users_by_id: dict[UUID, User],
    project_updates_by_report: dict[UUID, list[tuple[ProjectUpdate, str]]],
) -> dict[str, Any]:
    submitted_ids = {r.user_id for r in reports}
    expected_submitted_ids = expected_ids & submitted_ids
    extra_submitted_count = len(submitted_ids - expected_ids)
    status_counts = _count_statuses(reports)
    expected_count = len(expected_ids)
    submitted_count = len(reports)
    expected_submitted_count = len(expected_submitted_ids)
    missing_count = len(expected_ids - submitted_ids)

    if expected_count > 0:
        coverage_text = f"Based on {expected_submitted_count} of {expected_count} submitted reports"
        if extra_submitted_count > 0:
            extra_noun = "report" if extra_submitted_count == 1 else "reports"
            coverage_text = f"{coverage_text} (+{extra_submitted_count} additional {extra_noun})"
    else:
        noun = "report" if submitted_count == 1 else "reports"
        coverage_text = f"Based on {submitted_count} submitted {noun}"

    # Attention items own SLOW reports only (open NEED_PI belongs to Needs Your Input).
    attention_candidates = [
        r for r in reports if r.status == ReportStatus.SLOW and not r.request_resolved
    ]
    attention_candidates.sort(
        key=lambda r: (
            users_by_id[r.user_id].name.lower() if r.user_id in users_by_id else ""
        )
    )
    attention_items: list[dict[str, Any]] = []
    for report in attention_candidates:
        user = users_by_id.get(report.user_id)
        user_name = user.name if user else "Unknown Member"
        attention_items.append(
            {
                "user_id": report.user_id,
                "user_name": user_name,
                "report_id": report.id,
                "status": report.status,
                "request_resolved": report.request_resolved,
                "summary_text": _truncate_text(report.overall_text),
            }
        )

    # Group direct project updates for this week by project.
    grouped_projects: dict[UUID, dict[str, Any]] = {}
    for report in sorted(
        reports,
        key=lambda r: (users_by_id[r.user_id].name.lower() if r.user_id in users_by_id else ""),
    ):
        author = users_by_id.get(report.user_id)
        author_name = author.name if author else "Unknown Member"
        for pu, project_title in project_updates_by_report.get(report.id, []):
            entry = grouped_projects.get(pu.project_id)
            if entry is None:
                entry = {
                    "project_id": pu.project_id,
                    "project_title": project_title,
                    "contributors": [],
                    "contributor_ids": [],
                    "seen_contributor_ids": set(),
                    "stage_labels": [],
                    "seen_stage_labels": set(),
                    "update_count": 0,
                }
                grouped_projects[pu.project_id] = entry
            if report.user_id not in entry["seen_contributor_ids"]:
                entry["seen_contributor_ids"].add(report.user_id)
                entry["contributor_ids"].append(report.user_id)
                entry["contributors"].append(author_name)
            if pu.stage_label and pu.stage_label not in entry["seen_stage_labels"]:
                entry["seen_stage_labels"].add(pu.stage_label)
                entry["stage_labels"].append(pu.stage_label)
            entry["update_count"] += 1

    project_activity: list[dict[str, Any]] = []
    for entry in sorted(
        grouped_projects.values(),
        key=lambda item: (-item["update_count"], item["project_title"].lower()),
    ):
        contributors_str = ", ".join(entry["contributors"])
        count = entry["update_count"]
        update_word = "update" if count == 1 else "updates"
        stages_str = ", ".join(entry["stage_labels"])
        if stages_str:
            summary_text = f"({contributors_str}): {count} {update_word} logged — {stages_str}"
        else:
            summary_text = f"({contributors_str}): {count} {update_word} logged"
        project_activity.append(
            {
                "project_id": entry["project_id"],
                "project_title": entry["project_title"],
                "contributors": entry["contributors"],
                "contributor_ids": entry["contributor_ids"],
                "stage_labels": entry["stage_labels"],
                "update_count": count,
                "summary_text": summary_text,
            }
        )

    return {
        "week_key": week_key,
        "coverage_text": coverage_text,
        "counts": {
            "expected": expected_count,
            "submitted": submitted_count,
            **status_counts,
            "missing": missing_count,
        },
        "attention_items": attention_items,
        "project_activity": project_activity,
    }


def build_student_4w_strip(
    *,
    window_week_keys: Sequence[str],
    reports_by_week: dict[str, WeeklyReport],
    expected_weeks: set[str] | None = None,
) -> dict[str, Any]:
    dots: list[dict[str, Any]] = []
    submitted_count = 0
    on_track_count = 0
    slow_count = 0
    need_pi_count = 0

    for wk in window_week_keys:
        report = reports_by_week.get(wk)
        is_expected = expected_weeks is None or wk in expected_weeks
        if report is not None:
            submitted_count += 1
            if report.status == ReportStatus.ON_TRACK:
                on_track_count += 1
            elif report.status == ReportStatus.SLOW:
                slow_count += 1
            elif report.status == ReportStatus.NEED_PI:
                need_pi_count += 1
            dots.append(
                {
                    "week_key": wk,
                    "submitted": True,
                    "status": report.status,
                    "request_resolved": report.request_resolved,
                    "expected": is_expected,
                }
            )
        else:
            dots.append(
                {
                    "week_key": wk,
                    "submitted": False,
                    "status": None,
                    "request_resolved": False,
                    "expected": is_expected,
                }
            )

    window_size = len(window_week_keys)
    parts: list[str] = []
    if on_track_count:
        parts.append(f"{on_track_count} On Track")
    if slow_count:
        parts.append(f"{slow_count} Slow")
    if need_pi_count:
        parts.append(f"{need_pi_count} Need PI")

    summary_text = f"{submitted_count} of {window_size} submitted"
    if parts:
        summary_text = f"{summary_text} · {', '.join(parts)}"

    return {
        "dots": dots,
        "submitted_count": submitted_count,
        "window_size": window_size,
        "on_track_count": on_track_count,
        "slow_count": slow_count,
        "need_pi_count": need_pi_count,
        "summary_text": summary_text,
    }


def build_student_month_summary(
    *,
    year_month: str,
    month_weeks: Sequence[WeekInfo],
    reports_by_week: dict[str, WeeklyReport],
    project_updates_with_titles: Sequence[tuple[ProjectUpdate, WeeklyReport, str]],
    feedback_with_authors: Sequence[tuple[ReportFeedback, WeeklyReport, str]],
    now_dt: datetime | None = None,
    reminded_weeks: set[str] | None = None,
    expected_weeks: set[str] | None = None,
    user_name: str = "",
) -> dict[str, Any]:
    reminded = reminded_weeks or set()
    current_week = week_info_for_now(now_dt)
    ordered_weeks_desc = sorted(month_weeks, key=lambda w: w.week_start, reverse=True)
    week_items: list[dict[str, Any]] = []
    month_reports: list[WeeklyReport] = []
    submitted_week_keys: list[str] = []

    for wi in ordered_weeks_desc:
        report = reports_by_week.get(wi.week_key)
        submitted = report is not None
        is_expected = expected_weeks is None or wi.week_key in expected_weeks
        if report is not None:
            month_reports.append(report)
            submitted_week_keys.append(wi.week_key)
        week_items.append(
            {
                "week_key": wi.week_key,
                "week_start": wi.week_start,
                "week_end": wi.week_end,
                "bucket_year_month": wi.bucket_year_month,
                "submitted": submitted,
                "expected": is_expected,
                "status": report.status if report else None,
                "due_tag": student_week_due_tag(
                    week_info=wi,
                    submitted=submitted,
                    expected=is_expected,
                    current_week_start=current_week.week_start,
                    now_dt=now_dt,
                ),
                "has_reminder": (not submitted and wi.week_key in reminded),
                "seen_by_admin": bool(report.seen_by_admin) if report else False,
                "request_resolved": bool(report.request_resolved) if report else False,
                "edited_after_seen": _is_edited_after_seen(report) if report else False,
            }
        )

    counts = _count_statuses(month_reports)
    due_weeks = [
        wi
        for wi in ordered_weeks_desc
        if wi.week_start <= current_week.week_start
        and (expected_weeks is None or wi.week_key in expected_weeks)
    ]
    total_weeks = len(due_weeks)
    submitted_weeks = len(submitted_week_keys)
    missing_weeks = sum(1 for wi in due_weeks if wi.week_key not in reports_by_week)

    overall_updates_out = _build_overall_updates(
        month_reports,
        user_name_for=lambda _uid: user_name,
    )

    ordered_updates = sorted(
        project_updates_with_titles,
        key=lambda row: (row[1].week_start, row[0].created_at, str(row[0].id)),
    )
    project_updates_out = [
        {
            "report_id": report.id,
            "week_key": report.week_key,
            "project_id": pu.project_id,
            "project_title": project_title,
            "stage_label": pu.stage_label,
            "body_text": pu.body_text,
            "user_id": report.user_id,
            "user_name": None,
            "created_at": pu.created_at,
        }
        for pu, report, project_title in ordered_updates
    ]

    ordered_feedback = sorted(
        feedback_with_authors,
        key=lambda row: (row[1].week_start, row[0].created_at, str(row[0].id)),
    )
    feedback_out = [
        {
            "id": fb.id,
            "report_id": report.id,
            "week_key": report.week_key,
            "author_id": fb.author_id,
            "author_name": author_name,
            "body_text": fb.body_text,
            "created_at": fb.created_at,
        }
        for fb, report, author_name in ordered_feedback
    ]

    return {
        "year_month": year_month,
        "label": format_month_label(year_month),
        "total_weeks": total_weeks,
        "submitted_weeks": submitted_weeks,
        "counts": {
            "on_track": counts["on_track"],
            "slow": counts["slow"],
            "need_pi": counts["need_pi"],
            "missing": missing_weeks,
        },
        "submitted_week_keys": submitted_week_keys,
        "weeks": week_items,
        "overall_updates": overall_updates_out,
        "project_updates": project_updates_out,
        "feedback": feedback_out,
    }


def build_lab_month_summary(
    *,
    year_month: str,
    week_keys: Sequence[str],
    expected_by_week: dict[str, set[UUID]],
    reports_by_week: dict[str, list[WeeklyReport]],
    project_updates_with_context: Sequence[tuple[ProjectUpdate, WeeklyReport, str, str]],
    now_dt: datetime | None = None,
    users_by_id: dict[UUID, User] | None = None,
) -> dict[str, Any]:
    current_week = week_info_for_now(now_dt)
    ordered_week_keys = sorted(week_keys)
    week_stats: list[dict[str, Any]] = []
    all_reports: list[WeeklyReport] = []
    total_expected = 0
    total_expected_submitted = 0
    total_submitted = 0
    total_missing = 0
    num_due_weeks = 0

    for wk in ordered_week_keys:
        wk_info = week_info_from_key(wk)
        is_future = wk_info.week_start > current_week.week_start
        wk_expected = expected_by_week.get(wk, set())
        wk_reports = reports_by_week.get(wk, [])
        wk_submitted_ids = {r.user_id for r in wk_reports}
        wk_expected_submitted_count = len(wk_expected & wk_submitted_ids)
        wk_counts = _count_statuses(wk_reports)

        all_reports.extend(wk_reports)
        total_submitted += len(wk_reports)
        if is_future:
            wk_missing = 0
        else:
            wk_missing = len(wk_expected - wk_submitted_ids)
            total_expected += len(wk_expected)
            total_expected_submitted += wk_expected_submitted_count
            total_missing += wk_missing
            num_due_weeks += 1

        week_stats.append(
            {
                "week_key": wk,
                "expected_count": len(wk_expected),
                "submitted_count": wk_expected_submitted_count,
                "on_track": wk_counts["on_track"],
                "slow": wk_counts["slow"],
                "need_pi": wk_counts["need_pi"],
                "missing": wk_missing,
            }
        )

    agg_counts = _count_statuses(all_reports)
    avg_expected = round(total_expected / num_due_weeks, 2) if num_due_weeks else 0.0
    avg_submitted = round(total_expected_submitted / num_due_weeks, 2) if num_due_weeks else 0.0
    avg_rate = (
        round(total_expected_submitted / total_expected, 4) if total_expected > 0 else 0.0
    )

    # Keep chronological order for project updates across the lab.
    grouped_updates = sorted(
        project_updates_with_context,
        key=lambda row: (row[1].week_start, row[0].created_at, str(row[0].id)),
    )
    project_updates_out = [
        {
            "report_id": report.id,
            "week_key": report.week_key,
            "project_id": pu.project_id,
            "project_title": project_title,
            "stage_label": pu.stage_label,
            "body_text": pu.body_text,
            "user_id": report.user_id,
            "user_name": user_name,
            "created_at": pu.created_at,
        }
        for pu, report, project_title, user_name in grouped_updates
    ]

    user_lookup = users_by_id or {}
    overall_updates_out = _build_overall_updates(
        all_reports,
        user_name_for=lambda uid: (
            user_lookup[uid].name if uid in user_lookup else "Unknown Member"
        ),
    )

    return {
        "year_month": year_month,
        "label": format_month_label(year_month),
        "week_keys": ordered_week_keys,
        "average_submission_rate": avg_rate,
        "average_submitted": avg_submitted,
        "average_expected": avg_expected,
        "counts": {
            "expected": total_expected,
            "submitted": total_submitted,
            **agg_counts,
            "missing": total_missing,
        },
        "weeks": week_stats,
        "overall_updates": overall_updates_out,
        "project_updates": project_updates_out,
    }
