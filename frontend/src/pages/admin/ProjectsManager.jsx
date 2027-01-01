import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { useEventStream } from '../../utils/useEventStream.js';
import { authApi } from '../../api/auth.js';
import { directionsApi } from '../../api/directions.js';
import { projectsApi } from '../../api/projects.js';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import ProjectCard from '../../components/ProjectCard.jsx';
import {
  SidebarResizeHandle,
  SidebarToggleButton,
  useSidebarFocusHandoff,
  useSidebarState,
} from '../../components/SidebarControls.jsx';
import { ChevronIcon } from '../../components/Timeline.jsx';
import {
  MAX_PROJECT_NOTES_LIMIT,
  ProjectCollaborationSection,
  ProjectMetaCard,
  ProjectReferencesSection,
  ProjectStagesSection,
  computeLeadNames,
  computeStageProgress,
} from '../../components/ProjectSections.jsx';

const DEFAULT_NOTES_LIMIT = 20;

const VISIBILITY_OPTIONS = [
  {
    value: 'PRIVATE',
    label: 'Only me',
    badgeText: 'Only me',
    badgeClass: 'bg-[#f1f3f7] text-[#515f74]',
  },
  {
    value: 'ADMINS',
    label: 'Admins only',
    badgeText: 'Admins only',
    badgeClass: 'bg-[#fef6e7] text-[#9a5b08]',
  },
  {
    value: 'LAB',
    label: 'Everyone in lab',
    badgeText: 'Everyone in lab',
    badgeClass: 'bg-[#eaf6ee] text-[#1f6b3b]',
  },
];

function visibilityMeta(value) {
  return VISIBILITY_OPTIONS.find((opt) => opt.value === value) || VISIBILITY_OPTIONS[1];
}

function normalizeTabParam(raw) {
  if (raw === 'directions' || raw === 'open') return 'directions';
  if (raw === 'completed') return 'completed';
  if (raw === 'active') return 'active';
  return null;
}

function VisibilityIcon({ value }) {
  if (value === 'PRIVATE') {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
    );
  }
  if (value === 'ADMINS') {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    );
  }
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <path d="M2 12h20" />
    </svg>
  );
}

function adminNoteWeekHref(note) {
  if (!note?.week_key) return null;
  const base = `/admin/reports/${encodeURIComponent(note.week_key)}`;
  return note.author_id ? `${base}?expand=${encodeURIComponent(note.author_id)}` : base;
}

function ProjectDetailPane({
  project,
  directoryUsers,
  atNotesLimit = false,
  loadingMoreNotes,
  notesError,
  onLoadMoreNotes,
  onReplaceProject,
  onDemoted,
  onDeleted,
  onDirtyChange,
}) {
  const { t } = useI18n();
  const [savingMeta, setSavingMeta] = useState(false);
  const [savingStages, setSavingStages] = useState(false);
  const [savingRefs, setSavingRefs] = useState(false);

  const [dirtyMap, setDirtyMap] = useState({ meta: false, stages: false, refs: false, collab: false });

  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [lifecyclePanel, setLifecyclePanel] = useState(null); // 'complete' | 'archive' | 'demote' | 'delete' | null
  const [demoteVisibility, setDemoteVisibility] = useState('ADMINS');
  const [error, setError] = useState('');

  const setMetaDirty = useCallback((v) => setDirtyMap((m) => (m.meta === v ? m : { ...m, meta: v })), []);
  const setStagesDirty = useCallback((v) => setDirtyMap((m) => (m.stages === v ? m : { ...m, stages: v })), []);
  const setRefsDirty = useCallback((v) => setDirtyMap((m) => (m.refs === v ? m : { ...m, refs: v })), []);
  const setCollabDirty = useCallback((v) => setDirtyMap((m) => (m.collab === v ? m : { ...m, collab: v })), []);

  const anyDirty = dirtyMap.meta || dirtyMap.stages || dirtyMap.refs || dirtyMap.collab;

  useEffect(() => {
    onDirtyChange?.(anyDirty);
  }, [anyDirty, onDirtyChange]);

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const isReadOnly = project.status === 'COMPLETED' || project.status === 'ARCHIVED';
  const canEdit = !isReadOnly;

  const creatorFallback =
    directoryUsers.find((u) => u.id === project.created_by)?.name || '';
  const hasDirectUpdates =
    (project.explicit_updates || []).length > 0 ||
    (project.team_notes || []).some((n) => n.kind === 'project_update');

  async function handleSaveMeta(payload) {
    setSavingMeta(true);
    setError('');
    try {
      const updated = await projectsApi.update(project.id, payload);
      onReplaceProject(updated);
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleStatusChange(nextStatus) {
    setLifecycleBusy(true);
    setError('');
    try {
      const updated = await projectsApi.update(project.id, { status: nextStatus });
      setLifecyclePanel(null);
      onReplaceProject(updated);
    } catch (err) {
      setError(err?.message || 'Unable to update project status.');
    } finally {
      setLifecycleBusy(false);
    }
  }

  async function handleDemote() {
    setLifecycleBusy(true);
    setError('');
    try {
      const res = await projectsApi.demote(project.id, { visibility: demoteVisibility });
      setLifecyclePanel(null);
      onDemoted(res);
    } catch (err) {
      setError(err?.message || 'Unable to move project back to Directions.');
    } finally {
      setLifecycleBusy(false);
    }
  }

  async function handleDelete() {
    setLifecycleBusy(true);
    setError('');
    try {
      await projectsApi.deleteProject(project.id);
      onDeleted(project.id);
    } catch (err) {
      setError(err?.message || 'Unable to delete project.');
      setLifecyclePanel(null);
    } finally {
      setLifecycleBusy(false);
    }
  }

  async function handleSaveStages(nextStages) {
    setSavingStages(true);
    try {
      const savedStages = await projectsApi.replaceStages(project.id, nextStages);
      const activeStageLabel = savedStages.find((s) => s.status === 'ACTIVE')?.name ?? null;
      onReplaceProject({
        ...project,
        stages: savedStages,
        stage_statuses: savedStages.map((s) => s.status),
        active_stage_label: activeStageLabel,
        progress_value: computeStageProgress(savedStages, project.status),
        recent_summary: project.recent_summary
          ? { ...project.recent_summary, active_stage_label: activeStageLabel }
          : project.recent_summary,
      });
    } finally {
      setSavingStages(false);
    }
  }

  async function handleAddReference(payload) {
    setSavingRefs(true);
    try {
      const created = await projectsApi.addReference(project.id, payload);
      onReplaceProject({
        ...project,
        references: [...(project.references || []), created],
      });
    } finally {
      setSavingRefs(false);
    }
  }

  async function handleDeleteReference(refId) {
    setSavingRefs(true);
    try {
      await projectsApi.deleteReference(project.id, refId);
      onReplaceProject({
        ...project,
        references: (project.references || []).filter((r) => r.id !== refId),
      });
    } finally {
      setSavingRefs(false);
    }
  }

  async function handleInviteMember(payload) {
    const added = await projectsApi.addMember(project.id, payload);
    const members = [...(project.members || []), added];
    onReplaceProject({
      ...project,
      member_count: members.length,
      members,
      lead_names: computeLeadNames(members, creatorFallback),
    });
  }

  async function handleRemoveMember(userId) {
    await projectsApi.removeMember(project.id, userId);
    const members = (project.members || []).filter((m) => m.user_id !== userId);
    onReplaceProject({
      ...project,
      member_count: members.length,
      members,
      lead_names: computeLeadNames(members, creatorFallback),
    });
  }

  async function handleUpdateMemberRole(userId, memberRole) {
    const updatedMember = await projectsApi.updateMemberRole(project.id, userId, memberRole);
    const members = (project.members || []).map((m) =>
      m.user_id === userId ? { ...m, ...updatedMember } : m,
    );
    onReplaceProject({
      ...project,
      members,
      lead_names: computeLeadNames(members, creatorFallback),
    });
  }

  return (
    <div className="max-w-5xl w-full space-y-6">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
          {project.title}
        </h2>
        {isReadOnly && (
          <span className="px-2 py-0.5 rounded-full text-xs bg-[#f1f3f7] text-[#515f74] border border-[#dce2ec]">
            {t('projects.readOnly')}
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-4 py-2.5 text-xs text-[#b42318]"
        >
          {error}
        </div>
      )}

      <ProjectMetaCard
        key={`meta-${project.id}`}
        heading={t('projects.thesis')}
        thesisLabel={t('projects.thesis')}
        idPrefix="adm-proj"
        project={project}
        canEdit={canEdit}
        saving={savingMeta}
        onDirtyChange={setMetaDirty}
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
        onDirtyChange={setStagesDirty}
        onSaveStages={handleSaveStages}
      />

      <ProjectReferencesSection
        key={`refs-${project.id}`}
        references={project.references || []}
        canEdit={canEdit}
        saving={savingRefs}
        onDirtyChange={setRefsDirty}
        onAddReference={handleAddReference}
        onDeleteReference={handleDeleteReference}
      />

      <ProjectCollaborationSection
        key={`collab-${project.id}`}
        title={t('projects.teamNotes')}
        overallLabel={t('student.overallProgress')}
        members={project.members || []}
        teamNotes={project.team_notes || []}
        explicitUpdates={project.explicit_updates}
        generalContext={project.general_context}
        hasMoreExplicit={Boolean(project.has_more_explicit)}
        hasMoreGeneral={Boolean(project.has_more_general)}
        atNotesLimit={atNotesLimit}
        loadingMoreNotes={loadingMoreNotes}
        notesError={notesError}
        onLoadMoreNotes={onLoadMoreNotes}
        noteWeekHrefBuilder={adminNoteWeekHref}
        canEdit={canEdit}
        canManageMembers={canEdit}
        isAdmin
        directoryUsers={directoryUsers}
        onDirtyChange={setCollabDirty}
        onInviteMember={handleInviteMember}
        onRemoveMember={handleRemoveMember}
        onUpdateMemberRole={handleUpdateMemberRole}
      />

      {/* Admin-only lifecycle controls */}
      <section className="pt-1 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {project.status === 'ACTIVE' && (
              <>
                <button
                  type="button"
                  disabled={lifecycleBusy}
                  onClick={() => setLifecyclePanel((p) => (p === 'complete' ? null : 'complete'))}
                  className="px-3 py-1.5 rounded-lg border border-[#cfe3d5] bg-[#eaf6ee] text-[#1f6b3b] hover:bg-[#dcefe2] font-medium cursor-pointer disabled:opacity-60"
                >
                  {t('projects.markCompleted')}
                </button>
                <button
                  type="button"
                  disabled={lifecycleBusy}
                  onClick={() => setLifecyclePanel((p) => (p === 'archive' ? null : 'archive'))}
                  className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] hover:border-[#194d79] hover:text-[#194d79] font-medium cursor-pointer disabled:opacity-60"
                >
                  {t('projects.archive')}
                </button>
              </>
            )}
            {(project.status === 'COMPLETED' || project.status === 'ARCHIVED') && (
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={() => handleStatusChange('ACTIVE')}
                className="px-3 py-1.5 rounded-lg border border-[#c7d9ea] bg-[#eef4f9] text-[#194d79] hover:bg-[#194d79] hover:text-white font-medium transition cursor-pointer disabled:opacity-60"
              >
                {t('projects.reopenProject')}
              </button>
            )}
            {project.status === 'COMPLETED' && (
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={() => setLifecyclePanel((p) => (p === 'archive' ? null : 'archive'))}
                className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] hover:border-[#194d79] hover:text-[#194d79] font-medium cursor-pointer disabled:opacity-60"
              >
                {t('projects.archive')}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {project.status === 'ACTIVE' && (
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={() => setLifecyclePanel((p) => (p === 'demote' ? null : 'demote'))}
                className="text-[#8a96a8] hover:text-[#194d79] transition cursor-pointer"
              >
                {t('projects.moveBackToDirections')}
              </button>
            )}
            {!hasDirectUpdates && lifecyclePanel !== 'delete' && (
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={() => setLifecyclePanel('delete')}
                className="text-[#8a96a8] hover:text-[#b42318] transition cursor-pointer"
              >
                {t('projects.deleteProject')}
              </button>
            )}
          </div>
        </div>

        {lifecyclePanel === 'complete' && (
          <div className="bg-[#f4faf6] rounded-xl border border-[#cfe3d5] p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[#1f6b3b]">
              {t('projects.confirmCompleteMsg')}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={() => setLifecyclePanel(null)}
                className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={() => handleStatusChange('COMPLETED')}
                className="px-3.5 py-1.5 rounded-lg bg-[#1f6b3b] text-white font-medium hover:bg-[#17552f] cursor-pointer disabled:opacity-60"
              >
                {t('projects.confirmComplete')}
              </button>
            </div>
          </div>
        )}

        {lifecyclePanel === 'archive' && (
          <div className="bg-[#fcfcfd] rounded-xl border border-[#d6dce6] p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[#515f74]">
              {t('projects.confirmArchiveMsg')}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={() => setLifecyclePanel(null)}
                className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={() => handleStatusChange('ARCHIVED')}
                className="academic-blue px-3.5 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
              >
                {t('projects.confirmArchive')}
              </button>
            </div>
          </div>
        )}

        {lifecyclePanel === 'demote' && (
          <div className="bg-white rounded-xl border border-[#e2e6ee] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-[#1c2430]">{t('projects.directionVisibility')}</span>
              <select
                aria-label="Demoted direction visibility"
                value={demoteVisibility}
                onChange={(e) => setDemoteVisibility(e.target.value)}
                className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
              >
                <option value="PRIVATE">{t('projects.visibilityOnlyMe')}</option>
                <option value="ADMINS">{t('projects.visibilityAdmins')}</option>
                <option value="LAB">{t('projects.visibilityEveryone')}</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLifecyclePanel(null)}
                className="px-3 py-1.5 rounded-lg border border-[#d6dce6] text-[#515f74] cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={handleDemote}
                className="academic-blue px-3.5 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
              >
                {t('projects.confirmMove')}
              </button>
            </div>
          </div>
        )}

        {lifecyclePanel === 'delete' && (
          <div className="bg-[#fffaf8] rounded-xl border border-[#e7a9a2] p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[#b42318]">
              {t('projects.confirmDeleteMsg')}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLifecyclePanel(null)}
                className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={handleDelete}
                className="px-3.5 py-1.5 rounded-lg bg-[#b42318] text-white font-medium hover:bg-[#912018] cursor-pointer disabled:opacity-60"
              >
                {t('projects.confirmDelete')}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function DirectionDetailPane({
  direction,
  directoryUsers,
  onReplaceDirection,
  onPromoted,
  onDirtyChange,
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(direction.title || '');
  const [methodsDraft, setMethodsDraft] = useState(direction.methods || '');
  const [descDraft, setDescDraft] = useState(direction.description || '');
  const [leadUserId, setLeadUserId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const visibilityReqSeqRef = useRef(0);
  const directionIdRef = useRef(direction.id);

  useEffect(() => {
    directionIdRef.current = direction.id;
    visibilityReqSeqRef.current += 1;
  }, [direction.id]);

  const isDirty =
    editing &&
    (titleDraft !== (direction.title || '') ||
      methodsDraft !== (direction.methods || '') ||
      descDraft !== (direction.description || ''));

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const isArchived = direction.status === 'ARCHIVED';
  const isPromoted = direction.status === 'PROMOTED';

  const interestedIds = new Set((direction.interests || []).map((i) => i.user_id));
  const interestedUsers = directoryUsers.filter((u) => interestedIds.has(u.id));
  const otherUsers = directoryUsers.filter((u) => !interestedIds.has(u.id));

  async function handleVisibility(visibility) {
    if (visibility === direction.visibility) return;
    const prevDirection = direction;
    const targetId = direction.id;
    const reqSeq = ++visibilityReqSeqRef.current;
    setError('');
    onReplaceDirection({ ...direction, visibility });
    try {
      const updated = await directionsApi.update(targetId, { visibility });
      if (reqSeq === visibilityReqSeqRef.current && directionIdRef.current === targetId) {
        onReplaceDirection(updated);
      }
    } catch (err) {
      if (reqSeq === visibilityReqSeqRef.current && directionIdRef.current === targetId) {
        onReplaceDirection(prevDirection);
        setError(err?.message || 'Unable to update visibility.');
      }
    }
  }

  async function handleSaveDetails(e) {
    e.preventDefault();
    const cleaned = titleDraft.trim();
    if (!cleaned) {
      setError('Direction title is required.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await directionsApi.update(direction.id, {
        title: cleaned,
        methods: methodsDraft.trim(),
        description: descDraft.trim(),
      });
      onReplaceDirection(updated);
      setEditing(false);
    } catch (err) {
      setError(err?.message || 'Unable to save direction.');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleArchive() {
    setBusy(true);
    setError('');
    try {
      const updated = await directionsApi.update(direction.id, {
        status: isArchived ? 'OPEN' : 'ARCHIVED',
      });
      onReplaceDirection(updated);
    } catch (err) {
      setError(err?.message || 'Unable to update direction status.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePromote() {
    setBusy(true);
    setError('');
    try {
      const payload = leadUserId ? { lead_user_id: leadUserId } : {};
      const res = await directionsApi.promote(direction.id, payload);
      onPromoted(res);
    } catch (err) {
      setError(err?.message || 'Unable to promote direction.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-5xl w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
          {direction.title}
        </h2>
        {isArchived && (
          <button
            type="button"
            disabled={busy}
            onClick={handleToggleArchive}
            className="px-3 py-1.5 rounded-lg border border-[#c7d9ea] bg-[#eef4f9] text-xs font-medium text-[#194d79] hover:bg-[#194d79] hover:text-white transition cursor-pointer shrink-0 disabled:opacity-60"
          >
            {t('projects.restoreDirection')}
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-4 py-2.5 text-xs text-[#b42318]"
        >
          {error}
        </div>
      )}

      {!isArchived && !isPromoted && (
        <section className="bg-white rounded-xl border border-[#e2e6ee] px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
            {t('projects.whoCanSeeDirection')}
          </h3>
          <div
            className="flex flex-wrap items-center gap-2"
            role="radiogroup"
            aria-label="Direction visibility"
          >
            {VISIBILITY_OPTIONS.map((opt) => {
              const checked = direction.visibility === opt.value;
              const visLabel =
                opt.value === 'PRIVATE'
                  ? t('projects.visibilityOnlyMe')
                  : opt.value === 'ADMINS'
                    ? t('projects.visibilityAdmins')
                    : t('projects.visibilityEveryone');
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  disabled={busy}
                  onClick={() => handleVisibility(opt.value)}
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[14px] font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                    checked
                      ? 'bg-[#e6f0f9] text-[#194d79]'
                      : 'bg-[#f3f5f8] text-[#1c2430] hover:bg-[#e8edf4]'
                  }`}
                >
                  <VisibilityIcon value={opt.value} />
                  <span>{visLabel}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3 text-xs">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
            {t('projects.researchDirection')}
          </h3>
          {!editing && !isPromoted && (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(direction.title || '');
                setMethodsDraft(direction.methods || '');
                setDescDraft(direction.description || '');
                setEditing(true);
              }}
              className="text-[#194d79] font-medium hover:underline cursor-pointer"
            >
              {t('common.edit')}
            </button>
          )}
        </div>

        {editing ? (
          <form onSubmit={handleSaveDetails} className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="dir-edit-title" className="block font-medium text-[#515f74]">
                {t('reflections.fieldTitle')}
              </label>
              <input
                id="dir-edit-title"
                type="text"
                aria-label="Direction title"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm focus:outline-none focus:border-[#194d79]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="dir-edit-methods" className="block font-medium text-[#515f74]">
                {t('projects.methodsTags')}
              </label>
              <input
                id="dir-edit-methods"
                type="text"
                aria-label="Direction methods"
                value={methodsDraft}
                onChange={(e) => setMethodsDraft(e.target.value)}
                placeholder={t('projects.methodsTags')}
                className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs focus:outline-none focus:border-[#194d79]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="dir-edit-desc" className="block font-medium text-[#515f74]">
                {t('projects.descriptionLabel')}
              </label>
              <textarea
                id="dir-edit-desc"
                rows={4}
                aria-label="Direction description"
                value={descDraft}
                onChange={(e) => setDescDraft(e.target.value)}
                className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm leading-relaxed focus:outline-none focus:border-[#194d79] resize-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-3 py-1.5 rounded-lg border border-[#d6dce6] text-[#515f74] cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="academic-blue px-3.5 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
              >
                {t('projects.saveDirection')}
              </button>
            </div>
          </form>
        ) : (
          <>
            <p className="text-sm text-[#1c2430] leading-relaxed">
              {direction.description || t('projects.noDescriptionYet')}
            </p>
            <div className="pt-3 border-t border-[#eef0f5] flex flex-wrap gap-x-6 gap-y-1.5 text-[#515f74]">
              <div>
                <span className="font-medium text-[#1c2430]">{t('projects.methodsLabel')}</span>{' '}
                {direction.methods || t('projects.tbd')}
              </div>
            </div>
          </>
        )}
      </section>

      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
            {t('projects.interestedStudents')}
          </h3>
          <span className="text-xs text-[#515f74]">
            {t('projects.interestedCount', { count: direction.interest_count ?? direction.interests?.length ?? 0 })}
          </span>
        </div>

        {(direction.interests || []).length > 0 ? (
          <div className="divide-y divide-[#eef0f5] -my-2">
            {direction.interests.map((item) => (
              <div key={item.user_id} className="py-3 space-y-0.5 text-xs">
                <div className="font-semibold text-[#1c2430]">{item.name}</div>
                {item.note && (
                  <p className="text-sm text-[#515f74] leading-relaxed">{item.note}</p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-[#515f74]">
            {direction.visibility === 'LAB'
              ? t('projects.noInterestYet')
              : t('projects.switchToLabHint')}
          </p>
        )}

        {!isArchived && !isPromoted && (
          <div className="pt-3 flex flex-wrap items-center justify-end gap-2.5">
            {directoryUsers.length > 0 && (
              <select
                aria-label="Project lead (optional)"
                value={leadUserId}
                onChange={(e) => setLeadUserId(e.target.value)}
                className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
              >
                <option value="">{t('projects.autoAssignLead')}</option>
                {interestedUsers.length > 0 && (
                  <optgroup label={t('projects.interestedStudentsOptgroup')}>
                    {interestedUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {t('projects.leadLabel')} {u.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherUsers.length > 0 && (
                  <optgroup label={interestedUsers.length > 0 ? t('settings.labMembers') : t('settings.labMembers')}>
                    {otherUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {t('projects.leadLabel')} {u.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={handlePromote}
              className="academic-blue px-4 py-2 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-60"
            >
              {t('projects.startActiveProject')}
            </button>
          </div>
        )}
      </section>

      {!isArchived && !isPromoted && (
        <div className="pt-1 flex justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={handleToggleArchive}
            className="text-xs text-[#8a96a8] hover:text-[#b42318] transition cursor-pointer"
          >
            {t('projects.moveToArchived')}
          </button>
        </div>
      )}
    </div>
  );
}

export default function ProjectsManager() {
  const { t } = useI18n();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const tabParam = searchParams.get('tab');
  const directionParam = searchParams.get('direction');
  const normalizedTabParam = normalizeTabParam(tabParam);

  const [projects, setProjects] = useState([]);
  const [directions, setDirections] = useState([]);
  const [directoryUsers, setDirectoryUsers] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [tab, setTab] = useState(() => normalizedTabParam || 'active');

  const [selectedProjectId, setSelectedProjectId] = useState(id || null);
  const selectedProjectIdRef = useRef(selectedProjectId);
  const notesReqSeqRef = useRef(0);
  selectedProjectIdRef.current = selectedProjectId;
  const [selectedProject, setSelectedProject] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [notesLimit, setNotesLimit] = useState(DEFAULT_NOTES_LIMIT);
  const [loadingMoreNotes, setLoadingMoreNotes] = useState(false);
  const [notesError, setNotesError] = useState('');

  const [selectedDirectionId, setSelectedDirectionId] = useState(() => directionParam || null);
  const [showNewDirectionForm, setShowNewDirectionForm] = useState(false);
  const [showArchivedDirections, setShowArchivedDirections] = useState(false);
  const [showArchivedProjects, setShowArchivedProjects] = useState(false);
  const sidebar = useSidebarState();
  const collapseBtnRef = useRef(null);
  const expandBtnRef = useRef(null);
  const sidebarShellRef = useRef(null);
  useSidebarFocusHandoff(sidebar.collapsed, collapseBtnRef, expandBtnRef);
  const [expandedSections, setExpandedSections] = useState(() => {
    const initialTab = normalizedTabParam || 'active';
    return {
      active: initialTab === 'active',
      directions: initialTab === 'directions',
      completed: initialTab === 'completed',
    };
  });

  useEffect(() => {
    setExpandedSections((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
  }, [tab]);

  const loadedListRef = useRef(false);
  const projectsRef = useRef(projects);
  projectsRef.current = projects;
  const lastRouteKeyRef = useRef(`${id || ''}|${tabParam || ''}|${directionParam || ''}`);
  const lastSelectedByTabRef = useRef({
    active: null,
    directions: directionParam || null,
    completed: null,
  });

  const [listRetryKey, setListRetryKey] = useState(0);
  const [detailRetryKey, setDetailRetryKey] = useState(0);

  const [newDirTitle, setNewDirTitle] = useState('');
  const [newDirMethods, setNewDirMethods] = useState('');
  const [newDirVisibility, setNewDirVisibility] = useState('ADMINS');
  const [newDirDesc, setNewDirDesc] = useState('');
  const [creatingDir, setCreatingDir] = useState(false);
  const [createDirError, setCreateDirError] = useState('');

  const [detailDirty, setDetailDirty] = useState(false);
  const [pendingSwitchAction, setPendingSwitchAction] = useState(null);

  const newDirDirty =
    showNewDirectionForm &&
    (newDirTitle.trim() !== '' || newDirMethods.trim() !== '' || newDirDesc.trim() !== '');
  const hasDirtyDraft = detailDirty || newDirDirty;

  useEffect(() => {
    if (!hasDirtyDraft) return undefined;
    function handleBeforeUnload(e) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasDirtyDraft]);

  useEffect(() => {
    if (loadedListRef.current) return undefined;
    let active = true;
    setLoadingList(true);
    setListError('');
    Promise.all([
      projectsApi.list({ scope: 'all' }),
      directionsApi.list(),
      authApi.listActiveUsers().catch(() => []),
    ])
      .then(([projList, dirList, usersList]) => {
        if (!active) return;
        loadedListRef.current = true;
        const pList = projList || [];
        const dList = dirList || [];
        setProjects(pList);
        setDirections(dList);
        setDirectoryUsers(usersList || []);

        const firstOpenDir = dList.find((d) => d.status === 'OPEN') || dList[0] || null;
        const requestedDir =
          directionParam && dList.find((d) => d.id === directionParam)
            ? directionParam
            : null;
        const chosenDirId = requestedDir || firstOpenDir?.id || null;
        setSelectedDirectionId(chosenDirId);
        lastSelectedByTabRef.current.directions = chosenDirId;
        if (requestedDir) {
          const foundDir = dList.find((d) => d.id === requestedDir);
          if (foundDir?.status === 'ARCHIVED') setShowArchivedDirections(true);
        }

        const firstActive = pList.find((p) => p.status === 'ACTIVE') || null;
        const firstDone =
          pList.find((p) => p.status === 'COMPLETED') ||
          pList.find((p) => p.status === 'ARCHIVED') ||
          null;
        lastSelectedByTabRef.current.active = firstActive?.id || null;
        lastSelectedByTabRef.current.completed = firstDone?.id || null;

        if (normalizedTabParam === 'directions') {
          setTab('directions');
        } else if (id) {
          const found = pList.find((p) => p.id === id);
          if (found) {
            setSelectedProjectId(found.id);
            const nextTab = found.status === 'ACTIVE' ? 'active' : 'completed';
            setTab(nextTab);
            lastSelectedByTabRef.current[nextTab] = found.id;
            if (found.status === 'ARCHIVED') setShowArchivedProjects(true);
          } else {
            setSelectedProjectId(id);
          }
        } else if (normalizedTabParam === 'completed') {
          setTab('completed');
          setSelectedProjectId(firstDone?.id || null);
          if (firstDone?.status === 'ARCHIVED') setShowArchivedProjects(true);
        } else {
          setTab('active');
          setSelectedProjectId(firstActive?.id || null);
        }
      })
      .catch((err) => {
        if (active) setListError(err?.message || 'Unable to load projects.');
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [listRetryKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const routeKey = `${id || ''}|${tabParam || ''}|${directionParam || ''}`;
    if (routeKey === lastRouteKeyRef.current) return;
    lastRouteKeyRef.current = routeKey;
    if (!loadedListRef.current) return;

    if (normalizedTabParam === 'directions') {
      setTab('directions');
      if (directionParam) {
        const foundDir = directions.find((d) => d.id === directionParam);
        setSelectedDirectionId(directionParam);
        lastSelectedByTabRef.current.directions = directionParam;
        if (foundDir?.status === 'ARCHIVED') setShowArchivedDirections(true);
      }
      return;
    }

    setShowNewDirectionForm(false);

    if (id) {
      const found = projects.find((p) => p.id === id);
      setSelectedProjectId(id);
      if (found) {
        const nextTab = found.status === 'ACTIVE' ? 'active' : 'completed';
        setTab(nextTab);
        lastSelectedByTabRef.current[nextTab] = found.id;
        if (found.status === 'ARCHIVED') setShowArchivedProjects(true);
      }
      return;
    }

    if (normalizedTabParam === 'completed') {
      setTab('completed');
      const fallback =
        projects.find((p) => p.status === 'COMPLETED') ||
        projects.find((p) => p.status === 'ARCHIVED') ||
        null;
      setSelectedProjectId(lastSelectedByTabRef.current.completed || fallback?.id || null);
    } else if (normalizedTabParam === 'active') {
      setTab('active');
      const fallback = projects.find((p) => p.status === 'ACTIVE') || null;
      setSelectedProjectId(lastSelectedByTabRef.current.active || fallback?.id || null);
    } else {
      setTab('active');
      const firstActive = projects.find((p) => p.status === 'ACTIVE') || null;
      setSelectedProjectId(lastSelectedByTabRef.current.active || firstActive?.id || null);
    }
  }, [id, tabParam, directionParam, normalizedTabParam, projects, directions]);

  const isDirectionsTab = tab === 'directions';

  useEffect(() => {
    if (isDirectionsTab || !selectedProjectId) return undefined;
    let active = true;
    setLoadingDetail(true);
    setDetailError('');
    notesReqSeqRef.current += 1;
    setNotesLimit(DEFAULT_NOTES_LIMIT);
    setLoadingMoreNotes(false);
    setNotesError('');
    projectsApi
      .get(selectedProjectId)
      .then((detail) => {
        if (active) setSelectedProject(detail);
      })
      .catch((err) => {
        if (active) {
          setSelectedProject(null);
          setDetailError(err?.message || 'Unable to load project details.');
        }
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [isDirectionsTab, selectedProjectId, detailRetryKey]);

  useEventStream(
    ['project.updated'],
    (payload) => {
      const targetId = payload?.project_id;
      if (!targetId) return;
      projectsApi
        .list({ scope: 'all' })
        .then((projList) => {
          if (Array.isArray(projList)) setProjects(projList);
        })
        .catch(() => {});
      if (!isDirectionsTab && selectedProjectIdRef.current === targetId && !detailDirty) {
        projectsApi
          .get(targetId, { notes_limit: notesLimit })
          .then((detail) => {
            if (selectedProjectIdRef.current === targetId && detail?.id === targetId) {
              setSelectedProject(detail);
            }
          })
          .catch(() => {});
      }
    },
    { enabled: true },
  );

  const activeProjects = useMemo(
    () => projects.filter((p) => p.status === 'ACTIVE'),
    [projects],
  );
  const completedProjects = useMemo(
    () => projects.filter((p) => p.status === 'COMPLETED'),
    [projects],
  );
  const archivedProjects = useMemo(
    () => projects.filter((p) => p.status === 'ARCHIVED'),
    [projects],
  );
  const openDirections = useMemo(
    () => directions.filter((d) => d.status === 'OPEN'),
    [directions],
  );
  const archivedDirections = useMemo(
    () => directions.filter((d) => d.status === 'ARCHIVED'),
    [directions],
  );

  const selectedDirection =
    directions.find((d) => d.id === selectedDirectionId) ||
    openDirections[0] ||
    archivedDirections[0] ||
    null;

  const handleLoadMoreNotes = useCallback(async () => {
    if (notesLimit >= MAX_PROJECT_NOTES_LIMIT) return;
    const requestedProjectId = selectedProjectIdRef.current;
    if (!requestedProjectId) return;
    const reqSeq = ++notesReqSeqRef.current;
    const nextLimit = Math.min(notesLimit + 20, MAX_PROJECT_NOTES_LIMIT);
    setLoadingMoreNotes(true);
    setNotesError('');
    try {
      const detail = await projectsApi.get(requestedProjectId, { notes_limit: nextLimit });
      if (
        reqSeq !== notesReqSeqRef.current ||
        selectedProjectIdRef.current !== requestedProjectId ||
        detail.id !== requestedProjectId
      ) {
        return;
      }
      setNotesLimit(nextLimit);
      setSelectedProject((prev) =>
        prev && prev.id === requestedProjectId && prev.id === detail.id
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
        selectedProjectIdRef.current !== requestedProjectId
      ) {
        return;
      }
      setNotesError(err?.message || 'Unable to load older notes.');
    } finally {
      if (
        reqSeq === notesReqSeqRef.current &&
        selectedProjectIdRef.current === requestedProjectId
      ) {
        setLoadingMoreNotes(false);
      }
    }
  }, [notesLimit]);

  const handleReplaceProject = useCallback((updated) => {
    setSelectedProject(updated);
    setProjects((prev) =>
      prev.some((p) => p.id === updated.id)
        ? prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p))
        : [updated, ...prev],
    );
    if (updated.status === 'ACTIVE') {
      setTab('active');
      lastSelectedByTabRef.current.active = updated.id;
    } else if (updated.status === 'COMPLETED' || updated.status === 'ARCHIVED') {
      setTab('completed');
      lastSelectedByTabRef.current.completed = updated.id;
      if (updated.status === 'ARCHIVED') setShowArchivedProjects(true);
    }
  }, []);

  const handleDemoted = useCallback(
    (res) => {
      setDetailDirty(false);
      setProjects((prev) =>
        prev.map((p) => (p.id === res.project.id ? res.project : p)),
      );
      if (lastSelectedByTabRef.current.active === res.project.id) {
        lastSelectedByTabRef.current.active = null;
      }
      setDirections((prev) => [
        res.direction,
        ...prev.filter((d) => d.id !== res.direction.id),
      ]);
      setSelectedDirectionId(res.direction.id);
      lastSelectedByTabRef.current.directions = res.direction.id;
      setShowNewDirectionForm(false);
      setTab('directions');
      navigate(`/admin/projects?tab=directions&direction=${encodeURIComponent(res.direction.id)}`, {
        replace: true,
      });
    },
    [navigate],
  );

  const handleDeleted = useCallback(
    (deletedId) => {
      setDetailDirty(false);
      const next = projectsRef.current.filter((p) => p.id !== deletedId);
      const fallback = next.find((p) => p.status === 'ACTIVE') || next[0] || null;
      projectsRef.current = next;
      setProjects(next);
      if (lastSelectedByTabRef.current.active === deletedId) {
        lastSelectedByTabRef.current.active = fallback?.status === 'ACTIVE' ? fallback.id : null;
      }
      if (lastSelectedByTabRef.current.completed === deletedId) {
        lastSelectedByTabRef.current.completed =
          fallback && fallback.status !== 'ACTIVE' ? fallback.id : null;
      }
      setSelectedProjectId(fallback?.id || null);
      if (!fallback) setSelectedProject(null);
      if (fallback) {
        const nextTab = fallback.status === 'ACTIVE' ? 'active' : 'completed';
        setTab(nextTab);
        lastSelectedByTabRef.current[nextTab] = fallback.id;
        lastRouteKeyRef.current = `${fallback.id}||`;
        navigate(`/admin/projects/${fallback.id}`, { replace: true });
      } else {
        lastRouteKeyRef.current = '||';
        navigate('/admin/projects', { replace: true });
      }
    },
    [navigate],
  );

  const handleReplaceDirection = useCallback((updated) => {
    setDirections((prev) =>
      prev.map((d) => (d.id === updated.id ? updated : d)),
    );
    if (updated.status === 'ARCHIVED') {
      setShowArchivedDirections(true);
    }
  }, []);

  const handlePromoted = useCallback(
    (res) => {
      setDetailDirty(false);
      setDirections((prev) =>
        prev.map((d) => (d.id === res.direction.id ? res.direction : d)),
      );
      setProjects((prev) => [
        res.project,
        ...prev.filter((p) => p.id !== res.project.id),
      ]);
      setSelectedProjectId(res.project.id);
      lastSelectedByTabRef.current.active = res.project.id;
      setTab('active');
      lastRouteKeyRef.current = `${res.project.id}||`;
      navigate(`/admin/projects/${res.project.id}`, { replace: true });
    },
    [navigate],
  );

  async function handleCreateDirection(e) {
    e.preventDefault();
    const cleaned = newDirTitle.trim();
    if (!cleaned) {
      setCreateDirError('Title is required.');
      return;
    }
    setCreatingDir(true);
    setCreateDirError('');
    try {
      const created = await directionsApi.create({
        title: cleaned,
        methods: newDirMethods.trim(),
        description: newDirDesc.trim(),
        visibility: newDirVisibility,
      });
      setDirections((prev) => [created, ...prev]);
      setSelectedDirectionId(created.id);
      lastSelectedByTabRef.current.directions = created.id;
      setNewDirTitle('');
      setNewDirMethods('');
      setNewDirVisibility('ADMINS');
      setNewDirDesc('');
      setShowNewDirectionForm(false);
      navigate(`/admin/projects?tab=directions&direction=${encodeURIComponent(created.id)}`, {
        replace: true,
      });
    } catch (err) {
      setCreateDirError(err?.message || 'Unable to create direction.');
    } finally {
      setCreatingDir(false);
    }
  }

  function runWithDirtyGuard(action) {
    if (hasDirtyDraft) {
      setPendingSwitchAction(() => action);
      return;
    }
    action();
  }

  function handleSelectProject(projectId) {
    if (projectId === selectedProjectId && tab !== 'directions') return;
    runWithDirtyGuard(() => {
      setDetailDirty(false);
      setShowNewDirectionForm(false);
      setSelectedProjectId(projectId);
      const found = projects.find((p) => p.id === projectId);
      if (found) {
        const nextTab = found.status === 'ACTIVE' ? 'active' : 'completed';
        setTab(nextTab);
        lastSelectedByTabRef.current[nextTab] = projectId;
      }
      navigate(`/admin/projects/${projectId}`);
    });
  }

  function handleSelectDirection(dirId) {
    if (!showNewDirectionForm && dirId === selectedDirection?.id && tab === 'directions') return;
    runWithDirtyGuard(() => {
      setDetailDirty(false);
      setShowNewDirectionForm(false);
      setTab('directions');
      setSelectedDirectionId(dirId);
      lastSelectedByTabRef.current.directions = dirId;
      navigate(`/admin/projects?tab=directions&direction=${encodeURIComponent(dirId)}`);
    });
  }

  function toggleSection(sectionKey) {
    if (expandedSections[sectionKey]) {
      setExpandedSections((prev) => ({ ...prev, [sectionKey]: false }));
      return;
    }
    if (sectionKey === tab) {
      setExpandedSections((prev) => ({ ...prev, [sectionKey]: true }));
      return;
    }
    handleTabSwitch(sectionKey);
  }

  function handleTabSwitch(nextTab) {
    if (nextTab === tab && !showNewDirectionForm) return;
    runWithDirtyGuard(() => {
      setDetailDirty(false);
      setTab(nextTab);
      setShowNewDirectionForm(false);
      if (nextTab === 'active') {
        const remembered = activeProjects.find((p) => p.id === lastSelectedByTabRef.current.active);
        const nextProj = remembered || activeProjects[0] || null;
        setSelectedProjectId(nextProj?.id || null);
        if (nextProj) lastSelectedByTabRef.current.active = nextProj.id;
        navigate(nextProj ? `/admin/projects/${nextProj.id}` : '/admin/projects', {
          replace: !nextProj,
        });
      } else if (nextTab === 'completed') {
        const allDone = [...completedProjects, ...archivedProjects];
        const remembered = allDone.find((p) => p.id === lastSelectedByTabRef.current.completed);
        const nextProj = remembered || completedProjects[0] || archivedProjects[0] || null;
        setSelectedProjectId(nextProj?.id || null);
        if (nextProj) lastSelectedByTabRef.current.completed = nextProj.id;
        navigate(
          nextProj ? `/admin/projects/${nextProj.id}` : '/admin/projects?tab=completed',
          { replace: !nextProj },
        );
      } else if (nextTab === 'directions') {
        const remembered = directions.find((d) => d.id === lastSelectedByTabRef.current.directions);
        const nextDir = remembered || openDirections[0] || archivedDirections[0] || null;
        const dirId = nextDir?.id || null;
        setSelectedDirectionId(dirId);
        if (dirId) lastSelectedByTabRef.current.directions = dirId;
        navigate(
          dirId
            ? `/admin/projects?tab=directions&direction=${encodeURIComponent(dirId)}`
            : '/admin/projects?tab=directions',
          { replace: true },
        );
      }
    });
  }

  return (
    <div
      ref={sidebarShellRef}
      data-sidebar-shell=""
      style={{
        '--sidebar-w': `${sidebar.effectiveWidth}px`,
        '--sidebar-panel-w': `${sidebar.width}px`,
      }}
      className="relative flex flex-col lg:flex-row min-h-[calc(100vh-4rem)]"
    >
      {sidebar.collapsed && (
        <SidebarToggleButton
          ref={expandBtnRef}
          collapsed
          onClick={sidebar.toggleCollapsed}
          className="hidden lg:inline-flex lg:fixed lg:top-20 lg:left-4 lg:z-20 bg-white border border-[#e2e6ee] shadow-xs"
        />
      )}

      {/* Left column: foldable sections matching Reports Timeline */}
      <aside
        aria-label={t('student.projectsAndDirections')}
        className={`bg-white border-b lg:border-b-0 border-[#e2e6ee] min-w-0 lg:overflow-hidden transition-[width,opacity,visibility] duration-200 ease-out lg:shrink-0 ${
          sidebar.collapsed
            ? 'lg:w-0 lg:opacity-0 lg:invisible'
            : 'lg:w-[var(--sidebar-w)] lg:opacity-100'
        }`}
      >
        <div className="p-3 space-y-1.5 lg:border-r border-[#e2e6ee] h-full lg:w-[var(--sidebar-panel-w)]">
        <div className="flex items-center justify-between gap-2 px-1.5 pb-2 border-b border-[#eef0f5] min-h-[2rem]">
          <span className="text-xs uppercase tracking-wider font-semibold text-[#515f74]">
            {t('projects.title')}
          </span>
          {!sidebar.collapsed && (
            <SidebarToggleButton
              ref={collapseBtnRef}
              collapsed={false}
              onClick={sidebar.toggleCollapsed}
              className="hidden lg:inline-flex"
            />
          )}
        </div>

        {loadingList ? (
          <p className="text-xs text-[#515f74] py-2 px-1">{t('common.loading')}</p>
        ) : listError ? (
          <div role="alert" className="py-2 px-1 space-y-2 text-xs text-[#b42318]">
            <p>{listError}</p>
            <button
              type="button"
              onClick={() => {
                loadedListRef.current = false;
                setListRetryKey((n) => n + 1);
              }}
              className="px-2.5 py-1 rounded-md border border-[#d6dce6] bg-white text-[#194d79] font-medium hover:border-[#194d79] cursor-pointer"
            >
              {t('common.retry')}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#eef0f5] space-y-1">
            {/* Active Projects */}
            <div className="pb-3 space-y-2">
              <button
                type="button"
                aria-expanded={expandedSections.active}
                onClick={() => toggleSection('active')}
                className="w-full flex items-center justify-between px-1 py-1 text-[14px] font-semibold text-[#1c2430] hover:text-[#194d79] transition-colors cursor-pointer"
              >
                <span>{t('projects.activeTab')} ({activeProjects.length})</span>
                <ChevronIcon
                  open={expandedSections.active}
                  className="w-4 h-4 text-[#515f74] shrink-0"
                />
              </button>
              {expandedSections.active && (
                <div className="space-y-2">
                  {activeProjects.map((p) => (
                    <ProjectCard
                      key={p.id}
                      project={p}
                      selected={tab === 'active' && selectedProjectId === p.id}
                      onClick={() => handleSelectProject(p.id)}
                      meta={p.active_stage_label || t('student.inProgress')}
                    />
                  ))}
                  {activeProjects.length === 0 && (
                    <p className="text-xs text-[#8a96a8] px-1 py-1">{t('projects.noActiveProjectsYet')}</p>
                  )}
                </div>
              )}
            </div>

            {/* Directions */}
            <div className="py-3 space-y-2">
              <button
                type="button"
                aria-expanded={expandedSections.directions}
                onClick={() => toggleSection('directions')}
                className="w-full flex items-center justify-between px-1 py-1 text-[14px] font-semibold text-[#1c2430] hover:text-[#194d79] transition-colors cursor-pointer"
              >
                <span>{t('projects.directionsTab')} ({openDirections.length})</span>
                <ChevronIcon
                  open={expandedSections.directions}
                  className="w-4 h-4 text-[#515f74] shrink-0"
                />
              </button>
              {expandedSections.directions && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs text-[#515f74]">{t('projects.proposedDirections')}</span>
                    <button
                      type="button"
                      onClick={() =>
                        runWithDirtyGuard(() => {
                          setDetailDirty(false);
                          setTab('directions');
                          setShowNewDirectionForm(true);
                          setCreateDirError('');
                        })
                      }
                      className="text-xs font-medium text-[#194d79] hover:underline cursor-pointer"
                    >
                      {t('projects.newDirection')}
                    </button>
                  </div>

                  {openDirections.length === 0 ? (
                    <p className="text-xs text-[#8a96a8] px-1 py-1">{t('projects.noActiveDirections')}</p>
                  ) : (
                    <div className="space-y-2">
                      {openDirections.map((d) => {
                        const isSel =
                          tab === 'directions' &&
                          !showNewDirectionForm &&
                          selectedDirection?.id === d.id;
                        const vis = visibilityMeta(d.visibility);
                        const visLabel =
                          d.visibility === 'PRIVATE'
                            ? t('projects.visibilityOnlyMe')
                            : d.visibility === 'ADMINS'
                              ? t('projects.visibilityAdmins')
                              : t('projects.visibilityEveryone');
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => handleSelectDirection(d.id)}
                            className={`w-full text-left rounded-xl border p-3.5 space-y-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79] ${
                              isSel
                                ? 'border-[#194d79] bg-[#eef4f9]/40'
                                : 'border-[#e2e6ee] bg-white hover:border-[#b5c2d4]'
                            }`}
                          >
                            <div className="text-xs font-semibold text-[#194d79]">{d.title}</div>
                            <div className="text-xs text-[#515f74]">{d.methods || t('projects.tbd')}</div>
                            <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                              <span
                                className={`px-2 py-0.5 rounded-full font-medium ${vis.badgeClass}`}
                              >
                                {visLabel}
                              </span>
                              <span className="text-[#515f74]">
                                {t('projects.interestedCount', { count: d.interest_count ?? 0 })}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {archivedDirections.length > 0 && (
                    <div className="pt-2 space-y-2">
                      <button
                        type="button"
                        onClick={() => setShowArchivedDirections((prev) => !prev)}
                        className="w-full flex items-center justify-between px-1 py-1 text-xs font-medium text-[#515f74] hover:text-[#194d79] cursor-pointer"
                      >
                        <span>{t('projects.archivedPrefix')} ({archivedDirections.length})</span>
                        <ChevronIcon
                          open={showArchivedDirections}
                          className="w-3.5 h-3.5 text-[#515f74] shrink-0"
                        />
                      </button>
                      {showArchivedDirections && (
                        <div className="space-y-2">
                          {archivedDirections.map((d) => {
                            const isSel =
                              tab === 'directions' &&
                              !showNewDirectionForm &&
                              selectedDirection?.id === d.id;
                            return (
                              <button
                                key={d.id}
                                type="button"
                                onClick={() => handleSelectDirection(d.id)}
                                className={`w-full text-left rounded-xl border p-3 space-y-1 transition-colors cursor-pointer ${
                                  isSel
                                    ? 'border-[#194d79] bg-[#eef4f9]/40'
                                    : 'border-[#e2e6ee] bg-[#fcfcfd] hover:border-[#b5c2d4]'
                                }`}
                              >
                                <div className="text-xs font-medium text-[#515f74]">{d.title}</div>
                                <div className="text-xs text-[#8a96a8]">
                                  {t('projects.archivedPrefix')} · {d.methods || t('projects.tbd')}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Done / Completed Projects */}
            <div className="pt-3 space-y-2">
              <button
                type="button"
                aria-expanded={expandedSections.completed}
                onClick={() => toggleSection('completed')}
                className="w-full flex items-center justify-between px-1 py-1 text-[14px] font-semibold text-[#1c2430] hover:text-[#194d79] transition-colors cursor-pointer"
              >
                <span>{t('projects.doneTab')} ({completedProjects.length})</span>
                <ChevronIcon
                  open={expandedSections.completed}
                  className="w-4 h-4 text-[#515f74] shrink-0"
                />
              </button>
              {expandedSections.completed && (
                <div className="space-y-2">
                  {completedProjects.map((p) => (
                    <ProjectCard
                      key={p.id}
                      project={p}
                      selected={tab === 'completed' && selectedProjectId === p.id}
                      onClick={() => handleSelectProject(p.id)}
                      meta={p.completed_at ? `${t('projects.completedPrefix')} ${p.completed_at}` : t('status.COMPLETED')}
                    />
                  ))}
                  {completedProjects.length === 0 && (
                    <p className="text-xs text-[#8a96a8] px-1 py-1">{t('projects.noCompletedProjectsYet')}</p>
                  )}

                  {archivedProjects.length > 0 && (
                    <div className="pt-2 space-y-2">
                      <button
                        type="button"
                        onClick={() => setShowArchivedProjects((prev) => !prev)}
                        className="w-full flex items-center justify-between px-1 py-1 text-xs font-medium text-[#515f74] hover:text-[#194d79] cursor-pointer"
                      >
                        <span>{t('projects.archivedPrefix')} ({archivedProjects.length})</span>
                        <ChevronIcon
                          open={showArchivedProjects}
                          className="w-3.5 h-3.5 text-[#515f74] shrink-0"
                        />
                      </button>
                      {showArchivedProjects && (
                        <div className="space-y-2">
                          {archivedProjects.map((p) => (
                            <ProjectCard
                              key={p.id}
                              project={p}
                              selected={tab === 'completed' && selectedProjectId === p.id}
                              onClick={() => handleSelectProject(p.id)}
                              meta={t('projects.archivedPrefix')}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
        </div>
      </aside>

      {!sidebar.collapsed && (
        <SidebarResizeHandle
          width={sidebar.width}
          onResizeEnd={sidebar.setWidth}
          onReset={sidebar.resetWidth}
          containerRef={sidebarShellRef}
        />
      )}

      {/* Main detail pane */}
      <main className="flex-1 min-w-0 bg-[#f9f9fd] p-6 sm:p-8 lg:pl-[max(3.5rem,calc(50vw-32rem-var(--sidebar-w)))] lg:pr-8 transition-[padding] duration-200 ease-out">
        {tab === 'directions' ? (
          showNewDirectionForm ? (
            <div className="max-w-5xl w-full space-y-6">
              <button
                type="button"
                onClick={() =>
                  runWithDirtyGuard(() => {
                    setNewDirTitle('');
                    setNewDirMethods('');
                    setNewDirDesc('');
                    setShowNewDirectionForm(false);
                  })
                }
                className="text-xs font-medium text-[#376593] hover:text-[#194d79] cursor-pointer"
              >
                ← {t('common.cancel')}
              </button>
              <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
                {t('projects.newResearchDirection')}
              </h2>
              <form
                onSubmit={handleCreateDirection}
                className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-4 text-xs"
              >
                {createDirError && (
                  <p role="alert" className="text-[#b42318]">
                    {createDirError}
                  </p>
                )}
                <div className="space-y-1.5">
                  <label htmlFor="new-dir-title" className="block font-medium text-[#1c2430]">
                    {t('reflections.fieldTitle')}
                  </label>
                  <input
                    id="new-dir-title"
                    type="text"
                    value={newDirTitle}
                    onChange={(e) => setNewDirTitle(e.target.value)}
                    placeholder={t('projects.dirTitlePlaceholder')}
                    className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm text-[#1c2430] focus:outline-none focus:border-[#194d79]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="new-dir-methods" className="block font-medium text-[#1c2430]">
                      {t('projects.methodsTags')}
                    </label>
                    <input
                      id="new-dir-methods"
                      type="text"
                      value={newDirMethods}
                      onChange={(e) => setNewDirMethods(e.target.value)}
                      placeholder={t('projects.dirMethodsPlaceholder')}
                      className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="new-dir-vis" className="block font-medium text-[#1c2430]">
                      {t('projects.visibilityLabel')}
                    </label>
                    <select
                      id="new-dir-vis"
                      value={newDirVisibility}
                      onChange={(e) => setNewDirVisibility(e.target.value)}
                      className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
                    >
                      <option value="PRIVATE">{t('projects.visibilityOnlyMe')}</option>
                      <option value="ADMINS">{t('projects.visibilityAdmins')}</option>
                      <option value="LAB">{t('projects.visibilityEveryone')}</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="new-dir-desc" className="block font-medium text-[#1c2430]">
                    {t('projects.descriptionLabel')}
                  </label>
                  <textarea
                    id="new-dir-desc"
                    rows={4}
                    value={newDirDesc}
                    onChange={(e) => setNewDirDesc(e.target.value)}
                    placeholder={t('projects.dirDescPlaceholder')}
                    className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm leading-relaxed text-[#1c2430] focus:outline-none focus:border-[#194d79] resize-none"
                  />
                </div>
                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      runWithDirtyGuard(() => {
                        setNewDirTitle('');
                        setNewDirMethods('');
                        setNewDirDesc('');
                        setShowNewDirectionForm(false);
                      })
                    }
                    className="px-3.5 py-2 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] font-medium cursor-pointer"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={creatingDir}
                    className="academic-blue px-4 py-2 rounded-lg font-medium cursor-pointer disabled:opacity-60"
                  >
                    {creatingDir ? t('projects.creating') : t('projects.createDirection')}
                  </button>
                </div>
              </form>
            </div>
          ) : selectedDirection ? (
            <DirectionDetailPane
              key={selectedDirection.id}
              direction={selectedDirection}
              directoryUsers={directoryUsers}
              onReplaceDirection={handleReplaceDirection}
              onPromoted={handlePromoted}
              onDirtyChange={setDetailDirty}
            />
          ) : (
            <section className="max-w-5xl w-full bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
              {t('projects.selectOrCreateDirection')}
            </section>
          )
        ) : loadingDetail ? (
          <div className="max-w-5xl w-full py-12 text-sm text-[#515f74]">{t('projects.loadingProject')}</div>
        ) : detailError ? (
          <section
            role="alert"
            className="max-w-5xl w-full bg-white rounded-xl border border-[#e7a9a2] p-6 text-sm text-[#b42318] flex flex-wrap items-center justify-between gap-3"
          >
            <span>{detailError}</span>
            <button
              type="button"
              onClick={() => setDetailRetryKey((n) => n + 1)}
              className="px-3.5 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-xs font-medium text-[#194d79] hover:border-[#194d79] cursor-pointer"
            >
              {t('common.retry')}
            </button>
          </section>
        ) : selectedProject ? (
          <ProjectDetailPane
            key={selectedProject.id}
            project={selectedProject}
            directoryUsers={directoryUsers}
            atNotesLimit={notesLimit >= MAX_PROJECT_NOTES_LIMIT}
            loadingMoreNotes={loadingMoreNotes}
            notesError={notesError}
            onLoadMoreNotes={handleLoadMoreNotes}
            onReplaceProject={handleReplaceProject}
            onDemoted={handleDemoted}
            onDeleted={handleDeleted}
            onDirtyChange={setDetailDirty}
          />
        ) : (
          <section className="max-w-5xl w-full bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
            {t('projects.noProjectSelected')}
          </section>
        )}
      </main>

      <ConfirmDialog
        open={Boolean(pendingSwitchAction)}
        title={t('projects.discardTitle')}
        description={t('projects.discardDesc')}
        confirmLabel={t('projects.discardConfirm')}
        confirmVariant="danger"
        onCancel={() => setPendingSwitchAction(null)}
        onConfirm={() => {
          const action = pendingSwitchAction;
          setPendingSwitchAction(null);
          setDetailDirty(false);
          setNewDirTitle('');
          setNewDirMethods('');
          setNewDirDesc('');
          action?.();
        }}
      />
    </div>
  );
}
