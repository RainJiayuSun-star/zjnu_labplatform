import { useEffect, useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { projectsApi } from '../../api/projects.js';
import { UserAvatar } from '../../components/AccountMenu.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { weekShortLabel } from './StudentLayout.jsx';

export function getProgressStageLabel(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 'Not started';
  if (num < 30) return 'Early stage';
  if (num < 60) return 'In progress';
  if (num < 90) return 'Advanced';
  if (num < 100) return 'Wrapping up';
  return 'Complete';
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
                        disabled={idx === 0 || saving}
                        onClick={() => handleMove(idx, -1)}
                        aria-label={`Move ${s.name} up`}
                        className="hover:text-[#194d79] disabled:opacity-30 cursor-pointer px-1"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === stages.length - 1 || saving}
                        onClick={() => handleMove(idx, 1)}
                        aria-label={`Move ${s.name} down`}
                        className="hover:text-[#194d79] disabled:opacity-30 cursor-pointer px-1"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingIndex(idx);
                          setEditDraft({
                            name: s.name,
                            timeframe_label: s.timeframe_label || '',
                            status: s.status || 'PLANNED',
                          });
                        }}
                        className="hover:text-[#194d79] cursor-pointer px-1"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleDelete(idx)}
                        className="hover:text-[#b42318] cursor-pointer px-1"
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

      {/* Team Members Roster */}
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

      {/* Recent Team Updates */}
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

export default function ProjectBlueprint() {
  const { id } = useParams();
  const { isAdmin, isAlumni } = useAuth();
  const {
    backLink,
    directoryUsers,
    refreshProjects,
    cacheProjectDetail,
  } = useOutletContext();

  const [project, setProject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [progressDraft, setProgressDraft] = useState(0);
  const [savingProgress, setSavingProgress] = useState(false);

  const [editingHeader, setEditingHeader] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [thesisDraft, setThesisDraft] = useState('');
  const [proposalDraft, setProposalDraft] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaError, setMetaError] = useState('');

  const [savingStages, setSavingStages] = useState(false);
  const [savingRefs, setSavingRefs] = useState(false);
  const projectRef = useRef(null);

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
    setEditingHeader(false);

    projectsApi
      .get(id)
      .then((detail) => {
        if (!active) return;
        setProject(detail);
        setProgressDraft(detail.progress_value ?? 0);
        setTitleDraft(detail.title || '');
        setThesisDraft(detail.thesis || '');
        setProposalDraft(detail.proposal_note || '');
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

  if (loading) {
    return <div className="py-12 text-sm text-[#515f74]">Loading project blueprint...</div>;
  }

  if (error || !project) {
    return (
      <div className="space-y-4">
        <Link to={backLink.to} className="text-xs font-medium text-[#376593] hover:text-[#194d79]">
          ← Back to {backLink.label}
        </Link>
        <section className="bg-white rounded-xl border border-[#e7a9a2] p-6 text-sm text-[#b42318]">
          {error || 'Project not found.'}
        </section>
      </div>
    );
  }

  const canEdit = Boolean(project.can_edit && !isAlumni);
  const progressDirty = progressDraft !== (project.progress_value ?? 0);
  const isCompleted = project.status === 'COMPLETED';

  async function applyUpdatedDetail(updated) {
    setProject(updated);
    setProgressDraft(updated.progress_value ?? 0);
    setTitleDraft(updated.title || '');
    setThesisDraft(updated.thesis || '');
    setProposalDraft(updated.proposal_note || '');
    cacheProjectDetail(updated);
    await refreshProjects();
  }

  async function handleSaveProgress() {
    setSavingProgress(true);
    setMetaError('');
    try {
      const updated = await projectsApi.update(project.id, {
        progress_value: Number(progressDraft),
      });
      await applyUpdatedDetail(updated);
    } catch (err) {
      setMetaError(err?.message || 'Unable to update progress.');
    } finally {
      setSavingProgress(false);
    }
  }

  async function handleSaveMeta(e) {
    e.preventDefault();
    const trimmedTitle = titleDraft.trim();
    if (!trimmedTitle) {
      setMetaError('Project title is required.');
      return;
    }
    setSavingMeta(true);
    setMetaError('');
    try {
      const updated = await projectsApi.update(project.id, {
        title: trimmedTitle,
        thesis: thesisDraft.trim(),
        proposal_note: proposalDraft.trim(),
      });
      await applyUpdatedDetail(updated);
      setEditingHeader(false);
    } catch (err) {
      setMetaError(err?.message || 'Unable to save project details.');
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleSaveStages(nextStages) {
    const projectId = projectRef.current?.id || project.id;
    setSavingStages(true);
    try {
      const savedStages = await projectsApi.replaceStages(projectId, nextStages);
      commitProjectUpdate((prev) => ({ ...prev, stages: savedStages }));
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
      };
    });
    await refreshProjects();
  }

  return (
    <div className="space-y-5">
      <div>
        <Link to={backLink.to} className="text-xs font-medium text-[#376593] hover:text-[#194d79]">
          ← Back to {backLink.label}
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
            {project.title}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <StatusPill status={project.status} variant="badge" />
            {!canEdit && !isAlumni && (
              <span className="px-2 py-0.5 rounded-full bg-[#f1f3f7] text-[#515f74] border border-[#dce2ec]">
                Read-only
              </span>
            )}
            {project.lead_names && (
              <span className="text-[#515f74]">Lead: {project.lead_names}</span>
            )}
          </div>
        </div>
      </div>

      {/* Progress Bar & Manual Slider (Members only, zero % text) */}
      <section className="bg-white rounded-xl border border-[#e2e6ee] p-5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[#1c2430]">Overall Stage Progress</span>
          <span className="text-[#515f74]">{getProgressStageLabel(canEdit ? progressDraft : project.progress_value)}</span>
        </div>

        <div
          className="w-full h-2 rounded-full bg-[#e8ecf2] overflow-hidden"
          role="progressbar"
          aria-valuenow={canEdit ? progressDraft : project.progress_value}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${project.title} progress bar`}
        >
          <div
            className={`h-full rounded-full transition-all duration-200 ${
              isCompleted ? 'bg-[#1f6b3b]' : 'bg-[#376593]'
            }`}
            style={{ width: `${Math.max(0, Math.min(100, Number(canEdit ? progressDraft : project.progress_value) || 0))}%` }}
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
        )}
        {metaError && <p className="text-xs text-[#b42318]">{metaError}</p>}
      </section>

      {/* Thesis & Proposal */}
      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3 text-xs">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
            Current Thesis / Research Question
          </h3>
          {canEdit && !editingHeader && (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(project.title || '');
                setThesisDraft(project.thesis || '');
                setProposalDraft(project.proposal_note || '');
                setEditingHeader(true);
              }}
              className="text-[#194d79] font-medium hover:underline cursor-pointer"
            >
              Edit
            </button>
          )}
        </div>

        {canEdit && editingHeader ? (
          <form onSubmit={handleSaveMeta} className="space-y-3">
            <div className="space-y-1">
              <label className="block font-medium text-[#515f74]" htmlFor="bp-title">
                Project Title
              </label>
              <input
                id="bp-title"
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm text-[#1c2430] focus:outline-none focus:border-[#194d79]"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-[#515f74]" htmlFor="bp-thesis">
                Research Question / Thesis
              </label>
              <textarea
                id="bp-thesis"
                rows={3}
                value={thesisDraft}
                onChange={(e) => setThesisDraft(e.target.value)}
                className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-sm text-[#1c2430] leading-relaxed focus:outline-none focus:border-[#194d79] resize-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-[#515f74]" htmlFor="bp-proposal">
                Proposal &amp; Notes
              </label>
              <textarea
                id="bp-proposal"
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
                  setEditingHeader(false);
                  setMetaError('');
                }}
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
            <div className="pt-2.5 border-t border-[#eef0f5] text-[#515f74] leading-relaxed">
              <span className="font-semibold text-[#1c2430]">Proposal &amp; Notes:</span>{' '}
              {project.proposal_note || 'No proposal notes yet.'}
            </div>
          </>
        )}
      </section>

      <ProjectStagesSection
        stages={project.stages || []}
        canEdit={canEdit}
        saving={savingStages}
        onSaveStages={handleSaveStages}
      />

      <ProjectReferencesSection
        references={project.references || []}
        canEdit={canEdit}
        saving={savingRefs}
        onAddReference={handleAddReference}
        onDeleteReference={handleDeleteReference}
      />

      <ProjectCollaborationSection
        members={project.members || []}
        teamNotes={project.team_notes || []}
        canEdit={canEdit}
        canManageMembers={Boolean(isAdmin && !isAlumni)}
        isAdmin={isAdmin}
        directoryUsers={directoryUsers}
        onInviteMember={handleInviteMember}
        onRemoveMember={handleRemoveMember}
      />
    </div>
  );
}
