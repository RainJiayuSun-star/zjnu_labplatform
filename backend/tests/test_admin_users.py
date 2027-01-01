from collections.abc import AsyncGenerator
from datetime import date, datetime
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.config import get_settings
from app.database import get_db
from app.main import app
from app.models import AuditLog, ReportingPeriod, Session as SessionModel, User, UserRole
from app.services.auth import hash_password, require_active_admin, reset_login_rate_limiter
from app.services.calendar import TZ_SHANGHAI, week_info_for_date


@pytest.fixture(autouse=True)
def _reset_limiter_and_settings():
    reset_login_rate_limiter()
    get_settings.cache_clear()
    yield
    reset_login_rate_limiter()
    get_settings.cache_clear()


async def _seed_user(
    db_session: AsyncSession,
    *,
    email: str,
    password: str = "Passw0rd!",
    name: str = "Test User",
    role: UserRole = UserRole.STUDENT,
    is_active: bool = True,
    participates_in_reports: bool | None = None,
    enrolled_year: int | None = None,
    cohort_year: int | None = None,
    degree_track: str | None = None,
    must_change_password: bool = False,
    activated: bool = True,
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
        enrolled_year=enrolled_year,
        cohort_year=cohort_year,
        degree_track=degree_track,
        must_change_password=must_change_password,
        activated_at=datetime(2026, 12, 1, 9, 0, tzinfo=TZ_SHANGHAI) if activated else None,
    )
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)
    return user


async def _login(client: httpx.AsyncClient, email: str, password: str = "Passw0rd!"):
    return await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )


def _new_client() -> httpx.AsyncClient:
    app_origin = get_settings().app_origin
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url=app_origin,
        headers={"Origin": app_origin},
    )


async def _open_client_for_user(test_engine: AsyncEngine, email: str, password: str = "Passw0rd!"):
    session_factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = _override_get_db
    ac = _new_client()
    resp = await _login(ac, email, password)
    assert resp.status_code == 200, resp.text
    return ac


@pytest.mark.asyncio
async def test_admin_creates_member_with_temp_password_and_reporting_period(
    client: httpx.AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
):
    from app.services import users as users_service

    fixed_now = datetime(2026, 12, 2, 10, 0, tzinfo=TZ_SHANGHAI)  # 2026-W49
    monkeypatch.setattr(users_service, "now_shanghai", lambda: fixed_now)
    expected_week = week_info_for_date(date(2026, 12, 2)).week_key
    assert expected_week == "2026-W49"

    admin = await _seed_user(db_session, email="pi@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    student = await _seed_user(db_session, email="other@zjnu.edu.cn", name="Other", role=UserRole.STUDENT)

    # Unauthenticated request rejected.
    unauth = await client.get("/api/v1/admin/users")
    assert unauth.status_code == 401

    # Student rejected.
    assert (await _login(client, student.email)).status_code == 200
    assert (await client.get("/api/v1/admin/users")).status_code == 403
    assert (
        await client.post(
            "/api/v1/admin/users",
            json={"email": "new@zjnu.edu.cn", "name": "New Member"},
        )
    ).status_code == 403
    await client.post("/api/v1/auth/logout")

    # Admin creates a student.
    assert (await _login(client, admin.email)).status_code == 200
    create_resp = await client.post(
        "/api/v1/admin/users",
        json={
            "email": "  Lin.Wei@ZJNU.EDU.CN ",
            "name": "  Lin Wei  ",
            "role": "STUDENT",
            "enrolled_year": 2025,
            "cohort_year": 2029,
            "degree_track": "  PhD Candidate  ",
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    payload = create_resp.json()
    temp_password = payload["temp_password"]
    assert isinstance(temp_password, str) and len(temp_password) >= 12
    created_user = payload["user"]
    assert created_user["email"] == "lin.wei@zjnu.edu.cn"
    assert created_user["name"] == "Lin Wei"
    assert created_user["role"] == "STUDENT"
    assert created_user["is_active"] is True
    assert created_user["participates_in_reports"] is True
    assert created_user["enrolled_year"] == 2025
    assert created_user["cohort_year"] == 2029
    assert created_user["degree_track"] == "PhD Candidate"
    assert created_user["must_change_password"] is True
    assert created_user["activated_at"] is None
    assert "password_hash" not in created_user

    # Duplicate email returns 409.
    dup_resp = await client.post(
        "/api/v1/admin/users",
        json={"email": "lin.wei@zjnu.edu.cn", "name": "Dup"},
    )
    assert dup_resp.status_code == 409

    # No reporting period opened while member is still invited (activated_at is None).
    periods = (
        await db_session.execute(
            select(ReportingPeriod).where(ReportingPeriod.user_id == created_user["id"])
        )
    ).scalars().all()
    assert periods == []

    # Audit log written without leaking password_hash or temp_password.
    audits = (
        await db_session.execute(
            select(AuditLog).where(
                AuditLog.entity_type == "user",
                AuditLog.entity_id == created_user["id"],
            )
        )
    ).scalars().all()
    assert len(audits) == 1
    assert audits[0].actor_id == admin.id
    assert audits[0].action == "user.create"
    audit_blob = str(audits[0].before_json) + str(audits[0].after_json)
    assert "password_hash" not in audit_blob
    assert temp_password not in audit_blob

    # Creating an ADMIN defaults participates_in_reports=False with no open period.
    admin_create_resp = await client.post(
        "/api/v1/admin/users",
        json={
            "email": "co.pi@zjnu.edu.cn",
            "name": "Dr. Li",
            "role": "ADMIN",
        },
    )
    assert admin_create_resp.status_code == 201, admin_create_resp.text
    new_admin = admin_create_resp.json()["user"]
    assert new_admin["participates_in_reports"] is False
    assert new_admin["activated_at"] is None
    admin_periods = (
        await db_session.execute(
            select(ReportingPeriod).where(ReportingPeriod.user_id == new_admin["id"])
        )
    ).scalars().all()
    assert admin_periods == []

    # Creating an ADMIN with explicit participates_in_reports=True stays invited with no period until activated.
    dual_resp = await client.post(
        "/api/v1/admin/users",
        json={
            "email": "coord@zjnu.edu.cn",
            "name": "PhD Coordinator",
            "role": "ADMIN",
            "participates_in_reports": True,
        },
    )
    assert dual_resp.status_code == 201, dual_resp.text
    dual_user = dual_resp.json()["user"]
    assert dual_user["participates_in_reports"] is True
    assert dual_user["activated_at"] is None
    dual_periods = (
        await db_session.execute(
            select(ReportingPeriod).where(ReportingPeriod.user_id == dual_user["id"])
        )
    ).scalars().all()
    assert dual_periods == []

    # Re-issuing temp password keeps activated_at=None.
    reissue_resp = await client.post(f"/api/v1/admin/users/{created_user['id']}/reset-password")
    assert reissue_resp.status_code == 200, reissue_resp.text
    temp_password = reissue_resp.json()["temp_password"]
    refreshed_list = (await client.get("/api/v1/admin/users")).json()
    reissued_user = next(u for u in refreshed_list if u["id"] == created_user["id"])
    assert reissued_user["activated_at"] is None

    # No DELETE route exists.
    delete_resp = await client.delete(f"/api/v1/admin/users/{created_user['id']}")
    assert delete_resp.status_code in (404, 405)

    # New member signs in with returned temp password: still invited until password change completes.
    await client.post("/api/v1/auth/logout")
    login_resp = await _login(client, "lin.wei@zjnu.edu.cn", temp_password)
    assert login_resp.status_code == 200, login_resp.text
    assert login_resp.json()["activated_at"] is None

    # Completing forced password change activates the member and opens their reporting period.
    change_resp = await client.post(
        "/api/v1/account/password",
        json={"current_password": temp_password, "new_password": "NewStrongPassword!"},
    )
    assert change_resp.status_code == 200, change_resp.text
    assert change_resp.json()["activated_at"] is not None

    activated_periods = (
        await db_session.execute(
            select(ReportingPeriod).where(ReportingPeriod.user_id == created_user["id"])
        )
    ).scalars().all()
    assert len(activated_periods) == 1
    assert activated_periods[0].started_week_key == expected_week
    assert activated_periods[0].ended_week_key is None
    await client.post("/api/v1/auth/logout")
    login_resp = await _login(client, "lin.wei@zjnu.edu.cn", "NewStrongPassword!")
    assert login_resp.status_code == 200
    assert login_resp.json()["must_change_password"] is False


@pytest.mark.asyncio
async def test_filter_users_by_year_and_degree(
    client: httpx.AsyncClient,
    db_session: AsyncSession,
):
    admin = await _seed_user(db_session, email="pi@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    phd_2025 = await _seed_user(
        db_session,
        email="phd2025@zjnu.edu.cn",
        name="Alice",
        enrolled_year=2025,
        cohort_year=2029,
        degree_track="PhD Candidate",
    )
    await _seed_user(
        db_session,
        email="master2025@zjnu.edu.cn",
        name="Bob",
        enrolled_year=2025,
        cohort_year=2028,
        degree_track="Master Student",
    )
    await _seed_user(
        db_session,
        email="phd2024@zjnu.edu.cn",
        name="Carol",
        enrolled_year=2024,
        cohort_year=2028,
        degree_track="PhD Candidate",
        is_active=False,
    )

    assert (await _login(client, admin.email)).status_code == 200

    resp = await client.get("/api/v1/admin/users?year=2025&degree=PhD")
    assert resp.status_code == 200
    emails = [row["email"] for row in resp.json()]
    assert emails == [phd_2025.email]

    # Unfiltered list includes all users including Alumni.
    all_resp = await client.get("/api/v1/admin/users")
    assert all_resp.status_code == 200
    assert len(all_resp.json()) == 4

    # Year-only filter.
    year_resp = await client.get("/api/v1/admin/users?year=2025")
    assert year_resp.status_code == 200
    assert {row["email"] for row in year_resp.json()} == {
        "phd2025@zjnu.edu.cn",
        "master2025@zjnu.edu.cn",
    }

    # Wildcard characters in degree filter must be escaped, not treated as SQL LIKE wildcards.
    wild_resp = await client.get("/api/v1/admin/users", params={"degree": "%"})
    assert wild_resp.status_code == 200
    assert wild_resp.json() == []


@pytest.mark.asyncio
async def test_last_admin_and_self_lockout_blocked(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
):
    admin1 = await _seed_user(db_session, email="pi1@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)

    client1 = await _open_client_for_user(test_engine, admin1.email)
    try:
        # Sole active admin cannot deactivate self or demote self.
        r1 = await client1.patch(f"/api/v1/admin/users/{admin1.id}", json={"is_active": False})
        assert r1.status_code == 400
        r2 = await client1.patch(f"/api/v1/admin/users/{admin1.id}", json={"role": "STUDENT"})
        assert r2.status_code == 400

        # Add a second active admin with an active session.
        admin2 = await _seed_user(db_session, email="pi2@zjnu.edu.cn", name="Dr. Li", role=UserRole.ADMIN)
        client2 = await _open_client_for_user(test_engine, admin2.email)
        try:
            # Even with 2 admins, self-deactivation and self-demotion remain blocked.
            assert (
                await client1.patch(f"/api/v1/admin/users/{admin1.id}", json={"is_active": False})
            ).status_code == 400
            assert (
                await client1.patch(f"/api/v1/admin/users/{admin1.id}", json={"role": "STUDENT"})
            ).status_code == 400

            # Deactivating the other admin succeeds and revokes their sessions.
            deact = await client1.patch(
                f"/api/v1/admin/users/{admin2.id}",
                json={"is_active": False},
            )
            assert deact.status_code == 200, deact.text
            assert deact.json()["is_active"] is False
            assert deact.json()["deactivated_at"] is not None

            assert (await client2.get("/api/v1/auth/me")).status_code == 401
            remaining_sessions = (
                await db_session.execute(
                    select(SessionModel).where(SessionModel.user_id == admin2.id)
                )
            ).scalars().all()
            assert remaining_sessions == []

            audits = (
                await db_session.execute(
                    select(AuditLog).where(
                        AuditLog.entity_id == admin2.id,
                        AuditLog.action == "user.deactivate",
                    )
                )
            ).scalars().all()
            assert len(audits) == 1

            # Reactivating admin2 clears deactivated_at; role downgrade revokes sessions.
            react = await client1.patch(
                f"/api/v1/admin/users/{admin2.id}",
                json={"is_active": True},
            )
            assert react.status_code == 200
            assert react.json()["deactivated_at"] is None
            assert (await _login(client2, admin2.email)).status_code == 200

            demote = await client1.patch(
                f"/api/v1/admin/users/{admin2.id}",
                json={"role": "STUDENT"},
            )
            assert demote.status_code == 200
            assert demote.json()["role"] == "STUDENT"
            assert (await client2.get("/api/v1/auth/me")).status_code == 401
        finally:
            await client2.aclose()
    finally:
        await client1.aclose()
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_reset_password_issues_temp_password_and_revokes_sessions(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
):
    admin = await _seed_user(db_session, email="pi@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    student = await _seed_user(db_session, email="student@zjnu.edu.cn", name="Lin Wei")

    admin_client = await _open_client_for_user(test_engine, admin.email)
    student_client = await _open_client_for_user(test_engine, student.email)
    try:
        assert (await student_client.get("/api/v1/auth/me")).status_code == 200

        reset_resp = await admin_client.post(f"/api/v1/admin/users/{student.id}/reset-password")
        assert reset_resp.status_code == 200, reset_resp.text
        data = reset_resp.json()
        temp_password = data["temp_password"]
        assert isinstance(temp_password, str) and len(temp_password) >= 12
        assert data["must_change_password"] is True
        assert data["user_id"] == str(student.id)

        # Old cookie is invalidated immediately.
        assert (await student_client.get("/api/v1/auth/me")).status_code == 401

        # Old password no longer works; new temp password works and forces rotation.
        assert (await _login(student_client, student.email, "Passw0rd!")).status_code == 401
        new_login = await _login(student_client, student.email, temp_password)
        assert new_login.status_code == 200
        assert new_login.json()["must_change_password"] is True

        # Audit log written without leaking temp_password or password_hash.
        audits = (
            await db_session.execute(
                select(AuditLog).where(
                    AuditLog.entity_id == student.id,
                    AuditLog.action == "user.reset_password",
                )
            )
        ).scalars().all()
        assert len(audits) == 1
        assert audits[0].actor_id == admin.id
        audit_blob = str(audits[0].before_json) + str(audits[0].after_json)
        assert "password_hash" not in audit_blob
        assert temp_password not in audit_blob
    finally:
        await student_client.aclose()
        await admin_client.aclose()
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_reporting_periods_preserve_history_across_toggles_and_alumni(
    db_session: AsyncSession,
):
    from app.services.users import expected_reporter_ids_for_week, sync_reporting_period

    member = await _seed_user(
        db_session,
        email="member@zjnu.edu.cn",
        name="History Member",
        participates_in_reports=True,
    )

    # Starts tracked in 2026-W48.
    await sync_reporting_period(db_session, member, "2026-W48")
    # Toggles participates_in_reports=False in 2026-W50 (closes at 2026-W49).
    member.participates_in_reports = False
    await sync_reporting_period(db_session, member, "2026-W50")
    # Toggles True in 2026-W52 (opens at 2026-W52).
    member.participates_in_reports = True
    await sync_reporting_period(db_session, member, "2026-W52")
    # Becomes Alumni (is_active=False) in 2026-W53 (closes at 2026-W52).
    member.is_active = False
    await sync_reporting_period(db_session, member, "2026-W53")
    await db_session.commit()

    for week in ("2026-W48", "2026-W49", "2026-W52"):
        assert member.id in await expected_reporter_ids_for_week(db_session, week), week

    for week in ("2026-W47", "2026-W50", "2026-W51", "2026-W53"):
        assert member.id not in await expected_reporter_ids_for_week(db_session, week), week

    # Same-week toggle edge case: started in W50, turned off in W50 -> no inverted row.
    same_week_user = await _seed_user(
        db_session,
        email="sameweek@zjnu.edu.cn",
        name="Same Week",
        participates_in_reports=True,
    )
    await sync_reporting_period(db_session, same_week_user, "2026-W50")
    same_week_user.participates_in_reports = False
    await sync_reporting_period(db_session, same_week_user, "2026-W50")
    await db_session.commit()

    same_week_rows = (
        await db_session.execute(
            select(ReportingPeriod).where(ReportingPeriod.user_id == same_week_user.id)
        )
    ).scalars().all()
    assert same_week_rows == []
    assert same_week_user.id not in await expected_reporter_ids_for_week(db_session, "2026-W50")
    assert same_week_user.id not in await expected_reporter_ids_for_week(db_session, "2026-W49")

    # ISO 53-week year boundary: started in 2026-W52, deactivated in 2027-W01 -> closed at 2026-W53.
    boundary_user = await _seed_user(
        db_session,
        email="boundary@zjnu.edu.cn",
        name="Boundary Member",
        participates_in_reports=True,
    )
    await sync_reporting_period(db_session, boundary_user, "2026-W52")
    boundary_user.is_active = False
    await sync_reporting_period(db_session, boundary_user, "2027-W01")
    await db_session.commit()

    assert boundary_user.id in await expected_reporter_ids_for_week(db_session, "2026-W53")
    assert boundary_user.id not in await expected_reporter_ids_for_week(db_session, "2027-W01")


@pytest.mark.asyncio
async def test_patch_validation_and_not_found(
    client: httpx.AsyncClient,
    db_session: AsyncSession,
):
    admin = await _seed_user(db_session, email="pi@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    student = await _seed_user(
        db_session,
        email="s@zjnu.edu.cn",
        name="Lin Wei",
        degree_track="Master Student",
    )
    assert (await _login(client, admin.email)).status_code == 200

    # Unknown user ID returns 404.
    assert (await client.patch(f"/api/v1/admin/users/{uuid4()}", json={"name": "Ghost"})).status_code == 404
    assert (await client.post(f"/api/v1/admin/users/{uuid4()}/reset-password")).status_code == 404

    # Explicit null on non-nullable fields rejected.
    for field in ("name", "role", "is_active", "participates_in_reports"):
        resp = await client.patch(f"/api/v1/admin/users/{student.id}", json={field: None})
        assert resp.status_code == 422, f"{field} accepted null: {resp.status_code}"

    # Overlong fields rejected.
    assert (
        await client.patch(f"/api/v1/admin/users/{student.id}", json={"name": "x" * 121})
    ).status_code == 422
    assert (
        await client.patch(f"/api/v1/admin/users/{student.id}", json={"degree_track": "x" * 121})
    ).status_code == 422

    # Blank degree_track clears nullable column to None.
    clear_resp = await client.patch(
        f"/api/v1/admin/users/{student.id}",
        json={"degree_track": "   "},
    )
    assert clear_resp.status_code == 200
    assert clear_resp.json()["degree_track"] is None

    # Invalid email rejected on create.
    bad_email = await client.post(
        "/api/v1/admin/users",
        json={"email": "not-an-email", "name": "Bad"},
    )
    assert bad_email.status_code == 422


@pytest.mark.asyncio
async def test_self_targeted_endpoints_refresh_stale_identity_map_admin(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
):
    admin = await _seed_user(
        db_session,
        email="stale.pi@zjnu.edu.cn",
        name="Dr. Stale",
        role=UserRole.ADMIN,
        is_active=True,
        participates_in_reports=False,
    )
    original_password_hash = admin.password_hash
    session_factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)

    # Simulate another admin deactivating/demoting this caller right after require_active_admin
    # loaded the active ADMIN row into the request session's identity map.
    async def _run_with_stale_admin(concurrent_values: dict) -> tuple[httpx.Response, httpx.Response]:
        await db_session.execute(
            update(User)
            .where(User.id == admin.id)
            .values(
                is_active=True,
                role=UserRole.ADMIN,
                participates_in_reports=False,
                must_change_password=False,
                password_hash=original_password_hash,
            )
        )
        await db_session.commit()

        async with session_factory() as stale_session:
            stale_admin = await stale_session.get(User, admin.id)
            assert stale_admin is not None
            assert stale_admin.is_active is True
            assert stale_admin.role == UserRole.ADMIN

            # Commit concurrent change in a separate session so stale_session's identity map is stale.
            async with session_factory() as concurrent_session:
                await concurrent_session.execute(
                    update(User).where(User.id == admin.id).values(**concurrent_values)
                )
                await concurrent_session.commit()

            async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
                yield stale_session

            async def _override_admin() -> User:
                return stale_admin

            app.dependency_overrides[get_db] = _override_get_db
            app.dependency_overrides[require_active_admin] = _override_admin
            try:
                async with _new_client() as ac:
                    patch_resp = await ac.patch(
                        f"/api/v1/admin/users/{admin.id}",
                        json={"participates_in_reports": True},
                    )
                    reset_resp = await ac.post(f"/api/v1/admin/users/{admin.id}/reset-password")
            finally:
                app.dependency_overrides.clear()

            # populate_existing=True must have refreshed the stale identity-map instance in place.
            for key, expected_val in concurrent_values.items():
                assert getattr(stale_admin, key) == expected_val
            return patch_resp, reset_resp

    for concurrent_values in ({"is_active": False}, {"role": UserRole.STUDENT}):
        patch_resp, reset_resp = await _run_with_stale_admin(concurrent_values)
        assert patch_resp.status_code == 403, patch_resp.text
        assert reset_resp.status_code == 403, reset_resp.text

        async with session_factory() as verify_session:
            refreshed = await verify_session.get(User, admin.id)
            assert refreshed is not None
            assert refreshed.participates_in_reports is False
            assert refreshed.must_change_password is False
            assert refreshed.password_hash == original_password_hash
            periods = (
                await verify_session.execute(
                    select(ReportingPeriod).where(ReportingPeriod.user_id == admin.id)
                )
            ).scalars().all()
            assert periods == []


@pytest.mark.asyncio
async def test_alumni_password_reset_allows_forced_rotation_then_stays_read_only(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
):
    admin = await _seed_user(db_session, email="pi@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    alumni = await _seed_user(
        db_session,
        email="alumni@zjnu.edu.cn",
        name="Wu Jing",
        role=UserRole.STUDENT,
        is_active=False,
        participates_in_reports=False,
    )

    admin_c = await _open_client_for_user(test_engine, admin.email)
    old_alumni_c = await _open_client_for_user(test_engine, alumni.email)
    try:
        reset_resp = await admin_c.post(f"/api/v1/admin/users/{alumni.id}/reset-password")
        assert reset_resp.status_code == 200, reset_resp.text
        temp_pw = reset_resp.json()["temp_password"]

        # Existing session was revoked by reset; login with temp password succeeds.
        assert (await old_alumni_c.get("/api/v1/auth/me")).status_code == 401

        alumni_c1 = await _open_client_for_user(test_engine, alumni.email, password=temp_pw)
        alumni_c2 = await _open_client_for_user(test_engine, alumni.email, password=temp_pw)
        try:
            me_before = await alumni_c1.get("/api/v1/auth/me")
            assert me_before.status_code == 200
            assert me_before.json()["must_change_password"] is True
            assert me_before.json()["is_active"] is False

            # Blocked from export while must_change_password=True.
            assert (await alumni_c1.get("/api/v1/me/export?format=json")).status_code == 403

            # Forced password rotation succeeds for inactive alumni and revokes sibling sessions.
            rotate_resp = await alumni_c1.post(
                "/api/v1/account/password",
                json={"current_password": temp_pw, "new_password": "NewAlumniPassword!9"},
            )
            assert rotate_resp.status_code == 200, rotate_resp.text
            assert rotate_resp.json()["must_change_password"] is False

            assert (await alumni_c2.get("/api/v1/auth/me")).status_code == 401

            # Alumni can now read /auth/me and /me/export.
            me_after = await alumni_c1.get("/api/v1/auth/me")
            assert me_after.status_code == 200
            assert me_after.json()["must_change_password"] is False
            assert (await alumni_c1.get("/api/v1/me/export?format=json")).status_code == 200

            # Read-only enforcement remains active for mutations and subsequent password changes.
            assert (
                await alumni_c1.patch("/api/v1/account/profile", json={"name": "Edited Name"})
            ).status_code == 403
            assert (
                await alumni_c1.post(
                    "/api/v1/account/password",
                    json={
                        "current_password": "NewAlumniPassword!9",
                        "new_password": "AnotherPassword!10",
                    },
                )
            ).status_code == 403
        finally:
            await alumni_c1.aclose()
            await alumni_c2.aclose()
    finally:
        await admin_c.aclose()
        await old_alumni_c.aclose()
        app.dependency_overrides.clear()
