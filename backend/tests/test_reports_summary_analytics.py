from datetime import date, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.cli import create_admin_user, fetch_audit_entries, seed_demo_data
from app.models import (
    AuditLog,
    MemberRole,
    Project,
    ProjectMember,
    ProjectStage,
    ProjectStatus,
    ReportFeedback,
    ReportStatus,
    ResearchDirection,
    StageStatus,
    User,
    UserRole,
    WeeklyReport,
)
from app.services.auth import hash_password
from app.services.calendar import TZ_SHANGHAI, now_shanghai, week_info_for_date, week_info_from_key
from app.services.summary import (
    build_lab_month_summary,
    build_lab_week_summary,
    build_student_4w_strip,
    build_student_month_summary,
)
from app.services.users import previous_week_key_for, create_user_with_period

PASSWORD = "TestPassword123!"


async def _login(client: AsyncClient, email: str, password: str = PASSWORD) -> None:
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text


async def _create_user(
    db: AsyncSession,
    *,
    email: str,
    name: str,
    role: UserRole = UserRole.STUDENT,
    is_active: bool = True,
    participates_in_reports: bool | None = None,
    enrolled_year: int | None = 2025,
    cohort_year: int | None = 2029,
    degree_track: str | None = "PhD Candidate",
    started_week_key: str | None = None,
) -> User:
    current_wk = week_info_for_date(now_shanghai().date()).week_key
    user = await create_user_with_period(
        db,
        email=email,
        name=name,
        password_hash=hash_password(PASSWORD),
        role=role,
        is_active=is_active,
        participates_in_reports=participates_in_reports,
        enrolled_year=enrolled_year,
        cohort_year=cohort_year,
        degree_track=degree_track,
        must_change_password=False,
        current_week_key=started_week_key or current_wk,
    )
    return user


async def _create_project(
    db: AsyncSession,
    *,
    creator: User,
    title: str,
    members: list[tuple[User, MemberRole]],
    status: ProjectStatus = ProjectStatus.ACTIVE,
    stage_name: str = "Stage 2: Data Collection",
) -> tuple[Project, ProjectStage]:
    project = Project(
        title=title,
        thesis="Investigating teacher empathy mechanisms.",
        status=status,
        progress_value=40,
        created_by=creator.id,
    )
    db.add(project)
    await db.flush()
    stage = ProjectStage(
        project_id=project.id,
        position=0,
        name=stage_name,
        timeframe_label="Dec 2026",
        status=StageStatus.ACTIVE,
    )
    db.add(stage)
    for member_user, role in members:
        db.add(
            ProjectMember(
                project_id=project.id,
                user_id=member_user.id,
                member_role=role,
                invited_by=creator.id,
            )
        )
    await db.flush()
    return project, stage


def _shift_week(week_key: str, delta_weeks: int) -> str:
    wk = week_info_for_date(now_shanghai().date())
    from app.services.calendar import week_info_from_key

    base = week_info_from_key(week_key) if week_key else wk
    return week_info_for_date(base.week_start + timedelta(days=7 * delta_weeks)).week_key


@pytest.mark.asyncio
async def test_report_validation_membership_and_blocker_clearing(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    current_wk = week_info_for_date(now_shanghai().date()).week_key
    prev_wk = previous_week_key_for(current_wk)
    next_wk = _shift_week(current_wk, 1)
    too_far_wk = _shift_week(current_wk, 2)

    student = await _create_user(db_session, email="s1@zjnu.edu.cn", name="Lin Wei")
    other = await _create_user(db_session, email="s2@zjnu.edu.cn", name="Zhao Lei")
    own_proj, own_stage = await _create_project(
        db_session,
        creator=student,
        title="Own Project",
        members=[(student, MemberRole.LEAD)],
    )
    other_proj, other_stage = await _create_project(
        db_session,
        creator=other,
        title="Other Project",
        members=[(other, MemberRole.LEAD)],
    )
    archived_proj, _ = await _create_project(
        db_session,
        creator=student,
        title="Completed Project",
        members=[(student, MemberRole.LEAD)],
        status=ProjectStatus.COMPLETED,
    )
    await db_session.commit()

    await _login(client, "s1@zjnu.edu.cn")

    # Malformed week_key & trailing newline rejected
    assert (await client.get(f"/api/v1/me/reports/{current_wk}%0A")).status_code in (400, 422)
    assert (await client.get("/api/v1/me/reports/2026-W99")).status_code in (400, 422)
    assert (
        await client.put(
            "/api/v1/me/reports/not-a-week",
            json={"overall_text": "Valid update", "status": "ON_TRACK"},
        )
    ).status_code in (400, 422)

    # Blank overall_text -> 422
    resp = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={"overall_text": "   \n  ", "status": "ON_TRACK"},
    )
    assert resp.status_code == 422

    # NEED_PI with empty blocker_text -> 422
    resp = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={"overall_text": "Working on preprocessing.", "status": "NEED_PI", "blocker_text": "  "},
    )
    assert resp.status_code == 422

    # Future week beyond current + 1 -> 400
    resp = await client.put(
        f"/api/v1/me/reports/{too_far_wk}",
        json={"overall_text": "Too far ahead", "status": "ON_TRACK"},
    )
    assert resp.status_code == 400

    # current + 1 is allowed
    resp = await client.put(
        f"/api/v1/me/reports/{next_wk}",
        json={"overall_text": "Drafting next week plan.", "status": "ON_TRACK"},
    )
    assert resp.status_code == 200

    # project_updates targeting non-member project -> 403
    resp = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={
            "overall_text": "Update with bad project.",
            "status": "ON_TRACK",
            "project_updates": [
                {"project_id": str(other_proj.id), "stage_id": str(other_stage.id), "body_text": "Oops"}
            ],
        },
    )
    assert resp.status_code == 403

    # project_updates targeting non-ACTIVE project -> 403
    resp = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={
            "overall_text": "Update with completed project.",
            "status": "ON_TRACK",
            "project_updates": [{"project_id": str(archived_proj.id), "body_text": "Done"}],
        },
    )
    assert resp.status_code == 403

    # stage_id from another project -> 400
    resp = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={
            "overall_text": "Update with mismatched stage.",
            "status": "ON_TRACK",
            "project_updates": [
                {
                    "project_id": str(own_proj.id),
                    "stage_id": str(other_stage.id),
                    "body_text": "Wrong stage",
                }
            ],
        },
    )
    assert resp.status_code == 400

    # Save valid NEED_PI with project update on own project (omitting stage_id snapshots active stage)
    resp = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={
            "overall_text": "Need guidance on recruitment extension.",
            "status": "NEED_PI",
            "blocker_text": "Can we extend recruitment into January?",
            "share_with_teammates": True,
            "next_goal_text": "Finalize IRB amendment.",
            "project_updates": [
                {
                    "project_id": str(own_proj.id),
                    "body_text": "Collected 4 new dyads.",
                }
            ],
        },
    )
    assert resp.status_code == 200, resp.text
    saved = resp.json()
    assert saved["status"] == "NEED_PI"
    assert saved["blocker_text"] == "Can we extend recruitment into January?"
    assert saved["project_updates"][0]["stage_label"] == "Stage 2: Data Collection"
    assert saved["project_updates"][0]["stage_id"] is None

    # Save again with explicit stage_id
    resp = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={
            "overall_text": "Need guidance on recruitment extension.",
            "status": "NEED_PI",
            "blocker_text": "Can we extend recruitment into January?",
            "share_with_teammates": True,
            "next_goal_text": "Finalize IRB amendment.",
            "project_updates": [
                {
                    "project_id": str(own_proj.id),
                    "stage_id": str(own_stage.id),
                    "body_text": "Collected 4 new dyads.",
                }
            ],
        },
    )
    assert resp.status_code == 200
    assert resp.json()["project_updates"][0]["stage_id"] == str(own_stage.id)

    # Switching NEED_PI -> ON_TRACK clears blocker_text and request_resolved
    resp = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={
            "overall_text": "Recruitment confirmed, back on track.",
            "status": "ON_TRACK",
            "blocker_text": "Stale blocker text should be cleared",
            "project_updates": [],
        },
    )
    assert resp.status_code == 200, resp.text
    updated = resp.json()
    assert updated["status"] == "ON_TRACK"
    assert updated["blocker_text"] is None
    assert updated["request_resolved"] is False
    assert updated["project_updates"] == []

    # Backfill past week allowed
    assert (
        await client.put(
            f"/api/v1/me/reports/{prev_wk}",
            json={"overall_text": "Backfilled past week.", "status": "ON_TRACK"},
        )
    ).status_code == 200


@pytest.mark.asyncio
async def test_seen_resolve_independence_and_smart_reset_on_edit(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    current_wk = week_info_for_date(now_shanghai().date()).week_key
    prev_wk = previous_week_key_for(current_wk)

    admin = await _create_user(
        db_session,
        email="pi@zjnu.edu.cn",
        name="Dr. Sun",
        role=UserRole.ADMIN,
        participates_in_reports=False,
    )
    student = await _create_user(
        db_session,
        email="lin@zjnu.edu.cn",
        name="Lin Wei",
        started_week_key=prev_wk,
    )
    await db_session.commit()

    # Student submits NEED_PI for current_wk and ON_TRACK for prev_wk
    await _login(client, "lin@zjnu.edu.cn")
    r_need = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={
            "overall_text": "Blocked on ethics form.",
            "status": "NEED_PI",
            "blocker_text": "Please sign Ethics §3.",
        },
    )
    assert r_need.status_code == 200
    need_id = r_need.json()["id"]

    r_ok = await client.put(
        f"/api/v1/me/reports/{prev_wk}",
        json={"overall_text": "Preprocessed 6 dyads with typoo.", "status": "ON_TRACK"},
    )
    assert r_ok.status_code == 200
    ok_id = r_ok.json()["id"]

    # Admin marks NEED_PI Seen -> MUST stay open in needs_your_input with seen_by_id set
    await _login(client, "pi@zjnu.edu.cn")
    seen_resp = await client.patch(f"/api/v1/admin/reports/{need_id}/seen", json={"seen": True})
    assert seen_resp.status_code == 200, seen_resp.text
    assert seen_resp.json()["seen_by_admin"] is True
    assert seen_resp.json()["seen_by_id"] == str(admin.id)
    assert seen_resp.json()["request_resolved"] is False

    wk_view = await client.get(f"/api/v1/admin/weeks/{current_wk}")
    assert wk_view.status_code == 200
    nyi = wk_view.json()["needs_your_input"]
    assert len(nyi) == 1
    assert nyi[0]["report_id"] == need_id
    assert nyi[0]["seen_by_id"] == str(admin.id)
    assert nyi[0]["request_resolved"] is False

    # Admin resolves NEED_PI -> records resolved_by_id without altering seen_by_admin
    unseen_first = await client.patch(f"/api/v1/admin/reports/{need_id}/seen", json={"seen": False})
    assert unseen_first.status_code == 200
    assert unseen_first.json()["seen_by_admin"] is False
    assert unseen_first.json()["seen_by_id"] is None

    res_resp = await client.patch(
        f"/api/v1/admin/reports/{need_id}/resolve", json={"resolved": True}
    )
    assert res_resp.status_code == 200
    assert res_resp.json()["request_resolved"] is True
    assert res_resp.json()["resolved_by_id"] == str(admin.id)
    assert res_resp.json()["seen_by_admin"] is False  # strictly independent!

    # Resolve on non-NEED_PI report -> 400
    assert (
        await client.patch(f"/api/v1/admin/reports/{ok_id}/resolve", json={"resolved": True})
    ).status_code == 400

    # Also mark seen again, and mark prev_wk ON_TRACK seen
    assert (
        await client.patch(f"/api/v1/admin/reports/{need_id}/seen", json={"seen": True})
    ).status_code == 200
    assert (
        await client.patch(f"/api/v1/admin/reports/{ok_id}/seen", json={"seen": True})
    ).status_code == 200

    # Student fixes typo on Seen ON_TRACK report -> seen_by_admin stays True & edited_after_seen=True
    await _login(client, "lin@zjnu.edu.cn")
    edit_ok = await client.put(
        f"/api/v1/me/reports/{prev_wk}",
        json={"overall_text": "Preprocessed 6 dyads with typo fixed.", "status": "ON_TRACK"},
    )
    assert edit_ok.status_code == 200
    edit_ok_data = edit_ok.json()
    assert edit_ok_data["seen_by_admin"] is True
    assert edit_ok_data["edited_after_seen"] is True

    # Student edits blocker_text on Resolved+Seen NEED_PI report -> reopens & clears seen
    edit_need = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={
            "overall_text": "Blocked on ethics form and IRB appendix.",
            "status": "NEED_PI",
            "blocker_text": "Please sign Ethics §3 and review Appendix B.",
        },
    )
    assert edit_need.status_code == 200
    edit_need_data = edit_need.json()
    assert edit_need_data["request_resolved"] is False
    assert edit_need_data["resolved_by_id"] is None
    assert edit_need_data["seen_by_admin"] is False
    assert edit_need_data["seen_by_id"] is None

    # Switching ON_TRACK -> NEED_PI also clears seen_by_admin
    switch_to_need = await client.put(
        f"/api/v1/me/reports/{prev_wk}",
        json={
            "overall_text": "Actually need help on dyad 6.",
            "status": "NEED_PI",
            "blocker_text": "Check outlier exclusion rule.",
        },
    )
    assert switch_to_need.status_code == 200
    assert switch_to_need.json()["seen_by_admin"] is False
    assert switch_to_need.json()["request_resolved"] is False

    # Verify audit_logs captured before_json and after_json
    logs = list(
        (
            await db_session.execute(
                select(AuditLog)
                .where(
                    AuditLog.entity_type == "weekly_report",
                    AuditLog.entity_id == UUID(need_id),
                )
                .order_by(AuditLog.created_at.asc(), AuditLog.id.asc())
            )
        )
        .scalars()
        .all()
    )
    actions = [entry.action for entry in logs]
    assert "report.save" in actions
    assert "report.seen" in actions
    assert "report.resolve" in actions
    save_updates = [e for e in logs if e.action == "report.save" and e.before_json is not None]
    assert len(save_updates) == 1
    assert save_updates[0].before_json["blocker_text"] == "Please sign Ethics §3."
    assert save_updates[0].after_json["request_resolved"] is False
    assert save_updates[0].after_json["seen_by_admin"] is False


@pytest.mark.asyncio
async def test_feedback_thread_and_reply_and_resolve(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    current_wk = week_info_for_date(now_shanghai().date()).week_key
    admin = await _create_user(
        db_session,
        email="pi@zjnu.edu.cn",
        name="Dr. Sun",
        role=UserRole.ADMIN,
        participates_in_reports=False,
    )
    await _create_user(db_session, email="lin@zjnu.edu.cn", name="Lin Wei")
    await db_session.commit()

    await _login(client, "lin@zjnu.edu.cn")
    saved = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={
            "overall_text": "Methods §2.3 drafted.",
            "status": "NEED_PI",
            "blocker_text": "Review sample size justification.",
        },
    )
    report_id = saved.json()["id"]

    await _login(client, "pi@zjnu.edu.cn")
    f1 = await client.post(
        f"/api/v1/admin/reports/{report_id}/feedback",
        json={"body_text": "Good draft — please add power calculation.", "also_resolve": False},
    )
    assert f1.status_code == 200, f1.text
    d1 = f1.json()
    assert len(d1["feedback"]) == 1
    assert d1["seen_by_admin"] is True
    assert d1["seen_by_id"] == str(admin.id)
    assert d1["request_resolved"] is False

    f2 = await client.post(
        f"/api/v1/admin/reports/{report_id}/feedback",
        json={"body_text": "Approved after checking G*Power table.", "also_resolve": True},
    )
    assert f2.status_code == 200, f2.text
    d2 = f2.json()
    assert len(d2["feedback"]) == 2
    assert [x["body_text"] for x in d2["feedback"]] == [
        "Good draft — please add power calculation.",
        "Approved after checking G*Power table.",
    ]
    assert d2["seen_by_admin"] is True
    assert d2["request_resolved"] is True
    assert d2["resolved_by_id"] == str(admin.id)


@pytest.mark.asyncio
async def test_reminder_flow_and_fixed_lab_summary_and_4w_dots(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    current_wk = week_info_for_date(now_shanghai().date()).week_key
    w_minus_1 = _shift_week(current_wk, -1)
    w_minus_2 = _shift_week(current_wk, -2)
    w_minus_3 = _shift_week(current_wk, -3)

    admin = await _create_user(
        db_session,
        email="pi@zjnu.edu.cn",
        name="Dr. Sun",
        role=UserRole.ADMIN,
        participates_in_reports=False,
    )
    lin = await _create_user(
        db_session, email="lin@zjnu.edu.cn", name="Lin Wei", started_week_key=w_minus_3
    )
    zhao = await _create_user(
        db_session, email="zhao@zjnu.edu.cn", name="Zhao Lei", started_week_key=w_minus_3
    )
    chen = await _create_user(
        db_session, email="chen@zjnu.edu.cn", name="Chen Yu", started_week_key=w_minus_3
    )
    missing_stu = await _create_user(
        db_session, email="he@zjnu.edu.cn", name="He Yang", started_week_key=w_minus_3
    )
    alumni = await _create_user(
        db_session,
        email="wu@zjnu.edu.cn",
        name="Wu Jing",
        is_active=True,
        participates_in_reports=True,
        started_week_key=w_minus_3,
    )
    proj, stage = await _create_project(
        db_session,
        creator=lin,
        title="Teacher Empathy Hyperscanning",
        members=[(lin, MemberRole.LEAD), (chen, MemberRole.COLLABORATOR)],
        stage_name="Stage 3: Experiments",
    )
    await db_session.commit()

    # Lin submits all 4 weeks (w-3..w-1 ON_TRACK, current NEED_PI open with project update)
    await _login(client, "lin@zjnu.edu.cn")
    for wk in (w_minus_3, w_minus_2, w_minus_1):
        assert (
            await client.put(
                f"/api/v1/me/reports/{wk}",
                json={"overall_text": f"Progress {wk}", "status": "ON_TRACK"},
            )
        ).status_code == 200
    assert (
        await client.put(
            f"/api/v1/me/reports/{current_wk}",
            json={
                "overall_text": "Need fNIRS probe approval.",
                "status": "NEED_PI",
                "blocker_text": "Approve probe replacement.",
                "project_updates": [
                    {
                        "project_id": str(proj.id),
                        "stage_id": str(stage.id),
                        "body_text": "Preprocessed dyads 14-19.",
                    }
                ],
            },
        )
    ).status_code == 200

    # Zhao submits SLOW
    await _login(client, "zhao@zjnu.edu.cn")
    assert (
        await client.put(
            f"/api/v1/me/reports/{current_wk}",
            json={"overall_text": "Slow recruitment this week.", "status": "SLOW"},
        )
    ).status_code == 200

    # Chen submits ON_TRACK with project update
    await _login(client, "chen@zjnu.edu.cn")
    assert (
        await client.put(
            f"/api/v1/me/reports/{current_wk}",
            json={
                "overall_text": "Behavioral coding complete.",
                "status": "ON_TRACK",
                "project_updates": [
                    {
                        "project_id": str(proj.id),
                        "stage_id": str(stage.id),
                        "body_text": "Cohort B coding done.",
                    }
                ],
            },
        )
    ).status_code == 200

    # Alumni submits current_wk BEFORE becoming Alumni -> must still appear via UNION!
    await _login(client, "wu@zjnu.edu.cn")
    assert (
        await client.put(
            f"/api/v1/me/reports/{current_wk}",
            json={"overall_text": "Final archival notes.", "status": "ON_TRACK"},
        )
    ).status_code == 200

    # Admin transitions Wu Jing to Inactive/Alumni (closes reporting_period at prev week)
    await _login(client, "pi@zjnu.edu.cn")
    deact = await client.patch(
        f"/api/v1/admin/users/{alumni.id}",
        json={"is_active": False, "participates_in_reports": False},
    )
    assert deact.status_code == 200

    # Admin reminds missing tracked members (idempotent on second call)
    r1 = await client.post(f"/api/v1/admin/weeks/{current_wk}/remind", json={})
    assert r1.status_code == 200, r1.text
    assert str(missing_stu.id) in r1.json()["reminded_user_ids"]
    assert r1.json()["count_created"] == 1
    assert str(lin.id) not in r1.json()["reminded_user_ids"]

    r2 = await client.post(
        f"/api/v1/admin/weeks/{current_wk}/remind",
        json={"user_id": str(missing_stu.id)},
    )
    assert r2.status_code == 200
    assert r2.json()["count_created"] == 0
    assert str(missing_stu.id) in r2.json()["already_reminded_user_ids"]

    # Admin weekly overview check: urgency order + fixed summary + 4w strip + Alumni UNION
    overview_resp = await client.get(f"/api/v1/admin/weeks/{current_wk}")
    assert overview_resp.status_code == 200, overview_resp.text
    overview = overview_resp.json()

    # Fixed lab summary
    ls = overview["lab_summary"]
    assert ls["counts"]["expected"] == 4  # lin, zhao, chen, missing_stu (Wu Jing closed)
    assert ls["counts"]["on_track"] == 2  # chen + wu
    assert ls["counts"]["slow"] == 1
    assert ls["counts"]["need_pi"] == 1
    assert ls["counts"]["missing"] == 1
    assert ls["coverage_text"] == "Based on 3 of 4 submitted reports (+1 additional report)"
    # attention_items owns SLOW only; Needs Your Input owns NEED_PI.
    attention_ids = [a["user_id"] for a in ls["attention_items"]]
    assert str(lin.id) not in attention_ids
    assert str(zhao.id) in attention_ids
    assert [n["user_id"] for n in overview["needs_your_input"]] == [str(lin.id)]
    assert len(ls["project_activity"]) == 1
    pa = ls["project_activity"][0]
    assert pa["project_id"] == str(proj.id)
    assert pa["update_count"] == 2
    assert set(pa["contributors"]) == {"Lin Wei", "Chen Yu"}

    # Urgency sort: open NEED_PI (Lin) -> SLOW (Zhao) -> ON_TRACK (Chen, Wu) -> Missing (He)
    rows = overview["member_updates"]
    ordered_names = [row["user_name"] for row in rows]
    assert ordered_names == ["Lin Wei", "Zhao Lei", "Chen Yu", "Wu Jing", "He Yang"]
    assert rows[3]["user_id"] == str(alumni.id)
    assert rows[3]["is_active"] is False
    assert rows[3]["expected_this_week"] is False
    assert rows[4]["submitted"] is False
    assert rows[4]["has_reminder"] is True

    # 4-week strip on Lin Wei
    lin_strip = rows[0]["four_week_strip"]
    assert [d["week_key"] for d in lin_strip["dots"]] == [w_minus_3, w_minus_2, w_minus_1, current_wk]
    assert lin_strip["submitted_count"] == 4
    assert lin_strip["on_track_count"] == 3
    assert lin_strip["need_pi_count"] == 1
    assert "4 of 4 submitted" in lin_strip["summary_text"]

    # Missing student sees Reminder on timeline, clears automatically after saving
    await _login(client, "he@zjnu.edu.cn")
    tl_before = await client.get(f"/api/v1/me/timeline?year={current_wk[:4]}")
    assert tl_before.status_code == 200
    wk_items_before = [
        w for m in tl_before.json()["months"] for w in m["weeks"] if w["week_key"] == current_wk
    ]
    assert wk_items_before[0]["has_reminder"] is True

    save_he = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={"overall_text": "Submitted after reminder.", "status": "ON_TRACK"},
    )
    assert save_he.status_code == 200
    tl_after = await client.get(f"/api/v1/me/timeline?year={current_wk[:4]}")
    wk_items_after = [
        w for m in tl_after.json()["months"] for w in m["weeks"] if w["week_key"] == current_wk
    ]
    assert wk_items_after[0]["has_reminder"] is False
    assert wk_items_after[0]["submitted"] is True


@pytest.mark.asyncio
async def test_monthly_summaries_analytics_and_alumni_export(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    current_info = week_info_for_date(now_shanghai().date())
    current_wk = current_info.week_key
    prev_wk = _shift_week(current_wk, -1)
    ym = current_info.bucket_year_month

    admin = await _create_user(
        db_session,
        email="pi@zjnu.edu.cn",
        name="Dr. Sun",
        role=UserRole.ADMIN,
        participates_in_reports=False,
    )
    stu = await _create_user(
        db_session,
        email="lin@zjnu.edu.cn",
        name="Lin Wei",
        started_week_key=prev_wk,
    )
    newer = await _create_user(
        db_session,
        email="tao@zjnu.edu.cn",
        name="Li Tao",
        started_week_key=current_wk,
    )
    proj, stage = await _create_project(
        db_session,
        creator=stu,
        title="Prosocial Classroom Coding",
        members=[(stu, MemberRole.LEAD)],
        stage_name="Stage 4: Analysis",
    )
    await db_session.commit()

    await _login(client, "lin@zjnu.edu.cn")
    r_cur = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={
            "overall_text": "Finished coding rubric.",
            "status": "ON_TRACK",
            "project_updates": [
                {"project_id": str(proj.id), "stage_id": str(stage.id), "body_text": "IRR = 0.89."}
            ],
        },
    )
    assert r_cur.status_code == 200
    r_prev = await client.put(
        f"/api/v1/me/reports/{prev_wk}",
        json={"overall_text": "Ran pilot reliability check.", "status": "SLOW"},
    )
    assert r_prev.status_code == 200

    # Admin leaves feedback
    await _login(client, "pi@zjnu.edu.cn")
    assert (
        await client.post(
            f"/api/v1/admin/reports/{r_cur.json()['id']}/feedback",
            json={"body_text": "Great reliability score!"},
        )
    ).status_code == 200

    # Student monthly summary
    await _login(client, "lin@zjnu.edu.cn")
    me_m = await client.get(f"/api/v1/me/months/{ym}")
    assert me_m.status_code == 200, me_m.text
    me_m_data = me_m.json()
    assert me_m_data["year_month"] == ym
    assert me_m_data["submitted_weeks"] >= 1
    assert any(u["body_text"] == "IRR = 0.89." for u in me_m_data["project_updates"]) or (
        current_info.bucket_year_month != week_info_for_date(date.fromisoformat(r_cur.json()["week_start"])).bucket_year_month
    )
    assert len(me_m_data["feedback"]) == 1
    assert me_m_data["feedback"][0]["body_text"] == "Great reliability score!"

    # Admin monthly summary + analytics (weeks=4 and weeks=8, invalid rejected)
    await _login(client, "pi@zjnu.edu.cn")
    ad_m = await client.get(f"/api/v1/admin/months/{ym}")
    assert ad_m.status_code == 200, ad_m.text
    assert ad_m.json()["year_month"] == ym
    assert len(ad_m.json()["weeks"]) >= 4

    ad_tl = await client.get(f"/api/v1/admin/timeline?year={current_info.bucket_year}")
    assert ad_tl.status_code == 200
    assert ad_tl.json()["active_tracked_members"] == 2

    an4 = await client.get("/api/v1/admin/analytics?weeks=4")
    assert an4.status_code == 200, an4.text
    assert an4.json()["weeks_window"] == 4
    assert len(an4.json()["weeks"]) == 4
    # In prev_wk, only lin was expected; in current_wk, both lin and tao are expected
    headers_by_wk = {w["week_key"]: w for w in an4.json()["weeks"]}
    assert headers_by_wk[prev_wk]["expected_count"] == 1
    assert headers_by_wk[current_wk]["expected_count"] == 2
    assert len(an4.json()["active_projects"]) == 1
    assert an4.json()["active_projects"][0]["title"] == "Prosocial Classroom Coding"

    an8 = await client.get("/api/v1/admin/analytics?weeks=8")
    assert an8.status_code == 200
    assert len(an8.json()["weeks"]) == 8

    assert (await client.get("/api/v1/admin/analytics?weeks=12")).status_code == 422

    # Transition Lin Wei to Alumni -> export works (md & json), PUT returns 403
    assert (
        await client.patch(
            f"/api/v1/admin/users/{stu.id}",
            json={"is_active": False, "participates_in_reports": False},
        )
    ).status_code == 200

    await _login(client, "lin@zjnu.edu.cn")
    exp_json = await client.get("/api/v1/me/export?format=json")
    assert exp_json.status_code == 200, exp_json.text
    payload = exp_json.json()
    assert payload["user"]["email"] == "lin@zjnu.edu.cn"
    assert len(payload["reports"]) == 2
    assert any(r["week_key"] == current_wk for r in payload["reports"])

    exp_md = await client.get("/api/v1/me/export?format=md")
    assert exp_md.status_code == 200, exp_md.text
    assert "text/markdown" in exp_md.headers["content-type"]
    assert "Finished coding rubric." in exp_md.text
    assert "IRR = 0.89." in exp_md.text
    assert "Great reliability score!" in exp_md.text

    put_blocked = await client.put(
        f"/api/v1/me/reports/{current_wk}",
        json={"overall_text": "Alumni should be blocked.", "status": "ON_TRACK"},
    )
    assert put_blocked.status_code == 403

    # Also verify non-admin cannot access admin reports endpoints
    assert (await client.get(f"/api/v1/admin/weeks/{current_wk}")).status_code == 403
    assert (await client.get("/api/v1/admin/analytics?weeks=4")).status_code == 403


@pytest.mark.asyncio
async def test_cli_seed_demo_and_audit_inspection(db_session: AsyncSession) -> None:
    first = await seed_demo_data(db_session)
    await db_session.commit()
    assert first["users"] > 0
    assert first["projects"] > 0
    assert first["directions"] > 0
    assert first["reports"] > 0

    user_count_1 = len((await db_session.execute(select(User))).scalars().all())
    proj_count_1 = len((await db_session.execute(select(Project))).scalars().all())
    dir_count_1 = len((await db_session.execute(select(ResearchDirection))).scalars().all())
    rep_count_1 = len((await db_session.execute(select(WeeklyReport))).scalars().all())
    fb_count_1 = len((await db_session.execute(select(ReportFeedback))).scalars().all())

    # Second run must be completely idempotent
    await seed_demo_data(db_session)
    await db_session.commit()

    assert len((await db_session.execute(select(User))).scalars().all()) == user_count_1
    assert len((await db_session.execute(select(Project))).scalars().all()) == proj_count_1
    assert len((await db_session.execute(select(ResearchDirection))).scalars().all()) == dir_count_1
    assert len((await db_session.execute(select(WeeklyReport))).scalars().all()) == rep_count_1
    assert len((await db_session.execute(select(ReportFeedback))).scalars().all()) == fb_count_1

    # Seeded admin has participates_in_reports=False
    pi = (
        await db_session.execute(select(User).where(User.email == "sun@zjnu.edu.cn"))
    ).scalar_one()
    assert pi.role == UserRole.ADMIN
    assert pi.participates_in_reports is False

    # Audit inspection returns bounded entries
    entries = await fetch_audit_entries(db_session, limit=20)
    assert len(entries) > 0
    assert len(entries) <= 20

    # CLI create_admin_user sets participates_in_reports=False and rejects duplicates
    extra_admin = await create_admin_user(
        db_session,
        email="co.pi@zjnu.edu.cn",
        name="Dr. Li",
        password=PASSWORD,
    )
    await db_session.commit()
    assert extra_admin.role == UserRole.ADMIN
    assert extra_admin.participates_in_reports is False
    with pytest.raises(ValueError):
        await create_admin_user(
            db_session,
            email="co.pi@zjnu.edu.cn",
            name="Dr. Li Duplicate",
            password=PASSWORD,
        )

    # Pure fixed summary engine handles empty datasets deterministically
    empty_wk = build_lab_week_summary(
        week_key="2026-W50",
        expected_ids=set(),
        reports=[],
        users_by_id={},
        project_updates_by_report={},
    )
    assert empty_wk["counts"]["missing"] == 0
    assert empty_wk["attention_items"] == []
    assert empty_wk["project_activity"] == []

    empty_strip = build_student_4w_strip(
        window_week_keys=["2026-W47", "2026-W48", "2026-W49", "2026-W50"],
        reports_by_week={},
    )
    assert empty_strip["submitted_count"] == 0
    assert empty_strip["summary_text"] == "0 of 4 submitted"

    empty_stu_month = build_student_month_summary(
        year_month="2026-12",
        month_weeks=[week_info_from_key("2026-W50")],
        reports_by_week={},
        project_updates_with_titles=[],
        feedback_with_authors=[],
    )
    assert empty_stu_month["submitted_weeks"] == 0
    assert empty_stu_month["counts"]["missing"] == 1

    empty_lab_month = build_lab_month_summary(
        year_month="2026-12",
        week_keys=["2026-W50"],
        expected_by_week={"2026-W50": set()},
        reports_by_week={"2026-W50": []},
        project_updates_with_context=[],
    )
    assert empty_lab_month["average_submission_rate"] == 0.0


@pytest.mark.asyncio
async def test_out_of_period_submitter_does_not_corrupt_coverage_due_tag_or_rates(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    current_info = week_info_for_date(now_shanghai().date())
    current_wk = current_info.week_key
    prev_wk = _shift_week(current_wk, -1)
    ym = current_info.bucket_year_month

    await _create_user(
        db_session,
        email="pi@zjnu.edu.cn",
        name="Dr. Sun",
        role=UserRole.ADMIN,
        participates_in_reports=False,
    )
    tracked = await _create_user(
        db_session,
        email="tracked@zjnu.edu.cn",
        name="Lin Wei",
        started_week_key=prev_wk,
    )
    out_of_period = await _create_user(
        db_session,
        email="alumni@zjnu.edu.cn",
        name="Wu Jing",
        is_active=True,
        participates_in_reports=True,
        started_week_key=prev_wk,
    )
    await db_session.commit()

    # Wu Jing submits prev_wk and current_wk, then transitions to Alumni (period closes before current_wk).
    await _login(client, "alumni@zjnu.edu.cn")
    assert (
        await client.put(
            f"/api/v1/me/reports/{prev_wk}",
            json={"overall_text": "Last tracked week.", "status": "ON_TRACK"},
        )
    ).status_code == 200
    assert (
        await client.put(
            f"/api/v1/me/reports/{current_wk}",
            json={"overall_text": "Extra farewell note.", "status": "ON_TRACK"},
        )
    ).status_code == 200

    await _login(client, "pi@zjnu.edu.cn")
    assert (
        await client.patch(
            f"/api/v1/admin/users/{out_of_period.id}",
            json={"is_active": False, "participates_in_reports": False},
        )
    ).status_code == 200

    # Case A: tracked member has NOT submitted current_wk; out-of-period Alumni DID.
    # due_tag must stay non-None, coverage_text must report 0 of 1 (+1 additional report).
    overview_a = (await client.get(f"/api/v1/admin/weeks/{current_wk}")).json()
    assert overview_a["lab_summary"]["counts"]["expected"] == 1
    assert overview_a["lab_summary"]["counts"]["missing"] == 1
    assert (
        overview_a["lab_summary"]["coverage_text"]
        == "Based on 0 of 1 submitted reports (+1 additional report)"
    )
    assert {r["user_id"] for r in overview_a["member_updates"]} == {
        str(tracked.id),
        str(out_of_period.id),
    }

    tl_a = (await client.get(f"/api/v1/admin/timeline?year={current_info.bucket_year}")).json()
    cur_item_a = next(
        w for m in tl_a["months"] for w in m["weeks"] if w["week_key"] == current_wk
    )
    assert cur_item_a["expected_count"] == 1
    assert cur_item_a["submitted_count"] == 0
    assert cur_item_a["due_tag"] is not None

    # Case B: tracked member submits current_wk -> rate stays bounded at 1.0, never 2.0.
    await _login(client, "tracked@zjnu.edu.cn")
    assert (
        await client.put(
            f"/api/v1/me/reports/{current_wk}",
            json={"overall_text": "On time update.", "status": "ON_TRACK"},
        )
    ).status_code == 200

    await _login(client, "pi@zjnu.edu.cn")
    overview_b = (await client.get(f"/api/v1/admin/weeks/{current_wk}")).json()
    assert (
        overview_b["lab_summary"]["coverage_text"]
        == "Based on 1 of 1 submitted reports (+1 additional report)"
    )

    tl_b = (await client.get(f"/api/v1/admin/timeline?year={current_info.bucket_year}")).json()
    cur_item_b = next(
        w for m in tl_b["months"] for w in m["weeks"] if w["week_key"] == current_wk
    )
    assert cur_item_b["expected_count"] == 1
    assert cur_item_b["submitted_count"] == 1
    assert cur_item_b["due_tag"] is None

    an4 = (await client.get("/api/v1/admin/analytics?weeks=4")).json()
    assert an4["avg_submission_rate"] <= 1.0
    cur_header = next(w for w in an4["weeks"] if w["week_key"] == current_wk)
    assert cur_header["expected_count"] == 1
    assert cur_header["submitted_count"] == 1
    assert any(row["user_id"] == str(out_of_period.id) for row in an4["matrix"])

    month_summary = (await client.get(f"/api/v1/admin/months/{ym}")).json()
    assert month_summary["average_submission_rate"] <= 1.0
    for wk_stat in month_summary["weeks"]:
        assert wk_stat["submitted_count"] <= wk_stat["expected_count"]


@pytest.mark.asyncio
async def test_cross_year_draft_week_reachable_on_timelines_2026_12_29(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    from datetime import datetime

    from app.services.calendar import TZ_SHANGHAI

    frozen_now = datetime(2026, 12, 29, 10, 0, tzinfo=TZ_SHANGHAI)
    monkeypatch.setattr("app.services.reports.now_shanghai", lambda: frozen_now)

    await _create_user(
        db_session,
        email="pi@zjnu.edu.cn",
        name="Dr. Sun",
        role=UserRole.ADMIN,
        participates_in_reports=False,
    )
    student = await _create_user(
        db_session,
        email="lin@zjnu.edu.cn",
        name="Lin Wei",
        started_week_key="2026-W52",
    )
    student.joined_at = frozen_now
    await db_session.commit()

    # Student timeline
    await _login(client, "lin@zjnu.edu.cn")
    stu_2026 = (await client.get("/api/v1/me/timeline")).json()
    assert stu_2026["year"] == 2026
    assert stu_2026["current_week_key"] == "2026-W53"
    assert 2027 in stu_2026["available_years"]
    assert any(
        w["week_key"] == "2026-W53" for m in stu_2026["months"] for w in m["weeks"]
    )

    stu_2027 = (await client.get("/api/v1/me/timeline?year=2027")).json()
    assert stu_2027["year"] == 2027
    stu_2027_weeks = [w for m in stu_2027["months"] for w in m["weeks"]]
    assert len(stu_2027_weeks) == 1
    assert stu_2027_weeks[0]["week_key"] == "2027-W01"
    assert stu_2027_weeks[0]["due_tag"] == "Draft"

    # Admin timeline
    await _login(client, "pi@zjnu.edu.cn")
    adm_2026 = (await client.get("/api/v1/admin/timeline")).json()
    assert adm_2026["year"] == 2026
    assert adm_2026["current_week_key"] == "2026-W53"
    assert 2027 in adm_2026["available_years"]

    adm_2027 = (await client.get("/api/v1/admin/timeline?year=2027")).json()
    assert adm_2027["year"] == 2027
    adm_2027_weeks = [w for m in adm_2027["months"] for w in m["weeks"]]
    assert len(adm_2027_weeks) == 1
    assert adm_2027_weeks[0]["week_key"] == "2027-W01"
    assert adm_2027_weeks[0]["due_tag"] == "Draft"


@pytest.mark.asyncio
async def test_analytics_latest_contributor_uses_distinct_on(
    db_session: AsyncSession, test_engine
) -> None:
    from sqlalchemy import event

    from app.services.reports import build_admin_analytics

    current_wk = week_info_for_date(now_shanghai().date()).week_key
    prev_wk = _shift_week(current_wk, -1)

    alice = await _create_user(
        db_session, email="alice@zjnu.edu.cn", name="Alice", started_week_key=prev_wk
    )
    bob = await _create_user(
        db_session, email="bob@zjnu.edu.cn", name="Bob", started_week_key=prev_wk
    )
    proj, stage = await _create_project(
        db_session,
        creator=alice,
        title="Distinct On Project",
        members=[(alice, MemberRole.LEAD), (bob, MemberRole.COLLABORATOR)],
    )
    from app.models import ProjectUpdate

    prev_info = week_info_from_key(prev_wk)
    cur_info = week_info_from_key(current_wk)
    r_old = WeeklyReport(
        user_id=alice.id,
        week_key=prev_wk,
        week_start=prev_info.week_start,
        week_end=prev_info.week_end,
        bucket_year_month=prev_info.bucket_year_month,
        overall_text="Old report",
        status="ON_TRACK",
    )
    r_new = WeeklyReport(
        user_id=bob.id,
        week_key=current_wk,
        week_start=cur_info.week_start,
        week_end=cur_info.week_end,
        bucket_year_month=cur_info.bucket_year_month,
        overall_text="New report",
        status="ON_TRACK",
    )
    db_session.add_all([r_old, r_new])
    await db_session.flush()
    db_session.add_all(
        [
            ProjectUpdate(
                report_id=r_old.id,
                project_id=proj.id,
                stage_id=stage.id,
                stage_label=stage.name,
                body_text="Older update",
            ),
            ProjectUpdate(
                report_id=r_new.id,
                project_id=proj.id,
                stage_id=stage.id,
                stage_label=stage.name,
                body_text="Newer update",
            ),
        ]
    )
    await db_session.commit()

    captured_sql: list[str] = []

    def _capture_sql(conn, cursor, statement, parameters, context, executemany):
        captured_sql.append(statement)

    event.listen(test_engine.sync_engine, "before_cursor_execute", _capture_sql)
    try:
        analytics = await build_admin_analytics(db_session, weeks_window=4)
    finally:
        event.remove(test_engine.sync_engine, "before_cursor_execute", _capture_sql)

    assert any("DISTINCT ON" in sql.upper() for sql in captured_sql), captured_sql
    proj_row = next(p for p in analytics.active_projects if p.project_id == proj.id)
    assert proj_row.latest_contributor == "Bob"
    assert proj_row.latest_week_key == current_wk
    assert proj_row.direct_update_count_4w == 2


@pytest.mark.asyncio
async def test_concurrent_first_save_and_concurrent_reminders(
    db_session: AsyncSession, test_engine
) -> None:
    import asyncio

    import httpx
    from sqlalchemy.ext.asyncio import async_sessionmaker

    from app.config import get_settings
    from app.database import get_db
    from app.main import app
    from app.models import ReportReminder
    from app.schemas.reports import ReportSaveRequest
    from app.services.reports import save_weekly_report

    current_info = week_info_for_date(now_shanghai().date())
    current_wk = current_info.week_key

    await _create_user(
        db_session,
        email="pi@zjnu.edu.cn",
        name="Dr. Sun",
        role=UserRole.ADMIN,
        participates_in_reports=False,
    )
    student = await _create_user(
        db_session,
        email="race@zjnu.edu.cn",
        name="Lin Wei",
        started_week_key=current_wk,
    )
    await db_session.commit()

    session_factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)

    # 1. Two concurrent first-time saves for the same (user, week_key)
    async def _do_save(text_value: str) -> UUID:
        async with session_factory() as s:
            user_row = await s.get(User, student.id)
            assert user_row is not None
            report = await save_weekly_report(
                s,
                user=user_row,
                week_info=current_info,
                payload=ReportSaveRequest(overall_text=text_value, status="ON_TRACK"),
            )
            await s.commit()
            return report.id

    id1, id2 = await asyncio.gather(_do_save("First save A"), _do_save("First save B"))
    assert id1 == id2

    async with session_factory() as verify_s:
        rows = (
            await verify_s.execute(
                select(WeeklyReport).where(
                    WeeklyReport.user_id == student.id,
                    WeeklyReport.week_key == current_wk,
                )
            )
        ).scalars().all()
        assert len(rows) == 1

    # 2. Two concurrent POST /admin/weeks/{week_key}/remind requests for a missing student
    missing = await _create_user(
        db_session,
        email="missing@zjnu.edu.cn",
        name="He Yang",
        started_week_key=current_wk,
    )
    await db_session.commit()

    async def _override_get_db():
        async with session_factory() as s:
            yield s

    app.dependency_overrides[get_db] = _override_get_db
    app_origin = get_settings().app_origin
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url=app_origin,
            headers={"Origin": app_origin},
        ) as c1, httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url=app_origin,
            headers={"Origin": app_origin},
        ) as c2:
            await _login(c1, "pi@zjnu.edu.cn")
            await _login(c2, "pi@zjnu.edu.cn")
            r1, r2 = await asyncio.gather(
                c1.post(f"/api/v1/admin/weeks/{current_wk}/remind", json={"user_id": str(missing.id)}),
                c2.post(f"/api/v1/admin/weeks/{current_wk}/remind", json={"user_id": str(missing.id)}),
            )
    finally:
        app.dependency_overrides.clear()

    assert r1.status_code == 200, r1.text
    assert r2.status_code == 200, r2.text
    total_created = r1.json()["count_created"] + r2.json()["count_created"]
    assert total_created == 1
    all_already = r1.json()["already_reminded_user_ids"] + r2.json()["already_reminded_user_ids"]
    assert all_already == [str(missing.id)]

    async with session_factory() as verify_s:
        reminders = (
            await verify_s.execute(
                select(ReportReminder).where(
                    ReportReminder.user_id == missing.id,
                    ReportReminder.week_key == current_wk,
                )
            )
        ).scalars().all()
        assert len(reminders) == 1


@pytest.mark.asyncio
async def test_future_draft_weeks_excluded_from_missing_and_monthly_rates(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services import reports as reports_service

    # Dec 2026 bucketed weeks: W49 (Nov 30), W50 (Dec 7), W51 (Dec 14), W52 (Dec 21), W53 (Dec 28).
    fixed_now = datetime(2026, 12, 9, 10, 0, tzinfo=TZ_SHANGHAI)  # 2026-W50
    monkeypatch.setattr(reports_service, "now_shanghai", lambda: fixed_now)

    month_weeks = [week_info_from_key(f"2026-W{w}") for w in (49, 50, 51, 52, 53)]
    week_keys = [wi.week_key for wi in month_weeks]

    await _create_user(
        db_session,
        email="pi.future@zjnu.edu.cn",
        name="Dr. Sun",
        role=UserRole.ADMIN,
        participates_in_reports=False,
    )
    student = await _create_user(
        db_session,
        email="stu.future@zjnu.edu.cn",
        name="Lin Wei",
        started_week_key="2026-W49",
    )
    await db_session.commit()

    # Pure helper checks: W49 submitted, W50 missing, W51..W53 future Draft.
    w49_report = WeeklyReport(
        id=uuid4(),
        user_id=student.id,
        week_key="2026-W49",
        week_start=month_weeks[0].week_start,
        week_end=month_weeks[0].week_end,
        bucket_year_month="2026-12",
        overall_text="Submitted W49.",
        status=ReportStatus.ON_TRACK,
        submitted_at=fixed_now,
        updated_at=fixed_now,
    )
    stu_summary = build_student_month_summary(
        year_month="2026-12",
        month_weeks=month_weeks,
        reports_by_week={"2026-W49": w49_report},
        project_updates_with_titles=[],
        feedback_with_authors=[],
        now_dt=fixed_now,
    )
    assert len(stu_summary["weeks"]) == 5
    by_wk = {w["week_key"]: w for w in stu_summary["weeks"]}
    assert by_wk["2026-W51"]["due_tag"] == "Draft"
    assert by_wk["2026-W52"]["due_tag"] == "Draft"
    assert by_wk["2026-W53"]["due_tag"] == "Draft"
    assert stu_summary["total_weeks"] == 2
    assert stu_summary["submitted_weeks"] == 1
    assert stu_summary["counts"]["missing"] == 1

    lab_summary = build_lab_month_summary(
        year_month="2026-12",
        week_keys=week_keys,
        expected_by_week={wk: {student.id} for wk in week_keys},
        reports_by_week={"2026-W49": [w49_report]},
        project_updates_with_context=[],
        now_dt=fixed_now,
    )
    assert lab_summary["counts"]["expected"] == 2
    assert lab_summary["counts"]["missing"] == 1
    assert lab_summary["average_expected"] == 1.0
    assert lab_summary["average_submitted"] == 0.5
    assert lab_summary["average_submission_rate"] == 0.5
    lab_by_wk = {w["week_key"]: w for w in lab_summary["weeks"]}
    assert lab_by_wk["2026-W51"]["missing"] == 0
    assert lab_by_wk["2026-W52"]["missing"] == 0
    assert lab_by_wk["2026-W53"]["missing"] == 0

    # API view wiring check: submit W49 and verify /me/months/2026-12 and /admin/months/2026-12.
    await _login(client, "stu.future@zjnu.edu.cn")
    assert (
        await client.put(
            "/api/v1/me/reports/2026-W49",
            json={"overall_text": "Done W49.", "status": "ON_TRACK"},
        )
    ).status_code == 200
    stu_api = (await client.get("/api/v1/me/months/2026-12")).json()
    assert stu_api["total_weeks"] == 2
    assert stu_api["counts"]["missing"] == 1
    assert next(w for w in stu_api["weeks"] if w["week_key"] == "2026-W52")["due_tag"] == "Draft"

    await _login(client, "pi.future@zjnu.edu.cn")
    adm_api = (await client.get("/api/v1/admin/months/2026-12")).json()
    assert adm_api["counts"]["expected"] == 2
    assert adm_api["counts"]["missing"] == 1
    assert adm_api["average_submission_rate"] == 0.5
    assert next(w for w in adm_api["weeks"] if w["week_key"] == "2026-W52")["missing"] == 0


@pytest.mark.asyncio
async def test_direct_update_count_4w_excludes_future_drafted_week_updates(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    current_wk = week_info_for_date(now_shanghai().date()).week_key
    next_wk = _shift_week(current_wk, 1)

    admin = await _create_user(
        db_session,
        email="pi.4w@zjnu.edu.cn",
        name="Dr. Sun",
        role=UserRole.ADMIN,
        participates_in_reports=False,
    )
    student = await _create_user(
        db_session,
        email="stu.4w@zjnu.edu.cn",
        name="Zhao Lei",
        started_week_key=current_wk,
    )
    project, stage = await _create_project(
        db_session,
        creator=admin,
        title="4W Bound Project",
        members=[(admin, MemberRole.ADMIN), (student, MemberRole.LEAD)],
    )
    await db_session.commit()

    await _login(client, "stu.4w@zjnu.edu.cn")
    assert (
        await client.put(
            f"/api/v1/me/reports/{current_wk}",
            json={
                "overall_text": "Current week work.",
                "status": "ON_TRACK",
                "project_updates": [
                    {
                        "project_id": str(project.id),
                        "stage_id": str(stage.id),
                        "body_text": "Current week update.",
                    }
                ],
            },
        )
    ).status_code == 200
    assert (
        await client.put(
            f"/api/v1/me/reports/{next_wk}",
            json={
                "overall_text": "Drafted next week.",
                "status": "ON_TRACK",
                "project_updates": [
                    {
                        "project_id": str(project.id),
                        "stage_id": str(stage.id),
                        "body_text": "Future week draft update.",
                    }
                ],
            },
        )
    ).status_code == 200

    await _login(client, "pi.4w@zjnu.edu.cn")
    detail = (await client.get(f"/api/v1/projects/{project.id}")).json()
    assert detail["recent_summary"]["direct_update_count_4w"] == 1

    analytics = (await client.get("/api/v1/admin/analytics?weeks=4")).json()
    proj_row = next(p for p in analytics["active_projects"] if p["project_id"] == str(project.id))
    assert proj_row["direct_update_count_4w"] == 1


@pytest.mark.asyncio
async def test_student_timeline_and_monthly_respect_reporting_periods_for_alumni_and_non_reporting_admin(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.models import ReportingPeriod
    from app.services import reports as reports_service

    fixed_now = datetime(2026, 12, 23, 10, 0, tzinfo=TZ_SHANGHAI)  # 2026-W52
    monkeypatch.setattr(reports_service, "now_shanghai", lambda: fixed_now)

    await _create_user(
        db_session,
        email="pi.period@zjnu.edu.cn",
        name="Dr. Sun",
        role=UserRole.ADMIN,
        participates_in_reports=False,
    )
    alumni = User(
        email="al.period@zjnu.edu.cn",
        password_hash=hash_password(PASSWORD),
        name="Wu Jing",
        role=UserRole.STUDENT,
        is_active=False,
        participates_in_reports=False,
        must_change_password=False,
        joined_at=datetime(2025, 9, 1, 9, 0, tzinfo=TZ_SHANGHAI),
        deactivated_at=datetime(2026, 12, 16, 9, 0, tzinfo=TZ_SHANGHAI),
    )
    alumni_empty = User(
        email="al.empty@zjnu.edu.cn",
        password_hash=hash_password(PASSWORD),
        name="Zhang Hao",
        role=UserRole.STUDENT,
        is_active=False,
        participates_in_reports=False,
        must_change_password=False,
        joined_at=datetime(2025, 9, 1, 9, 0, tzinfo=TZ_SHANGHAI),
        deactivated_at=datetime(2026, 6, 15, 9, 0, tzinfo=TZ_SHANGHAI),
    )
    db_session.add_all([alumni, alumni_empty])
    await db_session.flush()
    db_session.add(
        ReportingPeriod(
            user_id=alumni.id,
            started_week_key="2026-W49",
            ended_week_key="2026-W50",
        )
    )
    for wk in ("2026-W49", "2026-W50"):
        wi = week_info_from_key(wk)
        db_session.add(
            WeeklyReport(
                user_id=alumni.id,
                week_key=wk,
                week_start=wi.week_start,
                week_end=wi.week_end,
                bucket_year_month=wi.bucket_year_month,
                overall_text=f"Alumni report {wk}",
                status=ReportStatus.ON_TRACK,
            )
        )
    await db_session.commit()

    # Alumni with reports in W49 and W50
    await _login(client, "al.period@zjnu.edu.cn")
    tl = (await client.get("/api/v1/me/timeline?year=2026")).json()
    assert tl["default_week_key"] == "2026-W50"
    assert tl["tenure_end_year"] == 2026
    weeks_by_key = {w["week_key"]: w for m in tl["months"] for w in m["weeks"]}
    assert weeks_by_key["2026-W49"]["expected"] is True
    assert weeks_by_key["2026-W50"]["expected"] is True
    assert weeks_by_key["2026-W51"]["expected"] is False
    assert weeks_by_key["2026-W51"]["due_tag"] is None
    assert weeks_by_key["2026-W52"]["expected"] is False
    assert weeks_by_key["2026-W52"]["due_tag"] is None

    mo = (await client.get("/api/v1/me/months/2026-12")).json()
    assert mo["total_weeks"] == 2
    assert mo["submitted_weeks"] == 2
    assert mo["counts"]["missing"] == 0
    mo_weeks = {w["week_key"]: w for w in mo["weeks"]}
    assert mo_weeks["2026-W51"]["expected"] is False
    assert mo_weeks["2026-W51"]["due_tag"] is None
    assert mo_weeks["2026-W52"]["expected"] is False
    assert mo_weeks["2026-W52"]["due_tag"] is None

    wk51 = (await client.get("/api/v1/me/reports/2026-W51")).json()
    assert wk51["due_tag"] is None

    # Alumni with 0 reports falls back to current_week_key
    await _login(client, "al.empty@zjnu.edu.cn")
    tl_empty = (await client.get("/api/v1/me/timeline?year=2026")).json()
    assert tl_empty["default_week_key"] == "2026-W52"
    assert tl_empty["tenure_end_year"] == 2026

    # Non-reporting Admin sees expected=False, due_tag=None on elapsed weeks, missing=0
    await _login(client, "pi.period@zjnu.edu.cn")
    adm_tl = (await client.get("/api/v1/me/timeline?year=2026")).json()
    assert adm_tl["default_week_key"] == "2026-W52"
    assert adm_tl["tenure_end_year"] is None
    adm_weeks = {w["week_key"]: w for m in adm_tl["months"] for w in m["weeks"]}
    for wk in ("2026-W49", "2026-W50", "2026-W51", "2026-W52"):
        assert adm_weeks[wk]["expected"] is False
        assert adm_weeks[wk]["due_tag"] is None

    adm_mo = (await client.get("/api/v1/me/months/2026-12")).json()
    assert adm_mo["total_weeks"] == 0
    assert adm_mo["submitted_weeks"] == 0
    assert adm_mo["counts"]["missing"] == 0


@pytest.mark.asyncio
async def test_admin_week_overview_surfaces_earlier_open_requests_and_clean_summary_text(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.models import ProjectUpdate
    from app.services import reports as reports_service

    fixed_now = datetime(2026, 12, 23, 10, 0, tzinfo=TZ_SHANGHAI)  # 2026-W52
    monkeypatch.setattr(reports_service, "now_shanghai", lambda: fixed_now)

    await _create_user(
        db_session,
        email="pi.earlier@zjnu.edu.cn",
        name="Dr. Sun",
        role=UserRole.ADMIN,
        participates_in_reports=False,
    )
    lin = await _create_user(
        db_session, email="lin.earlier@zjnu.edu.cn", name="Lin Wei", started_week_key="2026-W50"
    )
    zhao = await _create_user(
        db_session, email="zhao.earlier@zjnu.edu.cn", name="Zhao Lei", started_week_key="2026-W50"
    )
    chen = await _create_user(
        db_session, email="chen.earlier@zjnu.edu.cn", name="Chen Yu", started_week_key="2026-W50"
    )
    proj, stage = await _create_project(
        db_session,
        creator=lin,
        title="Teacher Empathy Hyperscanning",
        members=[(lin, MemberRole.LEAD), (chen, MemberRole.COLLABORATOR)],
        stage_name="Stage 2",
    )

    def _make_rep(user: User, wk: str, status: ReportStatus, *, overall: str, blocker: str | None = None, resolved: bool = False):
        wi = week_info_from_key(wk)
        return WeeklyReport(
            user_id=user.id,
            week_key=wk,
            week_start=wi.week_start,
            week_end=wi.week_end,
            bucket_year_month=wi.bucket_year_month,
            overall_text=overall,
            status=status,
            blocker_text=blocker,
            request_resolved=resolved,
        )

    db_session.add_all(
        [
            _make_rep(zhao, "2026-W50", ReportStatus.NEED_PI, overall="W50 issue", blocker="Need W50 help"),
            _make_rep(lin, "2026-W51", ReportStatus.NEED_PI, overall="W51 Lin", blocker="Need W51 Lin"),
            _make_rep(chen, "2026-W51", ReportStatus.NEED_PI, overall="W51 Chen", blocker="Need W51 Chen"),
            _make_rep(
                zhao,
                "2026-W51",
                ReportStatus.NEED_PI,
                overall="W51 resolved",
                blocker="Already fixed",
                resolved=True,
            ),
        ]
    )
    rep_w52_need = _make_rep(
        lin, "2026-W52", ReportStatus.NEED_PI, overall="Need probe sign-off", blocker="Approve probe"
    )
    rep_w52_resolved = _make_rep(
        chen,
        "2026-W52",
        ReportStatus.NEED_PI,
        overall="Resolved W52 request",
        blocker="Done already",
        resolved=True,
    )
    rep_w52_slow = _make_rep(
        zhao, "2026-W52", ReportStatus.SLOW, overall="Recruitment slowed by exams."
    )
    db_session.add_all([rep_w52_need, rep_w52_resolved, rep_w52_slow])
    await db_session.flush()
    db_session.add_all(
        [
            ProjectUpdate(
                report_id=rep_w52_need.id,
                project_id=proj.id,
                stage_id=stage.id,
                stage_label=stage.name,
                body_text="Flagged Channel 12.",
            ),
            ProjectUpdate(
                report_id=rep_w52_resolved.id,
                project_id=proj.id,
                stage_id=stage.id,
                stage_label=stage.name,
                body_text="Coded Cohort B.",
            ),
        ]
    )
    await db_session.commit()

    await _login(client, "pi.earlier@zjnu.edu.cn")
    overview = (await client.get("/api/v1/admin/weeks/2026-W52")).json()

    # Earlier open requests strictly before 2026-W52, newest-first, unresolved only
    assert overview["earlier_open_requests"] == [
        {
            "week_key": "2026-W51",
            "week_start": "2026-12-14",
            "week_end": "2026-12-20",
            "open_count": 2,
            "member_names": ["Chen Yu", "Lin Wei"],
        },
        {
            "week_key": "2026-W50",
            "week_start": "2026-12-07",
            "week_end": "2026-12-13",
            "open_count": 1,
            "member_names": ["Zhao Lei"],
        },
    ]

    # attention_items owns SLOW only (excludes open & resolved NEED_PI), no redundant prefix
    attention = overview["lab_summary"]["attention_items"]
    assert len(attention) == 1
    assert attention[0]["user_id"] == str(zhao.id)
    assert attention[0]["status"] == "SLOW"
    assert attention[0]["summary_text"] == "Recruitment slowed by exams."
    assert not attention[0]["summary_text"].startswith("Slow: ")
    assert not attention[0]["summary_text"].startswith("Need PI: ")

    # project_activity summary_text does NOT repeat project_title
    pa = overview["lab_summary"]["project_activity"][0]
    assert pa["project_title"] == "Teacher Empathy Hyperscanning"
    assert "Teacher Empathy Hyperscanning" not in pa["summary_text"]
    assert "2 updates logged" in pa["summary_text"]
    assert "Stage 2" in pa["summary_text"]


@pytest.mark.asyncio
async def test_monthly_summaries_include_chronological_overall_updates_for_overall_only_reporters(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services import reports as reports_service

    fixed_now = datetime(2026, 12, 23, 10, 0, tzinfo=TZ_SHANGHAI)  # 2026-W52
    monkeypatch.setattr(reports_service, "now_shanghai", lambda: fixed_now)

    await _create_user(
        db_session,
        email="pi.overall@zjnu.edu.cn",
        name="Dr. Sun",
        role=UserRole.ADMIN,
        participates_in_reports=False,
    )
    stu = await _create_user(
        db_session,
        email="stu.overall@zjnu.edu.cn",
        name="Zhou Min",
        started_week_key="2026-W49",
    )
    await db_session.commit()

    await _login(client, "stu.overall@zjnu.edu.cn")
    assert (
        await client.put(
            "/api/v1/me/reports/2026-W51",
            json={
                "overall_text": "Second overall-only note.",
                "status": "NEED_PI",
                "blocker_text": "Need ethics feedback.",
            },
        )
    ).status_code == 200
    assert (
        await client.put(
            "/api/v1/me/reports/2026-W49",
            json={
                "overall_text": "First overall-only note.",
                "status": "ON_TRACK",
            },
        )
    ).status_code == 200

    me_m = (await client.get("/api/v1/me/months/2026-12")).json()
    assert me_m["project_updates"] == []
    assert [
        (
            u["week_key"],
            u["week_start"],
            u["week_end"],
            u["user_id"],
            u["user_name"],
            u["status"],
            u["request_resolved"],
            u["overall_text"],
        )
        for u in me_m["overall_updates"]
    ] == [
        (
            "2026-W49",
            "2026-11-30",
            "2026-12-06",
            str(stu.id),
            "Zhou Min",
            "ON_TRACK",
            False,
            "First overall-only note.",
        ),
        (
            "2026-W51",
            "2026-12-14",
            "2026-12-20",
            str(stu.id),
            "Zhou Min",
            "NEED_PI",
            False,
            "Second overall-only note.",
        ),
    ]

    await _login(client, "pi.overall@zjnu.edu.cn")
    ad_m = (await client.get("/api/v1/admin/months/2026-12")).json()
    assert ad_m["project_updates"] == []
    assert [u["overall_text"] for u in ad_m["overall_updates"]] == [
        "First overall-only note.",
        "Second overall-only note.",
    ]
    assert ad_m["overall_updates"][0]["user_name"] == "Zhou Min"
    assert ad_m["overall_updates"][1]["status"] == "NEED_PI"
    assert ad_m["overall_updates"][1]["request_resolved"] is False
