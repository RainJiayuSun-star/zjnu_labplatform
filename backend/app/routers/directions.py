from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import (
    DirectionInterest,
    DirectionStatus,
    DirectionVisibility,
    ResearchDirection,
    User,
)
from app.schemas.directions import (
    DirectionCreateRequest,
    DirectionInterestOut,
    DirectionInterestRequest,
    DirectionOut,
    DirectionPromoteRequest,
    DirectionPromoteResponse,
    DirectionUpdateRequest,
)
from app.services.audit import record_audit
from app.services.auth import require_active_admin, require_active_user
from app.services.directions import (
    build_direction_out,
    build_direction_outputs,
    get_admin_direction_or_404,
    get_open_lab_direction_or_404,
    promote_direction_to_project,
    serialize_direction_audit,
)
from app.services.projects import build_project_summary_for_viewer, is_active_admin

router = APIRouter(tags=["directions"])


@router.get("/api/v1/directions", response_model=list[DirectionOut])
async def list_directions(
    status_filter: DirectionStatus | None = Query(default=None, alias="status"),
    visibility_filter: DirectionVisibility | None = Query(default=None, alias="visibility"),
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> list[DirectionOut]:
    stmt = select(ResearchDirection)
    if is_active_admin(user):
        stmt = stmt.where(
            or_(
                ResearchDirection.visibility.in_(
                    (DirectionVisibility.LAB, DirectionVisibility.ADMINS)
                ),
                ResearchDirection.proposed_by == user.id,
            )
        )
        if status_filter is not None:
            stmt = stmt.where(ResearchDirection.status == status_filter)
        if visibility_filter is not None:
            stmt = stmt.where(ResearchDirection.visibility == visibility_filter)
    else:
        if (
            visibility_filter is not None and visibility_filter != DirectionVisibility.LAB
        ) or (status_filter is not None and status_filter != DirectionStatus.OPEN):
            return []
        stmt = stmt.where(
            ResearchDirection.visibility == DirectionVisibility.LAB,
            ResearchDirection.status == DirectionStatus.OPEN,
        )

    stmt = stmt.order_by(
        ResearchDirection.updated_at.desc(), ResearchDirection.created_at.desc()
    )
    directions = list((await db.execute(stmt)).scalars().all())
    return await build_direction_outputs(db, directions, user)


@router.post(
    "/api/v1/admin/directions",
    response_model=DirectionOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_direction(
    payload: DirectionCreateRequest,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> DirectionOut:
    direction = ResearchDirection(
        title=payload.title,
        methods=payload.methods,
        description=payload.description,
        visibility=payload.visibility,
        status=DirectionStatus.OPEN,
        proposed_by=admin.id,
    )
    db.add(direction)
    await db.flush()
    record_audit(
        db,
        actor_id=admin.id,
        action="direction.create",
        entity_type="direction",
        entity_id=direction.id,
        before=None,
        after=serialize_direction_audit(direction),
    )
    await db.commit()
    await db.refresh(direction)
    return await build_direction_out(db, direction, admin)


@router.patch(
    "/api/v1/admin/directions/{direction_id}",
    response_model=DirectionOut,
)
async def update_direction(
    direction_id: UUID,
    payload: DirectionUpdateRequest,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> DirectionOut:
    direction = await get_admin_direction_or_404(db, direction_id, admin, for_update=True)
    fields_set = payload.model_fields_set

    if "status" in fields_set:
        if (
            direction.status == DirectionStatus.PROMOTED
            and payload.status != DirectionStatus.PROMOTED
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "Cannot change status of a promoted direction; "
                    "demote the linked project to reopen it"
                ),
            )
        if (
            payload.status == DirectionStatus.PROMOTED
            and direction.status != DirectionStatus.PROMOTED
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Use the promote endpoint to promote a direction",
            )

    before = serialize_direction_audit(direction)
    changed = False
    for field_name in ("title", "methods", "description", "visibility", "status"):
        if field_name not in fields_set:
            continue
        new_val = getattr(payload, field_name)
        if getattr(direction, field_name) != new_val:
            setattr(direction, field_name, new_val)
            changed = True

    if changed:
        record_audit(
            db,
            actor_id=admin.id,
            action="direction.update",
            entity_type="direction",
            entity_id=direction.id,
            before=before,
            after=serialize_direction_audit(direction),
        )
        await db.commit()
        await db.refresh(direction)

    return await build_direction_out(db, direction, admin)


@router.post(
    "/api/v1/directions/{direction_id}/interest",
    response_model=DirectionInterestOut,
)
async def upsert_direction_interest(
    direction_id: UUID,
    payload: DirectionInterestRequest | None = None,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> DirectionInterestOut:
    direction = await get_open_lab_direction_or_404(db, direction_id, for_update=True)
    note = payload.note if payload is not None else None

    existing = (
        await db.execute(
            select(DirectionInterest).where(
                DirectionInterest.direction_id == direction.id,
                DirectionInterest.user_id == user.id,
            )
        )
    ).scalar_one_or_none()

    if existing is None:
        interest = DirectionInterest(
            direction_id=direction.id,
            user_id=user.id,
            note=note,
        )
        db.add(interest)
        await db.flush()
        record_audit(
            db,
            actor_id=user.id,
            action="direction.interest.add",
            entity_type="direction",
            entity_id=direction.id,
            before=None,
            after={"user_id": str(user.id), "note": note},
        )
    else:
        before_note = existing.note
        existing.note = note
        interest = existing
        await db.flush()
        record_audit(
            db,
            actor_id=user.id,
            action="direction.interest.update",
            entity_type="direction",
            entity_id=direction.id,
            before={"user_id": str(user.id), "note": before_note},
            after={"user_id": str(user.id), "note": note},
        )

    await db.commit()
    await db.refresh(interest)
    return DirectionInterestOut(
        user_id=user.id,
        name=user.name,
        avatar_url=user.avatar_url,
        note=interest.note,
        created_at=interest.created_at,
    )


@router.delete(
    "/api/v1/directions/{direction_id}/interest",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def withdraw_direction_interest(
    direction_id: UUID,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    direction = await get_open_lab_direction_or_404(db, direction_id, for_update=True)
    existing = (
        await db.execute(
            select(DirectionInterest).where(
                DirectionInterest.direction_id == direction.id,
                DirectionInterest.user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        before = {"user_id": str(user.id), "note": existing.note}
        await db.delete(existing)
        record_audit(
            db,
            actor_id=user.id,
            action="direction.interest.remove",
            entity_type="direction",
            entity_id=direction.id,
            before=before,
            after=None,
        )
        await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/api/v1/admin/directions/{direction_id}/promote",
    response_model=DirectionPromoteResponse,
)
async def promote_direction(
    direction_id: UUID,
    payload: DirectionPromoteRequest | None = None,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> DirectionPromoteResponse:
    direction = await get_admin_direction_or_404(db, direction_id, admin, for_update=True)
    project = await promote_direction_to_project(
        db,
        direction=direction,
        admin=admin,
        payload=payload,
    )
    await db.commit()
    await db.refresh(project)
    await db.refresh(direction)
    project_summary = await build_project_summary_for_viewer(db, project, admin)
    direction_out = await build_direction_out(db, direction, admin)
    return DirectionPromoteResponse(project=project_summary, direction=direction_out)
