from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import ReportStatus, ReportVisibility


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class ProjectUpdateInput(BaseModel):
    project_id: UUID
    stage_id: UUID | None = None
    body_text: str = Field(max_length=4000)

    @field_validator("body_text")
    @classmethod
    def validate_body_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Project update text cannot be empty")
        return cleaned


class ReportSaveRequest(BaseModel):
    overall_text: str = Field(max_length=4000)
    share_with_teammates: bool = False
    visibility: ReportVisibility | None = None
    next_goal_text: str | None = Field(default=None, max_length=2000)
    status: ReportStatus
    blocker_text: str | None = Field(default=None, max_length=2000)
    project_updates: list[ProjectUpdateInput] = Field(default_factory=list, max_length=30)

    @field_validator("overall_text")
    @classmethod
    def validate_overall_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("overall_text cannot be empty")
        return cleaned

    @field_validator("next_goal_text", "blocker_text")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        return _strip_optional(value)

    @model_validator(mode="after")
    def validate_status_and_projects(self) -> "ReportSaveRequest":
        resolved_visibility = self.visibility or (
            ReportVisibility.TEAMMATES if self.share_with_teammates else ReportVisibility.ADMINS
        )
        self.visibility = resolved_visibility
        self.share_with_teammates = resolved_visibility == ReportVisibility.TEAMMATES
        if self.status == ReportStatus.NEED_PI:
            if resolved_visibility == ReportVisibility.PRIVATE:
                raise ValueError(
                    "NEED_PI requires switching visibility off PRIVATE so lab admins can read it"
                )
            if not self.blocker_text:
                raise ValueError("blocker_text is required when status is NEED_PI")
        seen_projects: set[UUID] = set()
        for item in self.project_updates:
            if item.project_id in seen_projects:
                raise ValueError("Duplicate project_id in project_updates")
            seen_projects.add(item.project_id)
        return self


class ProjectUpdateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    report_id: UUID
    project_id: UUID
    project_title: str
    stage_id: UUID | None
    stage_label: str
    body_text: str
    created_at: datetime
    updated_at: datetime


class ReportFeedbackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    report_id: UUID
    author_id: UUID
    author_name: str
    author_avatar_url: str | None
    body_text: str
    created_at: datetime


class WeeklyReportOut(BaseModel):
    id: UUID
    user_id: UUID
    week_key: str
    week_start: date
    week_end: date
    bucket_year_month: str
    overall_text: str
    share_with_teammates: bool
    visibility: ReportVisibility = ReportVisibility.ADMINS
    next_goal_text: str | None
    status: ReportStatus
    blocker_text: str | None
    request_resolved: bool
    request_resolved_at: datetime | None
    resolved_by_id: UUID | None
    resolved_by_name: str | None
    seen_by_admin: bool
    seen_at: datetime | None
    seen_by_id: UUID | None
    seen_by_name: str | None
    edited_after_seen: bool
    submitted_at: datetime
    updated_at: datetime
    project_updates: list[ProjectUpdateOut]
    feedback: list[ReportFeedbackOut]


class StudentWeekDetailOut(BaseModel):
    week_key: str
    week_start: date
    week_end: date
    bucket_year_month: str
    due_tag: str | None
    has_reminder: bool
    reminded_at: datetime | None
    can_edit: bool
    is_within_window: bool
    report: WeeklyReportOut | None


class TimelineWeekItem(BaseModel):
    week_key: str
    week_start: date
    week_end: date
    bucket_year_month: str
    submitted: bool
    is_private: bool = False
    is_waived: bool = False
    waived_note: str | None = None
    expected: bool
    status: ReportStatus | None
    due_tag: str | None
    has_reminder: bool
    seen_by_admin: bool
    request_resolved: bool
    edited_after_seen: bool


class TimelineMonthGroup(BaseModel):
    year_month: str
    label: str
    weeks: list[TimelineWeekItem]


class StudentTimelineOut(BaseModel):
    year: int
    available_years: list[int]
    current_week_key: str
    default_week_key: str
    tenure_end_year: int | None = None
    months: list[TimelineMonthGroup]
    joined_at: datetime
    lab_tenure_months: int
    logged_weeks_total: int
    logged_weeks_year: int
    is_read_only: bool


class StatusCountsOut(BaseModel):
    expected: int
    submitted: int
    on_track: int
    slow: int
    need_pi: int
    open_need_pi: int
    resolved_need_pi: int
    missing: int


class MonthProjectMilestoneOut(BaseModel):
    report_id: UUID
    week_key: str
    project_id: UUID
    project_title: str
    stage_label: str
    body_text: str
    user_id: UUID | None = None
    user_name: str | None = None
    created_at: datetime


class MonthFeedbackItemOut(BaseModel):
    id: UUID
    report_id: UUID
    week_key: str
    author_id: UUID
    author_name: str
    body_text: str
    created_at: datetime


class MonthOverallUpdateOut(BaseModel):
    report_id: UUID
    week_key: str
    week_start: date
    week_end: date
    user_id: UUID
    user_name: str
    status: ReportStatus
    request_resolved: bool
    overall_text: str


class StudentMonthSummaryOut(BaseModel):
    year_month: str
    label: str
    total_weeks: int
    submitted_weeks: int
    counts: dict[str, int]
    submitted_week_keys: list[str]
    weeks: list[TimelineWeekItem]
    overall_updates: list[MonthOverallUpdateOut] = Field(default_factory=list)
    project_updates: list[MonthProjectMilestoneOut]
    feedback: list[MonthFeedbackItemOut]
