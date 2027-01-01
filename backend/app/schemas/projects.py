from datetime import date, datetime
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import DirectionVisibility, InviteStatus, MemberRole, ProjectStatus, StageStatus

_NON_NULLABLE_PROJECT_FIELDS = ("title", "thesis", "proposal_note", "progress_value", "status")


def _strip_required(value: str, field_label: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_label} cannot be empty")
    return cleaned


def validate_http_url(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if any(ch.isspace() or ord(ch) < 32 or ord(ch) == 127 for ch in cleaned):
        raise ValueError("URL must not contain whitespace or control characters")
    parsed = urlsplit(cleaned)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise ValueError("URL must start with http:// or https:// and include a valid host")
    return cleaned


class ProjectMemberOut(BaseModel):
    user_id: UUID
    name: str
    avatar_url: str | None
    member_role: MemberRole
    invite_status: InviteStatus = InviteStatus.ACCEPTED
    is_active: bool
    invited_by: UUID
    joined_at: datetime


class ProjectInvitationOut(BaseModel):
    project_id: UUID
    project_title: str
    member_role: MemberRole
    invited_by: UUID
    invited_by_name: str
    joined_at: datetime
    active_stage_label: str | None = None


class ProjectStageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    project_id: UUID
    position: int
    name: str
    timeframe_label: str
    status: StageStatus


class ProjectReferenceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    project_id: UUID
    citation_text: str
    url: str | None
    added_by: UUID
    created_at: datetime


class ProjectRecentSummaryOut(BaseModel):
    direct_update_count_4w: int
    active_stage_label: str | None
    latest_contributor: str | None
    latest_week_key: str | None


class ProjectTeamNoteOut(BaseModel):
    id: UUID
    kind: Literal["project_update", "overall_progress"]
    label: str
    body_text: str
    author_id: UUID
    author_name: str
    author_avatar_url: str | None
    report_id: UUID
    week_key: str
    week_start: date
    week_year: int
    stage_id: UUID | None = None
    stage_label: str | None = None
    share_with_teammates: bool | None = None
    created_at: datetime


class ProjectSummaryOut(BaseModel):
    id: UUID
    title: str
    thesis: str
    status: ProjectStatus
    progress_value: int
    completed_at: date | None
    origin_direction_id: UUID | None
    created_by: UUID
    lead_names: str
    active_stage_label: str | None
    stage_statuses: list[StageStatus] = Field(default_factory=list)
    member_count: int
    is_member: bool
    my_invite_status: InviteStatus | None = None
    can_edit: bool
    can_manage_lifecycle: bool
    created_at: datetime
    updated_at: datetime


class ProjectDetailOut(ProjectSummaryOut):
    proposal_note: str
    members: list[ProjectMemberOut]
    stages: list[ProjectStageOut]
    references: list[ProjectReferenceOut]
    team_notes: list[ProjectTeamNoteOut]
    explicit_updates: list[ProjectTeamNoteOut] = Field(default_factory=list)
    general_context: list[ProjectTeamNoteOut] = Field(default_factory=list)
    has_more_explicit: bool = False
    has_more_general: bool = False
    recent_summary: ProjectRecentSummaryOut | None


class ProjectStageInput(BaseModel):
    id: UUID | None = None
    name: str = Field(max_length=120)
    timeframe_label: str = Field(default="", max_length=120)
    status: StageStatus = StageStatus.PLANNED

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _strip_required(value, "Stage name")

    @field_validator("timeframe_label")
    @classmethod
    def validate_timeframe(cls, value: str) -> str:
        return value.strip()


class ProjectStagesReplaceRequest(BaseModel):
    stages: list[ProjectStageInput] = Field(max_length=50)

    @model_validator(mode="after")
    def reject_duplicate_ids(self) -> "ProjectStagesReplaceRequest":
        seen: set[UUID] = set()
        for stage in self.stages:
            if stage.id is None:
                continue
            if stage.id in seen:
                raise ValueError("Duplicate stage id in payload")
            seen.add(stage.id)
        return self


class ProjectCreateRequest(BaseModel):
    title: str = Field(max_length=200)
    thesis: str = Field(default="", max_length=4000)
    proposal_note: str = Field(default="", max_length=4000)
    progress_value: int | None = Field(default=None, ge=0, le=100)
    stages: list[ProjectStageInput] | None = Field(default=None, max_length=50)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        return _strip_required(value, "Title")

    @field_validator("thesis", "proposal_note")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return value.strip()


class ProjectUpdateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    thesis: str | None = Field(default=None, max_length=4000)
    proposal_note: str | None = Field(default=None, max_length=4000)
    progress_value: int | None = Field(default=None, ge=0, le=100)
    status: ProjectStatus | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _strip_required(value, "Title")

    @field_validator("thesis", "proposal_note")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip()

    @model_validator(mode="after")
    def reject_null_fields(self) -> "ProjectUpdateRequest":
        for field_name in _NON_NULLABLE_PROJECT_FIELDS:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null")
        return self


class ProjectReferenceCreateRequest(BaseModel):
    citation_text: str = Field(max_length=1000)
    url: str | None = Field(default=None, max_length=2000)

    @field_validator("citation_text")
    @classmethod
    def validate_citation(cls, value: str) -> str:
        return _strip_required(value, "Citation text")

    @field_validator("url")
    @classmethod
    def validate_url(cls, value: str | None) -> str | None:
        return validate_http_url(value)


class ProjectMemberInviteRequest(BaseModel):
    user_id: UUID
    member_role: MemberRole = MemberRole.COLLABORATOR


class ProjectMemberRoleUpdateRequest(BaseModel):
    member_role: MemberRole


class ProjectDemoteRequest(BaseModel):
    methods: str | None = Field(default=None, max_length=2000)
    description: str | None = Field(default=None, max_length=4000)
    visibility: DirectionVisibility = DirectionVisibility.ADMINS

    @field_validator("methods", "description")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip()
