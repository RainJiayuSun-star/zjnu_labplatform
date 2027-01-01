from collections import defaultdict
from collections.abc import Sequence
from datetime import timedelta
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    DirectionStatus,
    DirectionVisibility,
    InviteStatus,
    MemberRole,
    Project,
    ProjectMember,
    ProjectReference,
    ProjectStage,
    ProjectStatus,
    ProjectUpdate,
    ReportVisibility,
    ResearchDirection,
    StageStatus,
    User,
    UserRole,
    WeeklyReport,
)
from app.schemas.projects import (
    ProjectDetailOut,
    ProjectMemberOut,
    ProjectRecentSummaryOut,
    ProjectReferenceOut,
    ProjectStageInput,
    ProjectStageOut,
    ProjectSummaryOut,
    ProjectTeamNoteOut,
)
from app.services.audit import record_audit
from app.services.calendar import now_shanghai, week_info_for_date

DEFAULT_INITIAL_STAGE_NAME = "Literature Review"
DEFAULT_NOTES_LIMIT = 20
MAX_NOTES_LIMIT = 500


def compute_stage_progress(
    stages: Sequence[ProjectStage],
    status: ProjectStatus,
) -> int:
    if status == ProjectStatus.COMPLETED:
        return 100
    total = len(stages)
    if total == 0:
        return 15
    done = sum(1 for s in stages if s.status == StageStatus.DONE)
    active = sum(1 for s in stages if s.status == StageStatus.ACTIVE)
    return max(12, min(95, round(100 * (done + 0.4 * active) / total)))


def is_active_admin(user: User) -> bool:
    return bool(user.is_active and user.role == UserRole.ADMIN)


def serialize_project_audit(project: Project) -> dict[str, Any]:
    return {
        "title": project.title,
        "thesis": project.thesis,
        "proposal_note": project.proposal_note,
        "status": project.status.value,
        "progress_value": project.progress_value,
        "completed_at": project.completed_at.isoformat() if project.completed_at else None,
        "origin_direction_id": (
            str(project.origin_direction_id) if project.origin_direction_id else None
        ),
    }


def format_lead_names(
    members: Sequence[ProjectMemberOut],
    fallback_creator_name: str = "",
) -> str:
    ordered = sorted(members, key=lambda m: (m.joined_at, m.name))
    leads = [m.name for m in ordered if m.member_role == MemberRole.LEAD]
    if leads:
        return ", ".join(leads)
    admins = [m.name for m in ordered if m.member_role == MemberRole.ADMIN]
    if admins:
        return admins[0]
    return fallback_creator_name


async def get_project_or_404(
    db: AsyncSession,
    project_id: UUID,
    *,
    for_update: bool = False,
) -> Project:
    stmt = select(Project).where(Project.id == project_id)
    if for_update:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    project = (await db.execute(stmt)).scalar_one_or_none()
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )
    return project


async def get_membership(
    db: AsyncSession,
    project_id: UUID,
    user_id: UUID,
) -> ProjectMember | None:
    return (
        await db.execute(
            select(ProjectMember).where(
                ProjectMember.project_id == project_id,
                ProjectMember.user_id == user_id,
            )
        )
    ).scalar_one_or_none()


async def require_project_editor(
    db: AsyncSession,
    project_id: UUID,
    user: User,
    *,
    for_update: bool = False,
) -> tuple[Project, ProjectMember | None, bool]:
    project = await get_project_or_404(db, project_id, for_update=for_update)
    membership = await get_membership(db, project.id, user.id)
    admin_view = is_active_admin(user)
    if not admin_view:
        if membership is None or membership.invite_status != InviteStatus.ACCEPTED:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Accepted project membership or admin access required",
            )
        if project.status != ProjectStatus.ACTIVE:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only active projects can be edited by members",
            )
    return project, membership, admin_view


async def load_project_members_map(
    db: AsyncSession,
    project_ids: Sequence[UUID],
) -> dict[UUID, list[ProjectMemberOut]]:
    grouped: dict[UUID, list[ProjectMemberOut]] = defaultdict(list)
    if not project_ids:
        return grouped
    rows = (
        await db.execute(
            select(ProjectMember, User)
            .join(User, User.id == ProjectMember.user_id)
            .where(ProjectMember.project_id.in_(project_ids))
            .order_by(ProjectMember.joined_at.asc(), User.name.asc(), User.id.asc())
        )
    ).all()
    for pm, user in rows:
        grouped[pm.project_id].append(
            ProjectMemberOut(
                user_id=user.id,
                name=user.name,
                avatar_url=user.avatar_url,
                member_role=pm.member_role,
                invite_status=pm.invite_status,
                is_active=user.is_active,
                invited_by=pm.invited_by,
                joined_at=pm.joined_at,
            )
        )
    return grouped


async def load_active_stage_labels_map(
    db: AsyncSession,
    project_ids: Sequence[UUID],
) -> dict[UUID, str | None]:
    labels: dict[UUID, str | None] = {pid: None for pid in project_ids}
    if not project_ids:
        return labels
    rows = (
        await db.execute(
            select(ProjectStage.project_id, ProjectStage.name)
            .where(
                ProjectStage.project_id.in_(project_ids),
                ProjectStage.status == StageStatus.ACTIVE,
            )
            .order_by(ProjectStage.project_id.asc(), ProjectStage.position.asc())
        )
    ).all()
    for pid, name in rows:
        if labels[pid] is None:
            labels[pid] = name
    return labels


async def load_project_stages_summary_map(
    db: AsyncSession,
    project_ids: Sequence[UUID],
) -> tuple[dict[UUID, str | None], dict[UUID, list[StageStatus]]]:
    labels: dict[UUID, str | None] = {pid: None for pid in project_ids}
    statuses: dict[UUID, list[StageStatus]] = {pid: [] for pid in project_ids}
    if not project_ids:
        return labels, statuses
    rows = (
        await db.execute(
            select(ProjectStage.project_id, ProjectStage.name, ProjectStage.status)
            .where(ProjectStage.project_id.in_(project_ids))
            .order_by(ProjectStage.project_id.asc(), ProjectStage.position.asc())
        )
    ).all()
    for pid, name, stage_status in rows:
        statuses[pid].append(stage_status)
        if stage_status == StageStatus.ACTIVE and labels[pid] is None:
            labels[pid] = name
    return labels, statuses


async def load_creator_names_map(
    db: AsyncSession,
    creator_ids: Sequence[UUID],
) -> dict[UUID, str]:
    unique_ids = list(set(creator_ids))
    if not unique_ids:
        return {}
    rows = (
        await db.execute(select(User.id, User.name).where(User.id.in_(unique_ids)))
    ).all()
    return {uid: name for uid, name in rows}


def _to_project_summary(
    project: Project,
    *,
    members: Sequence[ProjectMemberOut],
    creator_name: str,
    active_stage_label: str | None,
    stage_statuses: Sequence[StageStatus] = (),
    viewer: User,
    is_member: bool,
    my_invite_status: InviteStatus | None = None,
) -> ProjectSummaryOut:
    admin_view = is_active_admin(viewer)
    accepted_member = is_member and (my_invite_status in (None, InviteStatus.ACCEPTED))
    can_edit = bool(
        viewer.is_active
        and (admin_view or (accepted_member and project.status == ProjectStatus.ACTIVE))
    )
    return ProjectSummaryOut(
        id=project.id,
        title=project.title,
        thesis=project.thesis,
        status=project.status,
        progress_value=project.progress_value,
        completed_at=project.completed_at,
        origin_direction_id=project.origin_direction_id,
        created_by=project.created_by,
        lead_names=format_lead_names(members, fallback_creator_name=creator_name),
        active_stage_label=active_stage_label,
        stage_statuses=list(stage_statuses),
        member_count=len(members),
        is_member=accepted_member,
        my_invite_status=my_invite_status,
        can_edit=can_edit,
        can_manage_lifecycle=admin_view,
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


async def build_project_summaries(
    db: AsyncSession,
    projects: Sequence[Project],
    viewer: User,
    membership_project_ids: set[UUID],
) -> list[ProjectSummaryOut]:
    if not projects:
        return []
    project_ids = [p.id for p in projects]
    members_map = await load_project_members_map(db, project_ids)
    active_stages_map, stage_statuses_map = await load_project_stages_summary_map(db, project_ids)
    creator_names_map = await load_creator_names_map(db, [p.created_by for p in projects])
    return [
        _to_project_summary(
            project,
            members=members_map.get(project.id, []),
            creator_name=creator_names_map.get(project.created_by, ""),
            active_stage_label=active_stages_map.get(project.id),
            stage_statuses=stage_statuses_map.get(project.id, []),
            viewer=viewer,
            is_member=project.id in membership_project_ids,
        )
        for project in projects
    ]


async def build_project_summary_for_viewer(
    db: AsyncSession,
    project: Project,
    viewer: User,
) -> ProjectSummaryOut:
    membership = await get_membership(db, project.id, viewer.id)
    membership_ids = {project.id} if membership is not None else set()
    return (await build_project_summaries(db, [project], viewer, membership_ids))[0]


async def build_project_recent_summary(
    db: AsyncSession,
    project_id: UUID,
) -> dict[str, Any]:
    current_week = week_info_for_date(now_shanghai().date())
    cutoff_start = current_week.week_start - timedelta(days=21)

    count_4w = (
        await db.execute(
            select(func.count(ProjectUpdate.id))
            .join(WeeklyReport, WeeklyReport.id == ProjectUpdate.report_id)
            .where(
                ProjectUpdate.project_id == project_id,
                WeeklyReport.visibility != ReportVisibility.PRIVATE,
                WeeklyReport.week_start >= cutoff_start,
                WeeklyReport.week_start <= current_week.week_start,
            )
        )
    ).scalar_one()

    active_stage_label = (
        await db.execute(
            select(ProjectStage.name)
            .where(
                ProjectStage.project_id == project_id,
                ProjectStage.status == StageStatus.ACTIVE,
            )
            .order_by(ProjectStage.position.asc())
            .limit(1)
        )
    ).scalar_one_or_none()

    latest_row = (
        await db.execute(
            select(User.name, WeeklyReport.week_key)
            .join(WeeklyReport, WeeklyReport.user_id == User.id)
            .join(ProjectUpdate, ProjectUpdate.report_id == WeeklyReport.id)
            .where(
                ProjectUpdate.project_id == project_id,
                WeeklyReport.visibility != ReportVisibility.PRIVATE,
            )
            .order_by(
                WeeklyReport.week_start.desc(),
                ProjectUpdate.updated_at.desc(),
                ProjectUpdate.created_at.desc(),
            )
            .limit(1)
        )
    ).first()

    return {
        "direct_update_count_4w": int(count_4w),
        "active_stage_label": active_stage_label,
        "latest_contributor": latest_row[0] if latest_row else None,
        "latest_week_key": latest_row[1] if latest_row else None,
    }


async def _load_team_notes(
    db: AsyncSession,
    *,
    project_id: UUID,
    member_user_ids: Sequence[UUID],
    include_updates: bool,
    include_overall_progress: bool,
    require_shared_overall: bool,
    notes_limit: int = DEFAULT_NOTES_LIMIT,
) -> tuple[list[ProjectTeamNoteOut], list[ProjectTeamNoteOut], bool, bool]:
    explicit_updates: list[ProjectTeamNoteOut] = []
    general_context: list[ProjectTeamNoteOut] = []
    has_more_explicit = False
    has_more_general = False

    if include_updates:
        update_rows = (
            await db.execute(
                select(ProjectUpdate, WeeklyReport, User)
                .join(WeeklyReport, WeeklyReport.id == ProjectUpdate.report_id)
                .join(User, User.id == WeeklyReport.user_id)
                .where(
                    ProjectUpdate.project_id == project_id,
                    WeeklyReport.visibility != ReportVisibility.PRIVATE,
                )
                .order_by(
                    WeeklyReport.week_start.desc(),
                    ProjectUpdate.created_at.desc(),
                    ProjectUpdate.id.desc(),
                )
                .limit(notes_limit + 1)
            )
        ).all()
        has_more_explicit = len(update_rows) > notes_limit
        for pu, report, author in update_rows[:notes_limit]:
            explicit_updates.append(
                ProjectTeamNoteOut(
                    id=pu.id,
                    kind="project_update",
                    label=pu.stage_label,
                    body_text=pu.body_text,
                    author_id=author.id,
                    author_name=author.name,
                    author_avatar_url=author.avatar_url,
                    report_id=report.id,
                    week_key=report.week_key,
                    week_start=report.week_start,
                    week_year=int(report.week_key[:4]),
                    stage_id=pu.stage_id,
                    stage_label=pu.stage_label,
                    share_with_teammates=None,
                    created_at=pu.created_at,
                )
            )

    if include_overall_progress and member_user_ids:
        duplicate_explicit = exists(
            select(1).where(
                ProjectUpdate.report_id == WeeklyReport.id,
                ProjectUpdate.project_id == project_id,
                func.btrim(ProjectUpdate.body_text) == func.btrim(WeeklyReport.overall_text),
            )
        )
        overall_stmt = (
            select(WeeklyReport, User)
            .join(User, User.id == WeeklyReport.user_id)
            .where(
                WeeklyReport.user_id.in_(member_user_ids),
                WeeklyReport.visibility != ReportVisibility.PRIVATE,
                func.btrim(WeeklyReport.overall_text) != "",
                ~duplicate_explicit,
            )
        )
        if require_shared_overall:
            overall_stmt = overall_stmt.where(
                WeeklyReport.visibility == ReportVisibility.TEAMMATES
            )
        overall_stmt = overall_stmt.order_by(
            WeeklyReport.week_start.desc(),
            WeeklyReport.submitted_at.desc(),
            WeeklyReport.id.desc(),
        ).limit(notes_limit + 1)

        overall_rows = (await db.execute(overall_stmt)).all()
        has_more_general = len(overall_rows) > notes_limit
        for report, author in overall_rows[:notes_limit]:
            general_context.append(
                ProjectTeamNoteOut(
                    id=report.id,
                    kind="overall_progress",
                    label="Overall Progress",
                    body_text=report.overall_text,
                    author_id=author.id,
                    author_name=author.name,
                    author_avatar_url=author.avatar_url,
                    report_id=report.id,
                    week_key=report.week_key,
                    week_start=report.week_start,
                    week_year=int(report.week_key[:4]),
                    stage_id=None,
                    stage_label=None,
                    share_with_teammates=report.share_with_teammates,
                    created_at=report.submitted_at,
                )
            )

    return explicit_updates, general_context, has_more_explicit, has_more_general


async def build_project_detail(
    db: AsyncSession,
    project: Project,
    viewer: User,
    membership: ProjectMember | None,
    *,
    notes_limit: int = DEFAULT_NOTES_LIMIT,
) -> ProjectDetailOut:
    admin_view = is_active_admin(viewer)
    my_invite_status = membership.invite_status if membership is not None else None
    is_member = membership is not None and membership.invite_status == InviteStatus.ACCEPTED

    members_map = await load_project_members_map(db, [project.id])
    members = members_map.get(project.id, [])
    stages = list(
        (
            await db.execute(
                select(ProjectStage)
                .where(ProjectStage.project_id == project.id)
                .order_by(ProjectStage.position.asc(), ProjectStage.id.asc())
            )
        )
        .scalars()
        .all()
    )
    references = list(
        (
            await db.execute(
                select(ProjectReference)
                .where(ProjectReference.project_id == project.id)
                .order_by(ProjectReference.created_at.desc(), ProjectReference.id.desc())
            )
        )
        .scalars()
        .all()
    )
    creator_names_map = await load_creator_names_map(db, [project.created_by])
    active_stage_label = next(
        (s.name for s in stages if s.status == StageStatus.ACTIVE),
        None,
    )

    if admin_view:
        explicit_updates, general_context, has_more_explicit, has_more_general = (
            await _load_team_notes(
                db,
                project_id=project.id,
                member_user_ids=[m.user_id for m in members],
                include_updates=True,
                include_overall_progress=True,
                require_shared_overall=False,
                notes_limit=notes_limit,
            )
        )
        summary_dict = await build_project_recent_summary(db, project.id)
        recent_summary: ProjectRecentSummaryOut | None = ProjectRecentSummaryOut(**summary_dict)
    elif viewer.is_active and is_member:
        explicit_updates, general_context, has_more_explicit, has_more_general = (
            await _load_team_notes(
                db,
                project_id=project.id,
                member_user_ids=[m.user_id for m in members],
                include_updates=True,
                include_overall_progress=True,
                require_shared_overall=True,
                notes_limit=notes_limit,
            )
        )
        recent_summary = None
    elif not viewer.is_active and is_member:
        explicit_updates, general_context, has_more_explicit, has_more_general = (
            await _load_team_notes(
                db,
                project_id=project.id,
                member_user_ids=[],
                include_updates=True,
                include_overall_progress=False,
                require_shared_overall=True,
                notes_limit=notes_limit,
            )
        )
        recent_summary = None
    else:
        explicit_updates = []
        general_context = []
        has_more_explicit = False
        has_more_general = False
        recent_summary = None

    team_notes = sorted(
        [*explicit_updates, *general_context],
        key=lambda n: (
            n.week_start,
            n.created_at,
            1 if n.kind == "project_update" else 0,
        ),
        reverse=True,
    )

    summary = _to_project_summary(
        project,
        members=members,
        creator_name=creator_names_map.get(project.created_by, ""),
        active_stage_label=active_stage_label,
        stage_statuses=[s.status for s in stages],
        viewer=viewer,
        is_member=is_member,
        my_invite_status=my_invite_status,
    )
    return ProjectDetailOut(
        **summary.model_dump(),
        proposal_note=project.proposal_note,
        members=members,
        stages=[ProjectStageOut.model_validate(s) for s in stages],
        references=[ProjectReferenceOut.model_validate(r) for r in references],
        team_notes=team_notes,
        explicit_updates=explicit_updates,
        general_context=general_context,
        has_more_explicit=has_more_explicit,
        has_more_general=has_more_general,
        recent_summary=recent_summary,
    )


async def create_project_record(
    db: AsyncSession,
    *,
    created_by: User,
    title: str,
    thesis: str = "",
    proposal_note: str = "",
    progress_value: int | None = None,
    origin_direction_id: UUID | None = None,
    stages: Sequence[ProjectStageInput] | None = None,
    initial_members: Sequence[tuple[UUID, MemberRole]] | None = None,
) -> Project:
    del progress_value  # Derived strictly from stages and status.
    project = Project(
        title=title,
        thesis=thesis,
        proposal_note=proposal_note,
        status=ProjectStatus.ACTIVE,
        progress_value=15,
        origin_direction_id=origin_direction_id,
        created_by=created_by.id,
    )
    db.add(project)
    await db.flush()

    created_stages: list[ProjectStage] = []
    if stages is not None:
        for idx, stage in enumerate(stages):
            row = ProjectStage(
                project_id=project.id,
                position=idx,
                name=stage.name,
                timeframe_label=stage.timeframe_label,
                status=stage.status,
            )
            db.add(row)
            created_stages.append(row)
    else:
        default_stage = ProjectStage(
            project_id=project.id,
            position=0,
            name=DEFAULT_INITIAL_STAGE_NAME,
            timeframe_label="",
            status=StageStatus.ACTIVE,
        )
        db.add(default_stage)
        created_stages.append(default_stage)

    project.progress_value = compute_stage_progress(created_stages, project.status)

    members_to_add = (
        list(initial_members)
        if initial_members is not None
        else [
            (
                created_by.id,
                MemberRole.ADMIN if created_by.role == UserRole.ADMIN else MemberRole.LEAD,
            )
        ]
    )
    for user_id, role in members_to_add:
        db.add(
            ProjectMember(
                project_id=project.id,
                user_id=user_id,
                member_role=role,
                invited_by=created_by.id,
            )
        )

    await db.flush()
    record_audit(
        db,
        actor_id=created_by.id,
        action="project.create",
        entity_type="project",
        entity_id=project.id,
        before=None,
        after=serialize_project_audit(project),
    )
    return project


async def demote_project_with_direction(
    db: AsyncSession,
    *,
    project: Project,
    admin: User,
    methods: str | None = None,
    description: str | None = None,
    visibility: DirectionVisibility = DirectionVisibility.ADMINS,
) -> ResearchDirection:
    if project.status == ProjectStatus.DEMOTED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Project is already demoted",
        )

    before_project = serialize_project_audit(project)
    project.status = ProjectStatus.DEMOTED
    await db.flush()

    origin_direction: ResearchDirection | None = None
    if project.origin_direction_id is not None:
        candidate = (
            await db.execute(
                select(ResearchDirection)
                .where(ResearchDirection.id == project.origin_direction_id)
                .with_for_update()
            )
        ).scalar_one_or_none()
        if candidate is not None and not (
            candidate.visibility == DirectionVisibility.PRIVATE
            and candidate.proposed_by != admin.id
        ):
            origin_direction = candidate

    if origin_direction is not None:
        before_dir = {
            "status": origin_direction.status.value,
            "visibility": origin_direction.visibility.value,
            "source_project_id": (
                str(origin_direction.source_project_id)
                if origin_direction.source_project_id
                else None
            ),
            "promoted_project_id": (
                str(origin_direction.promoted_project_id)
                if origin_direction.promoted_project_id
                else None
            ),
        }
        origin_direction.status = DirectionStatus.OPEN
        origin_direction.visibility = visibility
        origin_direction.source_project_id = project.id
        origin_direction.promoted_project_id = None
        if methods is not None:
            origin_direction.methods = methods
        if description is not None:
            origin_direction.description = description
        await db.flush()
        direction = origin_direction
        record_audit(
            db,
            actor_id=admin.id,
            action="direction.reopen",
            entity_type="direction",
            entity_id=direction.id,
            before=before_dir,
            after={
                "status": direction.status.value,
                "visibility": direction.visibility.value,
                "source_project_id": str(project.id),
                "promoted_project_id": None,
            },
        )
    else:
        direction = ResearchDirection(
            title=project.title,
            methods=methods if methods is not None else "",
            description=description if description is not None else project.thesis,
            visibility=visibility,
            status=DirectionStatus.OPEN,
            source_project_id=project.id,
            proposed_by=admin.id,
        )
        db.add(direction)
        await db.flush()
        record_audit(
            db,
            actor_id=admin.id,
            action="direction.create",
            entity_type="direction",
            entity_id=direction.id,
            before=None,
            after={
                "title": direction.title,
                "visibility": direction.visibility.value,
                "status": direction.status.value,
                "source_project_id": str(project.id),
            },
        )

    record_audit(
        db,
        actor_id=admin.id,
        action="project.demote",
        entity_type="project",
        entity_id=project.id,
        before=before_project,
        after={**serialize_project_audit(project), "direction_id": str(direction.id)},
    )
    return direction
