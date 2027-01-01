import csv
import io
from collections import defaultdict
from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Reflection,
    ReflectionAnswer,
    ReflectionFeedbackNote,
    ReflectionQuestion,
    ReflectionRecipient,
    ReflectionResponse,
    ReflectionResponseVisibility,
    ReflectionStatus,
    ReflectionVisibility,
    User,
    UserRole,
)
from app.schemas.reflections import (
    ReflectionAdminDetailOut,
    ReflectionAdminListItemOut,
    ReflectionAnswerOut,
    ReflectionCreateRequest,
    ReflectionFeedbackNoteOut,
    ReflectionMemberDetailOut,
    ReflectionMemberListItemOut,
    ReflectionMemberListOut,
    ReflectionQuestionOut,
    ReflectionRecipientRowOut,
    ReflectionResponseOut,
    ReflectionResponseSaveRequest,
    ReflectionUpdateRequest,
)
from app.services.audit import record_audit
from app.services.events import event_hub


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


async def get_reflection_or_404(
    db: AsyncSession, reflection_id: UUID, *, for_update: bool = False
) -> Reflection:
    stmt = select(Reflection).where(Reflection.id == reflection_id)
    if for_update:
        stmt = stmt.with_for_update()
    ref = (await db.execute(stmt)).scalar_one_or_none()
    if ref is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reflection not found",
        )
    return ref


async def _load_questions(db: AsyncSession, reflection_id: UUID) -> list[ReflectionQuestion]:
    return list(
        (
            await db.execute(
                select(ReflectionQuestion)
                .where(ReflectionQuestion.reflection_id == reflection_id)
                .order_by(ReflectionQuestion.position.asc(), ReflectionQuestion.id.asc())
            )
        )
        .scalars()
        .all()
    )


async def _serialize_responses(
    db: AsyncSession,
    responses: list[ReflectionResponse],
    users_map: dict[UUID, User],
) -> dict[UUID, ReflectionResponseOut]:
    if not responses:
        return {}
    resp_ids = [r.id for r in responses]
    answers_by_resp: dict[UUID, list[ReflectionAnswerOut]] = defaultdict(list)
    for ans in (
        await db.execute(
            select(ReflectionAnswer).where(ReflectionAnswer.response_id.in_(resp_ids))
        )
    ).scalars().all():
        answers_by_resp[ans.response_id].append(
            ReflectionAnswerOut(question_id=ans.question_id, body_text=ans.body_text)
        )

    fb_rows = (
        await db.execute(
            select(ReflectionFeedbackNote, User)
            .join(User, User.id == ReflectionFeedbackNote.author_id)
            .where(ReflectionFeedbackNote.response_id.in_(resp_ids))
            .order_by(ReflectionFeedbackNote.created_at.asc(), ReflectionFeedbackNote.id.asc())
        )
    ).all()
    fb_by_resp: dict[UUID, list[ReflectionFeedbackNoteOut]] = defaultdict(list)
    for note, author in fb_rows:
        fb_by_resp[note.response_id].append(
            ReflectionFeedbackNoteOut(
                id=note.id,
                response_id=note.response_id,
                author_id=author.id,
                author_name=author.name,
                author_avatar_url=author.avatar_url,
                body_text=note.body_text,
                created_at=note.created_at,
            )
        )

    result: dict[UUID, ReflectionResponseOut] = {}
    for r in responses:
        u = users_map.get(r.user_id)
        result[r.user_id] = ReflectionResponseOut(
            id=r.id,
            reflection_id=r.reflection_id,
            user_id=r.user_id,
            user_name=u.name if u else "Member",
            visibility=r.visibility,
            submitted_at=r.submitted_at,
            updated_at=r.updated_at,
            answers=answers_by_resp.get(r.id, []),
            feedback=fb_by_resp.get(r.id, []),
        )
    return result


async def list_admin_reflections(db: AsyncSession) -> list[ReflectionAdminListItemOut]:
    rows = list(
        (
            await db.execute(
                select(Reflection).order_by(Reflection.created_at.desc(), Reflection.id.desc())
            )
        )
        .scalars()
        .all()
    )
    if not rows:
        return []
    ids = [r.id for r in rows]

    q_counts = dict(
        (
            await db.execute(
                select(ReflectionQuestion.reflection_id, func.count(ReflectionQuestion.id))
                .where(ReflectionQuestion.reflection_id.in_(ids))
                .group_by(ReflectionQuestion.reflection_id)
            )
        ).all()
    )
    rec_counts = dict(
        (
            await db.execute(
                select(ReflectionRecipient.reflection_id, func.count(ReflectionRecipient.user_id))
                .where(ReflectionRecipient.reflection_id.in_(ids))
                .group_by(ReflectionRecipient.reflection_id)
            )
        ).all()
    )
    # Option B: PRIVATE responses never count as submitted; ignore removed recipients
    sub_counts = dict(
        (
            await db.execute(
                select(ReflectionResponse.reflection_id, func.count(ReflectionResponse.id))
                .join(
                    ReflectionRecipient,
                    (ReflectionRecipient.reflection_id == ReflectionResponse.reflection_id)
                    & (ReflectionRecipient.user_id == ReflectionResponse.user_id),
                )
                .where(
                    ReflectionResponse.reflection_id.in_(ids),
                    ReflectionResponse.visibility != ReflectionResponseVisibility.PRIVATE,
                )
                .group_by(ReflectionResponse.reflection_id)
            )
        ).all()
    )

    return [
        ReflectionAdminListItemOut(
            id=r.id,
            title=r.title,
            description=r.description,
            visibility=r.visibility,
            status=r.status,
            due_date=r.due_date,
            auto_include_new_members=bool(r.auto_include_new_members),
            question_count=int(q_counts.get(r.id, 0)),
            recipient_count=int(rec_counts.get(r.id, 0)),
            submitted_count=int(sub_counts.get(r.id, 0)),
            published_at=r.published_at,
            closed_at=r.closed_at,
            created_at=r.created_at,
            updated_at=r.updated_at,
        )
        for r in rows
    ]


async def create_reflection(
    db: AsyncSession, *, admin: User, payload: ReflectionCreateRequest
) -> ReflectionAdminDetailOut:
    ref = Reflection(
        title=payload.title,
        description=payload.description,
        visibility=payload.visibility,
        status=ReflectionStatus.DRAFT,
        due_date=payload.due_date,
        auto_include_new_members=bool(payload.auto_include_new_members),
        created_by=admin.id,
    )
    db.add(ref)
    await db.flush()
    for idx, q in enumerate(payload.questions):
        db.add(
            ReflectionQuestion(
                reflection_id=ref.id,
                position=idx,
                prompt_text=q.prompt_text,
                helper_text=q.helper_text,
                is_required=q.is_required,
            )
        )
    await db.commit()
    return await get_admin_reflection_detail(db, ref.id)


async def update_reflection(
    db: AsyncSession,
    *,
    reflection_id: UUID,
    payload: ReflectionUpdateRequest,
) -> ReflectionAdminDetailOut:
    ref = await get_reflection_or_404(db, reflection_id, for_update=True)
    if payload.title is not None:
        cleaned = payload.title.strip()
        if not cleaned:
            raise HTTPException(status_code=422, detail="title cannot be empty")
        ref.title = cleaned
    if payload.description is not None:
        ref.description = payload.description.strip()
    if "due_date" in payload.model_fields_set:
        ref.due_date = payload.due_date

    if payload.visibility is not None and payload.visibility != ref.visibility:
        if ref.status != ReflectionStatus.DRAFT:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Reflection visibility cannot be changed after publishing",
            )
        ref.visibility = payload.visibility

    if payload.questions is not None:
        if ref.status != ReflectionStatus.DRAFT:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Reflection questions cannot be replaced after publishing",
            )
        if not payload.questions:
            raise HTTPException(status_code=422, detail="At least one question is required")
        await db.execute(
            delete(ReflectionQuestion).where(ReflectionQuestion.reflection_id == ref.id)
        )
        for idx, q in enumerate(payload.questions):
            db.add(
                ReflectionQuestion(
                    reflection_id=ref.id,
                    position=idx,
                    prompt_text=q.prompt_text,
                    helper_text=q.helper_text,
                    is_required=q.is_required,
                )
            )
    ref.updated_at = _now_utc()
    await db.commit()
    return await get_admin_reflection_detail(db, ref.id)


async def delete_draft_reflection(
    db: AsyncSession, *, admin: User, reflection_id: UUID
) -> None:
    ref = await get_reflection_or_404(db, reflection_id, for_update=True)
    if ref.status != ReflectionStatus.DRAFT:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only DRAFT reflections can be deleted",
        )
    record_audit(
        db,
        actor_id=admin.id,
        action="reflection.delete_draft",
        entity_type="reflection",
        entity_id=ref.id,
        before={"title": ref.title, "status": ref.status.value},
        after=None,
    )
    await db.delete(ref)
    await db.commit()


async def publish_reflection(
    db: AsyncSession,
    *,
    admin: User,
    reflection_id: UUID,
    recipient_ids: list[UUID] | None = None,
    auto_include_new_members: bool | None = None,
) -> ReflectionAdminDetailOut:
    ref = await get_reflection_or_404(db, reflection_id, for_update=True)
    if ref.status != ReflectionStatus.DRAFT:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Reflection is already published",
        )

    if recipient_ids is not None:
        target_ids = list(
            (
                await db.execute(
                    select(User.id).where(User.id.in_(recipient_ids), User.is_active.is_(True))
                )
            )
            .scalars()
            .all()
        )
    else:
        target_ids = list(
            (
                await db.execute(
                    select(User.id).where(
                        User.is_active.is_(True),
                        User.participates_in_reports.is_(True),
                        User.role == UserRole.STUDENT,
                    )
                )
            )
            .scalars()
            .all()
        )
    for uid in set(target_ids):
        db.add(ReflectionRecipient(reflection_id=ref.id, user_id=uid))

    now = _now_utc()
    ref.status = ReflectionStatus.OPEN
    ref.published_at = now
    ref.updated_at = now
    if auto_include_new_members is not None:
        ref.auto_include_new_members = bool(auto_include_new_members)
    record_audit(
        db,
        actor_id=admin.id,
        action="reflection.publish",
        entity_type="reflection",
        entity_id=ref.id,
        before={"status": "DRAFT"},
        after={"recipient_count": len(set(target_ids)), "visibility": ref.visibility.value},
    )
    await db.commit()
    event_hub.publish("reflection.updated", reflection_id=str(ref.id))
    return await get_admin_reflection_detail(db, ref.id)


async def set_reflection_status(
    db: AsyncSession,
    *,
    admin: User,
    reflection_id: UUID,
    target_status: ReflectionStatus,
) -> ReflectionAdminDetailOut:
    ref = await get_reflection_or_404(db, reflection_id, for_update=True)
    if ref.status == ReflectionStatus.DRAFT:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Draft reflection must be published first",
        )
    now = _now_utc()
    before_status = ref.status.value
    ref.status = target_status
    ref.closed_at = now if target_status == ReflectionStatus.CLOSED else None
    ref.updated_at = now
    action = "reflection.close" if target_status == ReflectionStatus.CLOSED else "reflection.reopen"
    record_audit(
        db,
        actor_id=admin.id,
        action=action,
        entity_type="reflection",
        entity_id=ref.id,
        before={"status": before_status},
        after={"status": target_status.value},
    )
    await db.commit()
    event_hub.publish("reflection.updated", reflection_id=str(ref.id))
    return await get_admin_reflection_detail(db, ref.id)


async def get_admin_reflection_detail(
    db: AsyncSession, reflection_id: UUID
) -> ReflectionAdminDetailOut:
    ref = await get_reflection_or_404(db, reflection_id)
    questions = await _load_questions(db, ref.id)

    rec_rows = (
        await db.execute(
            select(ReflectionRecipient, User)
            .join(User, User.id == ReflectionRecipient.user_id)
            .where(ReflectionRecipient.reflection_id == ref.id)
            .order_by(User.name.asc(), User.id.asc())
        )
    ).all()
    users_map = {u.id: u for _, u in rec_rows}

    # Option B: NEVER return PRIVATE responses to Admins
    responses = list(
        (
            await db.execute(
                select(ReflectionResponse).where(
                    ReflectionResponse.reflection_id == ref.id,
                    ReflectionResponse.visibility != ReflectionResponseVisibility.PRIVATE,
                )
            )
        )
        .scalars()
        .all()
    )
    resp_by_user = await _serialize_responses(db, responses, users_map)

    recipient_outs: list[ReflectionRecipientRowOut] = []
    for rec, user in rec_rows:
        resp_out = resp_by_user.get(user.id)
        recipient_outs.append(
            ReflectionRecipientRowOut(
                user_id=user.id,
                user_name=user.name,
                email=user.email,
                submitted=resp_out is not None,
                reminded_at=rec.reminded_at,
                seen_by_admin=bool(rec.seen_by_admin) if resp_out else False,
                seen_at=rec.seen_at if resp_out else None,
                response=resp_out,
            )
        )

    return ReflectionAdminDetailOut(
        id=ref.id,
        title=ref.title,
        description=ref.description,
        visibility=ref.visibility,
        status=ref.status,
        due_date=ref.due_date,
        auto_include_new_members=bool(ref.auto_include_new_members),
        published_at=ref.published_at,
        closed_at=ref.closed_at,
        created_at=ref.created_at,
        updated_at=ref.updated_at,
        questions=[
            ReflectionQuestionOut(
                id=q.id,
                position=q.position,
                prompt_text=q.prompt_text,
                helper_text=q.helper_text,
                is_required=q.is_required,
            )
            for q in questions
        ],
        recipients=recipient_outs,
    )


async def set_recipient_seen(
    db: AsyncSession,
    *,
    admin: User,
    reflection_id: UUID,
    user_id: UUID,
    seen: bool,
) -> ReflectionAdminDetailOut:
    rec = (
        await db.execute(
            select(ReflectionRecipient).where(
                ReflectionRecipient.reflection_id == reflection_id,
                ReflectionRecipient.user_id == user_id,
            )
        )
    ).scalar_one_or_none()
    if rec is None:
        raise HTTPException(status_code=404, detail="Recipient not found")

    # Option B: cannot mark Seen on a PRIVATE/unsubmitted response
    resp = (
        await db.execute(
            select(ReflectionResponse).where(
                ReflectionResponse.reflection_id == reflection_id,
                ReflectionResponse.user_id == user_id,
                ReflectionResponse.visibility != ReflectionResponseVisibility.PRIVATE,
            )
        )
    ).scalar_one_or_none()
    if resp is None:
        raise HTTPException(status_code=404, detail="Submitted response not found")

    rec.seen_by_admin = seen
    rec.seen_at = _now_utc() if seen else None
    rec.seen_by_id = admin.id if seen else None
    await db.commit()
    return await get_admin_reflection_detail(db, reflection_id)


async def add_reflection_feedback(
    db: AsyncSession,
    *,
    admin: User,
    reflection_id: UUID,
    response_id: UUID,
    body_text: str,
) -> ReflectionAdminDetailOut:
    resp = (
        await db.execute(
            select(ReflectionResponse).where(
                ReflectionResponse.id == response_id,
                ReflectionResponse.reflection_id == reflection_id,
                ReflectionResponse.visibility != ReflectionResponseVisibility.PRIVATE,
            )
        )
    ).scalar_one_or_none()
    if resp is None:
        raise HTTPException(status_code=404, detail="Response not found")

    db.add(
        ReflectionFeedbackNote(
            response_id=resp.id,
            author_id=admin.id,
            body_text=body_text,
        )
    )
    await db.commit()
    return await get_admin_reflection_detail(db, reflection_id)


async def remind_reflection(
    db: AsyncSession,
    *,
    admin: User,
    reflection_id: UUID,
    user_id: UUID | None = None,
) -> dict[str, int]:
    ref = await get_reflection_or_404(db, reflection_id)
    if ref.status != ReflectionStatus.OPEN:
        raise HTTPException(status_code=409, detail="Can only remind for OPEN reflections")

    submitted_ids = set(
        (
            await db.execute(
                select(ReflectionResponse.user_id).where(
                    ReflectionResponse.reflection_id == ref.id,
                    ReflectionResponse.visibility != ReflectionResponseVisibility.PRIVATE,
                )
            )
        )
        .scalars()
        .all()
    )
    stmt = select(ReflectionRecipient).where(ReflectionRecipient.reflection_id == ref.id)
    if user_id is not None:
        stmt = stmt.where(ReflectionRecipient.user_id == user_id)
    recs = list((await db.execute(stmt)).scalars().all())
    now = _now_utc()
    count = 0
    for rec in recs:
        if rec.user_id in submitted_ids or rec.reminded_at is not None:
            continue
        rec.reminded_at = now
        rec.reminded_by = admin.id
        count += 1
    record_audit(
        db,
        actor_id=admin.id,
        action="reflection.remind" if user_id else "reflection.remind_all",
        entity_type="reflection",
        entity_id=ref.id,
        before=None,
        after={"count_created": count},
    )
    await db.commit()
    return {"count_created": count}


async def export_reflection(
    db: AsyncSession, *, reflection_id: UUID, fmt: str
) -> tuple[str, str]:
    detail = await get_admin_reflection_detail(db, reflection_id)
    if fmt == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        headers = ["Member", "Email", "Submitted"] + [q.prompt_text for q in detail.questions]
        writer.writerow(headers)
        for rec in detail.recipients:
            ans_map = (
                {a.question_id: a.body_text for a in rec.response.answers}
                if rec.response
                else {}
            )
            row = [rec.user_name, rec.email, "yes" if rec.submitted else "no"] + [
                ans_map.get(q.id, "") for q in detail.questions
            ]
            writer.writerow(row)
        return buf.getvalue(), "text/csv; charset=utf-8"

    lines = [f"# {detail.title}", ""]
    if detail.description:
        lines.extend([detail.description, ""])
    for rec in detail.recipients:
        if not rec.submitted or not rec.response:
            continue
        lines.append(f"## {rec.user_name}")
        ans_map = {a.question_id: a.body_text for a in rec.response.answers}
        for q in detail.questions:
            lines.append(f"**{q.prompt_text}**")
            lines.append(ans_map.get(q.id, "") or "_(no answer)_")
            lines.append("")
    return "\n".join(lines), "text/markdown; charset=utf-8"


async def list_member_reflections(db: AsyncSession, *, user: User) -> ReflectionMemberListOut:
    rec_rows = (
        await db.execute(
            select(ReflectionRecipient, Reflection)
            .join(Reflection, Reflection.id == ReflectionRecipient.reflection_id)
            .where(
                ReflectionRecipient.user_id == user.id,
                Reflection.status != ReflectionStatus.DRAFT,
            )
            .order_by(Reflection.published_at.desc(), Reflection.created_at.desc())
        )
    ).all()
    if not rec_rows:
        return ReflectionMemberListOut(pending_count=0, items=[])

    ids = [ref.id for _, ref in rec_rows]
    q_counts = dict(
        (
            await db.execute(
                select(ReflectionQuestion.reflection_id, func.count(ReflectionQuestion.id))
                .where(ReflectionQuestion.reflection_id.in_(ids))
                .group_by(ReflectionQuestion.reflection_id)
            )
        ).all()
    )
    my_resps = {
        r.reflection_id: r
        for r in (
            await db.execute(
                select(ReflectionResponse).where(
                    ReflectionResponse.user_id == user.id,
                    ReflectionResponse.reflection_id.in_(ids),
                )
            )
        )
        .scalars()
        .all()
    }

    items: list[ReflectionMemberListItemOut] = []
    pending = 0
    for rec, ref in rec_rows:
        resp = my_resps.get(ref.id)
        is_priv = bool(resp and resp.visibility == ReflectionResponseVisibility.PRIVATE)
        submitted = resp is not None and not is_priv
        if ref.status == ReflectionStatus.OPEN and not submitted:
            pending += 1
        items.append(
            ReflectionMemberListItemOut(
                id=ref.id,
                title=ref.title,
                description=ref.description,
                visibility=ref.visibility,
                status=ref.status,
                due_date=ref.due_date,
                question_count=int(q_counts.get(ref.id, 0)),
                submitted=submitted,
                is_private=is_priv,
                reminded_at=rec.reminded_at if not submitted else None,
                published_at=ref.published_at,
            )
        )
    return ReflectionMemberListOut(pending_count=pending, items=items)


async def get_member_reflection_detail(
    db: AsyncSession, *, user: User, reflection_id: UUID
) -> ReflectionMemberDetailOut:
    ref = await get_reflection_or_404(db, reflection_id)
    if ref.status == ReflectionStatus.DRAFT:
        raise HTTPException(status_code=404, detail="Reflection not found")

    rec = (
        await db.execute(
            select(ReflectionRecipient).where(
                ReflectionRecipient.reflection_id == ref.id,
                ReflectionRecipient.user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if rec is None and user.role != UserRole.ADMIN:
        raise HTTPException(status_code=404, detail="Reflection not found")

    questions = await _load_questions(db, ref.id)
    my_resp = (
        await db.execute(
            select(ReflectionResponse).where(
                ReflectionResponse.reflection_id == ref.id,
                ReflectionResponse.user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    my_resp_map = await _serialize_responses(
        db, [my_resp] if my_resp else [], {user.id: user}
    )
    my_resp_out = my_resp_map.get(user.id)

    can_see_peers = (
        ref.visibility == ReflectionVisibility.LAB
        and my_resp is not None
        and my_resp.visibility != ReflectionResponseVisibility.PRIVATE
    )
    peer_outs: list[ReflectionResponseOut] = []
    if can_see_peers:
        peer_rows = list(
            (
                await db.execute(
                    select(ReflectionResponse)
                    .join(
                        ReflectionRecipient,
                        (ReflectionRecipient.reflection_id == ReflectionResponse.reflection_id)
                        & (ReflectionRecipient.user_id == ReflectionResponse.user_id),
                    )
                    .where(
                        ReflectionResponse.reflection_id == ref.id,
                        ReflectionResponse.user_id != user.id,
                        ReflectionResponse.visibility == ReflectionResponseVisibility.LAB,
                    )
                )
            )
            .scalars()
            .all()
        )
        if peer_rows:
            p_ids = [p.user_id for p in peer_rows]
            p_users = {
                u.id: u
                for u in (await db.execute(select(User).where(User.id.in_(p_ids)))).scalars().all()
            }
            peer_map = await _serialize_responses(db, peer_rows, p_users)
            peer_outs = list(peer_map.values())

    return ReflectionMemberDetailOut(
        id=ref.id,
        title=ref.title,
        description=ref.description,
        visibility=ref.visibility,
        status=ref.status,
        due_date=ref.due_date,
        can_edit=(ref.status == ReflectionStatus.OPEN and rec is not None and user.is_active),
        published_at=ref.published_at,
        questions=[
            ReflectionQuestionOut(
                id=q.id,
                position=q.position,
                prompt_text=q.prompt_text,
                helper_text=q.helper_text,
                is_required=q.is_required,
            )
            for q in questions
        ],
        my_response=my_resp_out,
        peer_responses=peer_outs,
        peer_responses_unlocked=can_see_peers,
    )


async def save_member_reflection_response(
    db: AsyncSession,
    *,
    user: User,
    reflection_id: UUID,
    payload: ReflectionResponseSaveRequest,
) -> ReflectionMemberDetailOut:
    ref = await get_reflection_or_404(db, reflection_id)
    if ref.status != ReflectionStatus.OPEN:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Reflection is not open for submissions",
        )
    rec = (
        await db.execute(
            select(ReflectionRecipient).where(
                ReflectionRecipient.reflection_id == ref.id,
                ReflectionRecipient.user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if rec is None:
        raise HTTPException(status_code=403, detail="You are not a recipient of this reflection")

    if (
        payload.visibility == ReflectionResponseVisibility.LAB
        and ref.visibility != ReflectionVisibility.LAB
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Cannot share response with lab when reflection is ADMINS only",
        )

    questions = await _load_questions(db, ref.id)
    valid_q_ids = {q.id for q in questions}
    ans_map = {a.question_id: (a.body_text or "").strip() for a in payload.answers if a.question_id in valid_q_ids}

    if payload.visibility != ReflectionResponseVisibility.PRIVATE:
        for q in questions:
            if q.is_required and not ans_map.get(q.id):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Please complete all required prompts before submitting",
                )

    now = _now_utc()
    resp_stmt = (
        pg_insert(ReflectionResponse)
        .values(
            reflection_id=ref.id,
            user_id=user.id,
            visibility=payload.visibility,
            submitted_at=now,
            updated_at=now,
        )
        .on_conflict_do_update(
            constraint="uq_reflection_responses_reflection_user",
            set_={
                "visibility": payload.visibility,
                "updated_at": now,
            },
        )
        .returning(ReflectionResponse)
    )
    resp = (await db.execute(resp_stmt)).scalar_one()

    await db.execute(
        delete(ReflectionAnswer).where(ReflectionAnswer.response_id == resp.id)
    )
    for qid, text in ans_map.items():
        db.add(ReflectionAnswer(response_id=resp.id, question_id=qid, body_text=text))

    await db.commit()
    event_hub.publish("reflection.updated", reflection_id=str(ref.id))
    return await get_member_reflection_detail(db, user=user, reflection_id=ref.id)


async def update_reflection_recipients(
    db: AsyncSession,
    *,
    admin: User,
    reflection_id: UUID,
    recipient_ids: list[UUID],
    auto_include_new_members: bool | None = None,
) -> ReflectionAdminDetailOut:
    ref = await get_reflection_or_404(db, reflection_id, for_update=True)
    if ref.status == ReflectionStatus.DRAFT:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Publish the questionnaire before updating recipients",
        )

    valid_ids = set(
        (
            await db.execute(
                select(User.id).where(User.id.in_(recipient_ids), User.is_active.is_(True))
            )
        )
        .scalars()
        .all()
    )
    existing_ids = set(
        (
            await db.execute(
                select(ReflectionRecipient.user_id).where(
                    ReflectionRecipient.reflection_id == ref.id
                )
            )
        )
        .scalars()
        .all()
    )

    to_add = valid_ids - existing_ids
    to_remove = existing_ids - valid_ids

    for uid in to_add:
        db.add(ReflectionRecipient(reflection_id=ref.id, user_id=uid))

    if to_remove:
        await db.execute(
            delete(ReflectionRecipient).where(
                ReflectionRecipient.reflection_id == ref.id,
                ReflectionRecipient.user_id.in_(to_remove),
            )
        )

    if auto_include_new_members is not None:
        ref.auto_include_new_members = bool(auto_include_new_members)
    ref.updated_at = _now_utc()

    record_audit(
        db,
        actor_id=admin.id,
        action="reflection.recipients.update",
        entity_type="reflection",
        entity_id=ref.id,
        before={"recipient_count": len(existing_ids)},
        after={
            "recipient_count": len(valid_ids),
            "added": len(to_add),
            "removed": len(to_remove),
            "auto_include_new_members": bool(ref.auto_include_new_members),
        },
    )
    await db.commit()
    event_hub.publish("reflection.updated", reflection_id=str(ref.id))
    return await get_admin_reflection_detail(db, ref.id)


async def auto_enroll_user_in_open_reflections(db: AsyncSession, user: User) -> int:
    if (
        not user.is_active
        or user.role != UserRole.STUDENT
        or not user.participates_in_reports
    ):
        return 0
    open_ids = list(
        (
            await db.execute(
                select(Reflection.id).where(
                    Reflection.status == ReflectionStatus.OPEN,
                    Reflection.auto_include_new_members.is_(True),
                )
            )
        )
        .scalars()
        .all()
    )
    if not open_ids:
        return 0
    existing_ids = set(
        (
            await db.execute(
                select(ReflectionRecipient.reflection_id).where(
                    ReflectionRecipient.user_id == user.id,
                    ReflectionRecipient.reflection_id.in_(open_ids),
                )
            )
        )
        .scalars()
        .all()
    )
    added = 0
    for rid in open_ids:
        if rid not in existing_ids:
            db.add(ReflectionRecipient(reflection_id=rid, user_id=user.id))
            added += 1
    return added
