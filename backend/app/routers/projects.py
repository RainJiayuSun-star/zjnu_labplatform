from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import (
    InviteStatus,
    MemberRole,
    Project,
    ProjectMember,
    ProjectReference,
    ProjectStage,
    ProjectStatus,
    ProjectUpdate,
    User,
)
from app.schemas.directions import ProjectDemoteResponse
from app.schemas.projects import (
    ProjectCreateRequest,
    ProjectDemoteRequest,
    ProjectDetailOut,
    ProjectInvitationOut,
    ProjectMemberInviteRequest,
    ProjectMemberOut,
    ProjectMemberRoleUpdateRequest,
    ProjectReferenceCreateRequest,
    ProjectReferenceOut,
    ProjectStageOut,
    ProjectStagesReplaceRequest,
    ProjectSummaryOut,
    ProjectUpdateRequest,
)
from app.services.audit import record_audit
from app.services.events import event_hub
from app.services.auth import (
    allow_password_change_only_if_forced,
    require_active_admin,
    require_active_user,
)
from app.services.calendar import now_shanghai
from app.services.directions import build_direction_out
from app.services.projects import (
    DEFAULT_NOTES_LIMIT,
    MAX_NOTES_LIMIT,
    build_project_detail,
    build_project_summaries,
    build_project_summary_for_viewer,
    compute_stage_progress,
    create_project_record,
    demote_project_with_direction,
    get_membership,
    get_project_or_404,
    is_active_admin,
    require_project_editor,
    serialize_project_audit,
)

router = APIRouter(tags=["projects"])

_STATUS_QUERY_MAP = {
    "active": ProjectStatus.ACTIVE,
    "completed": ProjectStatus.COMPLETED,
    "demoted": ProjectStatus.DEMOTED,
    "archived": ProjectStatus.ARCHIVED,
}


def _parse_status_filter(raw: str | None) -> ProjectStatus | None:
    if raw is None:
        return None
    normalized = raw.strip().lower()
    if not normalized:
        return None
    mapped = _STATUS_QUERY_MAP.get(normalized)
    if mapped is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid status filter",
        )
    return mapped


@router.get("/api/v1/projects", response_model=list[ProjectSummaryOut])
async def list_projects(
    scope: Literal["mine", "all"] = Query(default="mine"),
    status_filter: str | None = Query(default=None, alias="status", max_length=32),
    user: User = Depends(allow_password_change_only_if_forced),
    db: AsyncSession = Depends(get_db),
) -> list[ProjectSummaryOut]:
    parsed_status = _parse_status_filter(status_filter)
    admin_view = is_active_admin(user)

    if scope == "all" and not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive",
        )

    membership_project_ids = set(
        (
            await db.execute(
                select(ProjectMember.project_id).where(
                    ProjectMember.user_id == user.id,
                    ProjectMember.invite_status == InviteStatus.ACCEPTED,
                )
            )
        )
        .scalars()
        .all()
    )

    stmt = select(Project)
    if scope == "mine":
        if not membership_project_ids:
            return []
        stmt = stmt.where(Project.id.in_(membership_project_ids))
        if parsed_status is not None:
            stmt = stmt.where(Project.status == parsed_status)
    else:
        if parsed_status is not None:
            if not admin_view and parsed_status not in (
                ProjectStatus.ACTIVE,
                ProjectStatus.COMPLETED,
            ):
                return []
            stmt = stmt.where(Project.status == parsed_status)
        elif not admin_view:
            stmt = stmt.where(Project.status.in_((ProjectStatus.ACTIVE, ProjectStatus.COMPLETED)))

    stmt = stmt.order_by(Project.updated_at.desc(), Project.created_at.desc())
    projects = list((await db.execute(stmt)).scalars().all())
    return await build_project_summaries(db, projects, user, membership_project_ids)


@router.post(
    "/api/v1/projects",
    response_model=ProjectDetailOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_project(
    payload: ProjectCreateRequest,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> ProjectDetailOut:
    project = await create_project_record(
        db,
        created_by=user,
        title=payload.title,
        thesis=payload.thesis,
        proposal_note=payload.proposal_note,
        progress_value=payload.progress_value,
        stages=payload.stages,
    )
    await db.commit()
    await db.refresh(project)
    event_hub.publish("project.updated", project_id=str(project.id))
    membership = await get_membership(db, project.id, user.id)
    return await build_project_detail(db, project, user, membership)


@router.get("/api/v1/projects/{project_id}", response_model=ProjectDetailOut)
async def get_project_detail(
    project_id: UUID,
    notes_limit: int = Query(default=DEFAULT_NOTES_LIMIT, ge=1, le=MAX_NOTES_LIMIT),
    user: User = Depends(allow_password_change_only_if_forced),
    db: AsyncSession = Depends(get_db),
) -> ProjectDetailOut:
    project = await get_project_or_404(db, project_id)
    membership = await get_membership(db, project.id, user.id)
    if not user.is_active and membership is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Alumni may only view projects they belong to",
        )
    if (
        not is_active_admin(user)
        and membership is None
        and project.status not in (ProjectStatus.ACTIVE, ProjectStatus.COMPLETED)
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )
    return await build_project_detail(db, project, user, membership, notes_limit=notes_limit)


@router.patch("/api/v1/projects/{project_id}", response_model=ProjectDetailOut)
async def update_project(
    project_id: UUID,
    payload: ProjectUpdateRequest,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> ProjectDetailOut:
    project, membership, admin_view = await require_project_editor(
        db, project_id, user, for_update=True
    )
    fields_set = payload.model_fields_set

    if "status" in fields_set:
        if not admin_view:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Admin access required to change project status",
            )
        if payload.status == ProjectStatus.DEMOTED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Use the demote endpoint to demote a project",
            )

    before = serialize_project_audit(project)
    changed = False

    for field_name in ("title", "thesis", "proposal_note"):
        if field_name not in fields_set:
            continue
        new_val = getattr(payload, field_name)
        if getattr(project, field_name) != new_val:
            setattr(project, field_name, new_val)
            changed = True

    if "status" in fields_set and payload.status is not None:
        old_status = project.status
        new_status = payload.status
        if old_status != new_status:
            project.status = new_status
            changed = True
        if new_status == ProjectStatus.COMPLETED:
            if old_status != ProjectStatus.COMPLETED or project.completed_at is None:
                project.completed_at = now_shanghai().date()
                changed = True
        elif old_status == ProjectStatus.COMPLETED and new_status == ProjectStatus.ACTIVE:
            project.completed_at = None
            changed = True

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
    recomputed_progress = compute_stage_progress(stages, project.status)
    if project.progress_value != recomputed_progress:
        project.progress_value = recomputed_progress
        changed = True

    if changed:
        record_audit(
            db,
            actor_id=user.id,
            action="project.update",
            entity_type="project",
            entity_id=project.id,
            before=before,
            after=serialize_project_audit(project),
        )
        await db.commit()
        await db.refresh(project)
        event_hub.publish("project.updated", project_id=str(project.id))

    return await build_project_detail(db, project, user, membership)


@router.delete(
    "/api/v1/admin/projects/{project_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_project(
    project_id: UUID,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    project = await get_project_or_404(db, project_id, for_update=True)
    has_updates = (
        await db.execute(
            select(ProjectUpdate.id)
            .where(ProjectUpdate.project_id == project.id)
            .limit(1)
        )
    ).scalar_one_or_none()
    if has_updates is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete a project with existing project updates",
        )

    before = serialize_project_audit(project)
    try:
        await db.execute(delete(ProjectStage).where(ProjectStage.project_id == project.id))
        await db.execute(
            delete(ProjectReference).where(ProjectReference.project_id == project.id)
        )
        await db.execute(delete(ProjectMember).where(ProjectMember.project_id == project.id))
        await db.delete(project)
        record_audit(
            db,
            actor_id=admin.id,
            action="project.delete",
            entity_type="project",
            entity_id=project_id,
            before=before,
            after=None,
        )
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete a project with existing project updates",
        ) from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put(
    "/api/v1/projects/{project_id}/stages",
    response_model=list[ProjectStageOut],
)
async def replace_project_stages(
    project_id: UUID,
    payload: ProjectStagesReplaceRequest,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> list[ProjectStage]:
    project, _, _ = await require_project_editor(db, project_id, user, for_update=True)

    existing_stages = list(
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
    existing_by_id = {s.id: s for s in existing_stages}
    before_snapshot = [
        {
            "id": str(s.id),
            "position": s.position,
            "name": s.name,
            "timeframe_label": s.timeframe_label,
            "status": s.status.value,
        }
        for s in existing_stages
    ]

    keep_ids: set[UUID] = set()
    for stage_in in payload.stages:
        if stage_in.id is not None:
            if stage_in.id not in existing_by_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Stage ID does not belong to this project",
                )
            keep_ids.add(stage_in.id)

    for stage in existing_stages:
        if stage.id not in keep_ids:
            await db.delete(stage)
    await db.flush()

    resulting: list[ProjectStage] = []
    for idx, stage_in in enumerate(payload.stages):
        if stage_in.id is not None:
            row = existing_by_id[stage_in.id]
            row.position = idx
            row.name = stage_in.name
            row.timeframe_label = stage_in.timeframe_label
            row.status = stage_in.status
            resulting.append(row)
        else:
            row = ProjectStage(
                project_id=project.id,
                position=idx,
                name=stage_in.name,
                timeframe_label=stage_in.timeframe_label,
                status=stage_in.status,
            )
            db.add(row)
            resulting.append(row)

    await db.flush()
    old_progress = project.progress_value
    project.progress_value = compute_stage_progress(resulting, project.status)
    await db.flush()
    after_snapshot = [
        {
            "id": str(s.id),
            "position": s.position,
            "name": s.name,
            "timeframe_label": s.timeframe_label,
            "status": s.status.value,
        }
        for s in resulting
    ]
    record_audit(
        db,
        actor_id=user.id,
        action="project.stages.replace",
        entity_type="project",
        entity_id=project.id,
        before={"stages": before_snapshot, "progress_value": old_progress},
        after={"stages": after_snapshot, "progress_value": project.progress_value},
    )
    await db.commit()
    event_hub.publish("project.updated", project_id=str(project.id))
    return resulting


@router.post(
    "/api/v1/projects/{project_id}/references",
    response_model=ProjectReferenceOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_project_reference(
    project_id: UUID,
    payload: ProjectReferenceCreateRequest,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> ProjectReference:
    project, _, _ = await require_project_editor(db, project_id, user)
    ref = ProjectReference(
        project_id=project.id,
        citation_text=payload.citation_text,
        url=payload.url,
        added_by=user.id,
    )
    db.add(ref)
    await db.flush()
    record_audit(
        db,
        actor_id=user.id,
        action="project.reference.add",
        entity_type="project",
        entity_id=project.id,
        before=None,
        after={
            "reference_id": str(ref.id),
            "citation_text": ref.citation_text,
            "url": ref.url,
        },
    )
    await db.commit()
    await db.refresh(ref)
    event_hub.publish("project.updated", project_id=str(project.id))
    return ref


@router.delete(
    "/api/v1/projects/{project_id}/references/{ref_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_project_reference(
    project_id: UUID,
    ref_id: UUID,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    project, _, _ = await require_project_editor(db, project_id, user)
    ref = (
        await db.execute(
            select(ProjectReference).where(
                ProjectReference.id == ref_id,
                ProjectReference.project_id == project.id,
            )
        )
    ).scalar_one_or_none()
    if ref is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reference not found",
        )
    before: dict[str, Any] = {
        "reference_id": str(ref.id),
        "citation_text": ref.citation_text,
        "url": ref.url,
    }
    await db.delete(ref)
    record_audit(
        db,
        actor_id=user.id,
        action="project.reference.delete",
        entity_type="project",
        entity_id=project.id,
        before=before,
        after=None,
    )
    await db.commit()
    event_hub.publish("project.updated", project_id=str(project.id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/api/v1/projects/{project_id}/members",
    response_model=ProjectMemberOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_project_member(
    project_id: UUID,
    payload: ProjectMemberInviteRequest,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> ProjectMemberOut:
    project, _, admin_view = await require_project_editor(db, project_id, user, for_update=True)

    if payload.member_role == MemberRole.ADMIN and not admin_view:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required to assign ADMIN member role",
        )

    target_user = await db.get(User, payload.user_id)
    if target_user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if not target_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot invite an inactive user",
        )

    existing = await get_membership(db, project.id, target_user.id)
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User is already a member of this project",
        )

    invite_status = InviteStatus.ACCEPTED if target_user.id == user.id else InviteStatus.PENDING
    member = ProjectMember(
        project_id=project.id,
        user_id=target_user.id,
        member_role=payload.member_role,
        invite_status=invite_status,
        invited_by=user.id,
    )
    db.add(member)
    await db.flush()
    record_audit(
        db,
        actor_id=user.id,
        action="project.member.invite",
        entity_type="project",
        entity_id=project.id,
        before=None,
        after={
            "user_id": str(target_user.id),
            "member_role": member.member_role.value,
            "invite_status": member.invite_status.value,
        },
    )
    await db.commit()
    await db.refresh(member)
    event_hub.publish("project.updated", project_id=str(project.id))
    return ProjectMemberOut(
        user_id=target_user.id,
        name=target_user.name,
        avatar_url=target_user.avatar_url,
        member_role=member.member_role,
        invite_status=member.invite_status,
        is_active=target_user.is_active,
        invited_by=member.invited_by,
        joined_at=member.joined_at,
    )


@router.get("/api/v1/me/invitations", response_model=list[ProjectInvitationOut])
async def list_my_invitations(
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> list[ProjectInvitationOut]:
    rows = (
        await db.execute(
            select(ProjectMember, Project, User)
            .join(Project, Project.id == ProjectMember.project_id)
            .join(User, User.id == ProjectMember.invited_by)
            .where(
                ProjectMember.user_id == user.id,
                ProjectMember.invite_status == InviteStatus.PENDING,
                Project.status == ProjectStatus.ACTIVE,
            )
            .order_by(ProjectMember.joined_at.desc())
        )
    ).all()
    if not rows:
        return []
    project_ids = [proj.id for _, proj, _ in rows]
    stage_rows = (
        await db.execute(
            select(ProjectStage.project_id, ProjectStage.name)
            .where(
                ProjectStage.project_id.in_(project_ids),
                ProjectStage.status == "ACTIVE",
            )
            .order_by(ProjectStage.project_id.asc(), ProjectStage.position.asc())
        )
    ).all()
    active_stage_map: dict[UUID, str] = {}
    for pid, sname in stage_rows:
        active_stage_map.setdefault(pid, sname)
    return [
        ProjectInvitationOut(
            project_id=proj.id,
            project_title=proj.title,
            member_role=pm.member_role,
            invited_by=pm.invited_by,
            invited_by_name=inviter.name,
            joined_at=pm.joined_at,
            active_stage_label=active_stage_map.get(proj.id),
        )
        for pm, proj, inviter in rows
    ]


@router.post(
    "/api/v1/projects/{project_id}/invitation/accept",
    response_model=ProjectDetailOut,
)
async def accept_project_invitation(
    project_id: UUID,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> ProjectDetailOut:
    project = await get_project_or_404(db, project_id, for_update=True)
    if project.status != ProjectStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot accept invitation for a non-active project",
        )
    membership = await get_membership(db, project.id, user.id)
    if membership is None or membership.invite_status != InviteStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pending invitation not found",
        )
    membership.invite_status = InviteStatus.ACCEPTED
    membership.joined_at = now_shanghai()
    record_audit(
        db,
        actor_id=user.id,
        action="project.invite.accept",
        entity_type="project",
        entity_id=project.id,
        before={"user_id": str(user.id), "invite_status": "PENDING"},
        after={"user_id": str(user.id), "invite_status": "ACCEPTED"},
    )
    await db.commit()
    event_hub.publish("project.updated", project_id=str(project.id))
    return await build_project_detail(db, project, user, membership)


@router.post(
    "/api/v1/projects/{project_id}/invitation/decline",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def decline_project_invitation(
    project_id: UUID,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    project = await get_project_or_404(db, project_id, for_update=True)
    membership = await get_membership(db, project.id, user.id)
    if membership is None or membership.invite_status != InviteStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pending invitation not found",
        )
    await db.delete(membership)
    record_audit(
        db,
        actor_id=user.id,
        action="project.invite.decline",
        entity_type="project",
        entity_id=project.id,
        before={"user_id": str(user.id), "invite_status": "PENDING"},
        after=None,
    )
    await db.commit()
    event_hub.publish("project.updated", project_id=str(project.id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch(
    "/api/v1/projects/{project_id}/members/{user_id}",
    response_model=ProjectMemberOut,
)
async def update_project_member_role(
    project_id: UUID,
    user_id: UUID,
    payload: ProjectMemberRoleUpdateRequest,
    user: User = Depends(require_active_user),
    db: AsyncSession = Depends(get_db),
) -> ProjectMemberOut:
    project, _, admin_view = await require_project_editor(db, project_id, user, for_update=True)
    target = await get_membership(db, project.id, user_id)
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project member not found",
        )
    if not admin_view and (
        payload.member_role == MemberRole.ADMIN or target.member_role == MemberRole.ADMIN
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required to change ADMIN member role",
        )
    target_user = await db.get(User, user_id)
    if target_user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    old_role = target.member_role
    if old_role != payload.member_role:
        target.member_role = payload.member_role
        record_audit(
            db,
            actor_id=user.id,
            action="project.member.role_update",
            entity_type="project",
            entity_id=project.id,
            before={"user_id": str(user_id), "member_role": old_role.value},
            after={"user_id": str(user_id), "member_role": target.member_role.value},
        )
        await db.commit()
        await db.refresh(target)
        event_hub.publish("project.updated", project_id=str(project.id))

    return ProjectMemberOut(
        user_id=target_user.id,
        name=target_user.name,
        avatar_url=target_user.avatar_url,
        member_role=target.member_role,
        invite_status=target.invite_status,
        is_active=target_user.is_active,
        invited_by=target.invited_by,
        joined_at=target.joined_at,
    )


@router.delete(
    "/api/v1/projects/{project_id}/members/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_project_member(
    project_id: UUID,
    user_id: UUID,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    project = await get_project_or_404(db, project_id, for_update=True)
    members = list(
        (
            await db.execute(
                select(ProjectMember)
                .where(ProjectMember.project_id == project.id)
                .with_for_update()
            )
        )
        .scalars()
        .all()
    )
    target = next((m for m in members if m.user_id == user_id), None)
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project member not found",
        )
    if len(members) <= 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot remove the last project member",
        )

    before = {
        "user_id": str(target.user_id),
        "member_role": target.member_role.value,
    }
    await db.delete(target)
    record_audit(
        db,
        actor_id=admin.id,
        action="project.member.remove",
        entity_type="project",
        entity_id=project.id,
        before=before,
        after=None,
    )
    await db.commit()
    event_hub.publish("project.updated", project_id=str(project.id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/api/v1/admin/projects/{project_id}/demote",
    response_model=ProjectDemoteResponse,
)
async def demote_project(
    project_id: UUID,
    payload: ProjectDemoteRequest | None = None,
    admin: User = Depends(require_active_admin),
    db: AsyncSession = Depends(get_db),
) -> ProjectDemoteResponse:
    project = await get_project_or_404(db, project_id, for_update=True)
    req = payload or ProjectDemoteRequest()
    direction = await demote_project_with_direction(
        db,
        project=project,
        admin=admin,
        methods=req.methods,
        description=req.description,
        visibility=req.visibility,
    )
    await db.commit()
    await db.refresh(project)
    await db.refresh(direction)
    project_summary = await build_project_summary_for_viewer(db, project, admin)
    direction_out = await build_direction_out(db, direction, admin)
    return ProjectDemoteResponse(project=project_summary, direction=direction_out)
