import re
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

TZ_SHANGHAI = ZoneInfo("Asia/Shanghai")
_WEEK_KEY_RE = re.compile(r"^(\d{4})-W(\d{2})$")


@dataclass(frozen=True)
class WeekInfo:
    week_key: str
    iso_year: int
    iso_week: int
    week_start: date
    week_end: date
    thursday: date
    bucket_year_month: str
    bucket_year: int
    bucket_month: int


def now_shanghai() -> datetime:
    return datetime.now(TZ_SHANGHAI)


def _to_shanghai(now: datetime | None) -> datetime:
    if now is None:
        return now_shanghai()
    if now.tzinfo is None:
        return now.replace(tzinfo=TZ_SHANGHAI)
    return now.astimezone(TZ_SHANGHAI)


def week_info_for_now(now: datetime | None = None) -> WeekInfo:
    return week_info_for_date(_to_shanghai(now).date())


def week_info_for_date(d: date) -> WeekInfo:
    iso = d.isocalendar()
    week_start = date.fromisocalendar(iso.year, iso.week, 1)
    week_end = week_start + timedelta(days=6)
    thursday = week_start + timedelta(days=3)
    return WeekInfo(
        week_key=f"{iso.year}-W{iso.week:02d}",
        iso_year=iso.year,
        iso_week=iso.week,
        week_start=week_start,
        week_end=week_end,
        thursday=thursday,
        bucket_year_month=f"{thursday.year}-{thursday.month:02d}",
        bucket_year=thursday.year,
        bucket_month=thursday.month,
    )


def week_info_from_key(week_key: str) -> WeekInfo:
    match = _WEEK_KEY_RE.match(week_key)
    if not match:
        raise ValueError(f"Invalid ISO week key: {week_key!r} (expected YYYY-Www)")
    iso_year = int(match.group(1))
    iso_week = int(match.group(2))
    week_start = date.fromisocalendar(iso_year, iso_week, 1)
    return week_info_for_date(week_start)


def weeks_for_year(year: int) -> list[WeekInfo]:
    # Dec 28 always falls in the final ISO week of its calendar year (week 52 or 53).
    last_week = date(year, 12, 28).isocalendar().week
    return [
        week_info_for_date(date.fromisocalendar(year, week, 1))
        for week in range(1, last_week + 1)
    ]


def due_tag_for_week(week_key: str, now: datetime | None = None) -> str:
    now_cst = _to_shanghai(now)
    target = week_info_from_key(week_key)
    current = week_info_for_date(now_cst.date())

    if target.week_start > current.week_start:
        return "Draft"
    if target.week_start < current.week_start:
        return "Missing"

    friday_cutoff = datetime.combine(
        target.week_start + timedelta(days=4),
        time(18, 0),
        tzinfo=TZ_SHANGHAI,
    )
    return "Overdue" if now_cst >= friday_cutoff else "Due Fri"


def is_within_student_window(week_key: str, now: datetime | None = None) -> bool:
    now_cst = _to_shanghai(now)
    target = week_info_from_key(week_key)
    current = week_info_for_date(now_cst.date())
    max_allowed_start = current.week_start + timedelta(days=7)
    return target.week_start <= max_allowed_start
