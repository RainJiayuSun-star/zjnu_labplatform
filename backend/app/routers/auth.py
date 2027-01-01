from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import Session, User, UserRole
from app.schemas.auth import (
    AvatarUploadResponse,
    DirectoryUserOut,
    LoginRequest,
    LogoutResponse,
    PasswordChangeRequest,
    PasswordChangeResponse,
    ProfileUpdateRequest,
    UserOut,
)
from app.services.audit import record_audit
from app.services.events import event_hub
from app.services.auth import (
    SESSION_COOKIE_NAME,
    allow_password_change_only_if_forced,
    clear_session_cookie,
    create_session,
    delete_session_by_token,
    get_authenticated_session,
    get_current_user,
    hash_password,
    login_rate_limiter,
    normalize_email,
    require_active_user,
    resolve_client_ip,
    revoke_user_sessions,
    set_session_cookie,
    verify_dummy_password,
    verify_password,
)
from app.services.avatars import (
    AvatarTooLargeError,
    InvalidAvatarError,
    delete_avatar_by_url,
    resolve_avatar_path,
    save_avatar_upload,
)
from app.services.users import current_week_key_shanghai, sync_reporting_period

router = APIRouter(prefix="/api/v1", tags=["auth"])
_ACADEMIC_FIELDS = ("enrolled_year", "cohort_year", "degree_track")


@router.post("/auth/login", response_model=UserOut)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> User:
    settings = get_settings()
    email = normalize_email(payload.email)
    client_ip = resolve_client_ip(request, settings)

    # Reserve the rate-limit slot synchronously before awaiting DB/crypto work.
    if not login_rate_limiter.consume_attempt(client_ip, email):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Please try again later.",
        )

    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if user is None:
        verify_dummy_password(payload.password)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    login_rate_limiter.reset_key(client_ip, email)
    raw_token = await create_session(db, user)
    await db.commit()
    set_session_cookie(response, raw_token, settings)
    return user


@router.post("/auth/logout", response_model=LogoutResponse)
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> LogoutResponse:
    settings = get_settings()
    raw_token = request.cookies.get(SESSION_COOKIE_NAME)
    if raw_token:
        await delete_session_by_token(db, raw_token)
        await db.commit()
    clear_session_cookie(response, settings)
    return LogoutResponse()


@router.get("/auth/me", response_model=UserOut)
async def get_me(user: User = Depends(get_current_user)) -> User:
    return user


@router.patch("/account/profile", response_model=UserOut)
async def update_profile(
    payload: ProfileUpdateRequest,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> User:
    fields_set = payload.model_fields_set
    can_edit_academic = user.role == UserRole.STUDENT or user.participates_in_reports

    before: dict[str, object] = {}
    after: dict[str, object] = {}

    if "name" in fields_set and payload.name is not None and payload.name != user.name:
        before["name"] = user.name
        after["name"] = payload.name
        user.name = payload.name

    for field_name in _ACADEMIC_FIELDS:
        if field_name not in fields_set:
            continue
        new_value = getattr(payload, field_name)
        old_value = getattr(user, field_name)
        if new_value == old_value:
            continue
        if not can_edit_academic:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Academic profile fields are only editable for students or reporting members",
            )
        before[field_name] = old_value
        after[field_name] = new_value
        setattr(user, field_name, new_value)

    if after:
        record_audit(
            db,
            actor_id=user.id,
            action="user.profile_update",
            entity_type="user",
            entity_id=user.id,
            before=before,
            after=after,
        )
        await db.commit()
        await db.refresh(user)

    return user


@router.post("/account/avatar", response_model=AvatarUploadResponse)
async def upload_avatar(
    file: UploadFile = File(...),
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> AvatarUploadResponse:
    try:
        _, new_url, new_path = await save_avatar_upload(file)
    except AvatarTooLargeError as exc:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=str(exc),
        ) from exc
    except InvalidAvatarError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    old_url = user.avatar_url
    user.avatar_url = new_url
    record_audit(
        db,
        actor_id=user.id,
        action="user.avatar_update",
        entity_type="user",
        entity_id=user.id,
        before={"avatar_url": old_url},
        after={"avatar_url": new_url},
    )
    try:
        await db.commit()
    except Exception:
        new_path.unlink(missing_ok=True)
        raise

    if old_url and old_url != new_url:
        delete_avatar_by_url(old_url)

    return AvatarUploadResponse(avatar_url=new_url)


@router.post("/account/password", response_model=PasswordChangeResponse)
async def change_password(
    payload: PasswordChangeRequest,
    user: User = Depends(allow_password_change_only_if_forced),
    auth: tuple[User, Session] = Depends(get_authenticated_session),
    db: AsyncSession = Depends(get_db),
) -> PasswordChangeResponse:
    if not user.is_active and not user.must_change_password:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive",
        )
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )
    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from current password",
        )

    now = datetime.now(timezone.utc)
    before = {
        "must_change_password": user.must_change_password,
        "password_updated_at": (
            user.password_updated_at.isoformat() if user.password_updated_at else None
        ),
    }
    after = {
        "must_change_password": False,
        "password_updated_at": now.isoformat(),
    }
    user.password_hash = hash_password(payload.new_password)
    user.must_change_password = False
    user.password_updated_at = now

    if user.activated_at is None:
        before["activated_at"] = None
        user.activated_at = now
        after["activated_at"] = now.isoformat()
        await sync_reporting_period(db, user, current_week_key_shanghai())

    current_session = auth[1]
    await revoke_user_sessions(db, user.id, except_token_hash=current_session.token_hash)

    record_audit(
        db,
        actor_id=user.id,
        action="user.password_change",
        entity_type="user",
        entity_id=user.id,
        before=before,
        after=after,
    )
    await db.commit()
    event_hub.publish("user.updated", user_id=str(user.id))
    return PasswordChangeResponse(
        password_updated_at=now,
        activated_at=user.activated_at,
    )


@router.get("/avatars/{filename}")
async def get_avatar(
    filename: str,
    _: User = Depends(allow_password_change_only_if_forced),
) -> FileResponse:
    path = resolve_avatar_path(filename)
    if path is None or not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Avatar not found")
    return FileResponse(
        path,
        media_type="image/webp",
        headers={
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
            "Cache-Control": "private, max-age=31536000, immutable",
        },
    )


@router.get("/users", response_model=list[DirectoryUserOut])
async def list_active_users(
    _: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> list[User]:
    result = await db.execute(
        select(User)
        .where(User.is_active.is_(True))
        .order_by(User.name.asc(), User.email.asc())
    )
    return list(result.scalars().all())
