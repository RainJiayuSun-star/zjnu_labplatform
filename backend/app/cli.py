import argparse
import asyncio
from datetime import datetime, timedelta, timezone
import json
import sys
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import dispose_engine, get_session_factory
from app.models import (
    AuditLog,
    DirectionInterest,
    DirectionStatus,
    DirectionVisibility,
    MemberRole,
    Project,
    ProjectMember,
    ProjectReference,
    ProjectStage,
    ProjectStatus,
    ProjectUpdate,
    ReportFeedback,
    ReportReminder,
    ReportStatus,
    ReportingPeriod,
    ResearchDirection,
    StageStatus,
    User,
    UserRole,
    WeeklyReport,
)
from app.services.audit import record_audit
from app.services.auth import hash_password, normalize_email
from app.services.calendar import now_shanghai, week_info_for_date
from app.services.projects import compute_stage_progress
from app.services.users import create_user_with_period, serialize_user_audit

DEMO_PASSWORD = "LabDemo2026!"


async def create_admin_user(
    db: AsyncSession,
    *,
    email: str,
    name: str,
    password: str,
) -> User:
    cleaned_email = normalize_email(email)
    cleaned_name = name.strip()
    if not cleaned_email:
        raise ValueError("Email cannot be empty")
    if not cleaned_name:
        raise ValueError("Name cannot be empty")
    if not password.strip() or len(password) < 8:
        raise ValueError("Password must be at least 8 non-blank characters")

    existing = (
        await db.execute(select(User).where(User.email == cleaned_email))
    ).scalar_one_or_none()
    if existing is not None:
        raise ValueError(f"User with email {cleaned_email} already exists")

    user = await create_user_with_period(
        db,
        email=cleaned_email,
        name=cleaned_name,
        password_hash=hash_password(password),
        role=UserRole.ADMIN,
        participates_in_reports=False,
        must_change_password=False,
        is_active=True,
    )
    record_audit(
        db,
        actor_id=None,
        action="cli.create_admin",
        entity_type="user",
        entity_id=user.id,
        before=None,
        after=serialize_user_audit(user),
    )
    return user


async def fetch_audit_entries(db: AsyncSession, *, limit: int = 20) -> list[AuditLog]:
    bounded_limit = max(1, min(limit, 500))
    return list(
        (
            await db.execute(
                select(AuditLog)
                .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
                .limit(bounded_limit)
            )
        )
        .scalars()
        .all()
    )


async def _ensure_user(
    db: AsyncSession,
    *,
    email: str,
    name: str,
    role: UserRole,
    is_active: bool,
    participates_in_reports: bool,
    enrolled_year: int | None,
    cohort_year: int | None,
    degree_track: str | None,
    period_start_wk: str | None,
    period_end_wk: str | None,
    joined_at: datetime,
) -> tuple[User, bool]:
    normalized = normalize_email(email)
    existing = (
        await db.execute(select(User).where(User.email == normalized))
    ).scalar_one_or_none()
    if existing is not None:
        return existing, False

    user = User(
        email=normalized,
        password_hash=hash_password(DEMO_PASSWORD),
        name=name,
        role=role,
        is_active=is_active,
        participates_in_reports=participates_in_reports,
        enrolled_year=enrolled_year,
        cohort_year=cohort_year,
        degree_track=degree_track,
        must_change_password=False,
        password_updated_at=joined_at,
        joined_at=joined_at,
        deactivated_at=None if is_active else now_shanghai(),
    )
    db.add(user)
    await db.flush()

    if period_start_wk is not None:
        db.add(
            ReportingPeriod(
                user_id=user.id,
                started_week_key=period_start_wk,
                ended_week_key=period_end_wk,
            )
        )
        await db.flush()

    record_audit(
        db,
        actor_id=None,
        action="cli.seed_demo.user",
        entity_type="user",
        entity_id=user.id,
        before=None,
        after=serialize_user_audit(user),
    )
    return user, True


async def _ensure_project(
    db: AsyncSession,
    *,
    title: str,
    thesis: str,
    proposal_note: str,
    status: ProjectStatus,
    progress_value: int | None = None,
    created_by: User,
    stages: list[tuple[str, str, StageStatus]],
    references: list[tuple[str, str | None]],
    members: list[tuple[User, MemberRole]],
) -> tuple[Project, dict[str, ProjectStage], bool]:
    del progress_value  # Derived strictly from stages and status.
    existing = (
        await db.execute(select(Project).where(Project.title == title))
    ).scalar_one_or_none()
    if existing is not None:
        stage_rows = (
            await db.execute(select(ProjectStage).where(ProjectStage.project_id == existing.id))
        ).scalars().all()
        return existing, {s.name: s for s in stage_rows}, False

    project = Project(
        title=title,
        thesis=thesis,
        proposal_note=proposal_note,
        status=status,
        completed_at=now_shanghai().date() if status == ProjectStatus.COMPLETED else None,
        progress_value=15,
        created_by=created_by.id,
    )
    db.add(project)
    await db.flush()

    stage_map: dict[str, ProjectStage] = {}
    stage_objs: list[ProjectStage] = []
    for idx, (st_name, tf_label, st_status) in enumerate(stages):
        stage = ProjectStage(
            project_id=project.id,
            position=idx,
            name=st_name,
            timeframe_label=tf_label,
            status=st_status,
        )
        db.add(stage)
        stage_map[st_name] = stage
        stage_objs.append(stage)

    project.progress_value = compute_stage_progress(stage_objs, status)

    for citation, url in references:
        db.add(
            ProjectReference(
                project_id=project.id,
                citation_text=citation,
                url=url,
                added_by=created_by.id,
            )
        )

    for member_user, m_role in members:
        db.add(
            ProjectMember(
                project_id=project.id,
                user_id=member_user.id,
                member_role=m_role,
                invited_by=created_by.id,
            )
        )

    await db.flush()
    record_audit(
        db,
        actor_id=created_by.id,
        action="cli.seed_demo.project",
        entity_type="project",
        entity_id=project.id,
        before=None,
        after={
            "title": project.title,
            "status": project.status.value,
            "progress_value": project.progress_value,
        },
    )
    return project, stage_map, True


async def _ensure_direction(
    db: AsyncSession,
    *,
    title: str,
    methods: str,
    description: str,
    visibility: DirectionVisibility,
    proposed_by: User,
    interests: list[tuple[User, str]],
) -> tuple[ResearchDirection, bool]:
    existing = (
        await db.execute(select(ResearchDirection).where(ResearchDirection.title == title))
    ).scalar_one_or_none()
    if existing is not None:
        return existing, False

    direction = ResearchDirection(
        title=title,
        methods=methods,
        description=description,
        visibility=visibility,
        status=DirectionStatus.OPEN,
        proposed_by=proposed_by.id,
    )
    db.add(direction)
    await db.flush()
    for user, note in interests:
        db.add(DirectionInterest(direction_id=direction.id, user_id=user.id, note=note))
    await db.flush()
    return direction, True


async def _ensure_report(
    db: AsyncSession,
    *,
    user: User,
    week_offset: int,
    base_monday: Any,
    overall_text: str,
    status: ReportStatus,
    share_with_teammates: bool = False,
    next_goal_text: str | None = None,
    blocker_text: str | None = None,
    seen_by: User | None = None,
    resolved_by: User | None = None,
    project_updates: list[tuple[Project, ProjectStage | None, str]] | None = None,
    feedback_notes: list[tuple[User, str]] | None = None,
) -> tuple[WeeklyReport, bool]:
    wk_info = week_info_for_date(base_monday + timedelta(days=7 * week_offset))
    existing = (
        await db.execute(
            select(WeeklyReport).where(
                WeeklyReport.user_id == user.id,
                WeeklyReport.week_key == wk_info.week_key,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return existing, False

    now_utc = datetime.now(timezone.utc) - timedelta(days=max(0, -week_offset * 7))
    report = WeeklyReport(
        user_id=user.id,
        week_key=wk_info.week_key,
        week_start=wk_info.week_start,
        week_end=wk_info.week_end,
        bucket_year_month=wk_info.bucket_year_month,
        overall_text=overall_text,
        share_with_teammates=share_with_teammates,
        next_goal_text=next_goal_text,
        status=status,
        blocker_text=blocker_text if status == ReportStatus.NEED_PI else None,
        request_resolved=bool(resolved_by and status == ReportStatus.NEED_PI),
        request_resolved_at=(
            now_utc + timedelta(hours=3)
            if (resolved_by and status == ReportStatus.NEED_PI)
            else None
        ),
        resolved_by_id=resolved_by.id if (resolved_by and status == ReportStatus.NEED_PI) else None,
        seen_by_admin=seen_by is not None,
        seen_at=now_utc + timedelta(hours=2) if seen_by else None,
        seen_by_id=seen_by.id if seen_by else None,
        submitted_at=now_utc,
        updated_at=now_utc,
    )
    db.add(report)
    await db.flush()

    for proj, stage, body in project_updates or []:
        db.add(
            ProjectUpdate(
                report_id=report.id,
                project_id=proj.id,
                stage_id=stage.id if stage else None,
                stage_label=stage.name if stage else "General",
                body_text=body,
                created_at=now_utc,
                updated_at=now_utc,
            )
        )

    for idx, (author, body) in enumerate(feedback_notes or []):
        db.add(
            ReportFeedback(
                report_id=report.id,
                author_id=author.id,
                body_text=body,
                created_at=now_utc + timedelta(hours=2 + idx),
            )
        )

    await db.flush()
    return report, True


async def seed_demo_data(
    db: AsyncSession,
    *,
    now: datetime | None = None,
) -> dict[str, int]:
    ref_now = now or now_shanghai()
    current_info = week_info_for_date(ref_now.date())
    base_monday = current_info.week_start
    start_4w = week_info_for_date(base_monday - timedelta(days=28)).week_key
    alumni_end = week_info_for_date(base_monday - timedelta(days=14)).week_key
    joined_past = ref_now - timedelta(days=240)

    created_counts = {"users": 0, "projects": 0, "directions": 0, "reports": 0, "reminders": 0}

    pi, c = await _ensure_user(
        db,
        email="sun@zjnu.edu.cn",
        name="Dr. Sun",
        role=UserRole.ADMIN,
        is_active=True,
        participates_in_reports=False,
        enrolled_year=None,
        cohort_year=None,
        degree_track=None,
        period_start_wk=None,
        period_end_wk=None,
        joined_at=ref_now - timedelta(days=500),
    )
    created_counts["users"] += int(c)

    student_specs = [
        ("lin.wei@zjnu.edu.cn", "Lin Wei", 2025, 2029, "PhD Candidate"),
        ("zhao.lei@zjnu.edu.cn", "Zhao Lei", 2025, 2029, "PhD Candidate"),
        ("xu.ran@zjnu.edu.cn", "Xu Ran", 2024, 2028, "PhD Candidate"),
        ("wang.qian@zjnu.edu.cn", "Wang Qian", 2026, 2029, "Master Student"),
        ("chen.yu@zjnu.edu.cn", "Chen Yu", 2025, 2028, "Master Student"),
        ("zhou.min@zjnu.edu.cn", "Zhou Min", 2025, 2028, "Master Student"),
        ("he.yang@zjnu.edu.cn", "He Yang", 2025, 2028, "Master Student"),
        ("gao.han@zjnu.edu.cn", "Gao Han", 2024, 2027, "Undergraduate Researcher"),
        ("li.tao@zjnu.edu.cn", "Li Tao", 2026, 2029, "Master Student"),
        ("sun.mei@zjnu.edu.cn", "Sun Mei", 2026, 2029, "Master Student"),
    ]
    students: dict[str, User] = {}
    for email, name, enrolled, cohort, track in student_specs:
        user, created = await _ensure_user(
            db,
            email=email,
            name=name,
            role=UserRole.STUDENT,
            is_active=True,
            participates_in_reports=True,
            enrolled_year=enrolled,
            cohort_year=cohort,
            degree_track=track,
            period_start_wk=start_4w,
            period_end_wk=None,
            joined_at=joined_past,
        )
        students[name] = user
        created_counts["users"] += int(created)

    wu_jing, c = await _ensure_user(
        db,
        email="wu.jing@zjnu.edu.cn",
        name="Wu Jing",
        role=UserRole.STUDENT,
        is_active=False,
        participates_in_reports=False,
        enrolled_year=2023,
        cohort_year=2026,
        degree_track="Master Student",
        period_start_wk=start_4w,
        period_end_wk=alumni_end,
        joined_at=ref_now - timedelta(days=900),
    )
    created_counts["users"] += int(c)

    zhang_hao, c = await _ensure_user(
        db,
        email="zhang.hao@zjnu.edu.cn",
        name="Zhang Hao",
        role=UserRole.STUDENT,
        is_active=False,
        participates_in_reports=False,
        enrolled_year=2025,
        cohort_year=2025,
        degree_track="Visiting / Postdoc",
        period_start_wk=None,
        period_end_wk=None,
        joined_at=ref_now - timedelta(days=400),
    )
    _ = zhang_hao
    created_counts["users"] += int(c)

    empathy_proj, emp_stages, c = await _ensure_project(
        db,
        title="Teacher Empathy Hyperscanning",
        thesis="How does dual-brain prefrontal synchrony reflect empathic scaffolding during novice-teacher mentoring?",
        proposal_note="Dual fNIRS paradigm with synchronized classroom video coding.",
        status=ProjectStatus.ACTIVE,
        progress_value=62,
        created_by=students["Lin Wei"],
        stages=[
            ("1. Literature Review", "Sep–Oct", StageStatus.DONE),
            ("2. Protocol & IRB", "Nov", StageStatus.DONE),
            ("3. Experiments", "Dec–Feb", StageStatus.ACTIVE),
            ("4. Analysis & Manuscript", "Mar–May", StageStatus.PLANNED),
        ],
        references=[
            (
                "Pan, Y., et al. (2020). Instructor-learner brain coupling discriminates between instructional approaches.",
                "https://doi.org/10.1016/j.neuroimage.2020.116657",
            )
        ],
        members=[
            (students["Lin Wei"], MemberRole.LEAD),
            (students["Chen Yu"], MemberRole.COLLABORATOR),
            (students["Zhou Min"], MemberRole.COLLABORATOR),
            (pi, MemberRole.ADMIN),
        ],
    )
    created_counts["projects"] += int(c)

    burnout_proj, burn_stages, c = await _ensure_project(
        db,
        title="Occupational Burnout EEG",
        thesis="Resting-state alpha asymmetry and P300 markers of emotional exhaustion in secondary school teachers.",
        proposal_note="64-channel EEG plus Maslach Burnout Inventory longitudinal tracking.",
        status=ProjectStatus.ACTIVE,
        progress_value=45,
        created_by=students["Zhao Lei"],
        stages=[
            ("1. Paradigm Design", "Oct", StageStatus.DONE),
            ("2. Pilot & Recruitment", "Nov–Jan", StageStatus.ACTIVE),
            ("3. ERP Analysis", "Feb–Apr", StageStatus.PLANNED),
        ],
        references=[],
        members=[
            (students["Zhao Lei"], MemberRole.LEAD),
            (students["Lin Wei"], MemberRole.COLLABORATOR),
        ],
    )
    created_counts["projects"] += int(c)

    prosocial_proj, pro_stages, c = await _ensure_project(
        db,
        title="Prosocial Classroom Coding",
        thesis="Behavioral micro-coding reliability for teacher feedback fostering prosocial peer norms.",
        proposal_note="Double-coded elementary classroom recordings with Cohen's kappa check.",
        status=ProjectStatus.ACTIVE,
        progress_value=78,
        created_by=students["Xu Ran"],
        stages=[
            ("1. Rubric Drafting", "Sep", StageStatus.DONE),
            ("2. Double Coding", "Oct–Nov", StageStatus.DONE),
            ("3. Manuscript Revision", "Dec–Jan", StageStatus.ACTIVE),
        ],
        references=[],
        members=[
            (students["Xu Ran"], MemberRole.LEAD),
            (students["Wang Qian"], MemberRole.COLLABORATOR),
            (students["Gao Han"], MemberRole.COLLABORATOR),
            (students["Li Tao"], MemberRole.COLLABORATOR),
        ],
    )
    created_counts["projects"] += int(c)

    stress_proj, stress_stages, c = await _ensure_project(
        db,
        title="Teacher Stress Pilot",
        thesis="Feasibility of wearable HRV tracking alongside brief diary sampling during exam weeks.",
        proposal_note="14-day pilot with 12 preservice teachers.",
        status=ProjectStatus.ACTIVE,
        progress_value=30,
        created_by=students["He Yang"],
        stages=[
            ("1. Device Calibration", "Nov", StageStatus.DONE),
            ("2. Pilot Cohort", "Dec–Jan", StageStatus.ACTIVE),
        ],
        references=[],
        members=[
            (students["He Yang"], MemberRole.LEAD),
            (students["Sun Mei"], MemberRole.COLLABORATOR),
        ],
    )
    created_counts["projects"] += int(c)

    _, _, c = await _ensure_project(
        db,
        title="Preservice Teacher Empathy Meta-Analysis",
        thesis="Meta-analytic review of empathy interventions in preservice teacher education programs.",
        proposal_note="Accepted in Teaching and Teacher Education; replication scripts archived on lab NAS.",
        status=ProjectStatus.COMPLETED,
        progress_value=100,
        created_by=wu_jing,
        stages=[
            ("1. Search & Screening", "2024", StageStatus.DONE),
            ("2. Effect Size Synthesis", "2025", StageStatus.DONE),
            ("3. Publication & Archive", "2026", StageStatus.DONE),
        ],
        references=[],
        members=[
            (wu_jing, MemberRole.LEAD),
            (pi, MemberRole.ADMIN),
        ],
    )
    created_counts["projects"] += int(c)

    direction_specs = [
        (
            "Classroom Affective Prosody & fNIRS",
            "Acoustic prosody extraction paired with hyperscanning time-series alignment.",
            "Explore whether teacher vocal warmth predicts student-teacher prefrontal coupling during collaborative problem solving.",
            DirectionVisibility.LAB,
            [(students["Chen Yu"], "Interested in linking this to our video coding pipeline.")],
        ),
        (
            "AI Tutoring Feedback & Teacher Agency",
            "Mixed-methods classroom observation and physiological stress indicators.",
            "Investigate how real-time AI suggestions shift novice teacher decision confidence.",
            DirectionVisibility.ADMINS,
            [],
        ),
        (
            "Longitudinal Novice Teacher Resilience",
            "Multi-wave survey and salivary cortisol sub-study.",
            "PI draft concept for 2027 national grant proposal.",
            DirectionVisibility.PRIVATE,
            [],
        ),
    ]
    for title, methods, desc, vis, interests in direction_specs:
        _, c = await _ensure_direction(
            db,
            title=title,
            methods=methods,
            description=desc,
            visibility=vis,
            proposed_by=pi,
            interests=interests,
        )
        created_counts["directions"] += int(c)

    # Seed multi-week reports including open NEED_PI, resolved NEED_PI, SLOW, ON_TRACK, and Alumni history.
    report_entries: list[dict[str, Any]] = [
        {
            "user": students["Lin Wei"],
            "week_offset": -3,
            "overall_text": "Completed artifact rejection for Subjects 08–13 and updated the MATLAB batch script.",
            "status": ReportStatus.ON_TRACK,
            "share_with_teammates": True,
            "seen_by": pi,
            "project_updates": [
                (empathy_proj, emp_stages["3. Experiments"], "Updated MATLAB batch script and verified channel SNR.")
            ],
        },
        {
            "user": students["Lin Wei"],
            "week_offset": -2,
            "overall_text": "Preprocessed Subjects 14–16; Methods §2.3 first draft ready.",
            "status": ReportStatus.ON_TRACK,
            "share_with_teammates": True,
            "seen_by": pi,
        },
        {
            "user": students["Lin Wei"],
            "week_offset": -1,
            "overall_text": "Reached 19 of 24 dyads preprocessed. Waiting on sign-off for Discussion §4.2 framing.",
            "status": ReportStatus.NEED_PI,
            "blocker_text": "Can we confirm the Discussion §4.2 theoretical framing before winter break?",
            "share_with_teammates": True,
            "seen_by": pi,
            "resolved_by": pi,
            "feedback_notes": [(pi, "Framing looks solid — proceed with the two-level dyadic interpretation.")],
            "project_updates": [
                (empathy_proj, emp_stages["3. Experiments"], "Preprocessing reached 19/24 dyads.")
            ],
        },
        {
            "user": students["Lin Wei"],
            "week_offset": 0,
            "overall_text": "Aligning fNIRS timestamps with Chen Yu's behavioral empathy markers; need probe replacement sign-off.",
            "status": ReportStatus.NEED_PI,
            "blocker_text": "Approve replacement probe purchase for Channel 12 intermittent drift.",
            "share_with_teammates": True,
            "next_goal_text": "Run FDR plots once timestamp alignment finishes.",
            "project_updates": [
                (empathy_proj, emp_stages["3. Experiments"], "Flagged Channel 12 drift across 2 sessions.")
            ],
        },
        {
            "user": students["Chen Yu"],
            "week_offset": -1,
            "overall_text": "Completed double-checking of Cohort A behavioral event markers.",
            "status": ReportStatus.ON_TRACK,
            "share_with_teammates": True,
            "seen_by": pi,
        },
        {
            "user": students["Chen Yu"],
            "week_offset": 0,
            "overall_text": "Cohort B video coding completed and double-checked.",
            "status": ReportStatus.ON_TRACK,
            "share_with_teammates": True,
            "next_goal_text": "Align behavioral event markers with Lin Wei's preprocessed fNIRS timestamps.",
            "project_updates": [
                (empathy_proj, emp_stages["3. Experiments"], "Cohort B video coding completed and double-checked.")
            ],
        },
        {
            "user": students["Zhou Min"],
            "week_offset": 0,
            "overall_text": "Scheduled Cohort C follow-up recordings and verified consent forms.",
            "status": ReportStatus.ON_TRACK,
            "share_with_teammates": False,
        },
        {
            "user": students["Zhao Lei"],
            "week_offset": -1,
            "overall_text": "Recruited 2 teachers this week; midterms slowed scheduling.",
            "status": ReportStatus.SLOW,
            "seen_by": pi,
        },
        {
            "user": students["Zhao Lei"],
            "week_offset": 0,
            "overall_text": "Recruitment remains slower than planned during final exam prep.",
            "status": ReportStatus.SLOW,
            "next_goal_text": "Coordinate January recruitment extension with partner schools.",
            "project_updates": [
                (burnout_proj, burn_stages["2. Pilot & Recruitment"], "Contacted 3 additional secondary schools.")
            ],
        },
        {
            "user": students["Xu Ran"],
            "week_offset": 0,
            "overall_text": "Revision tables finalized for Prosocial Classroom Coding manuscript.",
            "status": ReportStatus.ON_TRACK,
            "share_with_teammates": True,
            "project_updates": [
                (prosocial_proj, pro_stages["3. Manuscript Revision"], "Finalized Table 2 reliability matrix.")
            ],
        },
        {
            "user": students["Wang Qian"],
            "week_offset": 0,
            "overall_text": "Formatted supplementary coding examples and references.",
            "status": ReportStatus.ON_TRACK,
        },
        {
            "user": students["Gao Han"],
            "week_offset": 0,
            "overall_text": "Checked inter-rater disagreement logs for clips 30–45.",
            "status": ReportStatus.ON_TRACK,
        },
        {
            "user": students["Li Tao"],
            "week_offset": 0,
            "overall_text": "Cleaned CSV exports and ran descriptive summary checks.",
            "status": ReportStatus.ON_TRACK,
        },
        {
            "user": students["He Yang"],
            "week_offset": -1,
            "overall_text": "Calibrated HRV wristbands and drafted pilot instructions.",
            "status": ReportStatus.ON_TRACK,
            "seen_by": pi,
            "project_updates": [
                (stress_proj, stress_stages["2. Pilot Cohort"], "Prepared consent packets for 12 participants.")
            ],
        },
        {
            "user": wu_jing,
            "week_offset": -2,
            "overall_text": "Archived final replication scripts and meta-analysis dataset on the lab NAS.",
            "status": ReportStatus.ON_TRACK,
            "seen_by": pi,
        },
    ]

    for entry in report_entries:
        _, created = await _ensure_report(db, base_monday=base_monday, **entry)
        created_counts["reports"] += int(created)

    # Seed one active reminder for He Yang in current week (Sun Mei & He Yang are missing current week).
    he_yang = students["He Yang"]
    existing_rem = (
        await db.execute(
            select(ReportReminder).where(
                ReportReminder.user_id == he_yang.id,
                ReportReminder.week_key == current_info.week_key,
            )
        )
    ).scalar_one_or_none()
    he_current_report = (
        await db.execute(
            select(WeeklyReport.id).where(
                WeeklyReport.user_id == he_yang.id,
                WeeklyReport.week_key == current_info.week_key,
            )
        )
    ).scalar_one_or_none()
    if existing_rem is None and he_current_report is None:
        db.add(
            ReportReminder(
                user_id=he_yang.id,
                week_key=current_info.week_key,
                reminded_by=pi.id,
            )
        )
        created_counts["reminders"] += 1

    await db.flush()
    return created_counts


async def _run_create_admin(args: argparse.Namespace) -> int:
    session_factory = get_session_factory()
    try:
        async with session_factory() as db:
            user = await create_admin_user(
                db,
                email=args.email,
                name=args.name,
                password=args.password,
            )
            await db.commit()
            print(f"Created admin account: {user.name} <{user.email}> (id={user.id})")
            return 0
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    finally:
        await dispose_engine()


async def _run_seed_demo(_: argparse.Namespace) -> int:
    session_factory = get_session_factory()
    try:
        async with session_factory() as db:
            counts = await seed_demo_data(db)
            await db.commit()
            print(
                f"Seeded demo dataset (created: {json.dumps(counts)}). "
                f"Demo login password: {DEMO_PASSWORD}"
            )
            return 0
    finally:
        await dispose_engine()


async def _run_audit(args: argparse.Namespace) -> int:
    session_factory = get_session_factory()
    try:
        async with session_factory() as db:
            entries = await fetch_audit_entries(db, limit=args.limit)
            for entry in entries:
                payload = {
                    "id": str(entry.id),
                    "created_at": entry.created_at.isoformat(),
                    "actor_id": str(entry.actor_id) if isinstance(entry.actor_id, UUID) else None,
                    "action": entry.action,
                    "entity_type": entry.entity_type,
                    "entity_id": str(entry.entity_id),
                    "before_json": entry.before_json,
                    "after_json": entry.after_json,
                }
                print(json.dumps(payload, ensure_ascii=False))
            return 0
    finally:
        await dispose_engine()


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="ZJNU Lab Platform CLI")
    subparsers = parser.add_subparsers(dest="command", required=True)

    admin_cmd = subparsers.add_parser("create-admin", help="Create an administrator account")
    admin_cmd.add_argument("--email", required=True, help="Admin school email")
    admin_cmd.add_argument("--name", required=True, help="Admin display name")
    admin_cmd.add_argument("--password", required=True, help="Initial password (min 8 chars)")

    subparsers.add_parser("seed-demo", help="Idempotently seed demo lab dataset")

    audit_cmd = subparsers.add_parser("audit", help="Inspect recent audit log entries")
    audit_cmd.add_argument("--limit", type=int, default=20, help="Max entries to display")

    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "create-admin":
        return asyncio.run(_run_create_admin(args))
    if args.command == "seed-demo":
        return asyncio.run(_run_seed_demo(args))
    if args.command == "audit":
        return asyncio.run(_run_audit(args))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
