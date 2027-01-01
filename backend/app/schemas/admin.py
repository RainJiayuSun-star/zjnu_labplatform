from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.models import ReportStatus
from app.schemas.reports import (
    MonthOverallUpdateOut,
    MonthProjectMilestoneOut,
    StatusCountsOut,
    WeeklyReportOut,
)


class AdminSeenPatchRequest(BaseModel):
    seen: bool = True


class AdminResolvePatchRequest(BaseModel):
    resolved: bool = True


class AdminFeedbackCreateRequest(BaseModel):
    body_text: str = Field(max_length=4000)
    also_resolve: bool = False

    @field_validator("body_text")
    @classmethod
    def validate_body_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Feedback body_text cannot be empty")
        return cleaned


class AdminRemindRequest(BaseModel):
    user_id: UUID | None = None


class AdminRemindResponse(BaseModel):
    week_key: str
    reminded_user_ids: list[UUID]
    already_reminded_user_ids: list[UUID]
    skipped_submitted_user_ids: list[UUID]
    count_created: int


class AdminTimelineWeekItem(BaseModel):
    week_key: str
    week_start: date
    week_end: date
    bucket_year_month: str
    expected_count: int
    submitted_count: int
    open_need_pi_count: int
    due_tag: str | None


class AdminTimelineMonthGroup(BaseModel):
    year_month: str
    label: str
    weeks: list[AdminTimelineWeekItem]


class AdminTimelineOut(BaseModel):
    year: int
    available_years: list[int]
    current_week_key: str
    active_tracked_members: int
    months: list[AdminTimelineMonthGroup]


class Student4wDotOut(BaseModel):
    week_key: str
    submitted: bool
    status: ReportStatus | None
    request_resolved: bool
    expected: bool


class Student4wStripOut(BaseModel):
    dots: list[Student4wDotOut]
    submitted_count: int
    window_size: int
    on_track_count: int
    slow_count: int
    need_pi_count: int
    summary_text: str


class LabWeekAttentionItemOut(BaseModel):
    user_id: UUID
    user_name: str
    report_id: UUID
    status: ReportStatus
    request_resolved: bool
    summary_text: str


class LabWeekProjectActivityOut(BaseModel):
    project_id: UUID
    project_title: str
    contributors: list[str]
    contributor_ids: list[UUID]
    stage_labels: list[str]
    update_count: int
    summary_text: str


class LabWeekSummaryOut(BaseModel):
    week_key: str
    coverage_text: str
    counts: StatusCountsOut
    attention_items: list[LabWeekAttentionItemOut]
    project_activity: list[LabWeekProjectActivityOut]


class NeedsYourInputItemOut(BaseModel):
    report_id: UUID
    user_id: UUID
    user_name: str
    avatar_url: str | None
    blocker_text: str
    overall_text: str
    seen_by_admin: bool
    seen_by_id: UUID | None
    seen_by_name: str | None
    request_resolved: bool
    request_resolved_at: datetime | None
    resolved_by_id: UUID | None
    resolved_by_name: str | None
    submitted_at: datetime
    updated_at: datetime


class MemberUpdateRowOut(BaseModel):
    user_id: UUID
    user_name: str
    email: str
    avatar_url: str | None
    is_active: bool
    participates_in_reports: bool
    enrolled_year: int | None
    cohort_year: int | None
    degree_track: str | None
    expected_this_week: bool
    submitted: bool
    has_reminder: bool
    reminded_at: datetime | None
    report: WeeklyReportOut | None
    four_week_strip: Student4wStripOut


class EarlierOpenRequestOut(BaseModel):
    week_key: str
    week_start: date
    week_end: date
    open_count: int
    member_names: list[str]


class AdminWaiveWeekRequest(BaseModel):
    waived: bool
    note: str | None = Field(default=None, max_length=300)


class AdminWeekOverviewOut(BaseModel):
    week_key: str
    week_start: date
    week_end: date
    bucket_year_month: str
    is_waived: bool = False
    waived_note: str | None = None
    lab_summary: LabWeekSummaryOut
    earlier_open_requests: list[EarlierOpenRequestOut]
    needs_your_input: list[NeedsYourInputItemOut]
    member_updates: list[MemberUpdateRowOut]


class AdminMonthWeekStatOut(BaseModel):
    week_key: str
    expected_count: int
    submitted_count: int
    on_track: int
    slow: int
    need_pi: int
    missing: int


class AdminMonthSummaryOut(BaseModel):
    year_month: str
    label: str
    week_keys: list[str]
    average_submission_rate: float
    average_submitted: float
    average_expected: float
    counts: StatusCountsOut
    weeks: list[AdminMonthWeekStatOut]
    overall_updates: list[MonthOverallUpdateOut] = Field(default_factory=list)
    project_updates: list[MonthProjectMilestoneOut]


class AnalyticsWeekHeaderOut(BaseModel):
    week_key: str
    week_start: date
    week_end: date
    expected_count: int
    submitted_count: int


class AnalyticsMatrixCellOut(BaseModel):
    week_key: str
    expected: bool
    submitted: bool
    status: ReportStatus | None
    request_resolved: bool
    report_id: UUID | None


class AnalyticsMatrixRowOut(BaseModel):
    user_id: UUID
    user_name: str
    avatar_url: str | None
    is_active: bool
    degree_track: str | None
    cohort_year: int | None
    cells: list[AnalyticsMatrixCellOut]


class AnalyticsProjectRowOut(BaseModel):
    project_id: UUID
    title: str
    lead_names: str
    active_stage_label: str | None
    progress_value: int
    direct_update_count_4w: int
    latest_contributor: str | None
    latest_week_key: str | None
    member_count: int


class AdminAnalyticsOut(BaseModel):
    weeks_window: int
    avg_submitted: float
    avg_expected: float
    avg_submission_rate: float
    weeks: list[AnalyticsWeekHeaderOut]
    matrix: list[AnalyticsMatrixRowOut]
    active_projects: list[AnalyticsProjectRowOut]
