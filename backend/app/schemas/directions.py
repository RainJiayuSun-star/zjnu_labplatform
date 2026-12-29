from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models import DirectionStatus, DirectionVisibility
from app.schemas.projects import ProjectSummaryOut

_NON_NULLABLE_DIRECTION_FIELDS = ("title", "methods", "description", "visibility", "status")


class DirectionInterestOut(BaseModel):
    user_id: UUID
    name: str
    avatar_url: str | None
    note: str | None
    created_at: datetime


class DirectionOut(BaseModel):
    id: UUID
    title: str
    methods: str
    description: str
    visibility: DirectionVisibility
    status: DirectionStatus
    source_project_id: UUID | None
    promoted_project_id: UUID | None
    proposed_by: UUID
    interest_count: int
    my_interest: bool
    my_interest_note: str | None
    interests: list[DirectionInterestOut]
    created_at: datetime
    updated_at: datetime


class DirectionCreateRequest(BaseModel):
    title: str = Field(max_length=200)
    methods: str = Field(default="", max_length=2000)
    description: str = Field(default="", max_length=4000)
    visibility: DirectionVisibility = DirectionVisibility.ADMINS

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Title cannot be empty")
        return cleaned

    @field_validator("methods", "description")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return value.strip()


class DirectionUpdateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    methods: str | None = Field(default=None, max_length=2000)
    description: str | None = Field(default=None, max_length=4000)
    visibility: DirectionVisibility | None = None
    status: DirectionStatus | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Title cannot be empty")
        return cleaned

    @field_validator("methods", "description")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip()

    @model_validator(mode="after")
    def reject_null_fields(self) -> "DirectionUpdateRequest":
        for field_name in _NON_NULLABLE_DIRECTION_FIELDS:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null")
        return self


class DirectionInterestRequest(BaseModel):
    note: str | None = Field(default=None, max_length=1000)

    @field_validator("note")
    @classmethod
    def normalize_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class DirectionPromoteRequest(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    thesis: str | None = Field(default=None, max_length=2000)
    proposal_note: str | None = Field(default=None, max_length=4000)
    lead_user_id: UUID | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Title cannot be empty")
        return cleaned

    @field_validator("thesis", "proposal_note")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip()


class DirectionPromoteResponse(BaseModel):
    project: ProjectSummaryOut
    direction: DirectionOut


class ProjectDemoteResponse(BaseModel):
    project: ProjectSummaryOut
    direction: DirectionOut
