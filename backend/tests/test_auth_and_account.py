import asyncio
import io
from pathlib import Path
import re
import struct
from uuid import UUID
import zlib

from PIL import Image
import pytest
from sqlalchemy import select
from starlette.requests import Request

from app.config import Settings, get_settings
from app.models import AuditLog, Session as SessionModel, User, UserRole
from app.services.auth import (
    LoginRateLimiter,
    hash_password,
    reset_login_rate_limiter,
    resolve_client_ip,
)


@pytest.fixture(autouse=True)
def _reset_limiter_and_settings():
    reset_login_rate_limiter()
    get_settings.cache_clear()
    yield
    reset_login_rate_limiter()
    get_settings.cache_clear()


async def _seed_user(
    db_session,
    *,
    email: str,
    password: str = "Passw0rd!",
    name: str = "Test User",
    role: UserRole = UserRole.STUDENT,
    is_active: bool = True,
    participates_in_reports: bool | None = None,
    must_change_password: bool = False,
) -> User:
    if participates_in_reports is None:
        participates_in_reports = role == UserRole.STUDENT
    user = User(
        email=email,
        password_hash=hash_password(password),
        name=name,
        role=role,
        is_active=is_active,
        participates_in_reports=participates_in_reports,
        must_change_password=must_change_password,
    )
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)
    return user


async def _login(client, email: str, password: str = "Passw0rd!", headers: dict | None = None):
    return await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers=headers or {},
    )


def _make_png_with_exif() -> bytes:
    img = Image.new("RGB", (400, 300), color=(25, 77, 121))
    exif = Image.Exif()
    exif[271] = "SecretCamera"  # Make tag
    buf = io.BytesIO()
    img.save(buf, format="PNG", exif=exif)
    return buf.getvalue()


def _make_png_ihdr_only(width: int, height: int) -> bytes:
    # Valid PNG signature + IHDR + minimal IEND so Pillow parses dimensions without huge allocations.
    def _chunk(chunk_type: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", ihdr) + _chunk(b"IEND", b"")


def _make_scope_request(
    *,
    client_host: str = "127.0.0.1",
    raw_headers: list[tuple[bytes, bytes]] | None = None,
) -> Request:
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/auth/login",
        "headers": raw_headers or [],
        "client": (client_host, 12345),
    }
    return Request(scope)


@pytest.mark.asyncio
async def test_login_email_normalization_and_session_cookie_flags(client, db_session):
    await _seed_user(db_session, email="lin.wei@zjnu.edu.cn", name="Lin Wei")

    resp = await _login(client, "  Lin.Wei@ZJNU.EDU.CN ")
    assert resp.status_code == 200
    body = resp.json()
    assert body["email"] == "lin.wei@zjnu.edu.cn"
    assert body["name"] == "Lin Wei"
    assert body["role"] == "STUDENT"
    assert body["is_active"] is True
    assert "password_hash" not in body

    set_cookie = resp.headers.get("set-cookie", "")
    assert "lab_session=" in set_cookie
    lower_cookie = set_cookie.lower()
    assert "httponly" in lower_cookie
    assert "samesite=lax" in lower_cookie
    assert "path=/" in lower_cookie
    assert "max-age=2592000" in lower_cookie

    me_resp = await client.get("/api/v1/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "lin.wei@zjnu.edu.cn"

    logout_resp = await client.post("/api/v1/auth/logout")
    assert logout_resp.status_code == 200
    after_logout = await client.get("/api/v1/auth/me")
    assert after_logout.status_code == 401


@pytest.mark.asyncio
async def test_csrf_rejects_mismatched_origin_on_mutations(client, db_session):
    await _seed_user(db_session, email="lin.wei@zjnu.edu.cn")
    login_resp = await _login(client, "lin.wei@zjnu.edu.cn")
    assert login_resp.status_code == 200

    evil_resp = await client.post(
        "/api/v1/account/password",
        json={"current_password": "Passw0rd!", "new_password": "NewPassword123!"},
        headers={"Origin": "https://evil.example"},
    )
    assert evil_resp.status_code == 403

    sec_fetch_evil = await client.post(
        "/api/v1/account/password",
        json={"current_password": "Passw0rd!", "new_password": "NewPassword123!"},
        headers={"Sec-Fetch-Site": "cross-site"},
    )
    assert sec_fetch_evil.status_code == 403

    # Strip client's default Origin header to exercise missing-Origin paths.
    saved_origin = client.headers.pop("origin", None)
    try:
        missing_headers_resp = await client.post(
            "/api/v1/account/password",
            json={"current_password": "Passw0rd!", "new_password": "NewPassword123!"},
        )
        assert missing_headers_resp.status_code == 403

        referer_evil = await client.post(
            "/api/v1/account/password",
            json={"current_password": "Passw0rd!", "new_password": "NewPassword123!"},
            headers={"Referer": "https://evil.example/attack"},
        )
        assert referer_evil.status_code == 403

        referer_ok = await client.patch(
            "/api/v1/account/profile",
            json={"name": "Lin Referer"},
            headers={"Referer": f"{get_settings().app_origin}/account"},
        )
        assert referer_ok.status_code == 200
    finally:
        if saved_origin is not None:
            client.headers["origin"] = saved_origin

    ok_resp = await client.post(
        "/api/v1/account/password",
        json={"current_password": "Passw0rd!", "new_password": "NewPassword123!"},
        headers={"Origin": get_settings().app_origin},
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["ok"] is True


@pytest.mark.asyncio
async def test_rate_limit_isolates_by_ip_and_email_for_campus_nat(
    client, db_session, monkeypatch
):
    monkeypatch.setenv("FORWARDED_ALLOW_IPS", "127.0.0.1")
    get_settings.cache_clear()

    await _seed_user(db_session, email="studenta@zjnu.edu.cn")
    await _seed_user(db_session, email="pi@zjnu.edu.cn", role=UserRole.ADMIN, name="Dr. Sun")

    nat_headers = {"X-Forwarded-For": "202.120.1.1"}
    for _ in range(10):
        fail_resp = await _login(
            client, "  StudentA@zjnu.edu.cn ", password="wrong-password", headers=nat_headers
        )
        assert fail_resp.status_code == 401

    limited_resp = await _login(
        client, "studenta@zjnu.edu.cn", password="wrong-password", headers=nat_headers
    )
    assert limited_resp.status_code == 429

    # Same NAT IP, different email succeeds
    pi_resp = await _login(client, "pi@zjnu.edu.cn", headers=nat_headers)
    assert pi_resp.status_code == 200

    # Same email from a different client IP is also isolated and succeeds
    other_ip_resp = await _login(
        client, "studenta@zjnu.edu.cn", headers={"X-Forwarded-For": "202.120.1.2"}
    )
    assert other_ip_resp.status_code == 200


@pytest.mark.asyncio
async def test_rate_limit_ignores_spoofed_xff_from_untrusted_proxy(client, db_session):
    await _seed_user(db_session, email="spoofed@zjnu.edu.cn")

    for i in range(10):
        resp = await _login(
            client,
            "spoofed@zjnu.edu.cn",
            password="wrong",
            headers={"X-Forwarded-For": f"203.0.113.{i + 1}"},
        )
        assert resp.status_code == 401

    blocked = await _login(
        client,
        "spoofed@zjnu.edu.cn",
        password="wrong",
        headers={"X-Forwarded-For": "203.0.113.200"},
    )
    assert blocked.status_code == 429


@pytest.mark.asyncio
async def test_must_change_password_blocks_api_until_rotated_and_revokes_other_sessions(
    client, db_session, tmp_path, monkeypatch
):
    monkeypatch.setenv("AVATAR_DIR", str(tmp_path))
    get_settings.cache_clear()

    avatar_name = "11111111-1111-4111-8111-111111111111.webp"
    avatar_file = Path(tmp_path) / avatar_name
    img = Image.new("RGB", (256, 256), color=(25, 77, 121))
    img.save(avatar_file, format="WEBP")

    user = await _seed_user(
        db_session,
        email="newbie@zjnu.edu.cn",
        name="New Member",
        must_change_password=True,
    )

    # Create two distinct sessions
    first_login = await _login(client, "newbie@zjnu.edu.cn")
    assert first_login.status_code == 200
    first_token = client.cookies.get("lab_session")
    assert first_token

    client.cookies.clear()
    second_login = await _login(client, "newbie@zjnu.edu.cn")
    assert second_login.status_code == 200
    second_token = client.cookies.get("lab_session")
    assert second_token and second_token != first_token

    # Allowed exempt endpoints while must_change_password is True
    assert (await client.get("/api/v1/auth/me")).status_code == 200

    # Normal API endpoints (including avatar fetch) are blocked
    blocked_users = await client.get("/api/v1/users")
    assert blocked_users.status_code == 403
    assert blocked_users.json() == {"detail": "must_change_password"}

    blocked_avatar = await client.get(f"/api/v1/avatars/{avatar_name}")
    assert blocked_avatar.status_code == 403
    assert blocked_avatar.json() == {"detail": "must_change_password"}

    blocked_profile = await client.patch(
        "/api/v1/account/profile", json={"name": "Updated Name"}
    )
    assert blocked_profile.status_code == 403
    assert blocked_profile.json() == {"detail": "must_change_password"}

    # Rotating password clears flag, updates timestamp, keeps current session, revokes other
    change_resp = await client.post(
        "/api/v1/account/password",
        json={"current_password": "Passw0rd!", "new_password": "RotatedPassword#2026"},
    )
    assert change_resp.status_code == 200
    assert change_resp.json()["must_change_password"] is False
    assert change_resp.json()["password_updated_at"] is not None

    # Current session now accesses /api/v1/users and avatars normally
    users_resp = await client.get("/api/v1/users")
    assert users_resp.status_code == 200
    assert (await client.get(f"/api/v1/avatars/{avatar_name}")).status_code == 200

    # Verify DB state and audit log
    await db_session.refresh(user)
    assert user.must_change_password is False
    assert user.password_updated_at is not None

    remaining_sessions = (
        await db_session.execute(select(SessionModel).where(SessionModel.user_id == user.id))
    ).scalars().all()
    assert len(remaining_sessions) == 1

    audit_rows = (
        await db_session.execute(
            select(AuditLog).where(
                AuditLog.entity_type == "user",
                AuditLog.entity_id == user.id,
                AuditLog.action == "user.password_change",
            )
        )
    ).scalars().all()
    assert len(audit_rows) == 1
    assert audit_rows[0].actor_id == user.id
    assert "Passw0rd!" not in str(audit_rows[0].before_json)
    assert "RotatedPassword#2026" not in str(audit_rows[0].after_json)

    # First session cookie is revoked
    client.cookies.clear()
    client.cookies.set("lab_session", first_token)
    assert (await client.get("/api/v1/auth/me")).status_code == 401


@pytest.mark.asyncio
async def test_avatar_upload_reencodes_webp_rejects_svg_and_serves_with_csp(
    client, db_session, tmp_path, monkeypatch
):
    monkeypatch.setenv("AVATAR_DIR", str(tmp_path))
    get_settings.cache_clear()

    user = await _seed_user(db_session, email="avatar@zjnu.edu.cn", name="Avatar User")
    assert (await _login(client, "avatar@zjnu.edu.cn")).status_code == 200

    # Reject SVG payload even if labeled as PNG
    svg_bytes = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    svg_resp = await client.post(
        "/api/v1/account/avatar",
        files={"file": ("evil.png", svg_bytes, "image/png")},
    )
    assert svg_resp.status_code == 400

    # Reject files > 2 MB
    oversized = b"\x89PNG\r\n\x1a\n" + (b"0" * (2 * 1024 * 1024 + 1))
    big_resp = await client.post(
        "/api/v1/account/avatar",
        files={"file": ("big.png", oversized, "image/png")},
    )
    assert big_resp.status_code == 413

    # Reject PNGs exceeding dimension (>8192) or pixel (>16M) ceilings before img.load()
    wide_buf = io.BytesIO()
    Image.new("RGB", (9000, 1), color=(0, 0, 0)).save(wide_buf, format="PNG")
    wide_resp = await client.post(
        "/api/v1/account/avatar",
        files={"file": ("wide.png", wide_buf.getvalue(), "image/png")},
    )
    assert wide_resp.status_code == 400

    bomb_resp = await client.post(
        "/api/v1/account/avatar",
        files={"file": ("bomb.png", _make_png_ihdr_only(5000, 4000), "image/png")},
    )
    assert bomb_resp.status_code == 400

    # Upload valid PNG with EXIF -> stored as <uuid>.webp 256x256 with EXIF stripped
    png_bytes = _make_png_with_exif()
    ok_resp = await client.post(
        "/api/v1/account/avatar",
        files={"file": ("photo.png", png_bytes, "image/png")},
    )
    assert ok_resp.status_code == 200
    avatar_url = ok_resp.json()["avatar_url"]
    match = re.fullmatch(r"/api/v1/avatars/([0-9a-f-]{36}\.webp)", avatar_url)
    assert match is not None
    filename = match.group(1)
    UUID(filename.removesuffix(".webp"))

    stored_path = Path(tmp_path) / filename
    assert stored_path.exists()
    with Image.open(stored_path) as saved_img:
        assert saved_img.format == "WEBP"
        assert saved_img.size == (256, 256)
        assert len(saved_img.getexif()) == 0
        assert "exif" not in saved_img.info

    # Authenticated fetch returns WebP with security headers
    fetch_resp = await client.get(avatar_url)
    assert fetch_resp.status_code == 200
    assert fetch_resp.headers["content-type"] == "image/webp"
    assert fetch_resp.headers["x-content-type-options"] == "nosniff"
    assert fetch_resp.headers["content-security-policy"] == "default-src 'none'"
    assert "immutable" in fetch_resp.headers.get("cache-control", "")

    # Replacing avatar deletes the previous file
    second_resp = await client.post(
        "/api/v1/account/avatar",
        files={"file": ("photo2.png", png_bytes, "image/png")},
    )
    assert second_resp.status_code == 200
    second_url = second_resp.json()["avatar_url"]
    assert second_url != avatar_url
    assert not stored_path.exists()
    second_filename = second_url.rsplit("/", 1)[1]
    assert (Path(tmp_path) / second_filename).exists()

    # Path traversal and non-UUID filenames are rejected
    assert (await client.get("/api/v1/avatars/not-a-uuid.webp")).status_code == 404
    assert (await client.get("/api/v1/avatars/..%2F..%2Fetc%2Fpasswd")).status_code == 404

    # Unauthenticated fetch returns 401
    client.cookies.clear()
    unauth_resp = await client.get(second_url)
    assert unauth_resp.status_code == 401

    await db_session.refresh(user)
    assert user.avatar_url == second_url


@pytest.mark.asyncio
async def test_alumni_can_login_and_read_me_but_blocked_from_profile_writes_and_directory(
    client, db_session
):
    await _seed_user(
        db_session,
        email="alumni@zjnu.edu.cn",
        name="Graduated Member",
        is_active=False,
        participates_in_reports=False,
    )

    login_resp = await _login(client, "alumni@zjnu.edu.cn")
    assert login_resp.status_code == 200

    me_resp = await client.get("/api/v1/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["is_active"] is False

    profile_resp = await client.patch(
        "/api/v1/account/profile", json={"name": "Should Fail"}
    )
    assert profile_resp.status_code == 403

    users_resp = await client.get("/api/v1/users")
    assert users_resp.status_code == 403

    password_resp = await client.post(
        "/api/v1/account/password",
        json={"current_password": "Passw0rd!", "new_password": "NewPassword123!"},
    )
    assert password_resp.status_code == 403


@pytest.mark.asyncio
async def test_profile_academic_fields_allowed_for_student_and_reporting_admin(
    client, db_session
):
    await _seed_user(
        db_session,
        email="student@zjnu.edu.cn",
        name="Student One",
        role=UserRole.STUDENT,
    )
    await _seed_user(
        db_session,
        email="coord@zjnu.edu.cn",
        name="PhD Coordinator",
        role=UserRole.ADMIN,
        participates_in_reports=True,
    )
    await _seed_user(
        db_session,
        email="pi@zjnu.edu.cn",
        name="PI",
        role=UserRole.ADMIN,
        participates_in_reports=False,
    )

    assert (await _login(client, "student@zjnu.edu.cn")).status_code == 200
    student_patch = await client.patch(
        "/api/v1/account/profile",
        json={
            "name": "Student Updated",
            "enrolled_year": 2025,
            "cohort_year": 2028,
            "degree_track": "Master Student",
        },
    )
    assert student_patch.status_code == 200
    assert student_patch.json()["enrolled_year"] == 2025
    assert student_patch.json()["degree_track"] == "Master Student"

    client.cookies.clear()
    assert (await _login(client, "coord@zjnu.edu.cn")).status_code == 200
    coord_patch = await client.patch(
        "/api/v1/account/profile",
        json={"enrolled_year": 2024, "cohort_year": 2028, "degree_track": "PhD Candidate"},
    )
    assert coord_patch.status_code == 200
    assert coord_patch.json()["enrolled_year"] == 2024
    assert coord_patch.json()["degree_track"] == "PhD Candidate"

    client.cookies.clear()
    assert (await _login(client, "pi@zjnu.edu.cn")).status_code == 200
    pi_academic = await client.patch(
        "/api/v1/account/profile",
        json={"enrolled_year": 2020},
    )
    assert pi_academic.status_code == 403

    pi_name_only = await client.patch("/api/v1/account/profile", json={"name": "Prof. Sun"})
    assert pi_name_only.status_code == 200
    assert pi_name_only.json()["name"] == "Prof. Sun"


@pytest.mark.asyncio
async def test_auth_payload_length_limits(client, db_session):
    await _seed_user(db_session, email="len@zjnu.edu.cn")

    long_email = ("a" * 315) + "@zjnu.cn"
    assert len(long_email) > 320
    assert (await _login(client, long_email)).status_code == 422

    assert (await _login(client, "len@zjnu.edu.cn", password="x" * 257)).status_code == 422

    assert (await _login(client, "len@zjnu.edu.cn")).status_code == 200
    long_current = await client.post(
        "/api/v1/account/password",
        json={"current_password": "x" * 257, "new_password": "NewPassword123!"},
    )
    assert long_current.status_code == 422


def test_rate_limiter_bounds_buckets_and_prunes_on_interval():
    now = [100.0]
    limiter = LoginRateLimiter(
        max_attempts=2,
        window_seconds=20,
        max_buckets=3,
        prune_interval_seconds=60.0,
        clock=lambda: now[0],
    )

    assert limiter.consume_attempt("1.1.1.1", "a@zjnu.edu.cn") is True
    assert limiter.consume_attempt("1.1.1.1", "b@zjnu.edu.cn") is True
    assert limiter.consume_attempt("1.1.1.1", "c@zjnu.edu.cn") is True
    assert len(limiter._buckets) == 3

    # Adding a 4th distinct key evicts the oldest ("a@zjnu.edu.cn")
    assert limiter.consume_attempt("1.1.1.1", "d@zjnu.edu.cn") is True
    assert len(limiter._buckets) == 3
    assert ("1.1.1.1", "a@zjnu.edu.cn") not in limiter._buckets

    # Expired buckets are not full-pruned while within prune_interval_seconds (130 - 100 < 60)
    now[0] = 130.0
    assert limiter.consume_attempt("1.1.1.1", "e@zjnu.edu.cn") is True
    assert limiter._last_prune_at == 100.0
    assert ("1.1.1.1", "c@zjnu.edu.cn") in limiter._buckets
    assert ("1.1.1.1", "d@zjnu.edu.cn") in limiter._buckets

    # Once prune_interval_seconds elapses (161 - 100 >= 60), expired keys are full-pruned
    now[0] = 161.0
    assert limiter.consume_attempt("1.1.1.1", "f@zjnu.edu.cn") is True
    assert limiter._last_prune_at == 161.0
    assert list(limiter._buckets.keys()) == [("1.1.1.1", "f@zjnu.edu.cn")]


@pytest.mark.asyncio
async def test_rate_limit_concurrent_burst_has_no_toctou_race(client, db_session):
    await _seed_user(db_session, email="burst@zjnu.edu.cn")

    responses = await asyncio.gather(
        *[_login(client, "burst@zjnu.edu.cn", password="wrong") for _ in range(12)]
    )
    statuses = sorted(resp.status_code for resp in responses)
    assert statuses == ([401] * 10) + ([429] * 2)


def test_resolve_client_ip_multi_header_xff_and_wildcard_proxy():
    trusted_cfg = Settings(forwarded_allow_ips="127.0.0.1,172.28.0.0/24")
    multi_header_req = _make_scope_request(
        client_host="127.0.0.1",
        raw_headers=[
            (b"x-forwarded-for", b"198.51.100.77"),
            (b"x-forwarded-for", b"202.120.1.9, 172.28.0.5"),
        ],
    )
    assert resolve_client_ip(multi_header_req, trusted_cfg) == "202.120.1.9"

    wildcard_cfg = Settings(forwarded_allow_ips="*")
    wildcard_req = _make_scope_request(
        client_host="10.0.0.1",
        raw_headers=[(b"x-forwarded-for", b"198.51.100.1, 202.120.1.5")],
    )
    assert resolve_client_ip(wildcard_req, wildcard_cfg) == "202.120.1.5"
