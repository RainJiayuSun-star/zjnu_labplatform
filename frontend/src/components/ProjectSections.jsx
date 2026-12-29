import { useState } from 'react';
import { UserAvatar } from './AccountMenu.jsx';
import StatusPill from './StatusPill.jsx';
import { weekShortLabel } from '../utils/dates.js';

export function getProgressStageLabel(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 'Not started';
  if (num < 30) return 'Early stage';
  if (num < 60) return 'In progress';
  if (num < 90) return 'Advanced';
  if (num < 100) return 'Wrapping up';
  return 'Complete';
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

export function ProjectProgressCard({
  title,
  status,
  progressValue,
  progressDraft,
  canEdit = false,
  saving = false,
  error = '',
  onChangeDraft,
  onSave,
}) {
  const displayed = canEdit ? progressDraft : progressValue;
  const clamped = Math.max(0, Math.min(100, Number(displayed) || 0));
  const progressDirty = canEdit && Number(progressDraft) !== Number(progressValue ?? 0);
  const isCompleted = status === 'COMPLETED';

  return (
    <section className="bg-white rounded-xl border border-[#e2e6ee] p-5 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-[#1c2430]">Overall Stage Progress</span>
        <span className="text-[#515f74]">{getProgressStageLabel(displayed)}</span>
      </div>

      <div
        className="w-full h-2 rounded-full bg-[#e8ecf2] overflow-hidden"
        role="progressbar"
        aria-valuenow={displayed}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${title} progress`}
      >
        <div
          className={`h-full rounded-full transition-all duration-200 ${
            isCompleted ? 'bg-[#1f6b3b]' : 'bg-[#376593]'
          }`}
          style={{ width: `${clamped}%` }}
        />
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={progressDraft}
            aria-label="Project progress"
            aria-valuetext={getProgressStageLabel(progressDraft)}
            onChange={(e) => onChangeDraft?.(Number(e.target.value))}
            className="flex-1 min-w-[160px] accent-[#194d79] cursor-pointer"
          />
          {progressDirty && (
            <button
              type="button"
              disabled={saving}
              onClick={onSave}
              className="academic-blue px-3 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Progress'}
            </button>
          )}
        </div>
      )}
      {error && <p className="text-xs text-[#b42318]">{error}</p>}
    </section>
  );
}

export function ProjectMetaCard({
  heading = 'Research Question',
  thesisLabel = 'Research Question / Thesis',
  idPrefix = 'proj',
  project,
  canEdit = false,
  saving = false,
  onSave,
}) {
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(project?.title || '');
  const [thesisDraft, setThesisDraft] = useState(project?.thesis || '');
  const [proposalDraft, setProposalDraft] = useState(project?.proposal_note || '');
  const [localError, setLocalError] = useState('');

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
            className="text-[#194d79] font-medium hover:underline cursor-pointer"
          >
            Edit
          </button>
        )}
      </div>

      {canEdit && editing ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          {localError && <p className="text-xs text-[#b42318]">{localError}</p>}
          <div className="space-y-1">
            <label htmlFor={`${idPrefix}-title`} className="block font-medium text-[#515f74]">
              Project Title
            </label>
            <input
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
              className="px-3 py-1.5 rounded-lg border border-[#d6dce6] text-[#515f74] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="academic-blue px-3.5 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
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
  stages = [],
  canEdit = false,
  saving = false,
  onSaveStages,
}) {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTimeframe, setNewTimeframe] = useState('');
  const [newStatus, setNewStatus] = useState('PLANNED');
  const [editingIndex, setEditingIndex] = useState(null);
  const [editDraft, setEditDraft] = useState({ name: '', timeframe_label: '', status: 'PLANNED' });
  const [error, setError] = useState('');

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

  async function handleDelete(idx) {
    const next = stages.filter((_, i) => i !== idx);
    await commitStages(next);
  }

  async function handleMove(idx, delta) {
    const target = idx + delta;
    if (target < 0 || target >= stages.length) return;
    const next = [...stages];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    await commitStages(next);
  }

  const siblingLocked = editingIndex !== null;

  return (
    <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3 text-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
          Procedures &amp; Stages
        </h3>
        {canEdit && !adding && (
          <button
            type="button"
            onClick={() => {
              setAdding(true);
              setError('');
            }}
            className="text-[#194d79] font-medium hover:underline cursor-pointer"
          >
            + Add Stage / Loop
          </button>
        )}
      </div>

      {error && <p className="text-xs text-[#b42318]">{error}</p>}

      {stages.length === 0 ? (
        <p className="text-xs text-[#8a96a8]">No stages defined yet.</p>
      ) : (
        <div className="divide-y divide-[#eef0f5] -my-2">
          {stages.map((s, idx) => {
            if (canEdit && editingIndex === idx) {
              return (
                <div key={s.id || idx} className="py-3 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      aria-label="Stage name"
                      value={editDraft.name}
                      onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))}
                      className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
                    />
                    <input
                      type="text"
                      aria-label="Stage timeframe"
                      value={editDraft.timeframe_label}
                      onChange={(e) =>
                        setEditDraft((d) => ({ ...d, timeframe_label: e.target.value }))
                      }
                      placeholder="e.g., Sep – Dec 2026"
                      className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
                    />
                    <select
                      aria-label="Stage status"
                      value={editDraft.status}
                      onChange={(e) => setEditDraft((d) => ({ ...d, status: e.target.value }))}
                      className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
                    >
                      <option value="PLANNED">Planned</option>
                      <option value="ACTIVE">Active</option>
                      <option value="DONE">Done</option>
                    </select>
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

            return (
              <div key={s.id || idx} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[#1c2430]">{s.name}</span>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {s.timeframe_label && (
                    <span className="font-mono text-[#515f74]">{s.timeframe_label}</span>
                  )}
                  <StatusPill status={s.status} variant="badge" />
                  {canEdit && (
                    <div className="flex items-center gap-1 ml-1 text-[#8a96a8]">
                      <button
                        type="button"
                        disabled={idx === 0 || saving || siblingLocked}
                        onClick={() => handleMove(idx, -1)}
                        aria-label={`Move ${s.name} up`}
                        className="hover:text-[#194d79] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer px-1"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === stages.length - 1 || saving || siblingLocked}
                        onClick={() => handleMove(idx, 1)}
                        aria-label={`Move ${s.name} down`}
                        className="hover:text-[#194d79] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer px-1"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        disabled={saving || siblingLocked}
                        onClick={() => {
                          setEditingIndex(idx);
                          setEditDraft({
                            name: s.name,
                            timeframe_label: s.timeframe_label || '',
                            status: s.status || 'PLANNED',
                          });
                        }}
                        className="hover:text-[#194d79] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer px-1"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={saving || siblingLocked}
                        onClick={() => handleDelete(idx)}
                        className="hover:text-[#b42318] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer px-1"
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

      {canEdit && adding && (
        <form onSubmit={handleAdd} className="pt-3 border-t border-[#eef0f5] space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Stage name (e.g., Pilot Runs)"
              aria-label="New stage name"
              className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
            />
            <input
              type="text"
              value={newTimeframe}
              onChange={(e) => setNewTimeframe(e.target.value)}
              placeholder="Timeframe (optional)"
              aria-label="New stage timeframe"
              className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
            />
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value)}
              aria-label="New stage status"
              className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
            >
              <option value="PLANNED">Planned</option>
              <option value="ACTIVE">Active</option>
              <option value="DONE">Done</option>
            </select>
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
  onAddReference,
  onDeleteReference,
}) {
  const [adding, setAdding] = useState(false);
  const [citation, setCitation] = useState('');
  const [url, setUrl] = useState('');
  const [removingId, setRemovingId] = useState(null);
  const [error, setError] = useState('');

  async function handleDelete(refId) {
    if (removingId || !onDeleteReference) return;
    setRemovingId(refId);
    setError('');
    try {
      await onDeleteReference(refId);
    } catch (err) {
      setError(err?.message || 'Unable to remove reference.');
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
              setError('');
            }}
            className="text-[#194d79] font-medium hover:underline cursor-pointer"
          >
            + Add Reference
          </button>
        )}
      </div>

      {error && <p className="text-xs text-[#b42318]">{error}</p>}

      {references.length === 0 ? (
        <p className="text-xs text-[#8a96a8]">No references logged yet.</p>
      ) : (
        <ul className="divide-y divide-[#eef0f5] -my-2">
          {references.map((ref) => {
            const href = safeExternalUrl(ref.url);
            return (
              <li key={ref.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="text-[#515f74] leading-relaxed min-w-0">
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#194d79] hover:underline"
                    >
                      {ref.citation_text}
                    </a>
                  ) : (
                    ref.citation_text
                  )}
                </div>
                {canEdit && onDeleteReference && (
                  <button
                    type="button"
                    disabled={saving || removingId === ref.id}
                    onClick={() => handleDelete(ref.id)}
                    className="shrink-0 text-[#8a96a8] hover:text-[#b42318] disabled:opacity-50 cursor-pointer"
                  >
                    {removingId === ref.id ? 'Removing...' : 'Remove'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && adding && (
        <form onSubmit={handleAdd} className="pt-3 border-t border-[#eef0f5] space-y-2.5">
          <input
            type="text"
            value={citation}
            onChange={(e) => setCitation(e.target.value)}
            placeholder="Authors (Year) — Title (Journal)"
            aria-label="Citation text"
            className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
          />
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Optional link (https://...)"
            aria-label="Reference URL"
            className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79]"
          />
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

export function ProjectCollaborationSection({
  title = 'Collaboration & Team Activity',
  overallLabel = 'Shared overall update',
  members = [],
  teamNotes = [],
  canEdit = false,
  canManageMembers = false,
  isAdmin = false,
  directoryUsers = [],
  onInviteMember,
  onRemoveMember,
}) {
  const [inviting, setInviting] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [memberRole, setMemberRole] = useState('COLLABORATOR');
  const [saving, setSaving] = useState(false);
  const [removingUserId, setRemovingUserId] = useState(null);
  const [error, setError] = useState('');

  async function handleRemove(userId) {
    if (removingUserId || !onRemoveMember) return;
    setRemovingUserId(userId);
    setError('');
    try {
      await onRemoveMember(userId);
    } catch (err) {
      setError(err?.message || 'Unable to remove collaborator.');
    } finally {
      setRemovingUserId(null);
    }
  }

  const existingIds = new Set(members.map((m) => m.user_id));
  const candidates = directoryUsers.filter((u) => !existingIds.has(u.id));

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
              setError('');
            }}
            className="px-3 py-1.5 rounded-lg border border-[#c7d9ea] bg-[#eef4f9] text-xs font-medium text-[#194d79] hover:bg-[#194d79] hover:text-white transition cursor-pointer"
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
          {error && <p className="text-[#b42318]">{error}</p>}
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
                {candidates.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.email})
                  </option>
                ))}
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
        <div className="px-5 py-2.5 border-b border-[#eef0f5] bg-[#fffaf8] text-xs text-[#b42318]">
          {error}
        </div>
      )}

      <div className="px-5 py-3.5 border-b border-[#eef0f5] flex flex-wrap gap-2.5">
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
                onClick={() => handleRemove(m.user_id)}
                className="text-[#8a96a8] hover:text-[#b42318] disabled:opacity-40 cursor-pointer ml-0.5"
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="divide-y divide-[#eef0f5]">
        <div className="px-5 py-2 bg-[#fcfcfd] text-xs uppercase tracking-wider font-semibold text-[#8a96a8]">
          Recent Team Updates
        </div>
        {teamNotes.length === 0 ? (
          <div className="px-5 py-4 text-xs text-[#8a96a8]">
            No team updates shared yet.
          </div>
        ) : (
          teamNotes.map((item) => (
            <div key={item.id} className="px-5 py-3.5 flex items-start gap-3 text-xs">
              <UserAvatar
                user={{ name: item.author_name, avatar_url: item.author_avatar_url }}
                size="sm"
                className="w-7 h-7 mt-0.5"
              />
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-[#1c2430]">{item.author_name}</span>
                    <span className="text-[#8a96a8] ml-1.5">{weekShortLabel(item.week_key)}</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[#f2f4f8] text-[#376593]">
                    {item.kind === 'overall_progress'
                      ? overallLabel
                      : item.stage_label || item.label}
                  </span>
                </div>
                <p className="text-[#515f74] leading-relaxed">{item.body_text}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
