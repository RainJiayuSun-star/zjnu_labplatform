from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import ReflectionStatus, User
from app.schemas.reflections import (
    ReflectionAdminDetailOut,
    ReflectionAdminListItemOut,
    ReflectionCreateRequest,
    ReflectionFeedbackCreateRequest,
    ReflectionPublishRequest,
    ReflectionRecipientsUpdateRequest,
    ReflectionRemindRequest,
    ReflectionSeenPatchRequest,
    ReflectionUpdateRequest,
)
from app.services.auth import require_active_admin
from app.services.reflections import (
    add_reflection_feedback,
    create_reflection,
    delete_draft_reflection,
    export_reflection,
    get_admin_reflection_detail,
    list_admin_reflections,
    publish_reflection,
    remind_reflection,
    set_recipient_seen,
    set_reflection_status,
    update_reflection,
    update_reflection_recipients,
)

router = APIRouter(prefix="/api/v1/admin/reflections", tags=["admin-reflections"])


@router.get("", response_model=list[ReflectionAdminListItemOut])
async def get_reflections(
    _: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> list[ReflectionAdminListItemOut]:
    return await list_admin_reflections(db)


@router.post("", response_model=ReflectionAdminDetailOut, status_code=status.HTTP_201_CREATED)
async def post_reflection(
    payload: ReflectionCreateRequest,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> ReflectionAdminDetailOut:
    return await create_reflection(db, admin=admin, payload=payload)


@router.get("/{reflection_id}", response_model=ReflectionAdminDetailOut)
async def get_reflection(
    reflection_id: UUID,
    _: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> ReflectionAdminDetailOut:
    return await get_admin_reflection_detail(db, reflection_id)


@router.patch("/{reflection_id}", response_model=ReflectionAdminDetailOut)
async def patch_reflection(
    reflection_id: UUID,
    payload: ReflectionUpdateRequest,
    _: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> ReflectionAdminDetailOut:
    return await update_reflection(db, reflection_id=reflection_id, payload=payload)


@router.delete("/{reflection_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_reflection(
    reflection_id: UUID,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await delete_draft_reflection(db, admin=admin, reflection_id=reflection_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{reflection_id}/publish", response_model=ReflectionAdminDetailOut)
async def post_publish_reflection(
    reflection_id: UUID,
    payload: ReflectionPublishRequest | None = None,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> ReflectionAdminDetailOut:
    return await publish_reflection(
        db,
        admin=admin,
        reflection_id=reflection_id,
        recipient_ids=payload.recipient_ids if payload else None,
        auto_include_new_members=payload.auto_include_new_members if payload else None,
    )


@router.put("/{reflection_id}/recipients", response_model=ReflectionAdminDetailOut)
async def put_reflection_recipients(
    reflection_id: UUID,
    payload: ReflectionRecipientsUpdateRequest,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> ReflectionAdminDetailOut:
    return await update_reflection_recipients(
        db,
        admin=admin,
        reflection_id=reflection_id,
        recipient_ids=payload.recipient_ids,
        auto_include_new_members=payload.auto_include_new_members,
    )


@router.post("/{reflection_id}/close", response_model=ReflectionAdminDetailOut)
async def post_close_reflection(
    reflection_id: UUID,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> ReflectionAdminDetailOut:
    return await set_reflection_status(
        db, admin=admin, reflection_id=reflection_id, target_status=ReflectionStatus.CLOSED
    )


@router.post("/{reflection_id}/reopen", response_model=ReflectionAdminDetailOut)
async def post_reopen_reflection(
    reflection_id: UUID,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> ReflectionAdminDetailOut:
    return await set_reflection_status(
        db, admin=admin, reflection_id=reflection_id, target_status=ReflectionStatus.OPEN
    )


@router.patch("/{reflection_id}/recipients/{user_id}/seen", response_model=ReflectionAdminDetailOut)
async def patch_reflection_recipient_seen(
    reflection_id: UUID,
    user_id: UUID,
    payload: ReflectionSeenPatchRequest,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> ReflectionAdminDetailOut:
    return await set_recipient_seen(
        db, admin=admin, reflection_id=reflection_id, user_id=user_id, seen=payload.seen
    )


@router.post("/{reflection_id}/responses/{response_id}/feedback", response_model=ReflectionAdminDetailOut)
async def post_reflection_feedback(
    reflection_id: UUID,
    response_id: UUID,
    payload: ReflectionFeedbackCreateRequest,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> ReflectionAdminDetailOut:
    return await add_reflection_feedback(
        db,
        admin=admin,
        reflection_id=reflection_id,
        response_id=response_id,
        body_text=payload.body_text,
    )


@router.post("/{reflection_id}/remind")
async def post_reflection_remind(
    reflection_id: UUID,
    payload: ReflectionRemindRequest | None = None,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    return await remind_reflection(
        db,
        admin=admin,
        reflection_id=reflection_id,
        user_id=payload.user_id if payload else None,
    )


@router.get("/{reflection_id}/export")
async def get_reflection_export(
    reflection_id: UUID,
    format: Literal["md", "csv"] = Query(default="md"),
    _: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    content, media_type = await export_reflection(db, reflection_id=reflection_id, fmt=format)
    ext = "csv" if format == "csv" else "md"
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="reflection.{ext}"'},
    )
