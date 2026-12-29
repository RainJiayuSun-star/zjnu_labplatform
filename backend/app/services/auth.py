from collections import OrderedDict, deque
from collections.abc import Callable
from datetime import datetime, timedelta, timezone
import hashlib
import ipaddress
import secrets
import time
from uuid import UUID

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.database import get_db
from app.models import Session, User, UserRole

SESSION_COOKIE_NAME = "lab_session"
SESSION_TTL_SECONDS = 30 * 24 * 60 * 60  # 30 days (2592000s)
RATE_LIMIT_MAX_ATTEMPTS = 10
RATE_LIMIT_WINDOW_SECONDS = 15 * 60
PASSWORD_EXEMPT_PATHS = frozenset(
    {
        "/api/v1/auth/me",
        "/api/v1/auth/logout",
        "/api/v1/account/password",
    }
)

_password_hasher = PasswordHasher()
_dummy_hash: str | None = None


def normalize_email(email: str) -> str:
    return email.strip().lower()


def hash_password(raw: str) -> str:
    return _password_hasher.hash(raw)


def verify_password(raw: str, hashed: str) -> bool:
    try:
        return _password_hasher.verify(hashed, raw)
    except (VerifyMismatchError, InvalidHashError, VerificationError):
        return False


def verify_dummy_password(raw: str) -> None:
    global _dummy_hash
    if _dummy_hash is None:
        _dummy_hash = _password_hasher.hash(secrets.token_urlsafe(32))
    verify_password(raw, _dummy_hash)


def hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


async def create_session(db: AsyncSession, user: User) -> str:
    raw_token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=SESSION_TTL_SECONDS)
    db.add(
        Session(
            user_id=user.id,
            token_hash=hash_session_token(raw_token),
            expires_at=expires_at,
        )
    )
    await db.flush()
    return raw_token


async def revoke_user_sessions(
    db: AsyncSession,
    user_id: UUID,
    except_token_hash: str | None = None,
) -> None:
    stmt = delete(Session).where(Session.user_id == user_id)
    if except_token_hash is not None:
        stmt = stmt.where(Session.token_hash != except_token_hash)
    await db.execute(stmt)


async def delete_session_by_token(db: AsyncSession, raw_token: str) -> None:
    await db.execute(delete(Session).where(Session.token_hash == hash_session_token(raw_token)))


def set_session_cookie(response: Response, raw_token: str, settings: Settings) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        samesite="lax",
        path="/",
        max_age=SESSION_TTL_SECONDS,
        secure=settings.cookie_secure,
    )


def clear_session_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        samesite="lax",
        httponly=True,
        secure=settings.cookie_secure,
    )


class LoginRateLimiter:
    def __init__(
        self,
        *,
        max_attempts: int = RATE_LIMIT_MAX_ATTEMPTS,
        window_seconds: int = RATE_LIMIT_WINDOW_SECONDS,
        max_buckets: int = 50_000,
        prune_interval_seconds: float = 60.0,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._max_attempts = max_attempts
        self._window_seconds = window_seconds
        self._max_buckets = max_buckets
        self._prune_interval_seconds = prune_interval_seconds
        self._clock = clock
        self._buckets: OrderedDict[tuple[str, str], deque[float]] = OrderedDict()
        self._last_prune_at: float | None = None

    def _prune_key(self, key: tuple[str, str], now: float) -> deque[float] | None:
        bucket = self._buckets.get(key)
        if bucket is None:
            return None
        cutoff = now - self._window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if not bucket:
            del self._buckets[key]
            return None
        return bucket

    def _prune_all_if_due(self, now: float) -> None:
        if self._last_prune_at is None:
            self._last_prune_at = now
            return
        if now - self._last_prune_at < self._prune_interval_seconds:
            return
        self._last_prune_at = now
        for key in list(self._buckets.keys()):
            self._prune_key(key, now)

    def consume_attempt(self, client_ip: str, normalized_email: str) -> bool:
        now = self._clock()
        self._prune_all_if_due(now)
        key = (client_ip, normalized_email)
        bucket = self._prune_key(key, now)
        if bucket is not None and len(bucket) >= self._max_attempts:
            self._buckets.move_to_end(key)
            return False
        if bucket is None:
            while len(self._buckets) >= self._max_buckets:
                self._buckets.popitem(last=False)
            bucket = deque()
            self._buckets[key] = bucket
        else:
            self._buckets.move_to_end(key)
        bucket.append(now)
        return True

    def reset_key(self, client_ip: str, normalized_email: str) -> None:
        self._buckets.pop((client_ip, normalized_email), None)

    def reset(self) -> None:
        self._buckets.clear()
        self._last_prune_at = None


login_rate_limiter = LoginRateLimiter()


def reset_login_rate_limiter() -> None:
    login_rate_limiter.reset()


def _parse_trusted_proxy_networks(
    raw_allowlist: str,
) -> tuple[bool, list[ipaddress.IPv4Network | ipaddress.IPv6Network]]:
    trust_all = False
    networks: list[ipaddress.IPv4Network | ipaddress.IPv6Network] = []
    for item in raw_allowlist.split(","):
        token = item.strip()
        if not token:
            continue
        if token == "*":
            trust_all = True
            continue
        try:
            networks.append(ipaddress.ip_network(token, strict=False))
        except ValueError:
            continue
    return trust_all, networks


def _is_trusted_proxy(
    ip_str: str,
    trust_all: bool,
    networks: list[ipaddress.IPv4Network | ipaddress.IPv6Network],
) -> bool:
    if trust_all:
        return True
    try:
        addr = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    return any(addr in net for net in networks)


def resolve_client_ip(request: Request, settings: Settings | None = None) -> str:
    direct_ip = request.client.host if request.client else "unknown"
    forwarded_headers = request.headers.getlist("x-forwarded-for")
    if not forwarded_headers:
        return direct_ip

    cfg = settings or get_settings()
    trust_all, networks = _parse_trusted_proxy_networks(cfg.forwarded_allow_ips)
    if not _is_trusted_proxy(direct_ip, trust_all, networks):
        return direct_ip

    hops = [
        part.strip()
        for header_value in forwarded_headers
        for part in header_value.split(",")
        if part.strip()
    ]
    if not hops:
        return direct_ip

    if trust_all:
        return hops[-1]

    # Walk right-to-left to skip trusted proxy hops and avoid client spoofing.
    for hop in reversed(hops):
        if not _is_trusted_proxy(hop, False, networks):
            return hop
    return hops[0]


async def get_authenticated_session(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> tuple[User, Session]:
    raw_token = request.cookies.get(SESSION_COOKIE_NAME)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )

    token_hash = hash_session_token(raw_token)
    now = datetime.now(timezone.utc)
    result = await db.execute(
        select(User, Session)
        .join(Session, Session.user_id == User.id)
        .where(Session.token_hash == token_hash, Session.expires_at > now)
    )
    row = result.first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )
    return row[0], row[1]


async def get_current_user(
    auth: tuple[User, Session] = Depends(get_authenticated_session),
) -> User:
    return auth[0]


async def allow_password_change_only_if_forced(
    request: Request,
    user: User = Depends(get_current_user),
) -> User:
    normalized_path = request.url.path.rstrip("/") or "/"
    if user.must_change_password and normalized_path not in PASSWORD_EXEMPT_PATHS:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="must_change_password",
        )
    return user


async def require_active_user(
    user: User = Depends(allow_password_change_only_if_forced),
) -> User:
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive",
        )
    return user


async def require_active_admin(
    user: User = Depends(require_active_user),
) -> User:
    if user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )
    return user
