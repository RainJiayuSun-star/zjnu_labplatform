import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { projectsApi } from '../../api/projects.js';
import {
  MAX_PROJECT_NOTES_LIMIT,
  ProjectCollaborationSection,
  ProjectMetaCard,
  ProjectReferencesSection,
  ProjectStagesSection,
  computeLeadNames,
  computeStageProgress,
} from '../../components/ProjectSections.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { useEventStream } from '../../utils/useEventStream.js';

const DEFAULT_NOTES_LIMIT = 20;

export default function ProjectBlueprint() {
  const { t } = useI18n();
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAdmin, isAlumni } = useAuth();
  const {
    backLink,
    directoryUsers,
    refreshProjects,
    refreshInvitations,
    cacheProjectDetail,
  } = useOutletContext();
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState('');

  const [project, setProject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [savingMeta, setSavingMeta] = useState(false);
  const [metaEditKey, setMetaEditKey] = useState(0);
  const [savingStages, setSavingStages] = useState(false);
  const [savingRefs, setSavingRefs] = useState(false);
  const [notesLimit, setNotesLimit] = useState(DEFAULT_NOTES_LIMIT);
  const [loadingMoreNotes, setLoadingMoreNotes] = useState(false);
  const [notesError, setNotesError] = useState('');
  const projectRef = useRef(null);
  const routeIdRef = useRef(id);
  const notesReqSeqRef = useRef(0);
  routeIdRef.current = id;

  useEffect(() => {
    projectRef.current = project;
    if (project) {
      cacheProjectDetail(project);
    }
  }, [project, cacheProjectDetail]);

  function commitProjectUpdate(updater) {
    setProject((prev) => {
      const base = prev || projectRef.current;
      if (!base) return prev;
      const next = updater(base);
      projectRef.current = next;
      return next;
    });
  }

  useEffect(() => {
    if (!id) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    notesReqSeqRef.current += 1;
    setNotesLimit(DEFAULT_NOTES_LIMIT);
    setLoadingMoreNotes(false);
    setNotesError('');
    setMetaEditKey(0);

    projectsApi
      .get(id)
      .then((detail) => {
        if (!active) return;
        setProject(detail);
        cacheProjectDetail(detail);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Unable to load project.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, cacheProjectDetail]);

  useEventStream(
    ['project.updated'],
    (payload) => {
      if (!id || payload?.project_id !== id) return;
      projectsApi
        .get(id, { notes_limit: notesLimit })
        .then((detail) => {
          if (routeIdRef.current !== id) return;
          setProject(detail);
          cacheProjectDetail(detail);
        })
        .catch(() => {});
    },
    { enabled: Boolean(id) },
  );

  const noteWeekHrefBuilder = useCallback(
    (note) => {
      if (!note?.week_key) return null;
      if (user?.id && note.author_id === user.id) {
        return `/student/weeks/${encodeURIComponent(note.week_key)}`;
      }
      return null;
    },
    [user?.id],
  );

  if (loading) {
    return <div className="py-12 text-sm text-[#515f74]">{t('projects.loadingBlueprint')}</div>;
  }

  if (error || !project) {
    return (
      <div className="space-y-4">
        <Link to={backLink.to} className="text-xs font-medium text-[#376593] hover:text-[#194d79]">
          {t('nav.backTo', { label: backLink.label })}
        </Link>
        <section
          role="alert"
          className="bg-white rounded-xl border border-[#e7a9a2] p-6 text-sm text-[#b42318]"
        >
          {error || t('projects.projectNotFound')}
        </section>
      </div>
    );
  }

  const canEdit = Boolean(project.can_edit && !isAlumni);
  const creatorFallback =
    directoryUsers.find((u) => u.id === project.created_by)?.name || '';

  async function applyUpdatedDetail(updated) {
    setProject(updated);
    cacheProjectDetail(updated);
    await refreshProjects();
  }

  async function handleSaveMeta(payload) {
    setSavingMeta(true);
    try {
      const updated = await projectsApi.update(project.id, payload);
      await applyUpdatedDetail(updated);
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleSaveStages(nextStages) {
    const projectId = projectRef.current?.id || project.id;
    setSavingStages(true);
    try {
      const savedStages = await projectsApi.replaceStages(projectId, nextStages);
      const activeStageLabel = savedStages.find((s) => s.status === 'ACTIVE')?.name ?? null;
      commitProjectUpdate((prev) => ({
        ...prev,
        stages: savedStages,
        stage_statuses: savedStages.map((s) => s.status),
        active_stage_label: activeStageLabel,
        progress_value: computeStageProgress(savedStages, prev.status),
      }));
      await refreshProjects();
    } finally {
      setSavingStages(false);
    }
  }

  async function handleAddReference(payload) {
    const projectId = projectRef.current?.id || project.id;
    setSavingRefs(true);
    try {
      const created = await projectsApi.addReference(projectId, payload);
      commitProjectUpdate((prev) => ({
        ...prev,
        references: [...(prev.references || []), created],
      }));
    } finally {
      setSavingRefs(false);
    }
  }

  async function handleDeleteReference(refId) {
    const projectId = projectRef.current?.id || project.id;
    setSavingRefs(true);
    try {
      await projectsApi.deleteReference(projectId, refId);
      commitProjectUpdate((prev) => ({
        ...prev,
        references: (prev.references || []).filter((r) => r.id !== refId),
      }));
    } finally {
      setSavingRefs(false);
    }
  }

  async function handleInviteMember(payload) {
    const projectId = projectRef.current?.id || project.id;
    const added = await projectsApi.addMember(projectId, payload);
    commitProjectUpdate((prev) => {
      const members = [...(prev.members || []), added];
      return {
        ...prev,
        member_count: members.length,
        members,
        lead_names: computeLeadNames(members, creatorFallback),
      };
    });
    await refreshProjects();
  }

  async function handleRemoveMember(userId) {
    const projectId = projectRef.current?.id || project.id;
    await projectsApi.removeMember(projectId, userId);
    commitProjectUpdate((prev) => {
      const remaining = (prev.members || []).filter((m) => m.user_id !== userId);
      return {
        ...prev,
        member_count: remaining.length,
        members: remaining,
        lead_names: computeLeadNames(remaining, creatorFallback),
      };
    });
    await refreshProjects();
  }

  async function handleUpdateMemberRole(userId, memberRole) {
    const projectId = projectRef.current?.id || project.id;
    const updatedMember = await projectsApi.updateMemberRole(projectId, userId, memberRole);
    commitProjectUpdate((prev) => {
      const nextMembers = (prev.members || []).map((m) =>
        m.user_id === userId ? { ...m, ...updatedMember } : m,
      );
      return {
        ...prev,
        members: nextMembers,
        lead_names: computeLeadNames(nextMembers, creatorFallback),
      };
    });
    await refreshProjects();
  }

  async function handleLoadMoreNotes() {
    if (notesLimit >= MAX_PROJECT_NOTES_LIMIT) return;
    const requestedProjectId = projectRef.current?.id || project.id;
    const reqSeq = ++notesReqSeqRef.current;
    const nextLimit = Math.min(notesLimit + 20, MAX_PROJECT_NOTES_LIMIT);
    setLoadingMoreNotes(true);
    setNotesError('');
    try {
      const detail = await projectsApi.get(requestedProjectId, { notes_limit: nextLimit });
      if (
        reqSeq !== notesReqSeqRef.current ||
        routeIdRef.current !== requestedProjectId ||
        projectRef.current?.id !== requestedProjectId ||
        detail.id !== requestedProjectId
      ) {
        return;
      }
      setNotesLimit(nextLimit);
      commitProjectUpdate((prev) =>
        prev.id === requestedProjectId
          ? {
              ...prev,
              team_notes: detail.team_notes,
              explicit_updates: detail.explicit_updates,
              general_context: detail.general_context,
              has_more_explicit: detail.has_more_explicit,
              has_more_general: detail.has_more_general,
            }
          : prev,
      );
    } catch (err) {
      if (
        reqSeq !== notesReqSeqRef.current ||
        routeIdRef.current !== requestedProjectId ||
        projectRef.current?.id !== requestedProjectId
      ) {
        return;
      }
      setNotesError(err?.message || 'Unable to load older notes.');
    } finally {
      if (
        reqSeq === notesReqSeqRef.current &&
        routeIdRef.current === requestedProjectId &&
        projectRef.current?.id === requestedProjectId
      ) {
        setLoadingMoreNotes(false);
      }
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <Link to={backLink.to} className="text-xs font-medium text-[#376593] hover:text-[#194d79]">
          {t('nav.backTo', { label: backLink.label })}
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
            {project.title}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <StatusPill status={project.status} variant="badge" />
            {!canEdit && !isAlumni && (
              <span className="px-2 py-0.5 rounded-full bg-[#f1f3f7] text-[#515f74] border border-[#dce2ec]">
                {t('projects.readOnly')}
              </span>
            )}
            {project.lead_names && (
              <span className="text-[#515f74]">{t('projects.leadLabel')} {project.lead_names}</span>
            )}
          </div>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setMetaEditKey((n) => n + 1)}
            className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-xs font-medium text-[#194d79] hover:border-[#194d79] transition cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
          >
            {t('projects.editDetails')}
          </button>
        )}
      </div>

      {/* Pending invitation bar */}
      {project.my_invite_status === 'PENDING' && !isAlumni && (
        <div className="space-y-2">
          {inviteError && (
            <div
              role="alert"
              className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-4 py-2 text-xs text-[#b42318]"
            >
              {inviteError}
            </div>
          )}
          <div className="rounded-xl border border-[#c7d9ea] bg-[#eef4f9] px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#194d79]">
            <span className="font-medium">{t('projects.invitePreviewText')}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={inviteBusy}
                onClick={async () => {
                  setInviteBusy(true);
                  setInviteError('');
                  try {
                    await projectsApi.declineInvitation(project.id);
                    await refreshInvitations?.();
                    navigate(backLink.to, { replace: true });
                  } catch (err) {
                    setInviteError(err?.message || t('projects.inviteActionError'));
                  } finally {
                    setInviteBusy(false);
                  }
                }}
                className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] font-medium hover:text-[#b42318] hover:border-[#e7a9a2] cursor-pointer disabled:opacity-60"
              >
                {inviteBusy ? t('projects.inviteDeclining') : t('projects.inviteDecline')}
              </button>
              <button
                type="button"
                disabled={inviteBusy}
                onClick={async () => {
                  setInviteBusy(true);
                  setInviteError('');
                  try {
                    const accepted = await projectsApi.acceptInvitation(project.id);
                    setProject(accepted);
                    cacheProjectDetail(accepted);
                    await Promise.all([refreshProjects(), refreshInvitations?.()]);
                  } catch (err) {
                    setInviteError(err?.message || t('projects.inviteActionError'));
                  } finally {
                    setInviteBusy(false);
                  }
                }}
                className="academic-blue px-3.5 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
              >
                {inviteBusy ? t('projects.inviteAccepting') : t('projects.inviteAcceptFull')}
              </button>
            </div>
          </div>
        </div>
      )}

      <ProjectMetaCard
        key={`meta-${project.id}`}
        heading={t('projects.currentThesis')}
        thesisLabel={t('projects.thesisLabel')}
        idPrefix="bp"
        project={project}
        canEdit={canEdit}
        saving={savingMeta}
        editRequestKey={metaEditKey}
        onSave={handleSaveMeta}
      />

      <ProjectStagesSection
        key={`stages-${project.id}`}
        title={project.title}
        status={project.status}
        progressValue={project.progress_value}
        stages={project.stages || []}
        canEdit={canEdit}
        saving={savingStages}
        onSaveStages={handleSaveStages}
      />

      <ProjectReferencesSection
        key={`refs-${project.id}`}
        references={project.references || []}
        canEdit={canEdit}
        saving={savingRefs}
        onAddReference={handleAddReference}
        onDeleteReference={handleDeleteReference}
      />

      <ProjectCollaborationSection
        key={`collab-${project.id}`}
        members={project.members || []}
        teamNotes={project.team_notes || []}
        explicitUpdates={project.explicit_updates}
        generalContext={project.general_context}
        hasMoreExplicit={Boolean(project.has_more_explicit)}
        hasMoreGeneral={Boolean(project.has_more_general)}
        atNotesLimit={notesLimit >= MAX_PROJECT_NOTES_LIMIT}
        loadingMoreNotes={loadingMoreNotes}
        notesError={notesError}
        onLoadMoreNotes={handleLoadMoreNotes}
        noteWeekHrefBuilder={noteWeekHrefBuilder}
        canEdit={canEdit}
        canManageMembers={Boolean(isAdmin && !isAlumni)}
        isAdmin={isAdmin}
        directoryUsers={directoryUsers}
        onInviteMember={handleInviteMember}
        onRemoveMember={handleRemoveMember}
        onUpdateMemberRole={handleUpdateMemberRole}
      />
    </div>
  );
}
