from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.models import (
    ReflectionResponseVisibility,
    ReflectionStatus,
    ReflectionVisibility,
)


class ReflectionQuestionInput(BaseModel):
    prompt_text: str = Field(max_length=2000)
    helper_text: str | None = Field(default=None, max_length=1000)
    is_required: bool = True

    @field_validator("prompt_text")
    @classmethod
    def validate_prompt(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("prompt_text cannot be empty")
        return cleaned

    @field_validator("helper_text")
    @classmethod
    def strip_helper(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ReflectionCreateRequest(BaseModel):
    title: str = Field(max_length=300)
    description: str = Field(default="", max_length=2000)
    visibility: ReflectionVisibility = ReflectionVisibility.ADMINS
    due_date: date | None = None
    auto_include_new_members: bool = False
    questions: list[ReflectionQuestionInput] = Field(min_length=1, max_length=30)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("title cannot be empty")
        return cleaned

    @field_validator("description")
    @classmethod
    def strip_description(cls, value: str) -> str:
        return (value or "").strip()


class ReflectionUpdateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=300)
    description: str | None = Field(default=None, max_length=2000)
    visibility: ReflectionVisibility | None = None
    due_date: date | None = None
    auto_include_new_members: bool | None = None
    questions: list[ReflectionQuestionInput] | None = Field(default=None, max_length=30)


class ReflectionPublishRequest(BaseModel):
    recipient_ids: list[UUID] | None = None
    auto_include_new_members: bool | None = None


class ReflectionRecipientsUpdateRequest(BaseModel):
    recipient_ids: list[UUID]
    auto_include_new_members: bool | None = None


class ReflectionSeenPatchRequest(BaseModel):
    seen: bool = True


class ReflectionRemindRequest(BaseModel):
    user_id: UUID | None = None


class ReflectionFeedbackCreateRequest(BaseModel):
    body_text: str = Field(max_length=2000)

    @field_validator("body_text")
    @classmethod
    def validate_body(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Feedback body cannot be empty")
        return cleaned


class ReflectionAnswerInput(BaseModel):
    question_id: UUID
    body_text: str = Field(default="", max_length=6000)


class ReflectionResponseSaveRequest(BaseModel):
    visibility: ReflectionResponseVisibility = ReflectionResponseVisibility.ADMINS
    answers: list[ReflectionAnswerInput] = Field(default_factory=list, max_length=50)


class ReflectionQuestionOut(BaseModel):
    id: UUID
    position: int
    prompt_text: str
    helper_text: str | None
    is_required: bool


class ReflectionFeedbackNoteOut(BaseModel):
    id: UUID
    response_id: UUID
    author_id: UUID
    author_name: str
    author_avatar_url: str | None
    body_text: str
    created_at: datetime


class ReflectionAnswerOut(BaseModel):
    question_id: UUID
    body_text: str


class ReflectionResponseOut(BaseModel):
    id: UUID
    reflection_id: UUID
    user_id: UUID
    user_name: str
    visibility: ReflectionResponseVisibility
    submitted_at: datetime
    updated_at: datetime
    answers: list[ReflectionAnswerOut]
    feedback: list[ReflectionFeedbackNoteOut]


class ReflectionRecipientRowOut(BaseModel):
    user_id: UUID
    user_name: str
    email: str
    submitted: bool
    reminded_at: datetime | None
    seen_by_admin: bool
    seen_at: datetime | None
    response: ReflectionResponseOut | None


class ReflectionAdminListItemOut(BaseModel):
    id: UUID
    title: str
    description: str
    visibility: ReflectionVisibility
    status: ReflectionStatus
    due_date: date | None
    auto_include_new_members: bool = False
    question_count: int
    recipient_count: int
    submitted_count: int
    published_at: datetime | None
    closed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ReflectionAdminDetailOut(BaseModel):
    id: UUID
    title: str
    description: str
    visibility: ReflectionVisibility
    status: ReflectionStatus
    due_date: date | None
    auto_include_new_members: bool = False
    published_at: datetime | None
    closed_at: datetime | None
    created_at: datetime
    updated_at: datetime
    questions: list[ReflectionQuestionOut]
    recipients: list[ReflectionRecipientRowOut]


class ReflectionMemberListItemOut(BaseModel):
    id: UUID
    title: str
    description: str
    visibility: ReflectionVisibility
    status: ReflectionStatus
    due_date: date | None
    auto_include_new_members: bool = False
    question_count: int
    submitted: bool
    is_private: bool
    reminded_at: datetime | None
    published_at: datetime | None


class ReflectionMemberListOut(BaseModel):
    pending_count: int
    items: list[ReflectionMemberListItemOut]


class ReflectionMemberDetailOut(BaseModel):
    id: UUID
    title: str
    description: str
    visibility: ReflectionVisibility
    status: ReflectionStatus
    due_date: date | None
    can_edit: bool
    published_at: datetime | None
    questions: list[ReflectionQuestionOut]
    my_response: ReflectionResponseOut | None
    peer_responses: list[ReflectionResponseOut]
    peer_responses_unlocked: bool
