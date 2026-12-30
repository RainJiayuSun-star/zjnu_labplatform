from datetime import date, datetime
from zoneinfo import ZoneInfo
import pytest
from app.services.calendar import (
    week_info_for_date,
    week_info_from_key,
    weeks_for_year,
    due_tag_for_week,
    is_within_student_window,
)

CST = ZoneInfo("Asia/Shanghai")


def test_53_week_cross_year_boundary_2026_w53():
    # Review Focus #1: Dec 28, 2026 – Jan 3, 2027 belongs to 2026-W53 and 2026-12 (ISO Thursday Dec 31)
    for d in [date(2026, 12, 28), date(2026, 12, 31), date(2027, 1, 1), date(2027, 1, 3)]:
        info = week_info_for_date(d)
        assert info.week_key == "2026-W53"
        assert info.week_start == date(2026, 12, 28)
        assert info.week_end == date(2027, 1, 3)
        assert info.bucket_year_month == "2026-12"
        assert info.bucket_year == 2026

    from_key = week_info_from_key("2026-W53")
    assert from_key == week_info_for_date(date(2026, 12, 31))
    assert any(w.week_key == "2026-W53" for w in weeks_for_year(2026))
    assert all(w.week_key != "2026-W53" for w in weeks_for_year(2027))
    assert weeks_for_year(2026)[0].week_key == "2026-W01"
    assert len(weeks_for_year(2026)) == 53


def test_due_tag_transitions_in_shanghai_tz():
    # 2026-W52 is Dec 21–27; Friday is Dec 25
    assert due_tag_for_week("2026-W52", datetime(2026, 12, 25, 17, 59, tzinfo=CST)) == "Due Fri"
    assert due_tag_for_week("2026-W52", datetime(2026, 12, 25, 18, 0, tzinfo=CST)) == "Overdue"
    assert due_tag_for_week("2026-W51", datetime(2026, 12, 25, 12, 0, tzinfo=CST)) == "Missing"
    assert due_tag_for_week("2026-W53", datetime(2026, 12, 25, 12, 0, tzinfo=CST)) == "Draft"


def test_student_window_allows_past_and_one_week_ahead_only():
    now = datetime(2026, 12, 25, 12, 0, tzinfo=CST)  # 2026-W52
    assert is_within_student_window("2025-W40", now) is True
    assert is_within_student_window("2026-W52", now) is True
    assert is_within_student_window("2026-W53", now) is True
    assert is_within_student_window("2027-W01", now) is False


@pytest.mark.asyncio
async def test_health_endpoint_pings_postgres(client):
    resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"
    assert resp.json()["db"] == "ok"
