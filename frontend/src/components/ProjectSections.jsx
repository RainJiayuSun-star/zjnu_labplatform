import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/I18nContext.jsx';
import { UserAvatar } from './AccountMenu.jsx';
import SegmentedProgressBar from './SegmentedProgressBar.jsx';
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

function formatRoleLabel(role, t) {
  if (role === 'LEAD') return t('projects.roleLead');
  if (role === 'ADMIN') return t('projects.roleAdmin');
  return t('projects.roleCollaborator');
}

export function ProjectMetaCard({
  heading,
  thesisLabel,
  idPrefix = 'proj',
  project,
  canEdit = false,
  saving = false,
  editRequestKey = 0,
  onDirtyChange,
  onSave,
}) {
  const { t } = useI18n();
  const resolvedHeading = heading || t('projects.thesis');
  const resolvedThesisLabel = thesisLabel || t('projects.thesisLabel');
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
        <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
          {resolvedHeading}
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
            {t('common.edit')}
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
              {t('projects.projectTitle')}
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
              {resolvedThesisLabel}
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
              {t('projects.proposalAndNotes')}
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
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="academic-blue px-3.5 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
            >
              {saving ? t('common.saving') : t('projects.saveDetails')}
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="text-sm text-[#1c2430] leading-relaxed">
            {project?.thesis || t('projects.noThesisYet')}
          </p>
          <div className="pt-2.5 border-t border-[#eef0f5] text-[#515f74] leading-relaxed">
            <span className="font-semibold text-[#1c2430]">{t('projects.proposalAndNotes')}:</span>{' '}
            {project?.proposal_note || t('projects.noProposalYet')}
          </div>
        </>
      )}
    </section>
  );
}

const STAGE_STATUS_ORDER = ['PLANNED', 'ACTIVE', 'DONE'];

const STAGE_STATUS_META = {
  PLANNED: {
    label: 'Planned',
    pillClass: 'bg-[#e8ecf2] text-[#515f74] hover:bg-[#dce2ec]',
  },
  ACTIVE: {
    label: 'Active',
    pillClass: 'bg-[#e6f0fa] text-[#194d79] hover:bg-[#d6e5f5]',
  },
  DONE: {
    label: 'Done',
    pillClass: 'bg-[#e5f3ea] text-[#1f6b3b] hover:bg-[#d4ebd9]',
  },
};

function DragGripIcon() {
  return (
    <svg
      viewBox="0 0 12 16"
      className="w-3 h-4"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle cx="3.5" cy="3" r="1.25" />
      <circle cx="8.5" cy="3" r="1.25" />
      <circle cx="3.5" cy="8" r="1.25" />
      <circle cx="8.5" cy="8" r="1.25" />
      <circle cx="3.5" cy="13" r="1.25" />
      <circle cx="8.5" cy="13" r="1.25" />
    </svg>
  );
}

function ChevronDownIcon({ className = '' }) {
  return (
    <svg
      viewBox="0 0 12 12"
      className={`w-3 h-3 shrink-0 ${className}`.trim()}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 4.5L6 7.5L9 4.5" />
    </svg>
  );
}

function StageStatusDropdown({ value, ariaLabel, disabled = false, onChange }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const current = STAGE_STATUS_META[value] ? value : 'PLANNED';
  const meta = STAGE_STATUS_META[current];
  const labelFor = (statusKey) => t(`status.${statusKey}`);

  useEffect(() => {
    if (!open) return undefined;
    function handleOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    function handleEscape(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((cur) => !cur)}
        className={`inline-flex items-center justify-center gap-1.5 min-w-[6.25rem] h-9 px-4 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79] ${meta.pillClass}`}
      >
        <span>{labelFor(current)}</span>
        <ChevronDownIcon className={open ? 'rotate-180 transition-transform' : 'transition-transform'} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute right-0 top-full mt-1.5 min-w-[7rem] rounded-xl border border-[#e2e6ee] bg-white p-1 shadow-lg z-30"
        >
          {STAGE_STATUS_ORDER.map((statusKey) => {
            const selected = statusKey === current;
            return (
              <button
                key={statusKey}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  setOpen(false);
                  if (statusKey !== current) onChange(statusKey);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#f5f7fb] text-[#1c2430]'
                    : 'text-[#515f74] hover:bg-[#f5f7fb] hover:text-[#1c2430]'
                }`}
              >
                <span>{labelFor(statusKey)}</span>
                {selected && (
                  <span className="text-[#194d79]" aria-hidden="true">
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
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
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTimeframe, setNewTimeframe] = useState('');
  const [newStatus, setNewStatus] = useState('PLANNED');
  const [editingField, setEditingField] = useState(null); // { idx, field: 'name' | 'timeframe' }
  const [fieldDraft, setFieldDraft] = useState('');
  const [confirmRemoveIndex, setConfirmRemoveIndex] = useState(null);
  const [draggingIndex, setDraggingIndex] = useState(null);
  const [dropTargetIndex, setDropTargetIndex] = useState(null);
  const [error, setError] = useState('');

  const inlineInputRef = useRef(null);
  const newNameInputRef = useRef(null);
  const handleRefs = useRef([]);
  const pendingFocusHandleKeyRef = useRef(null);

  useEffect(() => {
    if (!canEdit) {
      setAdding(false);
      setEditingField(null);
      setConfirmRemoveIndex(null);
      setDraggingIndex(null);
      setDropTargetIndex(null);
      setError('');
    }
  }, [canEdit]);

  useEffect(() => {
    if (editingField) {
      inlineInputRef.current?.focus();
      inlineInputRef.current?.select?.();
    }
  }, [editingField]);

  useEffect(() => {
    if (adding) {
      newNameInputRef.current?.focus();
    }
  }, [adding]);

  useEffect(() => {
    const key = pendingFocusHandleKeyRef.current;
    if (key === null) return;
    const targetIdx = stages.findIndex((s, i) => (s.id || `idx-${i}`) === key);
    if (targetIdx >= 0 && handleRefs.current[targetIdx]) {
      handleRefs.current[targetIdx].focus();
    }
    pendingFocusHandleKeyRef.current = null;
  }, [stages]);

  const hasUnsavedStageDraft =
    (adding && (newName.trim() !== '' || newTimeframe.trim() !== '')) || editingField !== null;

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

  function startInlineEdit(idx, field) {
    if (!canEdit || saving) return;
    const stage = stages[idx];
    if (!stage) return;
    setConfirmRemoveIndex(null);
    setAdding(false);
    setError('');
    setFieldDraft(field === 'name' ? stage.name || '' : stage.timeframe_label || '');
    setEditingField({ idx, field });
  }

  function cancelInlineEdit() {
    setEditingField(null);
    setFieldDraft('');
    setError('');
  }

  async function saveInlineEdit(idx, field) {
    const stage = stages[idx];
    if (!stage) {
      cancelInlineEdit();
      return;
    }
    const cleaned = fieldDraft.trim();
    if (field === 'name') {
      if (!cleaned) {
        setError('Stage name is required.');
        return;
      }
      if (cleaned === (stage.name || '')) {
        cancelInlineEdit();
        return;
      }
      const next = stages.map((s, i) => (i === idx ? { ...s, name: cleaned } : s));
      const ok = await commitStages(next);
      if (ok) cancelInlineEdit();
      return;
    }
    if (cleaned === (stage.timeframe_label || '')) {
      cancelInlineEdit();
      return;
    }
    const next = stages.map((s, i) => (i === idx ? { ...s, timeframe_label: cleaned } : s));
    const ok = await commitStages(next);
    if (ok) cancelInlineEdit();
  }

  async function handleChangeStatus(idx, nextStatus) {
    if (!canEdit || saving) return;
    const stage = stages[idx];
    if (!stage || stage.status === nextStatus) return;
    setConfirmRemoveIndex(null);
    const next = stages.map((s, i) => (i === idx ? { ...s, status: nextStatus } : s));
    await commitStages(next);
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

  async function handleConfirmDelete(idx) {
    const next = stages.filter((_, i) => i !== idx);
    const ok = await commitStages(next);
    if (ok) setConfirmRemoveIndex(null);
  }

  async function handleMove(idx, delta) {
    const target = idx + delta;
    if (target < 0 || target >= stages.length) return;
    const moved = stages[idx];
    pendingFocusHandleKeyRef.current = moved?.id || `idx-${target}`;
    const next = [...stages];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    await commitStages(next);
  }

  async function handleReorderDrop(fromIdx, toIdx) {
    setDraggingIndex(null);
    setDropTargetIndex(null);
    if (fromIdx === null || fromIdx === undefined || fromIdx === toIdx) return;
    if (fromIdx < 0 || fromIdx >= stages.length || toIdx < 0 || toIdx >= stages.length) return;
    const next = [...stages];
    const [item] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, item);
    await commitStages(next);
  }

  return (
    <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3 text-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
          {t('projects.stages')}
        </h3>
      </div>

      {/* Segmented stage-led progress bar (one segment per stage) */}
      <SegmentedProgressBar
        stages={stages}
        progressValue={clamped}
        completed={isCompleted}
        ariaLabel={title ? `${title} progress` : 'Project progress'}
        size="md"
      />

      {error && (
        <p role="alert" className="text-xs text-[#b42318]">
          {error}
        </p>
      )}

      {stages.length === 0 && !adding ? (
        <p className="text-xs text-[#8a96a8]">{t('projects.noStagesYet')}</p>
      ) : (
        <div className="space-y-2">
          {stages.map((s, idx) => {
            const stageStatus = STAGE_STATUS_META[s.status] ? s.status : 'PLANNED';
            const statusMeta = STAGE_STATUS_META[stageStatus];
            const isActiveStage = stageStatus === 'ACTIVE';
            const isEditingName = editingField?.idx === idx && editingField?.field === 'name';
            const isEditingTime = editingField?.idx === idx && editingField?.field === 'timeframe';
            const isDragging = draggingIndex === idx;
            const isDropTarget =
              dropTargetIndex === idx && draggingIndex !== null && draggingIndex !== idx;
            const isConfirmingRemove = canEdit && confirmRemoveIndex === idx;

            return (
              <div
                key={s.id || idx}
                onDragOver={(e) => {
                  if (!canEdit || draggingIndex === null || draggingIndex === idx) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDropTargetIndex(idx);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget) && dropTargetIndex === idx) {
                    setDropTargetIndex(null);
                  }
                }}
                onDrop={(e) => {
                  if (!canEdit) return;
                  e.preventDefault();
                  const raw = e.dataTransfer?.getData?.('text/plain');
                  const parsedFrom =
                    raw !== undefined && raw !== '' && Number.isFinite(Number(raw))
                      ? Number(raw)
                      : draggingIndex;
                  handleReorderDrop(parsedFrom, idx);
                }}
                className={`rounded-xl bg-[#f5f7fb] px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 transition-opacity ${
                  isDragging ? 'opacity-50' : ''
                } ${isDropTarget ? 'outline-2 outline-[#194d79] outline-offset-1' : ''}`}
              >
                <div className="flex-1 min-w-[10rem] space-y-0.5">
                  {canEdit && isEditingName ? (
                    <input
                      ref={inlineInputRef}
                      type="text"
                      aria-label="Stage name"
                      value={fieldDraft}
                      onChange={(e) => setFieldDraft(e.target.value)}
                      onBlur={() => saveInlineEdit(idx, 'name')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          saveInlineEdit(idx, 'name');
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelInlineEdit();
                        }
                      }}
                      className={`block w-full rounded-md border border-[#194d79] bg-white px-2 py-0.5 -mx-2 text-[14px] leading-snug text-[#1c2430] focus:outline-none ${
                        isActiveStage ? 'font-bold' : stageStatus === 'DONE' ? 'font-normal' : 'font-medium'
                      }`}
                    />
                  ) : canEdit ? (
                    <button
                      type="button"
                      onClick={() => startInlineEdit(idx, 'name')}
                      title="Click to edit stage name"
                      className={`block w-full max-w-full text-left rounded-md border border-transparent px-2 py-0.5 -mx-2 text-[14px] leading-snug hover:text-[#194d79] cursor-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#194d79] ${
                        isActiveStage
                          ? 'font-bold text-[#1c2430]'
                          : stageStatus === 'DONE'
                            ? 'font-normal text-[#515f74]'
                            : 'font-medium text-[#1c2430]'
                      }`}
                    >
                      {s.name}
                    </button>
                  ) : (
                    <div
                      className={`px-2 py-0.5 -mx-2 border border-transparent text-[14px] leading-snug ${
                        isActiveStage
                          ? 'font-bold text-[#1c2430]'
                          : stageStatus === 'DONE'
                            ? 'font-normal text-[#515f74]'
                            : 'font-medium text-[#1c2430]'
                      }`}
                    >
                      {s.name}
                    </div>
                  )}

                  {canEdit && isEditingTime ? (
                    <input
                      ref={inlineInputRef}
                      type="text"
                      aria-label="Stage timeframe"
                      value={fieldDraft}
                      placeholder="e.g., Sep – Dec 2026"
                      onChange={(e) => setFieldDraft(e.target.value)}
                      onBlur={() => saveInlineEdit(idx, 'timeframe')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          saveInlineEdit(idx, 'timeframe');
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelInlineEdit();
                        }
                      }}
                      className="block w-full max-w-[14rem] rounded-md border border-[#194d79] bg-white px-2 py-0.5 -mx-2 text-xs leading-snug font-mono text-[#515f74] focus:outline-none"
                    />
                  ) : canEdit ? (
                    <button
                      type="button"
                      onClick={() => startInlineEdit(idx, 'timeframe')}
                      title="Click to edit timeframe"
                      className={`block max-w-[14rem] text-left rounded-md border border-transparent px-2 py-0.5 -mx-2 text-xs leading-snug hover:text-[#194d79] cursor-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#194d79] ${
                        s.timeframe_label
                          ? 'font-mono text-[#515f74]'
                          : 'text-[#8a96a8]'
                      }`}
                    >
                      {s.timeframe_label || t('projects.addTimeframe')}
                    </button>
                  ) : (
                    s.timeframe_label && (
                      <div className="px-2 py-0.5 -mx-2 border border-transparent text-xs leading-snug font-mono text-[#515f74]">
                        {s.timeframe_label}
                      </div>
                    )
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {canEdit ? (
                    <StageStatusDropdown
                      value={stageStatus}
                      disabled={saving}
                      ariaLabel={`${s.name} status: ${statusMeta.label}`}
                      onChange={(nextStatus) => handleChangeStatus(idx, nextStatus)}
                    />
                  ) : (
                    <StatusPill status={stageStatus} variant="badge" />
                  )}

                  {canEdit && (
                    <>
                      {isConfirmingRemove ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => setConfirmRemoveIndex(null)}
                            className="inline-flex items-center justify-center h-9 px-4 rounded-full border border-[#d6dce6] bg-white text-[#515f74] font-medium hover:bg-[#f9f9fd] cursor-pointer disabled:opacity-60"
                          >
                            {t('common.cancel')}
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleConfirmDelete(idx)}
                            className="inline-flex items-center justify-center h-9 px-4 rounded-full bg-[#b42318] text-white font-medium hover:bg-[#912018] cursor-pointer disabled:opacity-60"
                          >
                            {saving ? t('projects.removing') : t('projects.confirmRemove')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            cancelInlineEdit();
                            setAdding(false);
                            setConfirmRemoveIndex(idx);
                          }}
                          aria-label={`Remove ${s.name}`}
                          className="inline-flex items-center justify-center h-9 px-4 rounded-full font-medium text-[#515f74] hover:bg-[#fdecea] hover:text-[#b42318] transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
                        >
                          {t('common.remove')}
                        </button>
                      )}

                      <button
                        ref={(el) => {
                          handleRefs.current[idx] = el;
                        }}
                        type="button"
                        draggable={!saving}
                        disabled={saving}
                        aria-label={`Reorder ${s.name}`}
                        title="Drag or use Up/Down arrows to reorder"
                        onDragStart={(e) => {
                          setConfirmRemoveIndex(null);
                          cancelInlineEdit();
                          setDraggingIndex(idx);
                          if (e.dataTransfer) {
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', String(idx));
                          }
                        }}
                        onDragEnd={() => {
                          setDraggingIndex(null);
                          setDropTargetIndex(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowUp' && idx > 0) {
                            e.preventDefault();
                            handleMove(idx, -1);
                          } else if (e.key === 'ArrowDown' && idx < stages.length - 1) {
                            e.preventDefault();
                            handleMove(idx, 1);
                          }
                        }}
                        className="p-1 rounded text-[#8a96a8] hover:text-[#1c2430] cursor-grab active:cursor-grabbing touch-none disabled:opacity-30 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
                      >
                        <DragGripIcon />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {canEdit && (adding ? (
        <form
          onSubmit={handleAdd}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              setAdding(false);
              setError('');
            }
          }}
          className="rounded-xl bg-[#f5f7fb] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex-1 min-w-[12rem] space-y-1.5">
            <input
              ref={newNameInputRef}
              id="stage-new-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('projects.stageNamePlaceholder')}
              aria-label="New stage name"
              className="w-full rounded-md border border-[#d6dce6] bg-white px-2.5 py-1 text-[14px] font-medium text-[#1c2430] focus:outline-none focus:border-[#194d79]"
            />
            <input
              id="stage-new-time"
              type="text"
              value={newTimeframe}
              onChange={(e) => setNewTimeframe(e.target.value)}
              placeholder={t('projects.timeframePlaceholder')}
              aria-label="New stage timeframe"
              className="w-full max-w-[16rem] rounded-md border border-[#d6dce6] bg-white px-2.5 py-1 text-xs font-mono text-[#515f74] focus:outline-none focus:border-[#194d79]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <StageStatusDropdown
              value={newStatus}
              disabled={saving}
              ariaLabel={`New stage status: ${STAGE_STATUS_META[newStatus].label}`}
              onChange={(nextStatus) => setNewStatus(nextStatus)}
            />
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setError('');
              }}
              className="inline-flex items-center justify-center h-9 px-4 rounded-full border border-[#d6dce6] bg-white text-[#515f74] font-medium hover:bg-[#f9f9fd] cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="academic-blue inline-flex items-center justify-center h-9 px-4 rounded-full font-medium cursor-pointer disabled:opacity-60"
            >
              {t('projects.addStage')}
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            cancelInlineEdit();
            setConfirmRemoveIndex(null);
            setAdding(true);
            setError('');
          }}
          className="w-full rounded-xl border border-dashed border-[#d6dce6] px-4 py-2.5 text-left text-xs font-medium text-[#515f74] hover:border-[#194d79] hover:text-[#194d79] hover:bg-[#f5f7fb]/60 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
        >
          + {t('projects.addStage')}
        </button>
      ))}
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
  const { t } = useI18n();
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
        <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
          {t('projects.literatureReviewed')}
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
            {t('projects.addReference')}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs text-[#b42318]">
          {error}
        </p>
      )}

      {references.length === 0 ? (
        <p className="text-xs text-[#8a96a8]">{t('projects.noReferencesYet')}</p>
      ) : (
        <ul className="divide-y divide-[#eef0f5] -my-2">
          {references.map((ref) => {
            const href = safeExternalUrl(ref.url);
            const confirming = canEdit && confirmRemoveId === ref.id;
            return (
              <li
                key={ref.id}
                className="py-2.5 flex items-start justify-between gap-3"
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
                      <span aria-hidden="true" className="inline-block text-xs opacity-80">
                        ↗
                      </span>
                    </a>
                  ) : (
                    ref.citation_text
                  )}
                </div>
                {canEdit && onDeleteReference && (
                  confirming ? (
                    <div className="inline-flex items-center gap-1.5 shrink-0 -my-0.5">
                      <button
                        type="button"
                        disabled={removingId === ref.id}
                        onClick={() => setConfirmRemoveId(null)}
                        className="px-2 py-0.5 rounded border border-[#d6dce6] bg-white text-[#515f74] leading-tight cursor-pointer"
                      >
                        {t('common.cancel')}
                      </button>
                      <button
                        type="button"
                        disabled={saving || removingId === ref.id}
                        onClick={() => handleConfirmDelete(ref.id)}
                        className="px-2 py-0.5 rounded bg-[#b42318] text-white font-medium hover:bg-[#912018] disabled:opacity-50 cursor-pointer"
                      >
                        {removingId === ref.id ? t('projects.removing') : t('projects.confirmRemove')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={saving || removingId === ref.id}
                      onClick={() => setConfirmRemoveId(ref.id)}
                      className="shrink-0 text-[#8a96a8] hover:text-[#b42318] disabled:opacity-50 cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
                    >
                      {t('common.remove')}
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
              {t('projects.citation')}
            </label>
            <textarea
              id="ref-citation-input"
              rows={2}
              value={citation}
              onChange={(e) => setCitation(e.target.value)}
              placeholder={t('projects.citationPlaceholder')}
              aria-label="Citation text"
              className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#194d79] resize-y"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="ref-url-input" className="block font-medium text-[#515f74]">
              {t('projects.urlOptional')}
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
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="academic-blue px-3 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
            >
              {t('projects.addReference').replace(/^\+\s*/, '')}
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
  title,
  overallLabel,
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
  onUpdateMemberRole,
}) {
  const { t } = useI18n();
  const resolvedTitle = title || t('projects.collaborationHeading');
  const [inviting, setInviting] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [memberRole, setMemberRole] = useState('COLLABORATOR');
  const [saving, setSaving] = useState(false);
  const [updatingRoleUserId, setUpdatingRoleUserId] = useState(null);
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

  const hasStructuredNotes = explicitUpdates !== undefined;
  const explicitList = hasStructuredNotes
    ? explicitUpdates || []
    : teamNotes.filter((n) => n.kind === 'project_update');

  const hasMore = Boolean(hasMoreExplicit);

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
        <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
          {resolvedTitle}
        </h3>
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
            {t('projects.inviteCollaborator')}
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
            <p className="text-[#515f74]">{t('projects.allMembersOnProject')}</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative inline-flex items-center flex-1 min-w-[180px]">
                <select
                  aria-label={t('projects.selectCollaboratorLabel')}
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="appearance-none w-full rounded-lg border border-[#d6dce6] bg-white pl-2.5 pr-8 py-1.5 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79] cursor-pointer"
                >
                  <option value="">{t('projects.chooseLabMember')}</option>
                  {studentCandidates.length > 0 && (
                    <optgroup label={t('projects.studentsGroup')}>
                      {studentCandidates.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {adminCandidates.length > 0 && (
                    <optgroup label={t('projects.adminsGroup')}>
                      {adminCandidates.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <ChevronDownIcon className="w-3.5 h-3.5 text-[#515f74] pointer-events-none absolute right-2.5" />
              </div>
              <div className="relative inline-flex items-center">
                <select
                  aria-label={t('projects.memberRoleLabel')}
                  value={memberRole}
                  onChange={(e) => setMemberRole(e.target.value)}
                  className="appearance-none rounded-lg border border-[#d6dce6] bg-white pl-2.5 pr-8 py-1.5 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79] cursor-pointer"
                >
                  <option value="COLLABORATOR">{t('projects.roleCollaborator')}</option>
                  <option value="LEAD">{t('projects.roleLead')}</option>
                  {isAdmin && <option value="ADMIN">{t('projects.roleAdmin')}</option>}
                </select>
                <ChevronDownIcon className="w-3.5 h-3.5 text-[#515f74] pointer-events-none absolute right-2.5" />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="academic-blue px-3 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
              >
                {t('projects.invite')}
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
              {t('common.cancel')}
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
              {canEdit && onUpdateMemberRole && (isAdmin || m.member_role !== 'ADMIN') ? (
                <span className="relative inline-flex items-center">
                  <select
                    aria-label={t('projects.memberRoleAria', { name: m.name })}
                    value={m.member_role}
                    disabled={updatingRoleUserId === m.user_id}
                    onChange={async (e) => {
                      const nextRole = e.target.value;
                      if (nextRole === m.member_role) return;
                      setUpdatingRoleUserId(m.user_id);
                      setError('');
                      try {
                        await onUpdateMemberRole(m.user_id, nextRole);
                      } catch (err) {
                        setError(err?.message || t('projects.unableToUpdateRole'));
                      } finally {
                        setUpdatingRoleUserId(null);
                      }
                    }}
                    className={`appearance-none pl-2 pr-6 py-0.5 rounded text-xs font-medium cursor-pointer disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#194d79]/40 ${
                      m.member_role === 'LEAD'
                        ? 'bg-[#194d79] text-white'
                        : 'bg-white border border-[#e2e6ee] text-[#515f74]'
                    }`}
                  >
                    <option value="COLLABORATOR" className="text-[#1c2430] bg-white">
                      {t('projects.roleCollaborator')}
                    </option>
                    <option value="LEAD" className="text-[#1c2430] bg-white">
                      {t('projects.roleLead')}
                    </option>
                    {isAdmin && (
                      <option value="ADMIN" className="text-[#1c2430] bg-white">
                        {t('projects.roleAdmin')}
                      </option>
                    )}
                  </select>
                  <ChevronDownIcon
                    className={`w-3 h-3 pointer-events-none absolute right-1.5 ${
                      m.member_role === 'LEAD' ? 'text-white/80' : 'text-[#515f74]'
                    }`}
                  />
                </span>
              ) : (
                <span
                  className={`px-1.5 py-0.5 rounded text-xs ${
                    m.member_role === 'LEAD'
                      ? 'bg-[#194d79] text-white'
                      : 'bg-white border border-[#e2e6ee] text-[#515f74]'
                  }`}
                >
                  {formatRoleLabel(m.member_role, t)}
                </span>
              )}
              {m.invite_status === 'PENDING' && (
                <span className="px-1.5 py-0.5 rounded text-xs font-medium bg-[#fef6e7] text-[#9a5b08] border border-[#f0ce8c]">
                  {t('projects.invitePendingBadge')}
                </span>
              )}
              {canManageMembers && members.length > 1 && onRemoveMember && (
                <button
                  type="button"
                  disabled={removingUserId === m.user_id}
                  aria-label={t('projects.removeMemberAria', { name: m.name })}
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
              {t('projects.removeMemberConfirm', { name: confirmRemoveMember.name })}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={Boolean(removingUserId)}
                onClick={() => setConfirmRemoveMember(null)}
                className="px-2.5 py-1 rounded border border-[#d6dce6] bg-white text-[#515f74] cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={Boolean(removingUserId)}
                onClick={() => handleConfirmRemove(confirmRemoveMember.user_id)}
                className="px-2.5 py-1 rounded bg-[#b42318] text-white font-medium hover:bg-[#912018] disabled:opacity-60 cursor-pointer"
              >
                {removingUserId === confirmRemoveMember.user_id ? t('projects.removing') : t('projects.confirmRemove')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Explicit project updates */}
      <div className="divide-y divide-[#eef0f5]">
        <div className="px-5 py-2 bg-[#fcfcfd] flex items-center justify-between gap-2">
          <h4 className="text-xs uppercase tracking-wider font-semibold text-[#515f74]">
            {t('projects.projectUpdatesHeading')}{explicitList.length > 0 ? ` (${explicitList.length})` : ''}
          </h4>
        </div>
        {explicitList.length === 0 ? (
          <div className="px-5 py-4 text-xs text-[#8a96a8]">
            {t('projects.noProjectUpdatesYet')}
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

      {((hasMore && (atNotesLimit || onLoadMoreNotes)) || notesError) && (
        <div className="px-5 py-3 border-t border-[#eef0f5] bg-[#fcfcfd] flex flex-col items-center gap-2">
          {notesError && (
            <p role="alert" className="text-xs text-[#b42318]">
              {notesError}
            </p>
          )}
          {hasMore && atNotesLimit ? (
            <p className="text-xs text-[#8a96a8]">
              {t('projects.showingLatestNotes', { max: MAX_PROJECT_NOTES_LIMIT })}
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
                {loadingMoreNotes ? t('projects.loadingOlderNotes') : t('projects.loadOlderNotes')}
              </button>
            )
          )}
        </div>
      )}
    </section>
  );
}
