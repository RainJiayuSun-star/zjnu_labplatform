import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { authApi } from '../../api/auth.js';
import { directionsApi } from '../../api/directions.js';
import { projectsApi } from '../../api/projects.js';
import ProjectCard from '../../components/ProjectCard.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { ChevronIcon } from '../../components/Timeline.jsx';
import {
  ProjectCollaborationSection,
  ProjectReferencesSection,
  ProjectStagesSection,
  getProgressStageLabel,
} from '../student/ProjectBlueprint.jsx';
import { weekShortLabel } from '../student/StudentLayout.jsx';

const VISIBILITY_OPTIONS = [
  {
    value: 'PRIVATE',
    label: 'Only me',
    badgeText: 'Private',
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

function buildRecentSummaryText(project) {
  const rs = project?.recent_summary;
  if (!rs) return 'No recent activity data available.';
  if (rs.direct_update_count_4w > 0) {
    const noun = rs.direct_update_count_4w === 1 ? 'update' : 'updates';
    const parts = [`${rs.direct_update_count_4w} direct project ${noun} in the last 4 weeks`];
    if (rs.latest_contributor) {
      const week = rs.latest_week_key ? ` (${weekShortLabel(rs.latest_week_key)})` : '';
      parts.push(`latest by ${rs.latest_contributor}${week}`);
    }
    if (rs.active_stage_label) {
      parts.push(`active stage: ${rs.active_stage_label}`);
    }
    return `${parts.join('; ')}.`;
  }
  const hasOverall = (project.team_notes || []).some((n) => n.kind === 'overall_progress');
  return hasOverall
    ? 'No direct project updates logged in the last 4 weeks. Collaborator overall updates appear below.'
    : 'No direct project updates logged in the last 4 weeks.';
}

function ProjectDetailPane({
  project,
  directoryUsers,
  onReplaceProject,
  onDemoted,
  onDeleted,
}) {
  const [progressDraft, setProgressDraft] = useState(project.progress_value ?? 0);
  const [savingProgress, setSavingProgress] = useState(false);

  useEffect(() => {
    setProgressDraft(project.progress_value ?? 0);
  }, [project.id, project.progress_value]);

  const [editingMeta, setEditingMeta] = useState(false);
  const [titleDraft, setTitleDraft] = useState(project.title || '');
  const [thesisDraft, setThesisDraft] = useState(project.thesis || '');
  const [proposalDraft, setProposalDraft] = useState(project.proposal_note || '');
  const [savingMeta, setSavingMeta] = useState(false);

  const [savingStages, setSavingStages] = useState(false);
  const [savingRefs, setSavingRefs] = useState(false);

  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [showDemoteForm, setShowDemoteForm] = useState(false);
  const [demoteVisibility, setDemoteVisibility] = useState('ADMINS');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState('');

  const progressDirty = progressDraft !== (project.progress_value ?? 0);
  const hasDirectUpdates = (project.team_notes || []).some((n) => n.kind === 'project_update');
  const rs = project.recent_summary;
  const freshness =
    project.status === 'COMPLETED'
      ? { label: project.completed_at ? `Completed ${project.completed_at}` : 'Completed', warn: false }
      : project.status === 'ARCHIVED'
        ? { label: 'Archived', warn: false }
        : rs?.direct_update_count_4w > 0
          ? {
              label: rs.latest_week_key ? `Updated ${weekShortLabel(rs.latest_week_key)}` : 'Updated recently',
              warn: false,
            }
          : { label: 'No direct log (4w)', warn: true };

  async function handleSaveProgress() {
    setSavingProgress(true);
    setError('');
    try {
      const updated = await projectsApi.update(project.id, {
        progress_value: Number(progressDraft),
      });
      onReplaceProject(updated);
    } catch (err) {
      setError(err?.message || 'Unable to update progress.');
    } finally {
      setSavingProgress(false);
    }
  }

  async function handleSaveMeta(e) {
    e.preventDefault();
    const cleaned = titleDraft.trim();
    if (!cleaned) {
      setError('Project title is required.');
      return;
    }
    setSavingMeta(true);
    setError('');
    try {
      const updated = await projectsApi.update(project.id, {
        title: cleaned,
        thesis: thesisDraft.trim(),
        proposal_note: proposalDraft.trim(),
      });
      onReplaceProject(updated);
      setEditingMeta(false);
    } catch (err) {
      setError(err?.message || 'Unable to save project details.');
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleStatusChange(nextStatus) {
    setLifecycleBusy(true);
    setError('');
    try {
      const updated = await projectsApi.update(project.id, { status: nextStatus });
      setProgressDraft(updated.progress_value ?? 0);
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
      setShowDemoteForm(false);
      onDemoted(res);
    } catch (err) {
      setError(err?.message || 'Unable to move project back to Open Directions.');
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
      setConfirmingDelete(false);
    } finally {
      setLifecycleBusy(false);
    }
  }

  async function handleSaveStages(nextStages) {
    setSavingStages(true);
    try {
      const savedStages = await projectsApi.replaceStages(project.id, nextStages);
      onReplaceProject({ ...project, stages: savedStages });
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
    onReplaceProject({ ...project, member_count: members.length, members });
  }

  async function handleRemoveMember(userId) {
    await projectsApi.removeMember(project.id, userId);
    const members = (project.members || []).filter((m) => m.user_id !== userId);
    onReplaceProject({ ...project, member_count: members.length, members });
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
            {project.title}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#515f74]">
            <StatusPill status={project.status} variant="badge" />
            {project.active_stage_label && <span>{project.active_stage_label}</span>}
            {project.lead_names && <span>· Lead: {project.lead_names}</span>}
          </div>
        </div>
        <span
          className={`px-2.5 py-1 rounded-full text-xs font-medium shrink-0 ${
            freshness.warn
              ? 'bg-[#fef6e7] text-[#9a5b08]'
              : 'bg-[#eef4f9] text-[#376593]'
          }`}
        >
          {freshness.label}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-4 py-2.5 text-xs text-[#b42318]"
        >
          {error}
        </div>
      )}

      {/* Manual progress slider (zero % text) */}
      <section className="bg-white rounded-xl border border-[#e2e6ee] p-5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[#1c2430]">Overall Stage Progress</span>
          <span className="text-[#515f74]">{getProgressStageLabel(progressDraft)}</span>
        </div>
        <div
          className="w-full h-2 rounded-full bg-[#e8ecf2] overflow-hidden"
          role="progressbar"
          aria-valuenow={progressDraft}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${project.title} progress`}
        >
          <div
            className={`h-full rounded-full transition-all duration-200 ${
              project.status === 'COMPLETED' ? 'bg-[#1f6b3b]' : 'bg-[#376593]'
            }`}
            style={{ width: `${Math.max(0, Math.min(100, Number(progressDraft) || 0))}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={progressDraft}
            aria-label="Project progress"
            aria-valuetext={getProgressStageLabel(progressDraft)}
            onChange={(e) => setProgressDraft(Number(e.target.value))}
            className="flex-1 min-w-[160px] accent-[#194d79] cursor-pointer"
          />
          {progressDirty && (
            <button
              type="button"
              disabled={savingProgress}
              onClick={handleSaveProgress}
              className="academic-blue px-3 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
            >
              {savingProgress ? 'Saving...' : 'Save Progress'}
            </button>
          )}
        </div>
      </section>

      {/* Fixed-format Recent Summary */}
      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-2">
        <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
          Recent Summary
        </h3>
        <p className="text-sm text-[#1c2430] leading-relaxed">
          {buildRecentSummaryText(project)}
        </p>
      </section>

      {/* Research Question & Proposal Notes */}
      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3 text-xs">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
            Research Question
          </h3>
          {!editingMeta && (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(project.title || '');
                setThesisDraft(project.thesis || '');
                setProposalDraft(project.proposal_note || '');
                setEditingMeta(true);
              }}
              className="text-[#194d79] font-medium hover:underline cursor-pointer"
            >
              Edit
            </button>
          )}
        </div>

        {editingMeta ? (
          <form onSubmit={handleSaveMeta} className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="adm-proj-title" className="block font-medium text-[#515f74]">
                Project Title
              </label>
              <input
                id="adm-proj-title"
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm text-[#1c2430] focus:outline-none focus:border-[#194d79]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="adm-proj-thesis" className="block font-medium text-[#515f74]">
                Research Question
              </label>
              <textarea
                id="adm-proj-thesis"
                rows={3}
                value={thesisDraft}
                onChange={(e) => setThesisDraft(e.target.value)}
                className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm text-[#1c2430] leading-relaxed focus:outline-none focus:border-[#194d79] resize-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="adm-proj-proposal" className="block font-medium text-[#515f74]">
                Proposal &amp; Notes
              </label>
              <textarea
                id="adm-proj-proposal"
                rows={2}
                value={proposalDraft}
                onChange={(e) => setProposalDraft(e.target.value)}
                className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] leading-relaxed focus:outline-none focus:border-[#194d79] resize-none"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingMeta(false)}
                className="px-3 py-1.5 rounded-lg border border-[#d6dce6] text-[#515f74] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMeta}
                className="academic-blue px-3.5 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
              >
                {savingMeta ? 'Saving...' : 'Save Details'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <p className="text-sm text-[#1c2430] leading-relaxed">
              {project.thesis || 'No research question added yet.'}
            </p>
            <div className="pt-2 border-t border-[#eef0f5] text-[#515f74] leading-relaxed">
              <span className="font-semibold text-[#1c2430]">Proposal &amp; Notes:</span>{' '}
              {project.proposal_note || 'No proposal notes yet.'}
            </div>
          </>
        )}
      </section>

      <ProjectStagesSection
        key={`stages-${project.id}`}
        stages={project.stages || []}
        canEdit
        saving={savingStages}
        onSaveStages={handleSaveStages}
      />

      <ProjectReferencesSection
        key={`refs-${project.id}`}
        references={project.references || []}
        canEdit
        saving={savingRefs}
        onAddReference={handleAddReference}
        onDeleteReference={handleDeleteReference}
      />

      <ProjectCollaborationSection
        key={`collab-${project.id}`}
        title="Team & Recent Notes"
        overallLabel="Overall Progress"
        members={project.members || []}
        teamNotes={project.team_notes || []}
        canEdit
        canManageMembers
        isAdmin
        directoryUsers={directoryUsers}
        onInviteMember={handleInviteMember}
        onRemoveMember={handleRemoveMember}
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
                  onClick={() => handleStatusChange('COMPLETED')}
                  className="px-3 py-1.5 rounded-lg border border-[#cfe3d5] bg-[#eaf6ee] text-[#1f6b3b] hover:bg-[#dcefe2] font-medium cursor-pointer disabled:opacity-60"
                >
                  Mark Completed
                </button>
                <button
                  type="button"
                  disabled={lifecycleBusy}
                  onClick={() => handleStatusChange('ARCHIVED')}
                  className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] hover:border-[#194d79] hover:text-[#194d79] font-medium cursor-pointer disabled:opacity-60"
                >
                  Archive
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
                Reopen
              </button>
            )}
            {project.status === 'COMPLETED' && (
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={() => handleStatusChange('ARCHIVED')}
                className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] hover:border-[#194d79] hover:text-[#194d79] font-medium cursor-pointer disabled:opacity-60"
              >
                Archive
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {project.status === 'ACTIVE' && (
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={() => setShowDemoteForm((prev) => !prev)}
                className="text-[#8a96a8] hover:text-[#194d79] transition cursor-pointer"
              >
                Move back to Open Directions
              </button>
            )}
            {!hasDirectUpdates && !confirmingDelete && (
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={() => setConfirmingDelete(true)}
                className="text-[#8a96a8] hover:text-[#b42318] transition cursor-pointer"
              >
                Delete Project
              </button>
            )}
          </div>
        </div>

        {showDemoteForm && (
          <div className="bg-white rounded-xl border border-[#e2e6ee] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-[#1c2430]">Open direction visibility:</span>
              <select
                aria-label="Demoted direction visibility"
                value={demoteVisibility}
                onChange={(e) => setDemoteVisibility(e.target.value)}
                className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
              >
                <option value="PRIVATE">Only me</option>
                <option value="ADMINS">Admins only</option>
                <option value="LAB">Everyone in lab</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowDemoteForm(false)}
                className="px-3 py-1.5 rounded-lg border border-[#d6dce6] text-[#515f74] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={handleDemote}
                className="academic-blue px-3.5 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
              >
                Confirm Move
              </button>
            </div>
          </div>
        )}

        {confirmingDelete && (
          <div className="bg-[#fffaf8] rounded-xl border border-[#e7a9a2] p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[#b42318]">
              Delete this project permanently? This is only allowed when no project updates exist.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={handleDelete}
                className="px-3.5 py-1.5 rounded-lg bg-[#b42318] text-white font-medium hover:bg-[#912018] cursor-pointer disabled:opacity-60"
              >
                Confirm Delete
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
}) {
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(direction.title || '');
  const [methodsDraft, setMethodsDraft] = useState(direction.methods || '');
  const [descDraft, setDescDraft] = useState(direction.description || '');
  const [leadUserId, setLeadUserId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isArchived = direction.status === 'ARCHIVED';
  const isPromoted = direction.status === 'PROMOTED';

  async function handleVisibility(visibility) {
    if (busy || visibility === direction.visibility) return;
    setBusy(true);
    setError('');
    try {
      const updated = await directionsApi.update(direction.id, { visibility });
      onReplaceDirection(updated);
    } catch (err) {
      setError(err?.message || 'Unable to update visibility.');
    } finally {
      setBusy(false);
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
    <div className="max-w-3xl space-y-5">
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
            Restore Direction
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
          <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
            Who can see this direction
          </h3>
          <div
            className="flex flex-wrap items-center gap-2"
            role="radiogroup"
            aria-label="Direction visibility"
          >
            {VISIBILITY_OPTIONS.map((opt) => {
              const checked = direction.visibility === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  disabled={busy}
                  onClick={() => handleVisibility(opt.value)}
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[13px] transition cursor-pointer disabled:opacity-60 ${
                    checked
                      ? 'bg-[#e6f0f9] text-[#194d79] font-semibold'
                      : 'bg-[#f3f5f8] text-[#1c2430] font-medium hover:bg-[#e8edf4]'
                  }`}
                >
                  <VisibilityIcon value={opt.value} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3 text-xs">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
            Research Direction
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
              Edit
            </button>
          )}
        </div>

        {editing ? (
          <form onSubmit={handleSaveDetails} className="space-y-3">
            <input
              type="text"
              aria-label="Direction title"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm focus:outline-none focus:border-[#194d79]"
            />
            <input
              type="text"
              aria-label="Direction methods"
              value={methodsDraft}
              onChange={(e) => setMethodsDraft(e.target.value)}
              placeholder="Methods / Tags"
              className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs focus:outline-none focus:border-[#194d79]"
            />
            <textarea
              rows={4}
              aria-label="Direction description"
              value={descDraft}
              onChange={(e) => setDescDraft(e.target.value)}
              className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm leading-relaxed focus:outline-none focus:border-[#194d79] resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-3 py-1.5 rounded-lg border border-[#d6dce6] text-[#515f74] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="academic-blue px-3.5 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
              >
                Save Direction
              </button>
            </div>
          </form>
        ) : (
          <>
            <p className="text-sm text-[#1c2430] leading-relaxed">
              {direction.description || 'No description provided yet.'}
            </p>
            <div className="pt-3 border-t border-[#eef0f5] flex flex-wrap gap-x-6 gap-y-1.5 text-[#515f74]">
              <div>
                <span className="font-medium text-[#1c2430]">Methods:</span>{' '}
                {direction.methods || 'TBD'}
              </div>
            </div>
          </>
        )}
      </section>

      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
            Interested Students
          </h3>
          <span className="text-xs text-[#515f74]">
            {direction.interest_count ?? direction.interests?.length ?? 0} interested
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
              ? 'No students have expressed interest yet.'
              : 'Switch visibility to "Everyone in lab" when ready for students to browse.'}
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
                <option value="">Auto-assign lead</option>
                {directoryUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    Lead: {u.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={handlePromote}
              className="academic-blue px-4 py-2 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-60"
            >
              Start Active Project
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
            Move to Archived
          </button>
        </div>
      )}
    </div>
  );
}

export default function ProjectsManager() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [projects, setProjects] = useState([]);
  const [directions, setDirections] = useState([]);
  const [directoryUsers, setDirectoryUsers] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [tab, setTab] = useState(() => {
    const q = searchParams.get('tab');
    if (q === 'open' || q === 'completed' || q === 'active') return q;
    return 'active';
  });

  const [selectedProjectId, setSelectedProjectId] = useState(id || null);
  const [selectedProject, setSelectedProject] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [selectedDirectionId, setSelectedDirectionId] = useState(
    () => searchParams.get('direction') || null,
  );
  const [showNewDirectionForm, setShowNewDirectionForm] = useState(false);
  const [showArchivedDirections, setShowArchivedDirections] = useState(false);
  const [showArchivedProjects, setShowArchivedProjects] = useState(false);
  const listFetchedRef = useRef(false);
  const prevIdRef = useRef(id);

  const [newDirTitle, setNewDirTitle] = useState('');
  const [newDirMethods, setNewDirMethods] = useState('');
  const [newDirVisibility, setNewDirVisibility] = useState('ADMINS');
  const [newDirDesc, setNewDirDesc] = useState('');
  const [creatingDir, setCreatingDir] = useState(false);
  const [createDirError, setCreateDirError] = useState('');

  useEffect(() => {
    if (listFetchedRef.current) return undefined;
    listFetchedRef.current = true;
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
        setProjects(projList || []);
        setDirections(dirList || []);
        setDirectoryUsers(usersList || []);
        if (id) {
          const found = (projList || []).find((p) => p.id === id);
          if (found) {
            setSelectedProjectId(found.id);
            setTab(found.status === 'ACTIVE' ? 'active' : 'completed');
            if (found.status === 'ARCHIVED') setShowArchivedProjects(true);
          } else {
            setSelectedProjectId(id);
          }
        } else {
          const firstActive = (projList || []).find((p) => p.status === 'ACTIVE');
          if (firstActive) {
            setSelectedProjectId(firstActive.id);
          }
        }
        const firstOpenDir = (dirList || []).find((d) => d.status === 'OPEN');
        setSelectedDirectionId((prev) => prev || firstOpenDir?.id || dirList?.[0]?.id || null);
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
  }, [id]);

  useEffect(() => {
    if (!listFetchedRef.current) return;
    if (id === prevIdRef.current) return;
    prevIdRef.current = id;
    if (!id) return;
    const found = projects.find((p) => p.id === id);
    if (found) {
      setSelectedProjectId(found.id);
      setTab(found.status === 'ACTIVE' ? 'active' : 'completed');
      if (found.status === 'ARCHIVED') setShowArchivedProjects(true);
    } else {
      setSelectedProjectId(id);
    }
  }, [id, projects]);

  useEffect(() => {
    if (tab === 'open' || !selectedProjectId) return undefined;
    let active = true;
    setLoadingDetail(true);
    setDetailError('');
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
  }, [tab, selectedProjectId]);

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

  const handleReplaceProject = useCallback((updated) => {
    setSelectedProject(updated);
    setProjects((prev) =>
      prev.some((p) => p.id === updated.id)
        ? prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p))
        : [updated, ...prev],
    );
    if (updated.status === 'ACTIVE') setTab('active');
    else if (updated.status === 'COMPLETED' || updated.status === 'ARCHIVED') {
      setTab('completed');
      if (updated.status === 'ARCHIVED') setShowArchivedProjects(true);
    }
  }, []);

  const handleDemoted = useCallback(
    (res) => {
      setProjects((prev) =>
        prev.map((p) => (p.id === res.project.id ? res.project : p)),
      );
      setDirections((prev) => [
        res.direction,
        ...prev.filter((d) => d.id !== res.direction.id),
      ]);
      setSelectedDirectionId(res.direction.id);
      setShowNewDirectionForm(false);
      setTab('open');
      navigate('/admin/projects?tab=open', { replace: true });
    },
    [navigate],
  );

  const handleDeleted = useCallback(
    (deletedId) => {
      const next = projects.filter((p) => p.id !== deletedId);
      const fallback = next.find((p) => p.status === 'ACTIVE') || next[0] || null;
      setProjects(next);
      setSelectedProjectId(fallback?.id || null);
      if (!fallback) setSelectedProject(null);
      if (fallback) {
        setTab(fallback.status === 'ACTIVE' ? 'active' : 'completed');
        navigate(`/admin/projects/${fallback.id}`, { replace: true });
      } else {
        navigate('/admin/projects', { replace: true });
      }
    },
    [projects, navigate],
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
      setDirections((prev) =>
        prev.map((d) => (d.id === res.direction.id ? res.direction : d)),
      );
      setProjects((prev) => [
        res.project,
        ...prev.filter((p) => p.id !== res.project.id),
      ]);
      setSelectedProjectId(res.project.id);
      setTab('active');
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
      setNewDirTitle('');
      setNewDirMethods('');
      setNewDirVisibility('ADMINS');
      setNewDirDesc('');
      setShowNewDirectionForm(false);
    } catch (err) {
      setCreateDirError(err?.message || 'Unable to create direction.');
    } finally {
      setCreatingDir(false);
    }
  }

  function handleSelectProject(projectId) {
    setSelectedProjectId(projectId);
    navigate(`/admin/projects/${projectId}`);
  }

  function handleTabSwitch(nextTab) {
    setTab(nextTab);
    setShowNewDirectionForm(false);
    if (nextTab === 'active') {
      const nextProj = activeProjects[0] || null;
      setSelectedProjectId(nextProj?.id || null);
      navigate(nextProj ? `/admin/projects/${nextProj.id}` : '/admin/projects', {
        replace: !nextProj,
      });
    } else if (nextTab === 'completed') {
      const nextProj = completedProjects[0] || archivedProjects[0] || null;
      setSelectedProjectId(nextProj?.id || null);
      navigate(
        nextProj ? `/admin/projects/${nextProj.id}` : '/admin/projects?tab=completed',
        { replace: !nextProj },
      );
    } else if (nextTab === 'open') {
      setSelectedDirectionId(openDirections[0]?.id || archivedDirections[0]?.id || null);
      navigate('/admin/projects?tab=open', { replace: true });
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-4rem)]">
      {/* Left column: 3-way toggle + list */}
      <aside className="lg:col-span-4 xl:col-span-3 bg-white border-b lg:border-b-0 lg:border-r border-[#e2e6ee] p-4 space-y-3">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#f3f5f8] text-xs">
          <button
            type="button"
            onClick={() => handleTabSwitch('active')}
            className={`py-1.5 rounded-md font-medium transition cursor-pointer ${
              tab === 'active' ? 'bg-white text-[#194d79] shadow-xs' : 'text-[#515f74]'
            }`}
          >
            Active ({activeProjects.length})
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('open')}
            className={`py-1.5 rounded-md font-medium transition cursor-pointer ${
              tab === 'open' ? 'bg-white text-[#194d79] shadow-xs' : 'text-[#515f74]'
            }`}
          >
            Open ({openDirections.length})
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('completed')}
            className={`py-1.5 rounded-md font-medium transition cursor-pointer ${
              tab === 'completed' ? 'bg-white text-[#194d79] shadow-xs' : 'text-[#515f74]'
            }`}
          >
            Done ({completedProjects.length})
          </button>
        </div>

        {loadingList ? (
          <p className="text-xs text-[#515f74] py-2">Loading...</p>
        ) : listError ? (
          <p className="text-xs text-[#b42318] py-2">{listError}</p>
        ) : tab === 'open' ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-[#515f74]">Proposed directions</span>
              <button
                type="button"
                onClick={() => {
                  setShowNewDirectionForm(true);
                  setCreateDirError('');
                }}
                className="text-xs font-medium text-[#194d79] hover:underline cursor-pointer"
              >
                + New Direction
              </button>
            </div>

            {openDirections.length === 0 ? (
              <p className="text-xs text-[#8a96a8] py-2">No active directions.</p>
            ) : (
              <div className="space-y-2">
                {openDirections.map((d) => {
                  const isSel = !showNewDirectionForm && selectedDirection?.id === d.id;
                  const vis = visibilityMeta(d.visibility);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setShowNewDirectionForm(false);
                        setSelectedDirectionId(d.id);
                      }}
                      className={`w-full text-left rounded-xl border p-3.5 space-y-2 transition cursor-pointer ${
                        isSel
                          ? 'border-[#194d79] bg-[#eef4f9]/40'
                          : 'border-[#e2e6ee] bg-white hover:border-[#b5c2d4]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#194d79]">{d.title}</div>
                      <div className="text-xs text-[#515f74]">{d.methods || 'TBD'}</div>
                      <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                        <span className={`px-2 py-0.5 rounded-full font-medium ${vis.badgeClass}`}>
                          {vis.badgeText}
                        </span>
                        <span className="text-[#515f74]">{d.interest_count ?? 0} interested</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {archivedDirections.length > 0 && (
              <div className="pt-3 border-t border-[#eef0f5] space-y-2">
                <button
                  type="button"
                  onClick={() => setShowArchivedDirections((prev) => !prev)}
                  className="w-full flex items-center justify-between py-1 text-xs font-medium text-[#515f74] hover:text-[#194d79] cursor-pointer"
                >
                  <span>Archived ({archivedDirections.length})</span>
                  <ChevronIcon
                    open={showArchivedDirections}
                    className="w-3.5 h-3.5 text-[#515f74] shrink-0"
                  />
                </button>
                {showArchivedDirections && (
                  <div className="space-y-2">
                    {archivedDirections.map((d) => {
                      const isSel = !showNewDirectionForm && selectedDirection?.id === d.id;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            setShowNewDirectionForm(false);
                            setSelectedDirectionId(d.id);
                          }}
                          className={`w-full text-left rounded-xl border p-3 space-y-1 transition cursor-pointer ${
                            isSel
                              ? 'border-[#194d79] bg-[#eef4f9]/40'
                              : 'border-[#e2e6ee] bg-[#fcfcfd] hover:border-[#b5c2d4]'
                          }`}
                        >
                          <div className="text-xs font-medium text-[#515f74]">{d.title}</div>
                          <div className="text-xs text-[#8a96a8]">
                            Archived · {d.methods || 'TBD'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-2">
              {(tab === 'active' ? activeProjects : completedProjects).map((p) => (
                <ProjectCard
                  key={p.id}
                  project={p}
                  selected={selectedProjectId === p.id}
                  onClick={() => handleSelectProject(p.id)}
                  meta={
                    p.status === 'COMPLETED'
                      ? p.completed_at
                        ? `Completed: ${p.completed_at}`
                        : 'Completed'
                      : p.active_stage_label || 'In progress'
                  }
                />
              ))}
              {(tab === 'active' ? activeProjects : completedProjects).length === 0 && (
                <p className="text-xs text-[#8a96a8] py-2">
                  No {tab === 'active' ? 'active' : 'completed'} projects yet.
                </p>
              )}
            </div>

            {tab === 'completed' && archivedProjects.length > 0 && (
              <div className="pt-3 border-t border-[#eef0f5] space-y-2">
                <button
                  type="button"
                  onClick={() => setShowArchivedProjects((prev) => !prev)}
                  className="w-full flex items-center justify-between py-1 text-xs font-medium text-[#515f74] hover:text-[#194d79] cursor-pointer"
                >
                  <span>Archived ({archivedProjects.length})</span>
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
                        selected={selectedProjectId === p.id}
                        onClick={() => handleSelectProject(p.id)}
                        meta="Archived"
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </aside>

      {/* Main detail pane */}
      <main className="lg:col-span-8 xl:col-span-9 p-6 sm:p-8 bg-[#f9f9fd] min-w-0">
        {tab === 'open' ? (
          showNewDirectionForm ? (
            <div className="max-w-3xl space-y-5">
              <button
                type="button"
                onClick={() => setShowNewDirectionForm(false)}
                className="text-xs font-medium text-[#376593] hover:text-[#194d79] cursor-pointer"
              >
                ← Cancel
              </button>
              <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
                New Research Direction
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
                    Title
                  </label>
                  <input
                    id="new-dir-title"
                    type="text"
                    value={newDirTitle}
                    onChange={(e) => setNewDirTitle(e.target.value)}
                    placeholder="e.g., Classroom Voice Prosody & Student Engagement"
                    className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm text-[#1c2430] focus:outline-none focus:border-[#194d79]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="new-dir-methods" className="block font-medium text-[#1c2430]">
                      Methods / Tags
                    </label>
                    <input
                      id="new-dir-methods"
                      type="text"
                      value={newDirMethods}
                      onChange={(e) => setNewDirMethods(e.target.value)}
                      placeholder="e.g., fNIRS, Behavioral coding"
                      className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="new-dir-vis" className="block font-medium text-[#1c2430]">
                      Visibility
                    </label>
                    <select
                      id="new-dir-vis"
                      value={newDirVisibility}
                      onChange={(e) => setNewDirVisibility(e.target.value)}
                      className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
                    >
                      <option value="PRIVATE">Only me</option>
                      <option value="ADMINS">Admins only</option>
                      <option value="LAB">Everyone in lab</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="new-dir-desc" className="block font-medium text-[#1c2430]">
                    Description
                  </label>
                  <textarea
                    id="new-dir-desc"
                    rows={4}
                    value={newDirDesc}
                    onChange={(e) => setNewDirDesc(e.target.value)}
                    placeholder="Describe the research question, expected scope, or what kind of collaborator would fit..."
                    className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm leading-relaxed text-[#1c2430] focus:outline-none focus:border-[#194d79] resize-none"
                  />
                </div>
                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewDirectionForm(false)}
                    className="px-3.5 py-2 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingDir}
                    className="academic-blue px-4 py-2 rounded-lg font-medium cursor-pointer disabled:opacity-60"
                  >
                    {creatingDir ? 'Creating...' : 'Create Direction'}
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
            />
          ) : (
            <section className="max-w-3xl bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
              Select or create a research direction to manage visibility and interest.
            </section>
          )
        ) : loadingDetail ? (
          <div className="py-12 text-sm text-[#515f74]">Loading project...</div>
        ) : detailError ? (
          <section className="max-w-3xl bg-white rounded-xl border border-[#e7a9a2] p-6 text-sm text-[#b42318]">
            {detailError}
          </section>
        ) : selectedProject ? (
          <ProjectDetailPane
            key={selectedProject.id}
            project={selectedProject}
            directoryUsers={directoryUsers}
            onReplaceProject={handleReplaceProject}
            onDemoted={handleDemoted}
            onDeleted={handleDeleted}
          />
        ) : (
          <section className="max-w-3xl bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
            No project selected.
          </section>
        )}
      </main>
    </div>
  );
}
