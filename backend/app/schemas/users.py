import re
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models import UserRole
from app.schemas.auth import UserOut
from app.services.auth import normalize_email

_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
_NON_NULLABLE_UPDATE_FIELDS = ("name", "role", "is_active", "participates_in_reports")


class AdminUserCreateRequest(BaseModel):
    email: str = Field(max_length=320)
    name: str = Field(max_length=120)
    role: UserRole = UserRole.STUDENT
    participates_in_reports: bool | None = None
    enrolled_year: int | None = Field(default=None, ge=1990, le=2100)
    cohort_year: int | None = Field(default=None, ge=1990, le=2100)
    degree_track: str | None = Field(default=None, max_length=120)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        cleaned = normalize_email(value)
        if not cleaned or not _EMAIL_RE.match(cleaned):
            raise ValueError("Invalid email address")
        return cleaned

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Name cannot be empty")
        return cleaned

    @field_validator("degree_track")
    @classmethod
    def validate_degree_track(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class AdminUserCreateResponse(BaseModel):
    user: UserOut
    temp_password: str


class AdminUserUpdateRequest(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    role: UserRole | None = None
    is_active: bool | None = None
    participates_in_reports: bool | None = None
    enrolled_year: int | None = Field(default=None, ge=1990, le=2100)
    cohort_year: int | None = Field(default=None, ge=1990, le=2100)
    degree_track: str | None = Field(default=None, max_length=120)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Name cannot be empty")
        return cleaned

    @field_validator("degree_track")
    @classmethod
    def validate_degree_track(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def reject_null_required_fields(self) -> "AdminUserUpdateRequest":
        for field_name in _NON_NULLABLE_UPDATE_FIELDS:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null")
        return self


class AdminPasswordResetResponse(BaseModel):
    user_id: UUID
    temp_password: str
    must_change_password: bool = True
