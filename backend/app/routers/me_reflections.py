from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import User
from app.schemas.reflections import (
    ReflectionMemberDetailOut,
    ReflectionMemberListOut,
    ReflectionResponseSaveRequest,
)
from app.services.auth import allow_password_change_only_if_forced, require_active_user
from app.services.reflections import (
    get_member_reflection_detail,
    list_member_reflections,
    save_member_reflection_response,
)

router = APIRouter(prefix="/api/v1/me/reflections", tags=["me-reflections"])


@router.get("", response_model=ReflectionMemberListOut)
async def get_my_reflections(
    user: User = Depends(allow_password_change_only_if_forced),
    db: AsyncSession = Depends(get_db),
) -> ReflectionMemberListOut:
    return await list_member_reflections(db, user=user)


@router.get("/{reflection_id}", response_model=ReflectionMemberDetailOut)
async def get_my_reflection(
    reflection_id: UUID,
    user: User = Depends(allow_password_change_only_if_forced),
    db: AsyncSession = Depends(get_db),
) -> ReflectionMemberDetailOut:
    return await get_member_reflection_detail(db, user=user, reflection_id=reflection_id)


@router.put("/{reflection_id}/response", response_model=ReflectionMemberDetailOut)
async def put_my_reflection_response(
    reflection_id: UUID,
    payload: ReflectionResponseSaveRequest,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> ReflectionMemberDetailOut:
    return await save_member_reflection_response(
        db, user=user, reflection_id=reflection_id, payload=payload
    )
