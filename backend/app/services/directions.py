from collections import defaultdict
from collections.abc import Sequence
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    DirectionInterest,
    DirectionStatus,
    DirectionVisibility,
    MemberRole,
    Project,
    ResearchDirection,
    User,
)
from app.schemas.directions import DirectionInterestOut, DirectionOut, DirectionPromoteRequest
from app.services.audit import record_audit
from app.services.projects import create_project_record, is_active_admin


def serialize_direction_audit(direction: ResearchDirection) -> dict[str, Any]:
    return {
        "title": direction.title,
        "methods": direction.methods,
        "description": direction.description,
        "visibility": direction.visibility.value,
        "status": direction.status.value,
        "source_project_id": (
            str(direction.source_project_id) if direction.source_project_id else None
        ),
        "promoted_project_id": (
            str(direction.promoted_project_id) if direction.promoted_project_id else None
        ),
        "proposed_by": str(direction.proposed_by),
    }


def _can_admin_access_direction(direction: ResearchDirection, admin: User) -> bool:
    if direction.visibility == DirectionVisibility.PRIVATE:
        return direction.proposed_by == admin.id
    return True


async def get_admin_direction_or_404(
    db: AsyncSession,
    direction_id: UUID,
    admin: User,
    *,
    for_update: bool = False,
) -> ResearchDirection:
    stmt = select(ResearchDirection).where(ResearchDirection.id == direction_id)
    if for_update:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    direction = (await db.execute(stmt)).scalar_one_or_none()
    if direction is None or not _can_admin_access_direction(direction, admin):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Direction not found",
        )
    return direction


async def get_open_lab_direction_or_404(
    db: AsyncSession,
    direction_id: UUID,
    *,
    for_update: bool = False,
) -> ResearchDirection:
    stmt = select(ResearchDirection).where(
        ResearchDirection.id == direction_id,
        ResearchDirection.visibility == DirectionVisibility.LAB,
        ResearchDirection.status == DirectionStatus.OPEN,
    )
    if for_update:
        stmt = stmt.with_for_update()
    direction = (await db.execute(stmt)).scalar_one_or_none()
    if direction is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Direction not found",
        )
    return direction


async def build_direction_outputs(
    db: AsyncSession,
    directions: Sequence[ResearchDirection],
    viewer: User,
) -> list[DirectionOut]:
    if not directions:
        return []
    direction_ids = [d.id for d in directions]
    admin_view = is_active_admin(viewer)

    interest_rows = (
        await db.execute(
            select(DirectionInterest, User)
            .join(User, User.id == DirectionInterest.user_id)
            .where(DirectionInterest.direction_id.in_(direction_ids))
            .order_by(DirectionInterest.created_at.asc(), User.name.asc())
        )
    ).all()

    interests_by_dir: dict[UUID, list[DirectionInterestOut]] = defaultdict(list)
    counts_by_dir: dict[UUID, int] = defaultdict(int)
    my_interest_note_by_dir: dict[UUID, str | None] = {}
    my_interest_ids: set[UUID] = set()

    for interest, user in interest_rows:
        counts_by_dir[interest.direction_id] += 1
        if interest.user_id == viewer.id:
            my_interest_ids.add(interest.direction_id)
            my_interest_note_by_dir[interest.direction_id] = interest.note
        if admin_view:
            interests_by_dir[interest.direction_id].append(
                DirectionInterestOut(
                    user_id=user.id,
                    name=user.name,
                    avatar_url=user.avatar_url,
                    note=interest.note,
                    created_at=interest.created_at,
                )
            )

    return [
        DirectionOut(
            id=d.id,
            title=d.title,
            methods=d.methods,
            description=d.description,
            visibility=d.visibility,
            status=d.status,
            source_project_id=d.source_project_id,
            promoted_project_id=d.promoted_project_id,
            proposed_by=d.proposed_by,
            interest_count=counts_by_dir.get(d.id, 0),
            my_interest=d.id in my_interest_ids,
            my_interest_note=my_interest_note_by_dir.get(d.id),
            interests=interests_by_dir.get(d.id, []) if admin_view else [],
            created_at=d.created_at,
            updated_at=d.updated_at,
        )
        for d in directions
    ]


async def build_direction_out(
    db: AsyncSession,
    direction: ResearchDirection,
    viewer: User,
) -> DirectionOut:
    return (await build_direction_outputs(db, [direction], viewer))[0]


async def promote_direction_to_project(
    db: AsyncSession,
    *,
    direction: ResearchDirection,
    admin: User,
    payload: DirectionPromoteRequest | None = None,
) -> Project:
    if direction.status != DirectionStatus.OPEN:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only OPEN directions can be promoted",
        )

    interested_rows = (
        await db.execute(
            select(DirectionInterest.user_id)
            .join(User, User.id == DirectionInterest.user_id)
            .where(
                DirectionInterest.direction_id == direction.id,
                User.is_active.is_(True),
            )
            .order_by(DirectionInterest.created_at.asc(), DirectionInterest.user_id.asc())
        )
    ).all()
    interested_user_ids = [row[0] for row in interested_rows]

    initial_members: list[tuple[UUID, MemberRole]] = []
    explicit_lead_id = payload.lead_user_id if payload else None
    if explicit_lead_id is not None:
        lead_user = await db.get(User, explicit_lead_id)
        if lead_user is None or not lead_user.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Lead user must be an active user",
            )
        initial_members.append((lead_user.id, MemberRole.LEAD))
        for uid in interested_user_ids:
            if uid != lead_user.id:
                initial_members.append((uid, MemberRole.COLLABORATOR))
    elif interested_user_ids:
        lead_id = interested_user_ids[0]
        initial_members.append((lead_id, MemberRole.LEAD))
        for uid in interested_user_ids[1:]:
            initial_members.append((uid, MemberRole.COLLABORATOR))
    else:
        initial_members.append((admin.id, MemberRole.ADMIN))

    project = await create_project_record(
        db,
        created_by=admin,
        title=payload.title if payload and payload.title is not None else direction.title,
        thesis=(
            payload.thesis if payload and payload.thesis is not None else direction.description
        ),
        proposal_note=(
            payload.proposal_note
            if payload and payload.proposal_note is not None
            else direction.methods
        ),
        origin_direction_id=direction.id,
        initial_members=initial_members,
    )

    before_dir = serialize_direction_audit(direction)
    direction.status = DirectionStatus.PROMOTED
    direction.promoted_project_id = project.id
    await db.flush()

    record_audit(
        db,
        actor_id=admin.id,
        action="direction.promote",
        entity_type="direction",
        entity_id=direction.id,
        before=before_dir,
        after=serialize_direction_audit(direction),
    )
    return project
