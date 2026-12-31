from collections.abc import AsyncGenerator
from datetime import datetime
from uuid import UUID, uuid4

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.config import get_settings
from app.database import get_db
from app.main import app
from app.models import (
    AuditLog,
    DirectionInterest,
    MemberRole,
    Project,
    ProjectMember,
    ProjectReference,
    ProjectStage,
    ProjectStatus,
    ProjectUpdate,
    ReportFeedback,
    ReportStatus,
    StageStatus,
    User,
    UserRole,
    WeeklyReport,
)
from app.services.auth import hash_password, reset_login_rate_limiter
from app.services.calendar import TZ_SHANGHAI, week_info_from_key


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
    name: str,
    role: UserRole = UserRole.STUDENT,
    is_active: bool = True,
    must_change_password: bool = False,
    password: str = "Passw0rd!",
) -> User:
    user = User(
        email=email,
        password_hash=hash_password(password),
        name=name,
        role=role,
        is_active=is_active,
        participates_in_reports=(role == UserRole.STUDENT and is_active),
        must_change_password=must_change_password,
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


async def _open_client_for_user(
    test_engine: AsyncEngine,
    email: str,
    password: str = "Passw0rd!",
) -> httpx.AsyncClient:
    session_factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = _override_get_db
    ac = _new_client()
    resp = await _login(ac, email, password)
    assert resp.status_code == 200, resp.text
    return ac


async def _seed_report(
    db_session: AsyncSession,
    *,
    user_id: UUID,
    week_key: str,
    overall_text: str,
    share_with_teammates: bool = False,
    report_status: ReportStatus = ReportStatus.ON_TRACK,
    blocker_text: str | None = None,
) -> WeeklyReport:
    info = week_info_from_key(week_key)
    report = WeeklyReport(
        user_id=user_id,
        week_key=info.week_key,
        week_start=info.week_start,
        week_end=info.week_end,
        bucket_year_month=info.bucket_year_month,
        overall_text=overall_text,
        share_with_teammates=share_with_teammates,
        status=report_status,
        blocker_text=blocker_text,
    )
    db_session.add(report)
    await db_session.commit()
    await db_session.refresh(report)
    return report


@pytest.mark.asyncio
async def test_project_detail_privacy_matrix_admin_vs_teammate_vs_browser_vs_alumni(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
):
    from app.services import projects as projects_service

    fixed_now = datetime(2026, 12, 23, 10, 0, tzinfo=TZ_SHANGHAI)  # 2026-W52
    monkeypatch.setattr(projects_service, "now_shanghai", lambda: fixed_now)

    admin = await _seed_user(db_session, email="pi@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    student_a = await _seed_user(db_session, email="a@zjnu.edu.cn", name="Alice")
    student_b = await _seed_user(db_session, email="b@zjnu.edu.cn", name="Bob")
    student_c = await _seed_user(db_session, email="c@zjnu.edu.cn", name="Carol")
    alumni = await _seed_user(
        db_session,
        email="alumni@zjnu.edu.cn",
        name="Dan Alumni",
        is_active=False,
    )
    forced_alumni = await _seed_user(
        db_session,
        email="forced@zjnu.edu.cn",
        name="Eve Forced",
        is_active=False,
        must_change_password=True,
    )

    project = Project(
        title="Graphene Sensor Array",
        thesis="Low-drift biosensing with monolayer graphene.",
        proposal_note="Focus on SNR below 10 nM.",
        status=ProjectStatus.ACTIVE,
        progress_value=45,
        created_by=student_a.id,
    )
    db_session.add(project)
    await db_session.flush()

    stage = ProjectStage(
        project_id=project.id,
        position=0,
        name="Fabrication",
        timeframe_label="Dec 2026",
        status=StageStatus.ACTIVE,
    )
    ref = ProjectReference(
        project_id=project.id,
        citation_text="Novoselov et al., Science 2004",
        url="https://example.org/graphene",
        added_by=student_a.id,
    )
    db_session.add_all(
        [
            stage,
            ref,
            ProjectMember(
                project_id=project.id,
                user_id=student_a.id,
                member_role=MemberRole.LEAD,
                invited_by=student_a.id,
            ),
            ProjectMember(
                project_id=project.id,
                user_id=student_b.id,
                member_role=MemberRole.COLLABORATOR,
                invited_by=student_a.id,
            ),
            ProjectMember(
                project_id=project.id,
                user_id=alumni.id,
                member_role=MemberRole.COLLABORATOR,
                invited_by=student_a.id,
            ),
            ProjectMember(
                project_id=project.id,
                user_id=forced_alumni.id,
                member_role=MemberRole.COLLABORATOR,
                invited_by=student_a.id,
            ),
        ]
    )
    await db_session.commit()
    await db_session.refresh(stage)

    # Other project where Alumni is NOT a member.
    other_project = Project(
        title="Other Lab Project",
        thesis="Unrelated.",
        status=ProjectStatus.ACTIVE,
        created_by=student_c.id,
    )
    db_session.add(other_project)
    await db_session.flush()
    db_session.add(
        ProjectMember(
            project_id=other_project.id,
            user_id=student_c.id,
            member_role=MemberRole.LEAD,
            invited_by=student_c.id,
        )
    )
    await db_session.commit()

    # Student A logs W50 (unshared) and W51 (shared + NEED_PI blocker + PI feedback + explicit update).
    await _seed_report(
        db_session,
        user_id=student_a.id,
        week_key="2026-W50",
        overall_text="SECRET_W50_UNSHARED_OVERALL",
        share_with_teammates=False,
        report_status=ReportStatus.SLOW,
    )
    report_w51 = await _seed_report(
        db_session,
        user_id=student_a.id,
        week_key="2026-W51",
        overall_text="SHARED_W51_OVERALL",
        share_with_teammates=True,
        report_status=ReportStatus.NEED_PI,
        blocker_text="SECRET_BLOCKER_NEED_PI",
    )
    explicit_update = ProjectUpdate(
        report_id=report_w51.id,
        project_id=project.id,
        stage_id=stage.id,
        stage_label="Fabrication",
        body_text="EXPLICIT_PROJECT_UPDATE_W51",
    )
    feedback = ReportFeedback(
        report_id=report_w51.id,
        author_id=admin.id,
        body_text="SECRET_PI_FEEDBACK",
    )
    db_session.add_all([explicit_update, feedback])
    await db_session.commit()

    admin_c = await _open_client_for_user(test_engine, admin.email)
    teammate_c = await _open_client_for_user(test_engine, student_b.email)
    browser_c = await _open_client_for_user(test_engine, student_c.email)
    alumni_c = await _open_client_for_user(test_engine, alumni.email)
    forced_c = await _open_client_for_user(test_engine, forced_alumni.email)
    try:
        # Admin sees both W50 & W51 Overall Progress + explicit update + recent_summary; never blocker/feedback.
        a_resp = await admin_c.get(f"/api/v1/projects/{project.id}")
        assert a_resp.status_code == 200, a_resp.text
        a_data = a_resp.json()
        assert a_data["can_edit"] is True
        assert a_data["can_manage_lifecycle"] is True
        a_blob = str(a_data)
        assert "EXPLICIT_PROJECT_UPDATE_W51" in a_blob
        assert "SHARED_W51_OVERALL" in a_blob
        assert "SECRET_W50_UNSHARED_OVERALL" in a_blob
        assert "SECRET_BLOCKER_NEED_PI" not in a_blob
        assert "SECRET_PI_FEEDBACK" not in a_blob
        overall_labels = {
            n["label"] for n in a_data["team_notes"] if n["kind"] == "overall_progress"
        }
        assert overall_labels == {"Overall Progress"}
        assert a_data["recent_summary"] == {
            "direct_update_count_4w": 1,
            "active_stage_label": "Fabrication",
            "latest_contributor": "Alice",
            "latest_week_key": "2026-W51",
        }

        # Teammate Student B sees explicit update + shared W51 Overall Progress ONLY.
        b_resp = await teammate_c.get(f"/api/v1/projects/{project.id}")
        assert b_resp.status_code == 200, b_resp.text
        b_data = b_resp.json()
        assert b_data["can_edit"] is True
        assert b_data["can_manage_lifecycle"] is False
        b_blob = str(b_data)
        assert "EXPLICIT_PROJECT_UPDATE_W51" in b_blob
        assert "SHARED_W51_OVERALL" in b_blob
        assert "SECRET_W50_UNSHARED_OVERALL" not in b_blob
        assert "SECRET_BLOCKER_NEED_PI" not in b_blob
        assert "SECRET_PI_FEEDBACK" not in b_blob
        assert b_data["recent_summary"] is None

        # Non-member active Student C browsing scope=all sees metadata/stages/refs/roster ONLY.
        c_list = await browser_c.get("/api/v1/projects?scope=all")
        assert c_list.status_code == 200, c_list.text
        assert any(p["id"] == str(project.id) for p in c_list.json())

        c_resp = await browser_c.get(f"/api/v1/projects/{project.id}")
        assert c_resp.status_code == 200, c_resp.text
        c_data = c_resp.json()
        assert c_data["title"] == "Graphene Sensor Array"
        assert len(c_data["stages"]) == 1
        assert len(c_data["references"]) == 1
        assert len(c_data["members"]) == 4
        assert c_data["team_notes"] == []
        assert c_data["recent_summary"] is None
        assert c_data["can_edit"] is False
        assert c_data["can_manage_lifecycle"] is False

        # Alumni: scope=mine allowed read-only, scope=all -> 403, non-member project -> 403, mutations -> 403.
        al_mine = await alumni_c.get("/api/v1/projects?scope=mine")
        assert al_mine.status_code == 200, al_mine.text
        assert [p["id"] for p in al_mine.json()] == [str(project.id)]

        assert (await alumni_c.get("/api/v1/projects?scope=all")).status_code == 403
        assert (await alumni_c.get(f"/api/v1/projects/{other_project.id}")).status_code == 403

        al_detail = await alumni_c.get(f"/api/v1/projects/{project.id}")
        assert al_detail.status_code == 200, al_detail.text
        al_data = al_detail.json()
        assert al_data["can_edit"] is False
        assert al_data["can_manage_lifecycle"] is False
        assert al_data["recent_summary"] is None
        assert len(al_data["team_notes"]) == 1
        assert al_data["team_notes"][0]["kind"] == "project_update"
        al_blob = str(al_data)
        assert "EXPLICIT_PROJECT_UPDATE_W51" in al_blob
        assert "SHARED_W51_OVERALL" not in al_blob
        assert "SECRET_W50_UNSHARED_OVERALL" not in al_blob
        assert "SECRET_BLOCKER_NEED_PI" not in al_blob
        assert "SECRET_PI_FEEDBACK" not in al_blob

        assert (
            await alumni_c.patch(f"/api/v1/projects/{project.id}", json={"thesis": "Hacked"})
        ).status_code == 403

        # Alumni with must_change_password=True is still gated by allow_password_change_only_if_forced.
        assert (await forced_c.get("/api/v1/projects?scope=mine")).status_code == 403
        assert (await forced_c.get(f"/api/v1/projects/{project.id}")).status_code == 403
    finally:
        for c in (admin_c, teammate_c, browser_c, alumni_c, forced_c):
            await c.aclose()
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_student_can_edit_blueprint_and_invite_but_only_admin_completes_removes_or_deletes(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
):
    admin = await _seed_user(db_session, email="pi@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    lead_a = await _seed_user(db_session, email="a@zjnu.edu.cn", name="Alice")
    lead_b = await _seed_user(db_session, email="b@zjnu.edu.cn", name="Bob")
    outsider = await _seed_user(db_session, email="c@zjnu.edu.cn", name="Carol")
    alumni = await _seed_user(db_session, email="al@zjnu.edu.cn", name="Dan", is_active=False)

    admin_c = await _open_client_for_user(test_engine, admin.email)
    a_c = await _open_client_for_user(test_engine, lead_a.email)
    outsider_c = await _open_client_for_user(test_engine, outsider.email)
    try:
        # Student creates project -> ACTIVE, default "Literature Review" stage, creator is LEAD.
        create_resp = await a_c.post(
            "/api/v1/projects",
            json={"title": "Perovskite Stability", "thesis": "Initial thesis"},
        )
        assert create_resp.status_code == 201, create_resp.text
        project_id = create_resp.json()["id"]
        assert create_resp.json()["status"] == "ACTIVE"
        assert create_resp.json()["lead_names"] == "Alice"
        assert [s["name"] for s in create_resp.json()["stages"]] == ["Literature Review"]
        assert create_resp.json()["members"][0]["member_role"] == "LEAD"

        # Non-member cannot mutate.
        assert (
            await outsider_c.patch(f"/api/v1/projects/{project_id}", json={"thesis": "Nope"})
        ).status_code == 403

        # Member updates thesis; progress_value stays derived from the 1 active stage (40).
        patch_resp = await a_c.patch(
            f"/api/v1/projects/{project_id}",
            json={"thesis": "Updated thesis", "progress_value": 55},
        )
        assert patch_resp.status_code == 200, patch_resp.text
        assert patch_resp.json()["thesis"] == "Updated thesis"
        assert patch_resp.json()["progress_value"] == 40

        # Member updates stages -> 200.
        stages_resp = await a_c.put(
            f"/api/v1/projects/{project_id}/stages",
            json={
                "stages": [
                    {"name": "Synthesis", "timeframe_label": "Jan 2027", "status": "ACTIVE"},
                    {"name": "Testing", "timeframe_label": "Feb 2027", "status": "PLANNED"},
                ]
            },
        )
        assert stages_resp.status_code == 200, stages_resp.text
        assert [s["name"] for s in stages_resp.json()] == ["Synthesis", "Testing"]

        # Member adds valid https reference -> 201; javascript:/data: -> 422.
        ref_resp = await a_c.post(
            f"/api/v1/projects/{project_id}/references",
            json={"citation_text": "Smith 2025", "url": "https://doi.org/10.1000/xyz"},
        )
        assert ref_resp.status_code == 201, ref_resp.text
        ref_id = ref_resp.json()["id"]

        for bad_url in ("javascript:alert(1)", "data:text/html,hi", "ftp://files.example.com/a", "not-a-url"):
            bad_ref = await a_c.post(
                f"/api/v1/projects/{project_id}/references",
                json={"citation_text": "Bad ref", "url": bad_url},
            )
            assert bad_ref.status_code == 422, f"{bad_url} -> {bad_ref.status_code}"

        # Member can delete reference -> 204.
        assert (
            await a_c.delete(f"/api/v1/projects/{project_id}/references/{ref_id}")
        ).status_code == 204

        # Member invites active teammate Bob as second LEAD -> comma-separated lead_names.
        inv_resp = await a_c.post(
            f"/api/v1/projects/{project_id}/members",
            json={"user_id": str(lead_b.id), "member_role": "LEAD"},
        )
        assert inv_resp.status_code == 201, inv_resp.text
        detail_after_inv = (await a_c.get(f"/api/v1/projects/{project_id}")).json()
        assert detail_after_inv["lead_names"] == "Alice, Bob"

        # Cannot invite inactive alumni or grant ADMIN role as student.
        assert (
            await a_c.post(
                f"/api/v1/projects/{project_id}/members",
                json={"user_id": str(alumni.id), "member_role": "COLLABORATOR"},
            )
        ).status_code == 400
        assert (
            await a_c.post(
                f"/api/v1/projects/{project_id}/members",
                json={"user_id": str(outsider.id), "member_role": "ADMIN"},
            )
        ).status_code == 403

        # Member cannot change status to COMPLETED, remove member, or delete project -> 403.
        assert (
            await a_c.patch(f"/api/v1/projects/{project_id}", json={"status": "COMPLETED"})
        ).status_code == 403
        assert (
            await a_c.delete(f"/api/v1/projects/{project_id}/members/{lead_b.id}")
        ).status_code == 403
        assert (
            await a_c.delete(f"/api/v1/admin/projects/{project_id}")
        ).status_code == 403

        # Admin marks COMPLETED -> snaps progress_value=100 and sets completed_at.
        comp_resp = await admin_c.patch(
            f"/api/v1/projects/{project_id}",
            json={"status": "COMPLETED", "progress_value": 40},
        )
        assert comp_resp.status_code == 200, comp_resp.text
        assert comp_resp.json()["status"] == "COMPLETED"
        assert comp_resp.json()["progress_value"] == 100
        assert comp_resp.json()["completed_at"] is not None

        # Admin status filter works.
        completed_list = await admin_c.get("/api/v1/projects?scope=all&status=completed")
        assert completed_list.status_code == 200
        assert [p["id"] for p in completed_list.json()] == [project_id]

        # Admin removes Bob -> 204; cannot remove last member Alice -> 400.
        assert (
            await admin_c.delete(f"/api/v1/projects/{project_id}/members/{lead_b.id}")
        ).status_code == 204
        assert (
            await admin_c.delete(f"/api/v1/projects/{project_id}/members/{lead_a.id}")
        ).status_code == 400

        # Admin deletes project with 0 updates -> 204.
        assert (
            await admin_c.delete(f"/api/v1/admin/projects/{project_id}")
        ).status_code == 204
        assert (await admin_c.get(f"/api/v1/projects/{project_id}")).status_code == 404

        # Deleting a project with >=1 project_update -> 409.
        p2_resp = await admin_c.post(
            "/api/v1/projects",
            json={"title": "Has Updates Project"},
        )
        assert p2_resp.status_code == 201
        p2_id = UUID(p2_resp.json()["id"])
        assert p2_resp.json()["members"][0]["member_role"] == "ADMIN"
        assert p2_resp.json()["lead_names"] == "Dr. Sun"

        rep = await _seed_report(
            db_session,
            user_id=lead_a.id,
            week_key="2026-W52",
            overall_text="Week 52 overall",
        )
        db_session.add(
            ProjectUpdate(
                report_id=rep.id,
                project_id=p2_id,
                stage_id=None,
                stage_label="Literature Review",
                body_text="Initial reading done.",
            )
        )
        await db_session.commit()

        assert (await admin_c.delete(f"/api/v1/admin/projects/{p2_id}")).status_code == 409

        # Audit logs recorded for mutations.
        audit_actions = set(
            (await db_session.execute(select(AuditLog.action))).scalars().all()
        )
        assert {
            "project.create",
            "project.update",
            "project.stages.replace",
            "project.reference.add",
            "project.reference.delete",
            "project.member.add",
            "project.member.remove",
            "project.delete",
        }.issubset(audit_actions)
    finally:
        for c in (admin_c, a_c, outsider_c):
            await c.aclose()
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_stage_removal_preserves_historical_project_update_snapshot(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
):
    student = await _seed_user(db_session, email="a@zjnu.edu.cn", name="Alice")
    ac = await _open_client_for_user(test_engine, student.email)
    try:
        create_resp = await ac.post("/api/v1/projects", json={"title": "Stage Snapshot Test"})
        assert create_resp.status_code == 201
        project_id = UUID(create_resp.json()["id"])

        put1 = await ac.put(
            f"/api/v1/projects/{project_id}/stages",
            json={
                "stages": [
                    {"name": "Keep Stage", "timeframe_label": "W50", "status": "DONE"},
                    {"name": "Drop Stage", "timeframe_label": "W51", "status": "ACTIVE"},
                ]
            },
        )
        assert put1.status_code == 200
        keep_stage_id = put1.json()[0]["id"]
        drop_stage_id = UUID(put1.json()[1]["id"])

        rep = await _seed_report(
            db_session,
            user_id=student.id,
            week_key="2026-W51",
            overall_text="Overall W51",
        )
        update_row = ProjectUpdate(
            report_id=rep.id,
            project_id=project_id,
            stage_id=drop_stage_id,
            stage_label="Drop Stage",
            body_text="Completed pilot run.",
        )
        db_session.add(update_row)
        await db_session.commit()
        await db_session.refresh(update_row)

        # Updating keep_stage in place preserves its UUID while removing drop_stage.
        put2 = await ac.put(
            f"/api/v1/projects/{project_id}/stages",
            json={
                "stages": [
                    {
                        "id": keep_stage_id,
                        "name": "Keep Stage Renamed",
                        "timeframe_label": "W50-W52",
                        "status": "ACTIVE",
                    },
                    {"name": "New Stage", "timeframe_label": "W53", "status": "PLANNED"},
                ]
            },
        )
        assert put2.status_code == 200, put2.text
        assert put2.json()[0]["id"] == keep_stage_id
        assert put2.json()[0]["name"] == "Keep Stage Renamed"
        assert put2.json()[1]["name"] == "New Stage"

        # Historical ProjectUpdate has stage_id set NULL and stage_label preserved.
        await db_session.refresh(update_row)
        assert update_row.stage_id is None
        assert update_row.stage_label == "Drop Stage"

        # Cross-project stage ID injection rejected.
        bad_put = await ac.put(
            f"/api/v1/projects/{project_id}/stages",
            json={"stages": [{"id": str(uuid4()), "name": "Foreign"}]},
        )
        assert bad_put.status_code == 400
    finally:
        await ac.aclose()
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_non_destructive_demote_and_promote_roundtrip(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
):
    admin = await _seed_user(db_session, email="pi@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    student_a = await _seed_user(db_session, email="a@zjnu.edu.cn", name="Alice")
    student_b = await _seed_user(db_session, email="b@zjnu.edu.cn", name="Bob")
    inactive_student = await _seed_user(
        db_session, email="old@zjnu.edu.cn", name="Old Student", is_active=False
    )

    admin_c = await _open_client_for_user(test_engine, admin.email)
    a_c = await _open_client_for_user(test_engine, student_a.email)
    b_c = await _open_client_for_user(test_engine, student_b.email)
    try:
        create_resp = await admin_c.post(
            "/api/v1/projects",
            json={"title": "Quantum Dot LED", "thesis": "High-efficiency emission"},
        )
        assert create_resp.status_code == 201
        project_id = UUID(create_resp.json()["id"])

        rep = await _seed_report(
            db_session,
            user_id=student_a.id,
            week_key="2026-W51",
            overall_text="Overall W51",
        )
        db_session.add(
            ProjectUpdate(
                report_id=rep.id,
                project_id=project_id,
                stage_id=None,
                stage_label="Literature Review",
                body_text="Preserved after demote.",
            )
        )
        await db_session.commit()

        # Student cannot demote.
        assert (await a_c.post(f"/api/v1/admin/projects/{project_id}/demote")).status_code == 403

        # Admin demotes project -> status=DEMOTED, linked ADMINS direction created, updates intact.
        demote_resp = await admin_c.post(f"/api/v1/admin/projects/{project_id}/demote")
        assert demote_resp.status_code == 200, demote_resp.text
        demote_data = demote_resp.json()
        assert demote_data["project"]["status"] == "DEMOTED"
        direction_id = demote_data["direction"]["id"]
        assert demote_data["direction"]["visibility"] == "ADMINS"
        assert demote_data["direction"]["status"] == "OPEN"
        assert demote_data["direction"]["source_project_id"] == str(project_id)

        detail_after_demote = (await admin_c.get(f"/api/v1/projects/{project_id}")).json()
        assert detail_after_demote["status"] == "DEMOTED"
        assert any(
            n["body_text"] == "Preserved after demote." for n in detail_after_demote["team_notes"]
        )

        # Publish direction to LAB so interested students can join.
        pub_resp = await admin_c.patch(
            f"/api/v1/admin/directions/{direction_id}",
            json={"visibility": "LAB"},
        )
        assert pub_resp.status_code == 200

        # Students express interest; seed an inactive user's interest to ensure skipped.
        assert (
            await a_c.post(
                f"/api/v1/directions/{direction_id}/interest",
                json={"note": "Want to lead synthesis"},
            )
        ).status_code == 200
        assert (
            await b_c.post(
                f"/api/v1/directions/{direction_id}/interest",
                json={"note": "Can run PL measurements"},
            )
        ).status_code == 200
        db_session.add(
            DirectionInterest(
                direction_id=UUID(direction_id),
                user_id=inactive_student.id,
                note="Graduated",
            )
        )
        await db_session.commit()

        # Promote direction -> new ACTIVE project seeding active interested students; direction PROMOTED.
        promote_resp = await admin_c.post(f"/api/v1/admin/directions/{direction_id}/promote")
        assert promote_resp.status_code == 200, promote_resp.text
        prom_data = promote_resp.json()
        new_project_id = UUID(prom_data["project"]["id"])
        assert prom_data["project"]["status"] == "ACTIVE"
        assert prom_data["project"]["origin_direction_id"] == direction_id
        assert prom_data["direction"]["status"] == "PROMOTED"
        assert prom_data["direction"]["promoted_project_id"] == str(new_project_id)

        members = (
            await db_session.execute(
                select(ProjectMember).where(ProjectMember.project_id == new_project_id)
            )
        ).scalars().all()
        roles_by_user = {m.user_id: m.member_role for m in members}
        assert roles_by_user == {
            student_a.id: MemberRole.LEAD,
            student_b.id: MemberRole.COLLABORATOR,
        }

        # Re-promoting an already PROMOTED direction -> 409.
        assert (
            await admin_c.post(f"/api/v1/admin/directions/{direction_id}/promote")
        ).status_code == 409

        # Demoting the promoted project reopens its origin direction instead of duplicating.
        demote2_resp = await admin_c.post(f"/api/v1/admin/projects/{new_project_id}/demote")
        assert demote2_resp.status_code == 200, demote2_resp.text
        assert demote2_resp.json()["direction"]["id"] == direction_id
        assert demote2_resp.json()["direction"]["status"] == "OPEN"
        assert demote2_resp.json()["direction"]["visibility"] == "ADMINS"
        assert demote2_resp.json()["direction"]["source_project_id"] == str(new_project_id)
        assert demote2_resp.json()["direction"]["promoted_project_id"] is None
    finally:
        for c in (admin_c, a_c, b_c):
            await c.aclose()
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_direction_visibility_and_private_isolation(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
):
    admin_a = await _seed_user(db_session, email="pia@zjnu.edu.cn", name="Dr. A", role=UserRole.ADMIN)
    admin_b = await _seed_user(db_session, email="pib@zjnu.edu.cn", name="Dr. B", role=UserRole.ADMIN)
    student = await _seed_user(db_session, email="s@zjnu.edu.cn", name="Lin Wei")
    alumni = await _seed_user(db_session, email="al@zjnu.edu.cn", name="Alumni", is_active=False)

    aa_c = await _open_client_for_user(test_engine, admin_a.email)
    ab_c = await _open_client_for_user(test_engine, admin_b.email)
    s_c = await _open_client_for_user(test_engine, student.email)
    al_c = await _open_client_for_user(test_engine, alumni.email)
    try:
        # Admin A creates PRIVATE, ADMINS, LAB, and ARCHIVED LAB directions.
        priv_id = (
            await aa_c.post(
                "/api/v1/admin/directions",
                json={"title": "Private Idea", "visibility": "PRIVATE"},
            )
        ).json()["id"]
        admins_id = (
            await aa_c.post(
                "/api/v1/admin/directions",
                json={"title": "Admins Idea", "visibility": "ADMINS"},
            )
        ).json()["id"]
        lab_id = (
            await aa_c.post(
                "/api/v1/admin/directions",
                json={"title": "Lab Idea", "visibility": "LAB"},
            )
        ).json()["id"]
        arch_id = (
            await aa_c.post(
                "/api/v1/admin/directions",
                json={"title": "Archived Lab Idea", "visibility": "LAB"},
            )
        ).json()["id"]
        assert (
            await aa_c.patch(
                f"/api/v1/admin/directions/{arch_id}",
                json={"status": "ARCHIVED"},
            )
        ).status_code == 200

        # Admin A sees all 4.
        aa_ids = {d["id"] for d in (await aa_c.get("/api/v1/directions")).json()}
        assert aa_ids == {priv_id, admins_id, lab_id, arch_id}

        # Admin B sees ADMINS, LAB, ARCHIVED but NEVER Admin A's PRIVATE direction.
        ab_ids = {d["id"] for d in (await ab_c.get("/api/v1/directions")).json()}
        assert ab_ids == {admins_id, lab_id, arch_id}
        assert priv_id not in ab_ids

        # Admin B cannot patch or promote Admin A's PRIVATE direction.
        assert (
            await ab_c.patch(
                f"/api/v1/admin/directions/{priv_id}",
                json={"title": "Hijacked"},
            )
        ).status_code in (403, 404)
        assert (
            await ab_c.post(f"/api/v1/admin/directions/{priv_id}/promote")
        ).status_code in (403, 404)

        # Active student sees ONLY LAB & OPEN.
        s_list = (await s_c.get("/api/v1/directions")).json()
        assert [d["id"] for d in s_list] == [lab_id]
        # Filtering for ADMINS/PRIVATE/ARCHIVED as student leaks nothing.
        assert (await s_c.get("/api/v1/directions?visibility=ADMINS")).json() == []
        assert (await s_c.get("/api/v1/directions?visibility=PRIVATE")).json() == []
        assert (await s_c.get("/api/v1/directions?status=ARCHIVED")).json() == []

        # Student can express, update, and withdraw interest on LAB & OPEN.
        add_int = await s_c.post(
            f"/api/v1/directions/{lab_id}/interest",
            json={"note": "First note"},
        )
        assert add_int.status_code == 200
        assert add_int.json()["note"] == "First note"

        upd_int = await s_c.post(
            f"/api/v1/directions/{lab_id}/interest",
            json={"note": "Updated note"},
        )
        assert upd_int.status_code == 200
        assert upd_int.json()["note"] == "Updated note"

        s_lab = (await s_c.get("/api/v1/directions")).json()[0]
        assert s_lab["interest_count"] == 1
        assert s_lab["my_interest"] is True
        assert s_lab["my_interest_note"] == "Updated note"

        # Admin sees the student's interest record.
        aa_lab = next(
            d for d in (await aa_c.get("/api/v1/directions")).json() if d["id"] == lab_id
        )
        assert aa_lab["interest_count"] == 1
        assert aa_lab["interests"][0]["note"] == "Updated note"

        assert (await s_c.delete(f"/api/v1/directions/{lab_id}/interest")).status_code == 204
        s_lab_after = (await s_c.get("/api/v1/directions")).json()[0]
        assert s_lab_after["interest_count"] == 0
        assert s_lab_after["my_interest"] is False

        # Student gets 403/404 targeting ADMINS/PRIVATE/ARCHIVED direction UUIDs.
        for hidden_id in (admins_id, priv_id, arch_id):
            assert (
                await s_c.post(f"/api/v1/directions/{hidden_id}/interest", json={"note": "Try"})
            ).status_code in (403, 404)
            assert (
                await s_c.delete(f"/api/v1/directions/{hidden_id}/interest")
            ).status_code in (403, 404)

        # Student cannot call admin direction endpoints.
        assert (
            await s_c.post("/api/v1/admin/directions", json={"title": "No"})
        ).status_code == 403
        assert (
            await s_c.patch(f"/api/v1/admin/directions/{lab_id}", json={"title": "No"})
        ).status_code == 403
        assert (
            await s_c.post(f"/api/v1/admin/directions/{lab_id}/promote")
        ).status_code == 403

        # Alumni gets 403 on all /api/v1/directions routes.
        assert (await al_c.get("/api/v1/directions")).status_code == 403
        assert (
            await al_c.post(f"/api/v1/directions/{lab_id}/interest", json={"note": "Old"})
        ).status_code == 403
        assert (await al_c.delete(f"/api/v1/directions/{lab_id}/interest")).status_code == 403

        # Promote direction with 0 interests assigns promoting Admin as ADMIN member.
        solo_prom = await aa_c.post(f"/api/v1/admin/directions/{lab_id}/promote")
        assert solo_prom.status_code == 200
        assert solo_prom.json()["project"]["is_member"] is True
        solo_pid = UUID(solo_prom.json()["project"]["id"])
        solo_members = (
            await db_session.execute(
                select(ProjectMember).where(ProjectMember.project_id == solo_pid)
            )
        ).scalars().all()
        assert len(solo_members) == 1
        assert solo_members[0].user_id == admin_a.id
        assert solo_members[0].member_role == MemberRole.ADMIN
    finally:
        for c in (aa_c, ab_c, s_c, al_c):
            await c.aclose()
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_non_member_active_student_cannot_read_demoted_or_archived_project_by_uuid(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
):
    admin = await _seed_user(db_session, email="pi@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    member = await _seed_user(db_session, email="member@zjnu.edu.cn", name="Alice")
    outsider = await _seed_user(db_session, email="outsider@zjnu.edu.cn", name="Bob")

    admin_c = await _open_client_for_user(test_engine, admin.email)
    member_c = await _open_client_for_user(test_engine, member.email)
    outsider_c = await _open_client_for_user(test_engine, outsider.email)
    try:
        active_id = (await member_c.post("/api/v1/projects", json={"title": "Active"})).json()["id"]
        completed_id = (
            await member_c.post("/api/v1/projects", json={"title": "Completed"})
        ).json()["id"]
        archived_id = (
            await member_c.post("/api/v1/projects", json={"title": "Archived"})
        ).json()["id"]
        demoted_id = (
            await member_c.post("/api/v1/projects", json={"title": "Demoted"})
        ).json()["id"]

        assert (
            await admin_c.patch(f"/api/v1/projects/{completed_id}", json={"status": "COMPLETED"})
        ).status_code == 200
        assert (
            await admin_c.patch(f"/api/v1/projects/{archived_id}", json={"status": "ARCHIVED"})
        ).status_code == 200
        assert (
            await admin_c.post(f"/api/v1/admin/projects/{demoted_id}/demote")
        ).status_code == 200

        # Non-member active student can read ACTIVE and COMPLETED, gets 404 on ARCHIVED/DEMOTED.
        assert (await outsider_c.get(f"/api/v1/projects/{active_id}")).status_code == 200
        assert (await outsider_c.get(f"/api/v1/projects/{completed_id}")).status_code == 200
        assert (await outsider_c.get(f"/api/v1/projects/{archived_id}")).status_code == 404
        assert (await outsider_c.get(f"/api/v1/projects/{demoted_id}")).status_code == 404

        # Existing member and Admin retain read access on ARCHIVED and DEMOTED.
        for pid in (archived_id, demoted_id):
            m_resp = await member_c.get(f"/api/v1/projects/{pid}")
            assert m_resp.status_code == 200
            assert m_resp.json()["can_edit"] is False
            a_resp = await admin_c.get(f"/api/v1/projects/{pid}")
            assert a_resp.status_code == 200
            assert a_resp.json()["can_edit"] is True
    finally:
        for c in (admin_c, member_c, outsider_c):
            await c.aclose()
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_cannot_patch_promoted_direction_status_away_from_promoted(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
):
    admin = await _seed_user(db_session, email="pi@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    admin_c = await _open_client_for_user(test_engine, admin.email)
    try:
        open_dir_id = (
            await admin_c.post(
                "/api/v1/admin/directions",
                json={"title": "Open Direction", "visibility": "LAB"},
            )
        ).json()["id"]

        # Cannot transition OPEN -> PROMOTED via PATCH.
        assert (
            await admin_c.patch(
                f"/api/v1/admin/directions/{open_dir_id}",
                json={"status": "PROMOTED"},
            )
        ).status_code == 400

        # Promote cleanly, then reject transitioning PROMOTED -> OPEN or ARCHIVED with 409.
        prom_resp = await admin_c.post(f"/api/v1/admin/directions/{open_dir_id}/promote")
        assert prom_resp.status_code == 200
        promoted_project_id = prom_resp.json()["project"]["id"]

        for target_status in ("OPEN", "ARCHIVED"):
            resp = await admin_c.patch(
                f"/api/v1/admin/directions/{open_dir_id}",
                json={"status": target_status},
            )
            assert resp.status_code == 409, f"{target_status} -> {resp.status_code}"

        # Updating metadata while keeping status=PROMOTED succeeds.
        noop_status = await admin_c.patch(
            f"/api/v1/admin/directions/{open_dir_id}",
            json={"title": "Renamed Promoted Direction", "status": "PROMOTED"},
        )
        assert noop_status.status_code == 200
        assert noop_status.json()["status"] == "PROMOTED"
        assert noop_status.json()["title"] == "Renamed Promoted Direction"

        # Demoting the linked project remains the valid way to reopen it.
        demote_resp = await admin_c.post(f"/api/v1/admin/projects/{promoted_project_id}/demote")
        assert demote_resp.status_code == 200
        assert demote_resp.json()["direction"]["status"] == "OPEN"
    finally:
        await admin_c.aclose()
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_non_admin_members_cannot_edit_non_active_projects(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
):
    admin = await _seed_user(db_session, email="pi@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    member = await _seed_user(db_session, email="member@zjnu.edu.cn", name="Alice")
    peer = await _seed_user(db_session, email="peer@zjnu.edu.cn", name="Bob")

    admin_c = await _open_client_for_user(test_engine, admin.email)
    member_c = await _open_client_for_user(test_engine, member.email)
    try:
        created = await member_c.post("/api/v1/projects", json={"title": "Lifecycle Lock Test"})
        assert created.status_code == 201
        project_id = created.json()["id"]
        assert created.json()["can_edit"] is True

        ref_resp = await member_c.post(
            f"/api/v1/projects/{project_id}/references",
            json={"citation_text": "Seed paper", "url": "https://example.org/paper"},
        )
        assert ref_resp.status_code == 201
        ref_id = ref_resp.json()["id"]

        for non_active_transition in (
            lambda: admin_c.patch(f"/api/v1/projects/{project_id}", json={"status": "COMPLETED"}),
            lambda: admin_c.patch(f"/api/v1/projects/{project_id}", json={"status": "ARCHIVED"}),
            lambda: admin_c.post(f"/api/v1/admin/projects/{project_id}/demote"),
        ):
            assert (await non_active_transition()).status_code == 200

            detail = (await member_c.get(f"/api/v1/projects/{project_id}")).json()
            assert detail["can_edit"] is False
            mine_entry = next(
                p
                for p in (await member_c.get("/api/v1/projects?scope=mine")).json()
                if p["id"] == project_id
            )
            assert mine_entry["can_edit"] is False

            # All member mutation routes return 403 while project is non-active.
            assert (
                await member_c.patch(f"/api/v1/projects/{project_id}", json={"thesis": "Blocked"})
            ).status_code == 403
            assert (
                await member_c.put(
                    f"/api/v1/projects/{project_id}/stages",
                    json={"stages": [{"name": "Blocked Stage"}]},
                )
            ).status_code == 403
            assert (
                await member_c.post(
                    f"/api/v1/projects/{project_id}/references",
                    json={"citation_text": "Blocked ref"},
                )
            ).status_code == 403
            assert (
                await member_c.delete(f"/api/v1/projects/{project_id}/references/{ref_id}")
            ).status_code == 403
            assert (
                await member_c.post(
                    f"/api/v1/projects/{project_id}/members",
                    json={"user_id": str(peer.id)},
                )
            ).status_code == 403

            # Admin retains full edit/reopen control.
            assert (
                await admin_c.patch(f"/api/v1/projects/{project_id}", json={"thesis": "Admin ok"})
            ).status_code == 200
            reopen = await admin_c.patch(
                f"/api/v1/projects/{project_id}",
                json={"status": "ACTIVE"},
            )
            assert reopen.status_code == 200
            assert reopen.json()["can_edit"] is True

            # Member regains edit access once Admin reopens to ACTIVE.
            reopened_detail = (await member_c.get(f"/api/v1/projects/{project_id}")).json()
            assert reopened_detail["can_edit"] is True
    finally:
        for c in (admin_c, member_c):
            await c.aclose()
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_direction_4000_char_description_promotes_and_remains_editable(
    client: httpx.AsyncClient,
    db_session: AsyncSession,
):
    admin = await _seed_user(db_session, email="pi.long@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    long_desc = "A" * 4000
    long_thesis = "B" * 4000

    assert (await _login(client, admin.email)).status_code == 200
    created_dir = await client.post(
        "/api/v1/admin/directions",
        json={"title": "Long Direction", "description": long_desc, "visibility": "ADMINS"},
    )
    assert created_dir.status_code == 201, created_dir.text
    dir_id = created_dir.json()["id"]

    promoted = await client.post(f"/api/v1/admin/directions/{dir_id}/promote", json={})
    assert promoted.status_code == 200, promoted.text
    project = promoted.json()["project"]
    assert len(project["thesis"]) == 4000

    edited = await client.patch(
        f"/api/v1/projects/{project['id']}",
        json={"thesis": long_thesis},
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["thesis"] == long_thesis


@pytest.mark.asyncio
async def test_stage_led_progress_auto_recomputes_on_stage_and_status_changes(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
):
    from app.services.projects import compute_stage_progress

    # Unit edge cases
    assert compute_stage_progress([], ProjectStatus.ACTIVE) == 15
    assert compute_stage_progress([], ProjectStatus.COMPLETED) == 100
    assert (
        compute_stage_progress(
            [ProjectStage(project_id=uuid4(), position=0, name="Plan", status=StageStatus.PLANNED)],
            ProjectStatus.ACTIVE,
        )
        == 12
    )
    assert (
        compute_stage_progress(
            [
                ProjectStage(project_id=uuid4(), position=0, name="A", status=StageStatus.DONE),
                ProjectStage(project_id=uuid4(), position=1, name="B", status=StageStatus.DONE),
            ],
            ProjectStatus.ACTIVE,
        )
        == 95
    )

    admin = await _seed_user(db_session, email="pi.stage@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    student = await _seed_user(db_session, email="s.stage@zjnu.edu.cn", name="Lin Wei")

    admin_c = await _open_client_for_user(test_engine, admin.email)
    s_c = await _open_client_for_user(test_engine, student.email)
    try:
        # Creating project with default 1 ACTIVE stage computes baseline progress = 40 (ignores manual 88).
        created = await s_c.post(
            "/api/v1/projects",
            json={"title": "Stage Led Project", "progress_value": 88},
        )
        assert created.status_code == 201, created.text
        project_id = created.json()["id"]
        assert created.json()["progress_value"] == 40

        # Creating project with explicit 0 stages computes baseline progress = 15.
        empty_proj = await s_c.post(
            "/api/v1/projects",
            json={"title": "Zero Stage Project", "stages": [], "progress_value": 75},
        )
        assert empty_proj.status_code == 201, empty_proj.text
        assert empty_proj.json()["progress_value"] == 15

        # Marking 2 of 4 stages DONE and 1 ACTIVE updates progress_value to 60.
        put_stages = await s_c.put(
            f"/api/v1/projects/{project_id}/stages",
            json={
                "stages": [
                    {"name": "Lit Review", "status": "DONE"},
                    {"name": "Protocol", "status": "DONE"},
                    {"name": "Experiments", "status": "ACTIVE"},
                    {"name": "Manuscript", "status": "PLANNED"},
                ]
            },
        )
        assert put_stages.status_code == 200, put_stages.text
        detail = (await s_c.get(f"/api/v1/projects/{project_id}")).json()
        assert detail["progress_value"] == 60

        # Manual progress_value on PATCH cannot drift away from stages.
        manual_patch = await s_c.patch(
            f"/api/v1/projects/{project_id}",
            json={"thesis": "Refined thesis", "progress_value": 12},
        )
        assert manual_patch.status_code == 200, manual_patch.text
        assert manual_patch.json()["thesis"] == "Refined thesis"
        assert manual_patch.json()["progress_value"] == 60

        # Marking COMPLETED sets progress_value to 100.
        completed = await admin_c.patch(
            f"/api/v1/projects/{project_id}",
            json={"status": "COMPLETED", "progress_value": 25},
        )
        assert completed.status_code == 200, completed.text
        assert completed.json()["progress_value"] == 100

        # Reopening to ACTIVE recomputes from stages -> 60.
        reopened = await admin_c.patch(
            f"/api/v1/projects/{project_id}",
            json={"status": "ACTIVE"},
        )
        assert reopened.status_code == 200, reopened.text
        assert reopened.json()["progress_value"] == 60

        # Direction promotion auto-computes baseline progress from its default 1 ACTIVE stage.
        d_resp = await admin_c.post(
            "/api/v1/admin/directions",
            json={"title": "Stage Led Direction", "visibility": "LAB"},
        )
        assert d_resp.status_code == 201
        prom_resp = await admin_c.post(f"/api/v1/admin/directions/{d_resp.json()['id']}/promote")
        assert prom_resp.status_code == 200, prom_resp.text
        assert prom_resp.json()["project"]["progress_value"] == 40
    finally:
        for c in (admin_c, s_c):
            await c.aclose()
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_team_notes_separates_explicit_and_general_and_deduplicates_same_text(
    test_engine: AsyncEngine,
    db_session: AsyncSession,
):
    admin = await _seed_user(db_session, email="pi.notes@zjnu.edu.cn", name="Dr. Sun", role=UserRole.ADMIN)
    alice = await _seed_user(db_session, email="alice.notes@zjnu.edu.cn", name="Alice")
    bob = await _seed_user(db_session, email="bob.notes@zjnu.edu.cn", name="Bob")
    outsider = await _seed_user(db_session, email="carol.notes@zjnu.edu.cn", name="Carol")
    alumni = await _seed_user(
        db_session, email="dan.notes@zjnu.edu.cn", name="Dan Alumni", is_active=False
    )

    project = Project(
        title="Team Notes Split",
        thesis="Testing separated notes.",
        status=ProjectStatus.ACTIVE,
        created_by=alice.id,
    )
    db_session.add(project)
    await db_session.flush()
    stage = ProjectStage(
        project_id=project.id,
        position=0,
        name="Analysis",
        status=StageStatus.ACTIVE,
    )
    db_session.add_all(
        [
            stage,
            ProjectMember(
                project_id=project.id,
                user_id=alice.id,
                member_role=MemberRole.LEAD,
                invited_by=alice.id,
            ),
            ProjectMember(
                project_id=project.id,
                user_id=bob.id,
                member_role=MemberRole.COLLABORATOR,
                invited_by=alice.id,
            ),
            ProjectMember(
                project_id=project.id,
                user_id=alumni.id,
                member_role=MemberRole.COLLABORATOR,
                invited_by=alice.id,
            ),
        ]
    )
    await db_session.commit()
    await db_session.refresh(stage)

    # Alice W51: identical trimmed text in Overall Progress and explicit update (must be deduped).
    r_a51 = await _seed_report(
        db_session,
        user_id=alice.id,
        week_key="2026-W51",
        overall_text="   Matched exact update text   ",
        share_with_teammates=True,
    )
    db_session.add(
        ProjectUpdate(
            report_id=r_a51.id,
            project_id=project.id,
            stage_id=stage.id,
            stage_label="Analysis",
            body_text="Matched exact update text",
        )
    )
    # Alice W52: explicit update + distinct shared Overall Progress.
    r_a52 = await _seed_report(
        db_session,
        user_id=alice.id,
        week_key="2026-W52",
        overall_text="Alice distinct overall W52",
        share_with_teammates=True,
    )
    db_session.add(
        ProjectUpdate(
            report_id=r_a52.id,
            project_id=project.id,
            stage_id=stage.id,
            stage_label="Analysis",
            body_text="Alice explicit W52",
        )
    )
    # Bob W50: unshared Overall Progress (admin sees, teammate does not).
    await _seed_report(
        db_session,
        user_id=bob.id,
        week_key="2026-W50",
        overall_text="Bob unshared overall W50",
        share_with_teammates=False,
    )
    # Alice W49: distinct shared Overall Progress (for pagination check).
    await _seed_report(
        db_session,
        user_id=alice.id,
        week_key="2026-W49",
        overall_text="Alice shared overall W49",
        share_with_teammates=True,
    )
    await db_session.commit()

    admin_c = await _open_client_for_user(test_engine, admin.email)
    bob_c = await _open_client_for_user(test_engine, bob.email)
    outsider_c = await _open_client_for_user(test_engine, outsider.email)
    alumni_c = await _open_client_for_user(test_engine, alumni.email)
    try:
        # Admin full view: 2 explicit updates, 3 non-duplicate general context items.
        a_full = (await admin_c.get(f"/api/v1/projects/{project.id}")).json()
        assert [u["body_text"] for u in a_full["explicit_updates"]] == [
            "Alice explicit W52",
            "Matched exact update text",
        ]
        assert a_full["explicit_updates"][0]["week_year"] == 2026
        assert a_full["explicit_updates"][0]["author_name"] == "Alice"
        assert a_full["explicit_updates"][0]["stage_label"] == "Analysis"
        assert "week_start" in a_full["explicit_updates"][0]
        assert "created_at" in a_full["explicit_updates"][0]
        assert a_full["has_more_explicit"] is False

        assert [g["body_text"] for g in a_full["general_context"]] == [
            "Alice distinct overall W52",
            "Bob unshared overall W50",
            "Alice shared overall W49",
        ]
        assert all(g["week_year"] == 2026 for g in a_full["general_context"])
        assert a_full["has_more_general"] is False
        assert "Matched exact update text" not in [
            g["body_text"].strip() for g in a_full["general_context"]
        ]

        # Bounded limit=1 still excludes W51 duplicate even though W51 explicit update is outside slice.
        a_lim = (await admin_c.get(f"/api/v1/projects/{project.id}?notes_limit=1")).json()
        assert [u["body_text"] for u in a_lim["explicit_updates"]] == ["Alice explicit W52"]
        assert a_lim["has_more_explicit"] is True
        assert [g["body_text"] for g in a_lim["general_context"]] == [
            "Alice distinct overall W52"
        ]
        assert a_lim["has_more_general"] is True

        a_lim2 = (await admin_c.get(f"/api/v1/projects/{project.id}?notes_limit=2")).json()
        assert [g["body_text"] for g in a_lim2["general_context"]] == [
            "Alice distinct overall W52",
            "Bob unshared overall W50",
        ]
        assert a_lim2["has_more_general"] is True

        # Teammate Bob sees shared non-duplicate general context only.
        b_full = (await bob_c.get(f"/api/v1/projects/{project.id}")).json()
        assert len(b_full["explicit_updates"]) == 2
        assert [g["body_text"] for g in b_full["general_context"]] == [
            "Alice distinct overall W52",
            "Alice shared overall W49",
        ]

        # Alumni sees explicit updates only.
        al_full = (await alumni_c.get(f"/api/v1/projects/{project.id}")).json()
        assert len(al_full["explicit_updates"]) == 2
        assert al_full["general_context"] == []
        assert al_full["has_more_general"] is False

        # Non-member sees empty lists.
        o_full = (await outsider_c.get(f"/api/v1/projects/{project.id}")).json()
        assert o_full["explicit_updates"] == []
        assert o_full["general_context"] == []
        assert o_full["has_more_explicit"] is False
        assert o_full["has_more_general"] is False
    finally:
        for c in (admin_c, bob_c, outsider_c, alumni_c):
            await c.aclose()
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_project_detail_notes_limit_bounds(
    db_session: AsyncSession,
    test_engine: AsyncEngine,
) -> None:
    admin = await _seed_user(
        db_session,
        email="limit-admin@zjnu.edu.cn",
        name="Limit Admin",
        role=UserRole.ADMIN,
    )
    project = Project(
        title="Long Running Project",
        thesis="Multi-year notes pagination check",
        status=ProjectStatus.ACTIVE,
        progress_value=30,
        created_by=admin.id,
    )
    db_session.add(project)
    await db_session.commit()
    await db_session.refresh(project)

    admin_c = await _open_client_for_user(test_engine, admin.email)
    try:
        r_120 = await admin_c.get(f"/api/v1/projects/{project.id}?notes_limit=120")
        assert r_120.status_code == 200, r_120.text

        r_500 = await admin_c.get(f"/api/v1/projects/{project.id}?notes_limit=500")
        assert r_500.status_code == 200, r_500.text

        r_501 = await admin_c.get(f"/api/v1/projects/{project.id}?notes_limit=501")
        assert r_501.status_code == 422, r_501.text
    finally:
        await admin_c.aclose()
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_project_stage_statuses_ordering_in_summary_and_detail(
    db_session: AsyncSession,
    test_engine: AsyncEngine,
) -> None:
    admin = await _seed_user(
        db_session,
        email="stage-statuses-admin@zjnu.edu.cn",
        name="Stage Admin",
        role=UserRole.ADMIN,
    )
    project = Project(
        title="Ordered Stages Study",
        thesis="Verify stage_statuses order in summaries and details",
        status=ProjectStatus.ACTIVE,
        progress_value=47,
        created_by=admin.id,
    )
    db_session.add(project)
    await db_session.flush()
    db_session.add_all(
        [
            ProjectStage(
                project_id=project.id,
                position=0,
                name="1. Literature",
                timeframe_label="Jan",
                status=StageStatus.DONE,
            ),
            ProjectStage(
                project_id=project.id,
                position=1,
                name="2. Data Collection",
                timeframe_label="Feb",
                status=StageStatus.ACTIVE,
            ),
            ProjectStage(
                project_id=project.id,
                position=2,
                name="3. Manuscript",
                timeframe_label="Mar",
                status=StageStatus.PLANNED,
            ),
        ]
    )
    await db_session.commit()
    await db_session.refresh(project)

    admin_c = await _open_client_for_user(test_engine, admin.email)
    try:
        list_res = await admin_c.get("/api/v1/projects?scope=all")
        assert list_res.status_code == 200, list_res.text
        match = next(p for p in list_res.json() if p["id"] == str(project.id))
        assert match["stage_statuses"] == ["DONE", "ACTIVE", "PLANNED"]
        assert match["active_stage_label"] == "2. Data Collection"

        put_res = await admin_c.put(
            f"/api/v1/projects/{project.id}/stages",
            json={
                "stages": [
                    {"name": "1. Literature", "timeframe_label": "Jan", "status": "DONE"},
                    {"name": "2. Data Collection", "timeframe_label": "Feb", "status": "DONE"},
                    {"name": "3. Manuscript", "timeframe_label": "Mar", "status": "ACTIVE"},
                ]
            },
        )
        assert put_res.status_code == 200, put_res.text
        assert [s["status"] for s in put_res.json()] == ["DONE", "DONE", "ACTIVE"]

        list_after = await admin_c.get("/api/v1/projects?scope=all")
        assert list_after.status_code == 200, list_after.text
        match_after = next(p for p in list_after.json() if p["id"] == str(project.id))
        assert match_after["stage_statuses"] == ["DONE", "DONE", "ACTIVE"]
        assert match_after["active_stage_label"] == "3. Manuscript"

        detail_after = await admin_c.get(f"/api/v1/projects/{project.id}")
        assert detail_after.status_code == 200, detail_after.text
        assert [s["status"] for s in detail_after.json()["stages"]] == ["DONE", "DONE", "ACTIVE"]
        assert detail_after.json()["stage_statuses"] == ["DONE", "DONE", "ACTIVE"]
    finally:
        await admin_c.aclose()
        app.dependency_overrides.clear()
