from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models import UserRole


def strip_required_name(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Name cannot be empty")
    return cleaned


def strip_optional_name(value: str | None) -> str | None:
    if value is None:
        return None
    return strip_required_name(value)


def strip_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class LoginRequest(BaseModel):
    email: str = Field(max_length=320)
    password: str = Field(max_length=256)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    name: str
    avatar_url: str | None
    role: UserRole
    is_active: bool
    participates_in_reports: bool
    enrolled_year: int | None
    cohort_year: int | None
    degree_track: str | None
    must_change_password: bool
    password_updated_at: datetime | None
    joined_at: datetime
    activated_at: datetime | None
    deactivated_at: datetime | None


class DirectoryUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    name: str
    avatar_url: str | None
    role: UserRole
    participates_in_reports: bool
    enrolled_year: int | None
    cohort_year: int | None
    degree_track: str | None


class ProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    enrolled_year: int | None = Field(default=None, ge=1990, le=2100)
    cohort_year: int | None = Field(default=None, ge=1990, le=2100)
    degree_track: str | None = Field(default=None, max_length=120)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        return strip_optional_name(value)

    @field_validator("degree_track")
    @classmethod
    def validate_degree_track(cls, value: str | None) -> str | None:
        return strip_optional_text(value)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(max_length=256)
    new_password: str = Field(min_length=8, max_length=256)

    @field_validator("new_password")
    @classmethod
    def reject_blank_password(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Password cannot be blank")
        return value


class AvatarUploadResponse(BaseModel):
    avatar_url: str


class PasswordChangeResponse(BaseModel):
    ok: bool = True
    must_change_password: bool = False
    password_updated_at: datetime
    activated_at: datetime | None = None


class LogoutResponse(BaseModel):
    ok: bool = True
