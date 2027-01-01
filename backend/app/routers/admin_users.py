from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import User, UserRole
from app.schemas.auth import UserOut
from app.schemas.users import (
    AdminPasswordResetResponse,
    AdminUserCreateRequest,
    AdminUserCreateResponse,
    AdminUserUpdateRequest,
)
from app.services.audit import record_audit
from app.services.events import event_hub
from app.services.reflections import auto_enroll_user_in_open_reflections
from app.services.auth import (
    hash_password,
    normalize_email,
    require_active_admin,
    revoke_user_sessions,
)
from app.services.calendar import now_shanghai
from app.services.users import (
    create_user_with_period,
    current_week_key_shanghai,
    escape_ilike_pattern,
    generate_temp_password,
    serialize_user_audit,
    sync_reporting_period,
)

router = APIRouter(prefix="/api/v1/admin/users", tags=["admin-users"])
_UPDATABLE_FIELDS = (
    "name",
    "role",
    "is_active",
    "participates_in_reports",
    "enrolled_year",
    "cohort_year",
    "degree_track",
)


def _audit_value(value: Any) -> Any:
    if isinstance(value, UserRole):
        return value.value
    return value


@router.get("", response_model=list[UserOut])
async def list_users(
    year: int | None = Query(default=None, ge=1990, le=2100),
    degree: str | None = Query(default=None, max_length=120),
    _: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> list[User]:
    stmt = select(User)
    if year is not None:
        stmt = stmt.where(User.enrolled_year == year)
    if degree is not None:
        cleaned_degree = degree.strip()
        if cleaned_degree:
            pattern = f"%{escape_ilike_pattern(cleaned_degree)}%"
            stmt = stmt.where(User.degree_track.ilike(pattern, escape="\\"))
    stmt = stmt.order_by(
        User.is_active.desc(),
        User.activated_at.isnot(None).desc(),
        User.name.asc(),
        User.email.asc(),
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.post("", response_model=AdminUserCreateResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: AdminUserCreateRequest,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminUserCreateResponse:
    email = normalize_email(payload.email)
    existing = await db.execute(select(User.id).where(User.email == email))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email is already registered",
        )

    temp_password = generate_temp_password()
    try:
        user = await create_user_with_period(
            db,
            email=email,
            name=payload.name,
            password_hash=hash_password(temp_password),
            role=payload.role,
            participates_in_reports=payload.participates_in_reports,
            enrolled_year=payload.enrolled_year,
            cohort_year=payload.cohort_year,
            degree_track=payload.degree_track,
            must_change_password=True,
            is_active=True,
            activated=False,
            current_week_key=current_week_key_shanghai(),
        )
        record_audit(
            db,
            actor_id=admin.id,
            action="user.create",
            entity_type="user",
            entity_id=user.id,
            before=None,
            after=serialize_user_audit(user),
        )
        enrolled_count = await auto_enroll_user_in_open_reflections(db, user)
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email is already registered",
        ) from exc

    if enrolled_count > 0:
        event_hub.publish("reflection.updated")
    event_hub.publish("user.updated", user_id=str(user.id))
    await db.refresh(user)
    return AdminUserCreateResponse(
        user=UserOut.model_validate(user),
        temp_password=temp_password,
    )


@router.patch("/{user_id}", response_model=UserOut)
async def update_user(
    user_id: UUID,
    payload: AdminUserUpdateRequest,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> User:
    fields_set = payload.model_fields_set
    touches_admin_guard = "role" in fields_set or "is_active" in fields_set

    # Lock active admin rows in deterministic ID order to serialize concurrent admin changes.
    active_admin_ids: set[UUID] = set()
    if touches_admin_guard:
        locked_admins = await db.execute(
            select(User.id)
            .where(User.role == UserRole.ADMIN, User.is_active.is_(True))
            .order_by(User.id.asc())
            .with_for_update()
        )
        active_admin_ids = set(locked_admins.scalars().all())

    result = await db.execute(
        select(User)
        .where(User.id == user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    target = result.scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if target.id == admin.id and (not target.is_active or target.role != UserRole.ADMIN):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )

    new_role = payload.role if "role" in fields_set else target.role
    new_is_active = payload.is_active if "is_active" in fields_set else target.is_active

    if target.id == admin.id:
        if new_is_active is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot deactivate your own account",
            )
        if new_role != UserRole.ADMIN:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot remove your own admin role",
            )

    was_active_admin = target.is_active and target.role == UserRole.ADMIN
    remains_active_admin = bool(new_is_active and new_role == UserRole.ADMIN)
    if was_active_admin and not remains_active_admin:
        remaining_admins = active_admin_ids - {target.id}
        if not remaining_admins:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot deactivate or demote the last active admin",
            )

    before: dict[str, Any] = {}
    after: dict[str, Any] = {}
    deactivating = False
    downgrading_role = False
    period_relevant_change = False

    for field_name in _UPDATABLE_FIELDS:
        if field_name not in fields_set:
            continue
        new_value = getattr(payload, field_name)
        old_value = getattr(target, field_name)
        if new_value == old_value:
            continue
        before[field_name] = _audit_value(old_value)
        after[field_name] = _audit_value(new_value)
        setattr(target, field_name, new_value)
        if field_name == "is_active":
            period_relevant_change = True
            if old_value is True and new_value is False:
                deactivating = True
                before["deactivated_at"] = (
                    target.deactivated_at.isoformat() if target.deactivated_at else None
                )
                target.deactivated_at = now_shanghai()
                after["deactivated_at"] = target.deactivated_at.isoformat()
            elif old_value is False and new_value is True:
                before["deactivated_at"] = (
                    target.deactivated_at.isoformat() if target.deactivated_at else None
                )
                target.deactivated_at = None
                after["deactivated_at"] = None
        elif field_name == "participates_in_reports":
            period_relevant_change = True
        elif field_name == "role" and old_value == UserRole.ADMIN and new_value != UserRole.ADMIN:
            downgrading_role = True

    if period_relevant_change:
        await sync_reporting_period(db, target, current_week_key_shanghai())

    if deactivating or downgrading_role:
        await revoke_user_sessions(db, target.id)

    if after:
        action = "user.deactivate" if deactivating else "user.update"
        record_audit(
            db,
            actor_id=admin.id,
            action=action,
            entity_type="user",
            entity_id=target.id,
            before=before,
            after=after,
        )
        await db.commit()
        await db.refresh(target)

    return target


@router.post("/{user_id}/reset-password", response_model=AdminPasswordResetResponse)
async def reset_user_password(
    user_id: UUID,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminPasswordResetResponse:
    result = await db.execute(
        select(User)
        .where(User.id == user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    target = result.scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if target.id == admin.id and (not target.is_active or target.role != UserRole.ADMIN):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )

    temp_password = generate_temp_password()
    before = {
        "must_change_password": target.must_change_password,
        "password_updated_at": (
            target.password_updated_at.isoformat() if target.password_updated_at else None
        ),
    }
    target.password_hash = hash_password(temp_password)
    target.must_change_password = True
    target.password_updated_at = None

    await revoke_user_sessions(db, target.id)

    record_audit(
        db,
        actor_id=admin.id,
        action="user.reset_password",
        entity_type="user",
        entity_id=target.id,
        before=before,
        after={"must_change_password": True, "password_updated_at": None},
    )
    await db.commit()
    return AdminPasswordResetResponse(user_id=target.id, temp_password=temp_password)
