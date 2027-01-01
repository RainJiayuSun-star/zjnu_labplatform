import { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { meApi } from '../../api/me.js';
import { UserAvatar } from '../../components/AccountMenu.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useI18n } from '../../i18n/I18nContext.jsx';
import {
  formatTimestamp,
  formatWeekDateRange,
  previousIsoWeekKey,
  weekLongLabel,
  weekShortLabel,
} from '../../utils/dates.js';
import { clearDraft, loadDraft, saveDraft } from '../../utils/drafts.js';

const STATUS_OPTIONS = [
  {
    value: 'ON_TRACK',
    label: 'On Track',
    dotClass: 'bg-[#2f855a]',
    activeClass: 'bg-[#eaf6ee] text-[#1f6b3b] border-[#a7d7b8] font-medium',
  },
  {
    value: 'SLOW',
    label: 'Slow',
    dotClass: 'bg-[#d97706]',
    activeClass: 'bg-[#fef6e7] text-[#9a5b08] border-[#f0ce8c] font-medium',
  },
  {
    value: 'NEED_PI',
    label: 'Need PI',
    dotClass: 'bg-[#c53030]',
    activeClass: 'bg-[#fdecea] text-[#b42318] border-[#e7a9a2] font-medium',
  },
];

const AUDIENCE_OPTIONS = [
  { shared: false, label: 'Admins only' },
  { shared: true, label: 'Project teammates' },
];

function AudienceIcon({ shared }) {
  if (!shared) {
    return (
      <svg
        className="w-3.5 h-3.5 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
    );
  }
  return (
    <svg
      className="w-3.5 h-3.5 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

const AutoGrowTextarea = forwardRef(function AutoGrowTextarea(
  { value, rows = 2, className = '', ...props },
  forwardedRef,
) {
  const innerRef = useRef(null);

  const adjustHeight = useCallback(() => {
    const el = innerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    if (el.scrollHeight > 0) {
      el.style.height = `${el.scrollHeight}px`;
    }
  }, []);

  useEffect(() => {
    adjustHeight();
  }, [value, adjustHeight]);

  useEffect(() => {
    const el = innerRef.current;
    if (!el) return undefined;

    if (typeof ResizeObserver !== 'undefined') {
      let lastWidth = el.getBoundingClientRect().width;
      const observer = new ResizeObserver((entries) => {
        const entry = entries?.[0];
        if (entry && entry.contentRect) {
          const nextWidth = entry.contentRect.width;
          if (nextWidth === lastWidth) return;
          lastWidth = nextWidth;
        }
        adjustHeight();
      });
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', adjustHeight);
    return () => window.removeEventListener('resize', adjustHeight);
  }, [adjustHeight]);

  function setRefs(node) {
    innerRef.current = node;
    if (typeof forwardedRef === 'function') {
      forwardedRef(node);
    } else if (forwardedRef) {
      forwardedRef.current = node;
    }
  }

  return (
    <textarea
      ref={setRefs}
      rows={rows}
      value={value}
      className={`overflow-hidden ${className}`.trim()}
      {...props}
    />
  );
});

function snapshotFromReport(report) {
  if (!report) {
    return {
      status: 'ON_TRACK',
      overallText: '',
      shareWithTeammates: false,
      visibility: 'ADMINS',
      nextGoalText: '',
      blockerText: '',
      projectBlocks: [],
    };
  }
  const visibility =
    report.visibility || (report.share_with_teammates ? 'TEAMMATES' : 'ADMINS');
  return {
    status: report.status || 'ON_TRACK',
    overallText: report.overall_text || '',
    shareWithTeammates: visibility === 'TEAMMATES',
    visibility,
    nextGoalText: report.next_goal_text || '',
    blockerText: report.blocker_text || '',
    projectBlocks: (report.project_updates || []).map((pu) => ({
      project_id: pu.project_id,
      project_title: pu.project_title,
      stage_id: pu.stage_id || '',
      stage_label: pu.stage_label || '',
      body_text: pu.body_text || '',
      autoDefaultStage: false,
    })),
  };
}

function normalizeDraftBlocks(blocks) {
  if (!Array.isArray(blocks)) return [];
  return blocks
    .filter((b) => b && b.project_id)
    .map((b) => ({
      project_id: b.project_id,
      project_title: b.project_title || 'Project',
      stage_id: b.stage_id || '',
      stage_label: b.stage_label || '',
      body_text: typeof b.body_text === 'string' ? b.body_text : '',
      autoDefaultStage: Boolean(b.autoDefaultStage),
    }));
}

function isFormDirty(form, baseline) {
  if (!baseline) return false;
  if (form.status !== baseline.status) return true;
  if (form.overallText !== baseline.overallText) return true;
  if ((form.visibility || 'ADMINS') !== (baseline.visibility || 'ADMINS')) return true;
  if (Boolean(form.shareWithTeammates) !== Boolean(baseline.shareWithTeammates)) return true;
  if (form.nextGoalText !== baseline.nextGoalText) return true;
  if (form.status === 'NEED_PI' && form.blockerText !== baseline.blockerText) return true;
  if (form.projectBlocks.length !== baseline.projectBlocks.length) return true;
  for (let i = 0; i < form.projectBlocks.length; i += 1) {
    const a = form.projectBlocks[i];
    const b = baseline.projectBlocks[i];
    if (
      a.project_id !== b.project_id ||
      (a.stage_id || '') !== (b.stage_id || '') ||
      (a.body_text || '') !== (b.body_text || '')
    ) {
      return true;
    }
  }
  return false;
}

export default function WeekWorkspace() {
  const { user, isAlumni } = useAuth();
  const { locale, t } = useI18n();
  const userId = user?.id || null;
  const { weekKey: paramWeekKey } = useParams();
  const navigate = useNavigate();
  const {
    timeline,
    timelineLoading,
    timelineError,
    refreshTimeline,
    myProjects,
    projectDetailsCache,
    ensureProjectDetail,
    pendingProjectBlock,
    clearPendingProjectBlock,
    setCurrentWeekProjectStates,
    setCurrentWeekEditable,
  } = useOutletContext();

  const defaultWeekKey = timeline?.default_week_key || timeline?.current_week_key || null;
  const resolvedWeekKey = paramWeekKey || defaultWeekKey;

  const [weekDetail, setWeekDetail] = useState(null);
  const [hydratedWeekKey, setHydratedWeekKey] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [status, setStatus] = useState('ON_TRACK');
  const [overallText, setOverallText] = useState('');
  const [shareWithTeammates, setShareWithTeammates] = useState(false);
  const [visibility, setVisibility] = useState('ADMINS');
  const [nextGoalText, setNextGoalText] = useState('');
  const [blockerText, setBlockerText] = useState('');
  const [projectBlocks, setProjectBlocks] = useState([]);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [savedNotice, setSavedNotice] = useState(false);
  const [savedAt, setSavedAt] = useState(null);
  const [prevWeekGoal, setPrevWeekGoal] = useState('');

  const [showProjectPicker, setShowProjectPicker] = useState(false);
  const [highlightedProjectId, setHighlightedProjectId] = useState(null);
  const [focusRequest, setFocusRequest] = useState(null);

  const overallRef = useRef(null);
  const blockerRef = useRef(null);
  const blockCardRefs = useRef({});
  const blockTextareaRefs = useRef({});
  const highlightTimerRef = useRef(null);
  const focusSeqRef = useRef(0);

  // Redirect bare /student/weeks once default_week_key / current_week_key is known
  useEffect(() => {
    if (!paramWeekKey && defaultWeekKey) {
      navigate(`/student/weeks/${defaultWeekKey}`, { replace: true });
    }
  }, [paramWeekKey, defaultWeekKey, navigate]);

  // Clear highlight timer on unmount
  useEffect(
    () => () => {
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
    },
    [],
  );

  const timelineReadOnly = Boolean(timeline?.is_read_only);
  const readOnly = Boolean(
    isAlumni || timelineReadOnly || (weekDetail && !weekDetail.can_edit),
  );

  const prevSubmittedWeekKey = useMemo(() => {
    if (!timeline?.months || !resolvedWeekKey) return null;
    const allWeeks = timeline.months
      .flatMap((m) => m.weeks || [])
      .filter((w) => w && w.week_key);
    const uniqueByKey = new Map();
    for (const w of allWeeks) {
      uniqueByKey.set(w.week_key, w);
    }
    const ordered = Array.from(uniqueByKey.values()).sort((a, b) =>
      String(a.week_key).localeCompare(String(b.week_key)),
    );
    const idx = ordered.findIndex((w) => w.week_key === resolvedWeekKey);
    if (idx > 0) {
      const prev = ordered[idx - 1];
      return prev?.submitted ? prev.week_key : null;
    }
    // Year boundary (e.g., 2027-W01): fall back to previous calendar ISO week (2026-W53)
    const weekStart =
      weekDetail?.week_key === resolvedWeekKey
        ? weekDetail?.week_start
        : idx === 0
          ? ordered[0]?.week_start
          : null;
    return previousIsoWeekKey(weekStart);
  }, [timeline, resolvedWeekKey, weekDetail?.week_key, weekDetail?.week_start]);

  // Fetch the immediately preceding week's goal as a quiet self-reflection anchor
  useEffect(() => {
    setPrevWeekGoal('');
    if (readOnly || !prevSubmittedWeekKey) {
      return undefined;
    }
    let active = true;
    meApi
      .getReport(prevSubmittedWeekKey)
      .then((detail) => {
        if (!active) return;
        setPrevWeekGoal((detail?.report?.next_goal_text || '').trim());
      })
      .catch(() => {
        if (active) setPrevWeekGoal('');
      });
    return () => {
      active = false;
    };
  }, [readOnly, prevSubmittedWeekKey]);

  // Fetch week detail and hydrate account-scoped draft if present
  useEffect(() => {
    if (!resolvedWeekKey) return undefined;
    let active = true;
    setLoading(true);
    setLoadError('');
    setSaveError('');
    setFieldErrors({});
    setSavedNotice(false);
    setShowProjectPicker(false);
    setHydratedWeekKey(null);

    meApi
      .getReport(resolvedWeekKey)
      .then((detail) => {
        if (!active) return;
        setWeekDetail(detail);
        const baseline = snapshotFromReport(detail?.report || null);
        const rep = detail?.report || null;
        const targetReadOnly = Boolean(
          isAlumni || timelineReadOnly || (detail && !detail.can_edit),
        );

        let initial = baseline;
        if (!targetReadOnly && userId) {
          const stored = loadDraft(userId, resolvedWeekKey);
          if (stored) {
            const candidate = {
              status: stored.status || baseline.status,
              overallText:
                typeof stored.overallText === 'string'
                  ? stored.overallText
                  : baseline.overallText,
              shareWithTeammates:
                typeof stored.shareWithTeammates === 'boolean'
                  ? stored.shareWithTeammates
                  : baseline.shareWithTeammates,
              visibility:
                stored.visibility === 'PRIVATE' ||
                stored.visibility === 'ADMINS' ||
                stored.visibility === 'TEAMMATES'
                  ? stored.visibility
                  : typeof stored.shareWithTeammates === 'boolean'
                    ? stored.shareWithTeammates
                      ? 'TEAMMATES'
                      : 'ADMINS'
                    : baseline.visibility,
              nextGoalText:
                typeof stored.nextGoalText === 'string'
                  ? stored.nextGoalText
                  : baseline.nextGoalText,
              blockerText:
                typeof stored.blockerText === 'string'
                  ? stored.blockerText
                  : baseline.blockerText,
              projectBlocks: Array.isArray(stored.projectBlocks)
                ? normalizeDraftBlocks(stored.projectBlocks)
                : baseline.projectBlocks,
            };
            if (isFormDirty(candidate, baseline)) {
              initial = candidate;
            } else {
              clearDraft(userId, resolvedWeekKey);
            }
          }
        }

        setStatus(initial.status);
        setOverallText(initial.overallText);
        setShareWithTeammates(Boolean(initial.shareWithTeammates));
        setVisibility(initial.visibility || (initial.shareWithTeammates ? 'TEAMMATES' : 'ADMINS'));
        setNextGoalText(initial.nextGoalText);
        setBlockerText(initial.blockerText);
        setProjectBlocks(initial.projectBlocks);
        setSavedAt(rep?.updated_at || rep?.submitted_at || null);
        initial.projectBlocks.forEach((b) => ensureProjectDetail(b.project_id));
        setHydratedWeekKey(resolvedWeekKey);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err?.message || 'Unable to load weekly report.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [resolvedWeekKey, userId, isAlumni, timelineReadOnly, ensureProjectDetail]);

  const baselineSnapshot = useMemo(
    () => (hydratedWeekKey === resolvedWeekKey ? snapshotFromReport(weekDetail?.report || null) : null),
    [hydratedWeekKey, resolvedWeekKey, weekDetail?.report],
  );

  const currentForm = useMemo(
    () => ({
      status,
      overallText,
      shareWithTeammates,
      visibility,
      nextGoalText,
      blockerText,
      projectBlocks,
    }),
    [status, overallText, shareWithTeammates, visibility, nextGoalText, blockerText, projectBlocks],
  );

  const isDirty = useMemo(
    () => Boolean(!readOnly && baselineSnapshot && isFormDirty(currentForm, baselineSnapshot)),
    [readOnly, baselineSnapshot, currentForm],
  );

  // Persist or clear account-scoped draft when form state changes after hydration
  useEffect(() => {
    if (hydratedWeekKey !== resolvedWeekKey || !resolvedWeekKey || !userId || readOnly) {
      return;
    }
    if (isDirty) {
      saveDraft(userId, resolvedWeekKey, {
        ...currentForm,
        updatedAt: new Date().toISOString(),
      });
    } else {
      clearDraft(userId, resolvedWeekKey);
    }
  }, [hydratedWeekKey, resolvedWeekKey, userId, readOnly, isDirty, currentForm]);

  // Warn before closing tab/reloading while dirty
  useEffect(() => {
    if (!isDirty || readOnly) return undefined;
    function handleBeforeUnload(event) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty, readOnly]);

  // Sync truthful draft vs saved project states to StudentRightRail
  useEffect(() => {
    if (hydratedWeekKey !== resolvedWeekKey) {
      setCurrentWeekProjectStates({ draftIds: new Set(), savedIds: new Set() });
      return;
    }

    const persistedMap = new Map(
      (weekDetail?.report?.project_updates || []).map((pu) => [pu.project_id, pu]),
    );
    const draftIds = new Set();
    const savedIds = new Set();

    projectBlocks.forEach((blk) => {
      const persisted = persistedMap.get(blk.project_id);
      if (
        persisted &&
        (persisted.stage_id || '') === (blk.stage_id || '') &&
        (persisted.body_text || '') === (blk.body_text || '')
      ) {
        savedIds.add(blk.project_id);
      } else {
        draftIds.add(blk.project_id);
      }
    });

    setCurrentWeekProjectStates({ draftIds, savedIds });
  }, [
    hydratedWeekKey,
    resolvedWeekKey,
    projectBlocks,
    weekDetail?.report?.project_updates,
    setCurrentWeekProjectStates,
  ]);

  useEffect(
    () => () => setCurrentWeekProjectStates({ draftIds: new Set(), savedIds: new Set() }),
    [setCurrentWeekProjectStates],
  );

  // Sync week editability to StudentLayout so StudentRightRail hides dead "+ Log in Wxx" actions
  useEffect(() => {
    if (hydratedWeekKey !== resolvedWeekKey) {
      setCurrentWeekEditable(!isAlumni && !timelineReadOnly);
      return;
    }
    setCurrentWeekEditable(!readOnly);
  }, [
    hydratedWeekKey,
    resolvedWeekKey,
    isAlumni,
    timelineReadOnly,
    readOnly,
    setCurrentWeekEditable,
  ]);

  useEffect(() => () => setCurrentWeekEditable(true), [setCurrentWeekEditable]);

  function requestFocusProjectBlock(projectId) {
    focusSeqRef.current += 1;
    setFocusRequest({ projectId, seq: focusSeqRef.current });
  }

  function addOrFocusProjectBlock(projectId) {
    const summary = myProjects.find((p) => p.id === projectId);
    const cached = projectDetailsCache[projectId];
    const defaultStage =
      cached?.stages?.find((s) => s.status === 'ACTIVE') || cached?.stages?.[0] || null;

    setProjectBlocks((prev) => {
      if (prev.some((b) => b.project_id === projectId)) return prev;
      return [
        ...prev,
        {
          project_id: projectId,
          project_title: cached?.title || summary?.title || 'Project',
          stage_id: defaultStage?.id || '',
          stage_label: defaultStage?.name || summary?.active_stage_label || '',
          body_text: '',
          autoDefaultStage: !defaultStage,
        },
      ];
    });
    setSavedNotice(false);
    setShowProjectPicker(false);
    ensureProjectDetail(projectId);
    requestFocusProjectBlock(projectId);
  }

  // Mount or focus project update block requested from StudentRightRail
  useEffect(() => {
    if (
      !pendingProjectBlock ||
      !resolvedWeekKey ||
      loading ||
      hydratedWeekKey !== resolvedWeekKey ||
      !weekDetail ||
      weekDetail.week_key !== resolvedWeekKey
    ) {
      return;
    }
    if (pendingProjectBlock.weekKey !== resolvedWeekKey) return;

    const targetReadOnly = Boolean(
      isAlumni || timelineReadOnly || !weekDetail.can_edit,
    );
    if (targetReadOnly) {
      clearPendingProjectBlock();
      return;
    }

    addOrFocusProjectBlock(pendingProjectBlock.projectId);
    clearPendingProjectBlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    pendingProjectBlock,
    resolvedWeekKey,
    loading,
    hydratedWeekKey,
    weekDetail,
    isAlumni,
    timelineReadOnly,
    clearPendingProjectBlock,
  ]);

  // Execute scroll, .row-highlight flash, and focus once target block is rendered
  useEffect(() => {
    if (!focusRequest) return;
    const { projectId } = focusRequest;
    const cardEl = blockCardRefs.current[projectId];
    if (!cardEl) return;

    cardEl.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    const textareaEl = blockTextareaRefs.current[projectId];
    if (textareaEl && typeof textareaEl.focus === 'function') {
      textareaEl.focus({ preventScroll: true });
    }

    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    setHighlightedProjectId(projectId);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedProjectId((prev) => (prev === projectId ? null : prev));
    }, 1400);
    setFocusRequest(null);
  }, [focusRequest, projectBlocks]);

  // Once a newly added block's project detail finishes loading, default stage_id if eligible
  useEffect(() => {
    if (readOnly) return;
    setProjectBlocks((prev) => {
      let changed = false;
      const next = prev.map((blk) => {
        if (!blk.autoDefaultStage || blk.stage_id) return blk;
        const detail = projectDetailsCache[blk.project_id];
        if (!detail) return blk;
        if (!detail.stages?.length) {
          changed = true;
          return { ...blk, autoDefaultStage: false };
        }
        const activeStage =
          detail.stages.find((s) => s.status === 'ACTIVE') || detail.stages[0];
        if (!activeStage) {
          changed = true;
          return { ...blk, autoDefaultStage: false };
        }
        changed = true;
        return {
          ...blk,
          project_title: detail.title || blk.project_title,
          stage_id: activeStage.id,
          stage_label: activeStage.name,
          autoDefaultStage: false,
        };
      });
      return changed ? next : prev;
    });
  }, [projectDetailsCache, readOnly]);

  function clearFieldError(key) {
    setSaveError('');
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function clearProjectFieldError(projectId) {
    setSaveError('');
    setFieldErrors((prev) => {
      if (!prev.projects?.[projectId]) return prev;
      const nextProjects = { ...prev.projects };
      delete nextProjects[projectId];
      const next = { ...prev };
      if (Object.keys(nextProjects).length === 0) {
        delete next.projects;
      } else {
        next.projects = nextProjects;
      }
      return next;
    });
  }

  function updateProjectBlock(projectId, patch) {
    setSavedNotice(false);
    if ('body_text' in patch) {
      clearProjectFieldError(projectId);
    }
    setProjectBlocks((prev) =>
      prev.map((blk) => (blk.project_id === projectId ? { ...blk, ...patch } : blk)),
    );
  }

  function removeProjectBlock(projectId) {
    setSavedNotice(false);
    clearProjectFieldError(projectId);
    setProjectBlocks((prev) => prev.filter((blk) => blk.project_id !== projectId));
  }

  function handleAddProjectUpdateClick() {
    const attached = new Set(projectBlocks.map((b) => b.project_id));
    const available = myProjects.filter((p) => p.status === 'ACTIVE' && !attached.has(p.id));
    if (available.length === 1) {
      addOrFocusProjectBlock(available[0].id);
      return;
    }
    if (available.length > 1) {
      setShowProjectPicker((prev) => !prev);
    }
  }

  async function handleSave() {
    if (readOnly || !resolvedWeekKey) return;
    setSaveError('');
    setSavedNotice(false);

    const nextFieldErrors = {};
    const trimmedOverall = overallText.trim();
    if (!trimmedOverall) {
      nextFieldErrors.overall = 'Please enter your overall progress before saving.';
    }

    const trimmedBlocker = blockerText.trim();
    if (status === 'NEED_PI' && !trimmedBlocker) {
      nextFieldErrors.blocker =
        'Please describe the decision or help you need from the PI / lab admins.';
    }

    const projectErrors = {};
    let firstInvalidProjectId = null;
    for (const blk of projectBlocks) {
      if (!blk.body_text.trim()) {
        projectErrors[blk.project_id] = `Please add notes for ${blk.project_title} or remove its card.`;
        if (!firstInvalidProjectId) firstInvalidProjectId = blk.project_id;
      }
    }
    if (Object.keys(projectErrors).length > 0) {
      nextFieldErrors.projects = projectErrors;
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      if (nextFieldErrors.overall) {
        overallRef.current?.focus();
      } else if (nextFieldErrors.blocker) {
        blockerRef.current?.focus();
      } else if (firstInvalidProjectId) {
        requestFocusProjectBlock(firstInvalidProjectId);
      }
      return;
    }

    setFieldErrors({});
    const payload = {
      overall_text: trimmedOverall,
      share_with_teammates: visibility === 'TEAMMATES',
      visibility,
      next_goal_text: nextGoalText.trim() || null,
      status,
      blocker_text: status === 'NEED_PI' ? trimmedBlocker : null,
      project_updates: projectBlocks.map((blk) => ({
        project_id: blk.project_id,
        stage_id: blk.stage_id || null,
        body_text: blk.body_text.trim(),
      })),
    };

    setSaving(true);
    try {
      const savedReport = await meApi.saveReport(resolvedWeekKey, payload);
      const savedSnap = snapshotFromReport(savedReport);
      setWeekDetail((prev) =>
        prev
          ? {
              ...prev,
              has_reminder: false,
              report: savedReport,
            }
          : prev,
      );
      setStatus(savedSnap.status);
      setOverallText(savedSnap.overallText);
      setShareWithTeammates(savedSnap.shareWithTeammates);
      setVisibility(savedSnap.visibility);
      setNextGoalText(savedSnap.nextGoalText);
      setBlockerText(savedSnap.blockerText);
      setProjectBlocks(savedSnap.projectBlocks);
      setSavedAt(savedReport.updated_at || new Date().toISOString());
      setSavedNotice(true);
      clearDraft(userId, resolvedWeekKey);
      refreshTimeline();
      savedSnap.projectBlocks.forEach((blk) =>
        ensureProjectDetail(blk.project_id, { force: true }),
      );
    } catch (err) {
      setSaveError(err?.message || 'Unable to save weekly report.');
    } finally {
      setSaving(false);
    }
  }

  if (timelineLoading && !resolvedWeekKey) {
    return (
      <div className="py-12 text-sm text-[#515f74]">Loading weekly workspace...</div>
    );
  }

  if (timelineError && !resolvedWeekKey) {
    return (
      <section className="bg-white rounded-xl border border-[#e7a9a2] p-6 text-sm text-[#b42318]">
        {timelineError}
      </section>
    );
  }

  if (!resolvedWeekKey) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">{t('nav.reports')}</h2>
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
          {t('student.noWeeksAvailable')}
        </section>
      </div>
    );
  }

  const shortLabel = weekShortLabel(resolvedWeekKey);
  const longLabel = weekLongLabel(resolvedWeekKey, locale);
  const dateRange = weekDetail
    ? formatWeekDateRange(weekDetail.week_start, weekDetail.week_end, locale)
    : '';
  const report = weekDetail?.report || null;
  const feedbackList = report?.feedback || [];
  const showReminderBanner = Boolean(weekDetail?.has_reminder && !report && !isAlumni);
  const attachedIds = new Set(projectBlocks.map((b) => b.project_id));
  const availableActiveProjects = myProjects.filter(
    (p) => p.status === 'ACTIVE' && !attachedIds.has(p.id),
  );
  const isHydrating = Boolean(resolvedWeekKey && !loadError && (loading || hydratedWeekKey !== resolvedWeekKey));
  const blockerId = `blocker-${resolvedWeekKey}`;

  return (
    <div className="space-y-5 w-full">
      {/* Clean Admin-matched Week Header + Quiet Review State */}
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
            {longLabel}
          </h2>
          {dateRange && (
            <span className="text-sm text-[#515f74] tabular-nums">{dateRange}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {report?.seen_by_admin && (
            <StatusPill
              status={report.edited_after_seen ? 'EDITED' : 'SEEN'}
              label={
                report.edited_after_seen
                  ? t('student.editedAfterSeen')
                  : t('status.SEEN')
              }
            />
          )}
          {!readOnly && report?.status === 'NEED_PI' && report?.request_resolved && (
            <StatusPill status="NEED_PI" resolved />
          )}
          {readOnly && report?.status && (
            <StatusPill status={report.status} resolved={report.request_resolved} />
          )}
        </div>
      </div>

      {/* Quiet Amber Reminder Notice Banner */}
      {showReminderBanner && (
        <div
          role="status"
          className="rounded-xl border border-[#f5d7a3] bg-[#fef6e7] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9a5b08]"
        >
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full bg-white border border-[#f5d7a3] font-semibold">
              {t('status.REMINDER')}
            </span>
            <span>
              {t('student.reminderBanner', { week: longLabel })}
            </span>
          </div>
          {weekDetail?.reminded_at && (
            <span className="text-[#9a5b08]/80 whitespace-nowrap">
              {formatTimestamp(weekDetail.reminded_at, locale)}
            </span>
          )}
        </div>
      )}

      {isHydrating ? (
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
          {t('student.loadingWeek', { week: longLabel })}
        </section>
      ) : loadError ? (
        <section className="bg-white rounded-xl border border-[#e7a9a2] p-6 text-sm text-[#b42318]">
          {loadError}
        </section>
      ) : readOnly && !report ? (
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
          {t('student.noReportSubmitted', { week: longLabel })}
        </section>
      ) : (
        <div className="space-y-4">
          {/* Overall Progress Card */}
          <section
            className={`bg-white rounded-xl border p-5 sm:p-6 space-y-3 transition-colors ${
              fieldErrors.overall
                ? 'border-[#e7a9a2]'
                : 'border-[#e2e6ee] focus-within:border-[#9fb0c7]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
                {t('student.overallProgress')}
              </h3>

              {readOnly ? (
                <span className="relative group inline-flex items-center">
                  <span
                    tabIndex={0}
                    aria-describedby="overall-audience-tooltip"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-[#f3f5f8] text-[#515f74] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[#194d79] focus-visible:ring-offset-1"
                  >
                    <AudienceIcon shared={shareWithTeammates} />
                    <span>
                      {shareWithTeammates
                        ? t('student.sharedWithTeammates')
                        : t('audience.adminsOnly')}
                    </span>
                  </span>
                  <span
                    id="overall-audience-tooltip"
                    role="tooltip"
                    className="pointer-events-none absolute right-0 bottom-full mb-2 w-max max-w-[16rem] rounded-lg bg-[#1c2430] px-2.5 py-1.5 text-xs leading-snug text-white shadow-md opacity-0 translate-y-0.5 transition-all duration-150 group-hover:opacity-100 group-hover:translate-y-0 group-has-[:focus-visible]:opacity-100 group-has-[:focus-visible]:translate-y-0 z-20"
                  >
                    {shareWithTeammates
                      ? t('audience.teammatesTooltip')
                      : t('audience.adminsTooltip')}
                  </span>
                </span>
              ) : (
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="radiogroup"
                  aria-label={t('student.overallVisibility')}
                >
                  {[
                    {
                      value: 'PRIVATE',
                      label: t('audience.privateOnly'),
                      tooltip: t('audience.privateTooltip'),
                      id: 'audience-tooltip-private',
                      shared: false,
                    },
                    {
                      value: 'ADMINS',
                      label: t('audience.adminsOnly'),
                      tooltip: t('audience.adminsTooltip'),
                      id: 'audience-tooltip-admins',
                      shared: false,
                    },
                    {
                      value: 'TEAMMATES',
                      label: t('audience.teammates'),
                      tooltip: t('audience.teammatesTooltip'),
                      id: 'audience-tooltip-teammates',
                      shared: true,
                    },
                  ].map((opt) => {
                    const checked = visibility === opt.value;
                    return (
                      <span key={opt.value} className="relative group inline-flex items-center">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={checked}
                          aria-describedby={opt.id}
                          onClick={() => {
                            if (visibility !== opt.value) {
                              setVisibility(opt.value);
                              setShareWithTeammates(opt.value === 'TEAMMATES');
                              if (opt.value === 'PRIVATE' && status === 'NEED_PI') {
                                setStatus('ON_TRACK');
                                clearFieldError('blocker');
                              }
                              setSavedNotice(false);
                            }
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#194d79] focus-visible:ring-offset-1 ${
                            checked
                              ? 'bg-[#e6f0f9] text-[#194d79]'
                              : 'bg-[#f3f5f8] text-[#1c2430] hover:bg-[#e8edf4]'
                          }`}
                        >
                          <AudienceIcon shared={opt.shared} />
                          <span>{opt.label}</span>
                        </button>
                        <span
                          id={opt.id}
                          role="tooltip"
                          className="pointer-events-none absolute right-0 bottom-full mb-2 w-max max-w-[16rem] rounded-lg bg-[#1c2430] px-2.5 py-1.5 text-xs leading-snug text-white shadow-md opacity-0 translate-y-0.5 transition-all duration-150 group-hover:opacity-100 group-hover:translate-y-0 group-has-[:focus-visible]:opacity-100 group-has-[:focus-visible]:translate-y-0 z-20"
                        >
                          {opt.tooltip}
                        </span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {!readOnly && prevWeekGoal && (
              <p className="pl-2.5 border-l-2 border-[#c7d9ea] text-xs leading-relaxed text-[#515f74] whitespace-pre-wrap">
                <span className="font-medium text-[#5f6b7a]">{t('student.lastWeeksGoal')}</span>{' '}
                &ldquo;{prevWeekGoal}&rdquo;
              </p>
            )}

            {readOnly ? (
              <p className="text-sm leading-relaxed text-[#1c2430] whitespace-pre-wrap">
                {overallText}
              </p>
            ) : (
              <AutoGrowTextarea
                ref={overallRef}
                rows={3}
                value={overallText}
                onChange={(e) => {
                  setOverallText(e.target.value);
                  setSavedNotice(false);
                  clearFieldError('overall');
                }}
                aria-label={t('student.overallProgress')}
                aria-invalid={Boolean(fieldErrors.overall)}
                className="w-full text-sm leading-relaxed text-[#1c2430] bg-transparent focus:outline-none resize-none placeholder:text-[#8a96a8]"
                placeholder={t('student.overallPlaceholder', { week: shortLabel })}
              />
            )}

            {fieldErrors.overall && (
              <p role="alert" className="text-xs text-[#b42318]">
                {fieldErrors.overall}
              </p>
            )}

            {!readOnly && (
              <div
                className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#eef0f5] text-xs"
                role="group"
                aria-label={t('student.reportStatusGroup')}
              >
                {STATUS_OPTIONS.map((opt) => {
                  const isSelected = status === opt.value;
                  const disabledNeedPi = opt.value === 'NEED_PI' && visibility === 'PRIVATE';
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={disabledNeedPi}
                      title={disabledNeedPi ? t('audience.privateNeedPiHint') : undefined}
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (disabledNeedPi) return;
                        setStatus(opt.value);
                        setSavedNotice(false);
                        if (opt.value !== 'NEED_PI') {
                          clearFieldError('blocker');
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border font-medium transition-colors ${
                        disabledNeedPi
                          ? 'opacity-45 cursor-not-allowed bg-[#f4f6fa] text-[#8a96a8] border-[#e2e6ee]'
                          : isSelected
                            ? `${opt.activeClass} cursor-pointer`
                            : 'bg-white text-[#515f74] border-[#e2e6ee] hover:border-[#b5c2d4] cursor-pointer'
                      }`}
                    >
                      <span>{t(`status.${opt.value}`)}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {status === 'NEED_PI' &&
              (readOnly ? (
                blockerText ? (
                  <div className="rounded-lg border border-[#f5c2bc] bg-[#fffaf8] px-3 py-2 text-xs text-[#b42318]">
                    <span className="font-semibold">{t('student.neededFromPi')}</span>{' '}
                    {blockerText}
                  </div>
                ) : null
              ) : (
                <div className="space-y-1.5 pt-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <label
                      htmlFor={blockerId}
                      className="block text-xs font-medium text-[#b42318]"
                    >
                      {t('student.blockerLabel')}
                    </label>
                    <span className="text-xs text-[#8a96a8]">{t('audience.privateBlocker')}</span>
                  </div>
                  <AutoGrowTextarea
                    ref={blockerRef}
                    id={blockerId}
                    rows={2}
                    value={blockerText}
                    onChange={(e) => {
                      setBlockerText(e.target.value);
                      setSavedNotice(false);
                      clearFieldError('blocker');
                    }}
                    aria-invalid={Boolean(fieldErrors.blocker)}
                    placeholder={t('student.blockerPlaceholder')}
                    className="w-full rounded-lg border border-[#e7a9a2] bg-[#fffaf8] px-3 py-2 text-xs leading-relaxed text-[#1c2430] focus:outline-none focus:border-[#b42318] resize-none placeholder:text-[#a87c78]"
                  />
                  {fieldErrors.blocker && (
                    <p role="alert" className="text-xs text-[#b42318]">
                      {fieldErrors.blocker}
                    </p>
                  )}
                </div>
              ))}
          </section>

          {/* Next Week's Goal (Visually Matched to Overall Progress) */}
          {(!readOnly || nextGoalText) && (
            <section className="bg-white rounded-xl border border-[#e2e6ee] focus-within:border-[#9fb0c7] transition-colors p-5 sm:p-6 space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
                  {t('student.nextWeeksGoal')}
                </h3>
                {!readOnly && <span className="text-xs text-[#8a96a8]">{t('student.optional')}</span>}
              </div>
              {readOnly ? (
                <p className="text-sm leading-relaxed text-[#1c2430] whitespace-pre-wrap">
                  {nextGoalText}
                </p>
              ) : (
                <AutoGrowTextarea
                  rows={3}
                  value={nextGoalText}
                  onChange={(e) => {
                    setNextGoalText(e.target.value);
                    setSavedNotice(false);
                  }}
                  aria-label={t('student.nextWeeksGoal')}
                  className="w-full text-sm leading-relaxed text-[#1c2430] bg-transparent focus:outline-none resize-none placeholder:text-[#8a96a8]"
                  placeholder={t('student.nextGoalPlaceholder')}
                />
              )}
            </section>
          )}

          {/* Adaptive Project Update Blocks */}
          {projectBlocks.map((blk) => {
            const detail = projectDetailsCache[blk.project_id];
            const stageOptions = detail?.stages || [];
            const blockError = fieldErrors.projects?.[blk.project_id] || '';
            const isHighlighted = highlightedProjectId === blk.project_id;
            return (
              <section
                key={blk.project_id}
                ref={(node) => {
                  if (node) blockCardRefs.current[blk.project_id] = node;
                  else delete blockCardRefs.current[blk.project_id];
                }}
                className={`bg-white rounded-xl border p-5 sm:p-6 space-y-2.5 transition-colors ${
                  blockError
                    ? 'border-[#e7a9a2]'
                    : 'border-[#c7d9ea] focus-within:border-[#9fb0c7]'
                } ${isHighlighted ? 'row-highlight' : ''}`.trim()}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-base font-semibold text-[#194d79] tracking-tight">
                      {blk.project_title}
                    </h3>
                    {readOnly ? (
                      blk.stage_label ? (
                        <span className="px-2 py-0.5 rounded bg-[#eef4f9] text-[#376593] border border-[#dce6f2] text-xs">
                          {blk.stage_label}
                        </span>
                      ) : null
                    ) : (
                      <select
                        aria-label={`Stage for ${blk.project_title}`}
                        value={blk.stage_id || ''}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          const chosen = stageOptions.find((s) => s.id === nextId);
                          updateProjectBlock(blk.project_id, {
                            stage_id: nextId,
                            stage_label: chosen ? chosen.name : blk.stage_label,
                            autoDefaultStage: false,
                          });
                        }}
                        className="px-2 py-0.5 rounded bg-[#eef4f9] text-[#376593] border border-[#dce6f2] text-xs focus:outline-none focus:border-[#194d79]"
                      >
                        {(!blk.stage_id ||
                          !stageOptions.some((s) => s.id === blk.stage_id)) && (
                          <option value={blk.stage_id || ''}>
                            {blk.stage_label || t('student.noStage')}
                          </option>
                        )}
                        {stageOptions.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => removeProjectBlock(blk.project_id)}
                      className="text-xs text-[#8a96a8] hover:text-[#1c2430] cursor-pointer"
                    >
                      {t('common.remove')}
                    </button>
                  )}
                </div>

                {readOnly ? (
                  <p className="text-sm leading-relaxed text-[#1c2430] whitespace-pre-wrap">
                    {blk.body_text}
                  </p>
                ) : (
                  <AutoGrowTextarea
                    ref={(node) => {
                      if (node) blockTextareaRefs.current[blk.project_id] = node;
                      else delete blockTextareaRefs.current[blk.project_id];
                    }}
                    rows={2}
                    value={blk.body_text}
                    onChange={(e) =>
                      updateProjectBlock(blk.project_id, { body_text: e.target.value })
                    }
                    aria-label={t('student.notesForProject', { project: blk.project_title })}
                    aria-invalid={Boolean(blockError)}
                    className="w-full text-sm leading-relaxed text-[#1c2430] bg-transparent focus:outline-none resize-none placeholder:text-[#8a96a8]"
                    placeholder={t('student.projectUpdatePlaceholder', { project: blk.project_title })}
                  />
                )}

                {blockError && (
                  <p role="alert" className="text-xs text-[#b42318]">
                    {blockError}
                  </p>
                )}
              </section>
            );
          })}

          {/* In-form + Add project update control (after Next Week's Goal) */}
          {!readOnly && availableActiveProjects.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleAddProjectUpdateClick}
                  aria-expanded={availableActiveProjects.length > 1 ? showProjectPicker : undefined}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-[#c7d9ea] bg-white text-xs font-medium text-[#194d79] hover:border-[#194d79] hover:bg-[#eef4f9]/60 transition cursor-pointer"
                >
                  {t('student.addProjectUpdate')}
                </button>
                {projectBlocks.length === 0 && (
                  <span className="text-xs text-[#8a96a8]">
                    {t('student.optionalProjectHint')}
                  </span>
                )}
              </div>

              {showProjectPicker && availableActiveProjects.length > 1 && (
                <div
                  className="rounded-xl border border-[#dce2ec] bg-white p-3 space-y-2"
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setShowProjectPicker(false);
                  }}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#515f74]">{t('student.chooseProject')}</span>
                    <button
                      type="button"
                      onClick={() => setShowProjectPicker(false)}
                      className="text-[#8a96a8] hover:text-[#1c2430] cursor-pointer"
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {availableActiveProjects.map((proj) => (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => addOrFocusProjectBlock(proj.id)}
                        className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-[#fcfcfd] text-xs font-medium text-[#194d79] hover:border-[#194d79] hover:bg-[#eef4f9] transition cursor-pointer"
                      >
                        {proj.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Save button before the horizontal divider */}
          {!readOnly && (
            <div className="pt-1 flex flex-wrap items-center justify-end gap-3 text-xs">
              {saveError ? (
                <span role="alert" className="text-[#b42318]">
                  {saveError}
                </span>
              ) : isDirty ? (
                <span className="font-medium text-[#9a5b08]">
                  {t('common.unsavedChanges')}
                </span>
              ) : savedAt ? (
                <span className="text-[#515f74]">
                  {t('student.savedAt', { time: formatTimestamp(savedAt, locale) })}
                </span>
              ) : null}

              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="academic-blue px-4 py-2 rounded-full font-medium transition cursor-pointer disabled:opacity-60"
              >
                {saving
                  ? t('common.saving')
                  : savedNotice && !isDirty
                    ? t('student.weekSaved', { week: shortLabel })
                    : t('student.saveWeekUpdate', { week: shortLabel })}
              </button>
            </div>
          )}

          {/* Append-only Feedback (clean separate section below divider) */}
          {feedbackList.length > 0 && (
            <div className="pt-5 border-t border-[#e2e6ee]">
              <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
                    {t('student.feedback')}
                  </h3>
                  <span className="text-xs text-[#8a96a8]">{t('student.privateAdminsAndYou')}</span>
                </div>
                <div className="divide-y divide-[#eef0f5] -my-2">
                  {feedbackList.map((fb) => (
                    <div key={fb.id} className="py-3.5 flex items-start gap-3">
                      <UserAvatar
                        user={{ name: fb.author_name, avatar_url: fb.author_avatar_url }}
                        size="sm"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#1c2430]">{fb.author_name}</span>
                          <span className="text-[#8a96a8]">{formatTimestamp(fb.created_at, locale)}</span>
                        </div>
                        <p className="text-sm text-[#1c2430] leading-relaxed whitespace-pre-wrap">
                          {fb.body_text}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
