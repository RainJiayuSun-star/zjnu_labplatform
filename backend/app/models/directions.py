import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum as SAEnum, ForeignKey, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class DirectionVisibility(str, enum.Enum):
    PRIVATE = "PRIVATE"
    ADMINS = "ADMINS"
    LAB = "LAB"


class DirectionStatus(str, enum.Enum):
    OPEN = "OPEN"
    PROMOTED = "PROMOTED"
    ARCHIVED = "ARCHIVED"


class ResearchDirection(Base):
    __tablename__ = "research_directions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    methods: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    description: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    visibility: Mapped[DirectionVisibility] = mapped_column(
        SAEnum(DirectionVisibility, name="direction_visibility"),
        nullable=False,
        default=DirectionVisibility.ADMINS,
        server_default=DirectionVisibility.ADMINS.value,
    )
    status: Mapped[DirectionStatus] = mapped_column(
        SAEnum(DirectionStatus, name="direction_status"),
        nullable=False,
        default=DirectionStatus.OPEN,
        server_default=DirectionStatus.OPEN.value,
    )
    source_project_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projects.id", ondelete="SET NULL"), nullable=True
    )
    promoted_project_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projects.id", ondelete="SET NULL"), nullable=True
    )
    proposed_by: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )


class DirectionInterest(Base):
    __tablename__ = "direction_interests"

    direction_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("research_directions.id", ondelete="CASCADE"),
        primary_key=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id"),
        primary_key=True,
    )
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
