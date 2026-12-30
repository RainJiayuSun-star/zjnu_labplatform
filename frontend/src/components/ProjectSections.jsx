import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserAvatar } from './AccountMenu.jsx';
import StatusPill from './StatusPill.jsx';
import { formatWeekWithYear } from '../utils/dates.js';

export const MAX_PROJECT_NOTES_LIMIT = 500;

export function computeStageProgress(stages = [], status = 'ACTIVE') {
  if (status === 'COMPLETED') return 100;
  const total = stages.length;
  if (total === 0) return 15;
  const done = stages.filter((s) => s.status === 'DONE').length;
  const active = stages.filter((s) => s.status === 'ACTIVE').length;
  return Math.max(12, Math.min(95, Math.round((100 * (done + 0.4 * active)) / total)));
}

export function computeLeadNames(members = [], fallbackCreatorName = '') {
  const ordered = [...members].sort((a, b) => {
    const tA = a?.joined_at ? Date.parse(a.joined_at) : 0;
    const tB = b?.joined_at ? Date.parse(b.joined_at) : 0;
    if (tA !== tB) return tA - tB;
    return String(a?.name || '').localeCompare(String(b?.name || ''));
  });
  const leads = ordered.filter((m) => m.member_role === 'LEAD').map((m) => m.name);
  if (leads.length > 0) return leads.join(', ');
  const admins = ordered.filter((m) => m.member_role === 'ADMIN').map((m) => m.name);
  if (admins.length > 0) return admins[0];
  return fallbackCreatorName;
}

function safeExternalUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function formatRoleLabel(role) {
  if (role === 'LEAD') return 'Lead';
  if (role === 'ADMIN') return 'Admin';
  return 'Collaborator';
}

function formatStageSummary(stages = [], status = 'ACTIVE') {
  if (status === 'COMPLETED') return 'Completed';
  if (stages.length === 0) return 'No stages yet';
  const done = stages.filter((s) => s.status === 'DONE').length;
  const active = stages.filter((s) => s.status === 'ACTIVE').length;
  const parts = [`${done} of ${stages.length} ${stages.length === 1 ? 'stage' : 'stages'} done`];
  if (active > 0) parts.push(`${active} active`);
  return parts.join(' · ');
}

export function ProjectMetaCard({
  heading = 'Research Question',
  thesisLabel = 'Research Question / Thesis',
  idPrefix = 'proj',
  project,
  canEdit = false,
  saving = false,
  editRequestKey = 0,
  onDirtyChange,
  onSave,
}) {
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(project?.title || '');
  const [thesisDraft, setThesisDraft] = useState(project?.thesis || '');
  const [proposalDraft, setProposalDraft] = useState(project?.proposal_note || '');
  const [localError, setLocalError] = useState('');
  const titleInputRef = useRef(null);
  const lastEditReqRef = useRef(editRequestKey);
  const editingRef = useRef(editing);
  const projectRef = useRef(project);

  editingRef.current = editing;
  projectRef.current = project;

  useEffect(() => {
    if (!canEdit && editing) {
      setEditing(false);
      setLocalError('');
    }
  }, [canEdit, editing]);

  useEffect(() => {
    if (editRequestKey > 0 && editRequestKey !== lastEditReqRef.current && canEdit) {
      lastEditReqRef.current = editRequestKey;
      if (!editingRef.current) {
        const cur = projectRef.current;
        setTitleDraft(cur?.title || '');
        setThesisDraft(cur?.thesis || '');
        setProposalDraft(cur?.proposal_note || '');
        setLocalError('');
        setEditing(true);
      } else {
        titleInputRef.current?.focus();
      }
    }
  }, [editRequestKey, canEdit]);

  useEffect(() => {
    if (editing) {
      titleInputRef.current?.focus();
    }
  }, [editing]);

  const isDirty =
    editing &&
    (titleDraft !== (project?.title || '') ||
      thesisDraft !== (project?.thesis || '') ||
      proposalDraft !== (project?.proposal_note || ''));

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  async function handleSubmit(e) {
    e.preventDefault();
    const cleanedTitle = titleDraft.trim();
    if (!cleanedTitle) {
      setLocalError('Project title is required.');
      return;
    }
    setLocalError('');
    try {
      await onSave?.({
        title: cleanedTitle,
        thesis: thesisDraft.trim(),
        proposal_note: proposalDraft.trim(),
      });
      setEditing(false);
    } catch (err) {
      setLocalError(err?.message || 'Unable to save project details.');
    }
  }

  return (
    <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3 text-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
          {heading}
        </h3>
        {canEdit && !editing && (
          <button
            type="button"
            onClick={() => {
              setTitleDraft(project?.title || '');
              setThesisDraft(project?.thesis || '');
              setProposalDraft(project?.proposal_note || '');
              setLocalError('');
              setEditing(true);
            }}
            className="text-[#194d79] font-medium hover:underline cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
          >
            Edit
          </button>
        )}
      </div>

      {canEdit && editing ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          {localError && (
            <p role="alert" className="text-xs text-[#b42318]">
              {localError}
            </p>
          )}
          <div className="space-y-1">
            <label htmlFor={`${idPrefix}-title`} className="block font-medium text-[#515f74]">
              Project Title
            </label>
            <input
              ref={titleInputRef}
              id={`${idPrefix}-title`}
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm text-[#1c2430] focus:outline-none focus:border-[#194d79]"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor={`${idPrefix}-thesis`} className="block font-medium text-[#515f74]">
              {thesisLabel}
            </label>
            <textarea
              id={`${idPrefix}-thesis`}
              rows={3}
              value={thesisDraft}
              onChange={(e) => setThesisDraft(e.target.value)}
              className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm text-[#1c2430] leading-relaxed focus:outline-none focus:border-[#194d79] resize-none"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor={`${idPrefix}-proposal`} className="block font-medium text-[#515f74]">
              Proposal &amp; Notes
            </label>
            <textarea
              id={`${idPrefix}-proposal`}
              rows={2}
              value={proposalDraft}
              onChange={(e) => setProposalDraft(e.target.value)}
              className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] leading-relaxed focus:outline-none focus:border-[#194d79] resize-none"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setLocalError('');
              }}
              className="px-3 py-1.5 rounded-lg border border-[#d6dce6] text-[#515f74] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="academic-blue px-3.5 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
            >
              {saving ? 'Saving...' : 'Save Details'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="text-sm text-[#1c2430] leading-relaxed">
            {project?.thesis || 'No research question added yet.'}
          </p>
          <div className="pt-2.5 border-t border-[#eef0f5] text-[#515f74] leading-relaxed">
            <span className="font-semibold text-[#1c2430]">Proposal &amp; Notes:</span>{' '}
            {project?.proposal_note || 'No proposal notes yet.'}
          </div>
        </>
      )}
    </section>
  );
}

export function ProjectStagesSection({
  title = '',
  status = 'ACTIVE',
  progressValue,
  stages = [],
  canEdit = false,
  saving = false,
  onDirtyChange,
  onSaveStages,
}) {
  const [editMode, setEditMode] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTimeframe, setNewTimeframe] = useState('');
  const [newStatus, setNewStatus] = useState('PLANNED');
  const [editingIndex, setEditingIndex] = useState(null);
  const [confirmRemoveIndex, setConfirmRemoveIndex] = useState(null);
  const [editDraft, setEditDraft] = useState({ name: '', timeframe_label: '', status: 'PLANNED' });
  const [error, setError] = useState('');

  useEffect(() => {
    if (!canEdit && editMode) {
      setEditMode(false);
      setAdding(false);
      setEditingIndex(null);
      setConfirmRemoveIndex(null);
      setError('');
    }
  }, [canEdit, editMode]);

  const hasUnsavedStageDraft =
    (adding && (newName.trim() !== '' || newTimeframe.trim() !== '')) || editingIndex !== null;

  useEffect(() => {
    onDirtyChange?.(hasUnsavedStageDraft);
  }, [hasUnsavedStageDraft, onDirtyChange]);

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const derivedProgress =
    progressValue !== undefined && progressValue !== null
      ? Number(progressValue)
      : computeStageProgress(stages, status);
  const clamped = Math.max(0, Math.min(100, Number.isFinite(derivedProgress) ? derivedProgress : 0));
  const isCompleted = status === 'COMPLETED';
  const summaryLabel = formatStageSummary(stages, status);

  async function commitStages(nextStages) {
    setError('');
    try {
      await onSaveStages(
        nextStages.map((s) => ({
          id: s.id || undefined,
          name: s.name,
          timeframe_label: s.timeframe_label || '',
          status: s.status || 'PLANNED',
        })),
      );
      return true;
    } catch (err) {
      setError(err?.message || 'Unable to save stages.');
      return false;
    }
  }

  async function handleAdd(e) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) {
      setError('Stage name is required.');
      return;
    }
    const ok = await commitStages([
      ...stages,
      { name, timeframe_label: newTimeframe.trim(), status: newStatus },
    ]);
    if (ok) {
      setNewName('');
      setNewTimeframe('');
      setNewStatus('PLANNED');
      setAdding(false);
    }
  }

  async function handleSaveEdit(idx) {
    const name = editDraft.name.trim();
    if (!name) {
      setError('Stage name is required.');
      return;
    }
    const next = stages.map((s, i) =>
      i === idx
        ? {
            ...s,
            name,
            timeframe_label: editDraft.timeframe_label.trim(),
            status: editDraft.status,
          }
        : s,
    );
    const ok = await commitStages(next);
    if (ok) setEditingIndex(null);
  }

  async function handleConfirmDelete(idx) {
    const next = stages.filter((_, i) => i !== idx);
    const ok = await commitStages(next);
    if (ok) setConfirmRemoveIndex(null);
  }

  async function handleMove(idx, delta) {
    const target = idx + delta;
    if (target < 0 || target >= stages.length) return;
    const next = [...stages];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    await commitStages(next);
  }

  function handleExitEditMode() {
    setEditMode(false);
    setAdding(false);
    setEditingIndex(null);
    setConfirmRemoveIndex(null);
    setError('');
  }

  const siblingLocked = editingIndex !== null || confirmRemoveIndex !== null;

  return (
    <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3 text-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
            Procedures &amp; Stages
          </h3>
          <span className="text-xs text-[#515f74]">{summaryLabel}</span>
        </div>

        {canEdit && (
          <div className="flex items-center gap-3">
            {editMode && !adding && (
              <button
                type="button"
                disabled={saving || siblingLocked}
                onClick={() => {
                  setAdding(true);
                  setConfirmRemoveIndex(null);
                  setError('');
                }}
                className="text-[#194d79] font-medium hover:underline cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79] rounded"
              >
                + Add Stage / Loop
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (editMode) {
                  handleExitEditMode();
                } else {
                  setEditMode(true);
                  setError('');
                }
              }}
              className={`px-2.5 py-1 rounded-lg border font-medium transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79] ${
                editMode
                  ? 'border-[#194d79] bg-[#eef4f9] text-[#194d79]'
                  : 'border-[#d6dce6] bg-white text-[#515f74] hover:border-[#194d79] hover:text-[#194d79]'
              }`}
            >
              {editMode ? 'Done' : 'Edit stages'}
            </button>
          </div>
        )}
      </div>

      {/* Stage-led read-only progress bar */}
      <div className="space-y-1">
        <div
          className="w-full h-1.5 rounded-full bg-[#e8ecf2] overflow-hidden"
          role="progressbar"
          aria-valuenow={clamped}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={title ? `${title} progress` : 'Project progress'}
        >
          <div
            className={`h-full rounded-full transition-all duration-200 ${
              isCompleted ? 'bg-[#1f6b3b]' : 'bg-[#376593]'
            }`}
            style={{ width: `${clamped}%` }}
          />
        </div>
        {editMode && (
          <p className="text-xs text-[#8a96a8]">
            Progress updates automatically when stage statuses change.
          </p>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs text-[#b42318]">
          {error}
        </p>
      )}

      {stages.length === 0 ? (
        <p className="text-xs text-[#8a96a8]">No stages defined yet.</p>
      ) : (
        <div className="divide-y divide-[#eef0f5] -my-2">
          {stages.map((s, idx) => {
            if (canEdit && editMode && editingIndex === idx) {
              return (
                <div key={s.id || idx} className="py-3 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <label htmlFor={`stage-edit-name-${idx}`} className="block font-medium text-[#515f74]">
                        Stage Name
                      </label>
                      <input
                        id={`stage-edit-name-${idx}`}
                        type="text"
                        aria-label="Stage name"
                        value={editDraft.name}
                        onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))}
                        className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`stage-edit-time-${idx}`} className="block font-medium text-[#515f74]">
                        Timeframe
                      </label>
                      <input
                        id={`stage-edit-time-${idx}`}
                        type="text"
                        aria-label="Stage timeframe"
                        value={editDraft.timeframe_label}
                        onChange={(e) =>
                          setEditDraft((d) => ({ ...d, timeframe_label: e.target.value }))
                        }
                        placeholder="e.g., Sep – Dec 2026"
                        className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`stage-edit-status-${idx}`} className="block font-medium text-[#515f74]">
                        Status
                      </label>
                      <select
                        id={`stage-edit-status-${idx}`}
                        aria-label="Stage status"
                        value={editDraft.status}
                        onChange={(e) => setEditDraft((d) => ({ ...d, status: e.target.value }))}
                        className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
                      >
                        <option value="PLANNED">Planned</option>
                        <option value="ACTIVE">Active</option>
                        <option value="DONE">Done</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingIndex(null)}
                      className="px-2.5 py-1 rounded-lg border border-[#d6dce6] text-[#515f74] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveEdit(idx)}
                      className="academic-blue px-3 py-1 rounded-lg font-medium cursor-pointer disabled:opacity-60"
                    >
                      Save Stage
                    </button>
                  </div>
                </div>
              );
            }

            if (canEdit && editMode && confirmRemoveIndex === idx) {
              return (
                <div
                  key={s.id || idx}
                  className="py-2.5 px-3 -mx-3 rounded-lg bg-[#fffaf8] flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="text-[#b42318]">
                    Remove stage <span className="font-semibold">{s.name}</span>?
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setConfirmRemoveIndex(null)}
                      className="px-2.5 py-1 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleConfirmDelete(idx)}
                      className="px-2.5 py-1 rounded-lg bg-[#b42318] text-white font-medium hover:bg-[#912018] cursor-pointer disabled:opacity-60"
                    >
                      {saving ? 'Removing...' : 'Confirm Remove'}
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div key={s.id || idx} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[#1c2430]">{s.name}</span>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {s.timeframe_label && (
                    <span className="font-mono text-[#515f74]">{s.timeframe_label}</span>
                  )}
                  <StatusPill status={s.status} variant="badge" />
                  {canEdit && editMode && (
                    <div className="flex items-center gap-1 ml-1 text-[#8a96a8]">
                      <button
                        type="button"
                        disabled={idx === 0 || saving || siblingLocked}
                        onClick={() => handleMove(idx, -1)}
                        aria-label={`Move ${s.name} up`}
                        className="hover:text-[#194d79] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer px-1 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === stages.length - 1 || saving || siblingLocked}
                        onClick={() => handleMove(idx, 1)}
                        aria-label={`Move ${s.name} down`}
                        className="hover:text-[#194d79] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer px-1 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        disabled={saving || siblingLocked}
                        onClick={() => {
                          setConfirmRemoveIndex(null);
                          setEditingIndex(idx);
                          setEditDraft({
                            name: s.name,
                            timeframe_label: s.timeframe_label || '',
                            status: s.status || 'PLANNED',
                          });
                        }}
                        className="hover:text-[#194d79] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer px-1 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={saving || siblingLocked}
                        onClick={() => setConfirmRemoveIndex(idx)}
                        className="hover:text-[#b42318] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer px-1 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {canEdit && editMode && adding && (
        <form onSubmit={handleAdd} className="pt-3 border-t border-[#eef0f5] space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="space-y-1">
              <label htmlFor="stage-new-name" className="block font-medium text-[#515f74]">
                Stage Name
              </label>
              <input
                id="stage-new-name"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Pilot Runs"
                aria-label="New stage name"
                className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="stage-new-time" className="block font-medium text-[#515f74]">
                Timeframe
              </label>
              <input
                id="stage-new-time"
                type="text"
                value={newTimeframe}
                onChange={(e) => setNewTimeframe(e.target.value)}
                placeholder="Optional (e.g., Jan 2027)"
                aria-label="New stage timeframe"
                className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="stage-new-status" className="block font-medium text-[#515f74]">
                Status
              </label>
              <select
                id="stage-new-status"
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value)}
                aria-label="New stage status"
                className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
              >
                <option value="PLANNED">Planned</option>
                <option value="ACTIVE">Active</option>
                <option value="DONE">Done</option>
              </select>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setError('');
              }}
              className="px-3 py-1.5 rounded-lg border border-[#d6dce6] text-[#515f74] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="academic-blue px-3 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
            >
              Add Stage
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

export function ProjectReferencesSection({
  references = [],
  canEdit = false,
  saving = false,
  onDirtyChange,
  onAddReference,
  onDeleteReference,
}) {
  const [adding, setAdding] = useState(false);
  const [citation, setCitation] = useState('');
  const [url, setUrl] = useState('');
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);
  const [removingId, setRemovingId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!canEdit) {
      setAdding(false);
      setConfirmRemoveId(null);
      setError('');
    }
  }, [canEdit]);

  const isDirty = adding && (citation.trim() !== '' || url.trim() !== '');

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  async function handleConfirmDelete(refId) {
    if (removingId || !onDeleteReference) return;
    setRemovingId(refId);
    setError('');
    try {
      await onDeleteReference(refId);
      setConfirmRemoveId(null);
    } catch (err) {
      setError(err?.message || 'Unable to remove reference.');
      setConfirmRemoveId(null);
    } finally {
      setRemovingId(null);
    }
  }

  async function handleAdd(e) {
    e.preventDefault();
    const trimmed = citation.trim();
    if (!trimmed) {
      setError('Citation text is required.');
      return;
    }
    setError('');
    try {
      await onAddReference({
        citation_text: trimmed,
        url: url.trim() || null,
      });
      setCitation('');
      setUrl('');
      setAdding(false);
    } catch (err) {
      setError(err?.message || 'Unable to add reference.');
    }
  }

  return (
    <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3 text-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
          Literature Reviewed
        </h3>
        {canEdit && !adding && (
          <button
            type="button"
            onClick={() => {
              setAdding(true);
              setConfirmRemoveId(null);
              setError('');
            }}
            className="text-[#194d79] font-medium hover:underline cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
          >
            + Add Reference
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs text-[#b42318]">
          {error}
        </p>
      )}

      {references.length === 0 ? (
        <p className="text-xs text-[#8a96a8]">No references logged yet.</p>
      ) : (
        <ul className="divide-y divide-[#eef0f5] -my-2">
          {references.map((ref) => {
            const href = safeExternalUrl(ref.url);
            const confirming = canEdit && confirmRemoveId === ref.id;
            return (
              <li
                key={ref.id}
                className={`py-2.5 flex flex-wrap items-start justify-between gap-3 ${
                  confirming ? 'bg-[#fffaf8] -mx-3 px-3 rounded-lg' : ''
                }`}
              >
                <div className="text-[#515f74] leading-relaxed min-w-0 flex-1">
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#194d79] hover:underline break-words"
                    >
                      {ref.citation_text}{' '}
                      <span aria-hidden="true" className="inline-block text-[11px] opacity-80">
                        ↗
                      </span>
                    </a>
                  ) : (
                    ref.citation_text
                  )}
                </div>
                {canEdit && onDeleteReference && (
                  confirming ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[#b42318]">Remove?</span>
                      <button
                        type="button"
                        disabled={removingId === ref.id}
                        onClick={() => setConfirmRemoveId(null)}
                        className="px-2 py-0.5 rounded border border-[#d6dce6] bg-white text-[#515f74] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={saving || removingId === ref.id}
                        onClick={() => handleConfirmDelete(ref.id)}
                        className="px-2 py-0.5 rounded bg-[#b42318] text-white font-medium hover:bg-[#912018] disabled:opacity-50 cursor-pointer"
                      >
                        {removingId === ref.id ? 'Removing...' : 'Confirm Remove'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={saving || removingId === ref.id}
                      onClick={() => setConfirmRemoveId(ref.id)}
                      className="shrink-0 text-[#8a96a8] hover:text-[#b42318] disabled:opacity-50 cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
                    >
                      Remove
                    </button>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && adding && (
        <form onSubmit={handleAdd} className="pt-3 border-t border-[#eef0f5] space-y-2.5">
          <div className="space-y-1">
            <label htmlFor="ref-citation-input" className="block font-medium text-[#515f74]">
              Citation
            </label>
            <textarea
              id="ref-citation-input"
              rows={2}
              value={citation}
              onChange={(e) => setCitation(e.target.value)}
              placeholder="Authors (Year) — Title (Journal)"
              aria-label="Citation text"
              className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79] resize-y"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="ref-url-input" className="block font-medium text-[#515f74]">
              URL (optional)
            </label>
            <input
              id="ref-url-input"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              aria-label="Reference URL"
              className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setError('');
              }}
              className="px-3 py-1.5 rounded-lg border border-[#d6dce6] text-[#515f74] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="academic-blue px-3 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
            >
              Add Reference
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function NoteRow({ item, badgeText, noteWeekHrefBuilder }) {
  const weekLabel = formatWeekWithYear(item.week_key, item.week_start, item.week_year);
  const href = noteWeekHrefBuilder ? noteWeekHrefBuilder(item) : null;

  return (
    <div className="px-5 py-3.5 flex items-start gap-3 text-xs">
      <UserAvatar
        user={{ name: item.author_name, avatar_url: item.author_avatar_url }}
        size="sm"
        className="w-7 h-7 mt-0.5"
      />
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-[#1c2430]">{item.author_name}</span>
            {href ? (
              <Link
                to={href}
                className="text-[#376593] hover:text-[#194d79] hover:underline rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
              >
                {weekLabel}
              </Link>
            ) : (
              <span className="text-[#8a96a8]">{weekLabel}</span>
            )}
          </div>
          <span className="px-2 py-0.5 rounded bg-[#f2f4f8] text-[#376593]">
            {badgeText}
          </span>
        </div>
        <p className="text-[#515f74] leading-relaxed whitespace-pre-wrap">{item.body_text}</p>
      </div>
    </div>
  );
}

export function ProjectCollaborationSection({
  title = 'Collaboration & Team Activity',
  overallLabel = 'Shared overall update',
  members = [],
  teamNotes = [],
  explicitUpdates,
  generalContext,
  hasMoreExplicit = false,
  hasMoreGeneral = false,
  atNotesLimit = false,
  loadingMoreNotes = false,
  notesError = '',
  onLoadMoreNotes,
  noteWeekHrefBuilder,
  canEdit = false,
  canManageMembers = false,
  isAdmin = false,
  directoryUsers = [],
  onDirtyChange,
  onInviteMember,
  onRemoveMember,
}) {
  const [inviting, setInviting] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [memberRole, setMemberRole] = useState('COLLABORATOR');
  const [saving, setSaving] = useState(false);
  const [confirmRemoveMember, setConfirmRemoveMember] = useState(null);
  const [removingUserId, setRemovingUserId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!canEdit) {
      setInviting(false);
      setConfirmRemoveMember(null);
      setError('');
    }
  }, [canEdit]);

  const isDirty = inviting && Boolean(selectedUserId);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  async function handleConfirmRemove(userId) {
    if (removingUserId || !onRemoveMember) return;
    setRemovingUserId(userId);
    setError('');
    try {
      await onRemoveMember(userId);
      setConfirmRemoveMember(null);
    } catch (err) {
      setError(err?.message || 'Unable to remove collaborator.');
      setConfirmRemoveMember(null);
    } finally {
      setRemovingUserId(null);
    }
  }

  const existingIds = new Set(members.map((m) => m.user_id));
  const candidates = directoryUsers.filter((u) => !existingIds.has(u.id));
  const studentCandidates = candidates.filter((u) => u.role !== 'ADMIN');
  const adminCandidates = candidates.filter((u) => u.role === 'ADMIN');

  const hasStructuredNotes =
    explicitUpdates !== undefined || generalContext !== undefined;
  let explicitList = [];
  let generalList = [];
  if (hasStructuredNotes) {
    explicitList = explicitUpdates || [];
    generalList = generalContext || [];
  } else {
    explicitList = teamNotes.filter((n) => n.kind === 'project_update');
    const explicitKeys = new Set(
      explicitList.map(
        (n) => `${n.author_id}|${n.week_key}|${String(n.body_text || '').trim()}`,
      ),
    );
    generalList = teamNotes.filter(
      (n) =>
        n.kind === 'overall_progress' &&
        !explicitKeys.has(
          `${n.author_id}|${n.week_key}|${String(n.body_text || '').trim()}`,
        ),
    );
  }

  const hasMore = Boolean(hasMoreExplicit || hasMoreGeneral);

  async function handleInvite(e) {
    e.preventDefault();
    if (!selectedUserId) {
      setError('Please select a lab member to invite.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onInviteMember({ user_id: selectedUserId, member_role: memberRole });
      setSelectedUserId('');
      setMemberRole('COLLABORATOR');
      setInviting(false);
    } catch (err) {
      setError(err?.message || 'Unable to invite collaborator.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="bg-white rounded-xl border border-[#e2e6ee] overflow-hidden">
      <div className="px-6 py-4 border-b border-[#eef0f5] bg-[#fcfcfd] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
            {title}
          </h3>
          <p className="text-xs text-[#515f74] mt-0.5">
            {members.length} {members.length === 1 ? 'lab member' : 'lab members'} on this project
          </p>
        </div>
        {canEdit && !inviting && (
          <button
            type="button"
            onClick={() => {
              setInviting(true);
              setConfirmRemoveMember(null);
              setError('');
            }}
            className="px-3 py-1.5 rounded-lg border border-[#c7d9ea] bg-[#eef4f9] text-xs font-medium text-[#194d79] hover:bg-[#194d79] hover:text-white transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
          >
            + Invite Collaborator
          </button>
        )}
      </div>

      {canEdit && inviting && (
        <form
          onSubmit={handleInvite}
          className="px-5 py-3.5 border-b border-[#eef0f5] bg-[#f9f9fd] space-y-2.5 text-xs"
        >
          {error && (
            <p role="alert" className="text-[#b42318]">
              {error}
            </p>
          )}
          {candidates.length === 0 ? (
            <p className="text-[#515f74]">All active lab members are already on this project.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Select collaborator"
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="flex-1 min-w-[180px] rounded-lg border border-[#d6dce6] bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
              >
                <option value="">Choose a lab member...</option>
                {studentCandidates.length > 0 && (
                  <optgroup label="Students">
                    {studentCandidates.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.email})
                      </option>
                    ))}
                  </optgroup>
                )}
                {adminCandidates.length > 0 && (
                  <optgroup label="Admins">
                    {adminCandidates.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.email})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <select
                aria-label="Member role"
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value)}
                className="rounded-lg border border-[#d6dce6] bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
              >
                <option value="COLLABORATOR">Collaborator</option>
                <option value="LEAD">Lead</option>
                {isAdmin && <option value="ADMIN">Admin</option>}
              </select>
              <button
                type="submit"
                disabled={saving}
                className="academic-blue px-3 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
              >
                Invite
              </button>
            </div>
          )}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setInviting(false);
                setError('');
              }}
              className="text-[#515f74] hover:text-[#1c2430] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && !inviting && (
        <div role="alert" className="px-5 py-2.5 border-b border-[#eef0f5] bg-[#fffaf8] text-xs text-[#b42318]">
          {error}
        </div>
      )}

      <div className="px-5 py-3.5 border-b border-[#eef0f5] space-y-2.5">
        <div className="flex flex-wrap gap-2.5">
          {members.map((m) => (
            <div
              key={m.user_id}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#f9f9fd] border border-[#e2e6ee] text-xs"
            >
              <UserAvatar
                user={{ name: m.name, avatar_url: m.avatar_url, is_active: m.is_active }}
                size="sm"
                className="w-6 h-6"
              />
              <span className="font-medium text-[#1c2430]">{m.name}</span>
              <span
                className={`px-1.5 py-0.5 rounded text-xs ${
                  m.member_role === 'LEAD'
                    ? 'bg-[#194d79] text-white'
                    : 'bg-white border border-[#e2e6ee] text-[#515f74]'
                }`}
              >
                {formatRoleLabel(m.member_role)}
              </span>
              {canManageMembers && members.length > 1 && onRemoveMember && (
                <button
                  type="button"
                  disabled={removingUserId === m.user_id}
                  aria-label={`Remove ${m.name}`}
                  onClick={() => setConfirmRemoveMember(m)}
                  className="text-[#8a96a8] hover:text-[#b42318] disabled:opacity-40 cursor-pointer ml-0.5 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>

        {canManageMembers && confirmRemoveMember && (
          <div className="rounded-lg border border-[#e7a9a2] bg-[#fffaf8] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#b42318]">
              Remove <span className="font-semibold">{confirmRemoveMember.name}</span> from this project?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={Boolean(removingUserId)}
                onClick={() => setConfirmRemoveMember(null)}
                className="px-2.5 py-1 rounded border border-[#d6dce6] bg-white text-[#515f74] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(removingUserId)}
                onClick={() => handleConfirmRemove(confirmRemoveMember.user_id)}
                className="px-2.5 py-1 rounded bg-[#b42318] text-white font-medium hover:bg-[#912018] disabled:opacity-60 cursor-pointer"
              >
                {removingUserId === confirmRemoveMember.user_id ? 'Removing...' : 'Confirm Remove'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Explicit project updates */}
      <div className="divide-y divide-[#eef0f5]">
        <div className="px-5 py-2 bg-[#fcfcfd] flex items-center justify-between gap-2">
          <h4 className="text-xs uppercase tracking-wider font-semibold text-[#515f74]">
            Project Updates{explicitList.length > 0 ? ` (${explicitList.length})` : ''}
          </h4>
        </div>
        {explicitList.length === 0 ? (
          <div className="px-5 py-4 text-xs text-[#8a96a8]">
            {generalList.length > 0
              ? 'No direct project updates logged yet.'
              : 'No team updates shared yet.'}
          </div>
        ) : (
          explicitList.map((item) => (
            <NoteRow
              key={item.id}
              item={item}
              badgeText={item.stage_label || item.label}
              noteWeekHrefBuilder={noteWeekHrefBuilder}
            />
          ))
        )}
      </div>

      {/* Secondary general collaborator context */}
      {generalList.length > 0 && (
        <div className="divide-y divide-[#eef0f5] border-t border-[#e2e6ee] bg-[#fafbfd]">
          <div className="px-5 py-2 bg-[#f4f6fa]/80 flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="text-xs uppercase tracking-wider font-semibold text-[#8a96a8]">
              Collaborator Overall Progress · General Context ({generalList.length})
            </h4>
            <span className="text-xs text-[#8a96a8]">Not directly tagged to this project</span>
          </div>
          {generalList.map((item) => (
            <NoteRow
              key={item.id}
              item={item}
              badgeText={overallLabel}
              noteWeekHrefBuilder={noteWeekHrefBuilder}
            />
          ))}
        </div>
      )}

      {((hasMore && (atNotesLimit || onLoadMoreNotes)) || notesError) && (
        <div className="px-5 py-3 border-t border-[#eef0f5] bg-[#fcfcfd] flex flex-col items-center gap-2">
          {notesError && (
            <p role="alert" className="text-xs text-[#b42318]">
              {notesError}
            </p>
          )}
          {hasMore && atNotesLimit ? (
            <p className="text-xs text-[#8a96a8]">
              Showing the latest {MAX_PROJECT_NOTES_LIMIT} notes
            </p>
          ) : (
            hasMore &&
            onLoadMoreNotes && (
              <button
                type="button"
                disabled={loadingMoreNotes}
                onClick={onLoadMoreNotes}
                className="px-3.5 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-xs font-medium text-[#376593] hover:border-[#194d79] hover:text-[#194d79] disabled:opacity-60 cursor-pointer transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
              >
                {loadingMoreNotes ? 'Loading older notes...' : 'Load older notes'}
              </button>
            )
          )}
        </div>
      )}
    </section>
  );
}
