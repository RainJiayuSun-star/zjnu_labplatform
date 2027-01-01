import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { adminApi } from '../../api/admin.js';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { UserAvatar } from '../../components/AccountMenu.jsx';
import StatusPill, {
  StatusCountsGrid,
  StatusMarker,
  statusDotLabel,
} from '../../components/StatusPill.jsx';
import {
  SidebarResizeHandle,
  SidebarToggleButton,
  useSidebarFocusHandoff,
  useSidebarState,
} from '../../components/SidebarControls.jsx';
import Timeline from '../../components/Timeline.jsx';
import { FOCUSABLE_SELECTOR } from '../../utils/useDialogFocusTrap.js';
import {
  formatTimestamp,
  formatWeekDateRange,
  weekLongLabel,
  weekShortLabel,
} from '../../utils/dates.js';
import { formatAcademicMeta, parseYearFromAdminRoute } from './AdminLayout.jsx';
import { buildWeekOverviewFingerprint } from '../../utils/liveUpdates.js';
import { useLiveUpdateCheck } from '../../utils/useLiveUpdateCheck.js';

function RefreshIcon({ className = 'w-3.5 h-3.5 shrink-0' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

function rowUrgencyRank(row) {
  if (!row?.submitted || !row.report) return 4;
  if (row.report.status === 'NEED_PI' && !row.report.request_resolved) return 0;
  if (row.report.status === 'SLOW') return 1;
  if (row.report.status === 'NEED_PI' && row.report.request_resolved) return 2;
  return 3;
}

function renderAdminWeekMeta(week) {
  if (week.due_tag === 'Draft') {
    return <span className="text-xs text-[#8a96a8]">Draft</span>;
  }
  const allSubmitted = week.expected_count > 0 && week.submitted_count >= week.expected_count;
  return (
    <span
      className={`text-xs tabular-nums ${
        allSubmitted ? 'text-[#376593]' : 'text-[#b45309] font-medium'
      }`}
    >
      {week.submitted_count}/{week.expected_count}
    </span>
  );
}

function patchReportIntoOverview(prev, updatedReport) {
  if (!prev || !updatedReport) return prev;

  const memberUpdates = (prev.member_updates || []).map((row) => {
    if (row.report?.id !== updatedReport.id) return row;
    const nextDots = row.four_week_strip?.dots
      ? row.four_week_strip.dots.map((d) =>
          d.week_key === updatedReport.week_key
            ? {
                ...d,
                submitted: true,
                status: updatedReport.status,
                request_resolved: updatedReport.request_resolved,
              }
            : d,
        )
      : row.four_week_strip?.dots;

    return {
      ...row,
      report: updatedReport,
      four_week_strip: row.four_week_strip
        ? { ...row.four_week_strip, dots: nextDots }
        : row.four_week_strip,
    };
  });

  // Never remove items from needs_your_input on Seen or Resolve; update fields in place.
  const needsYourInput = (prev.needs_your_input || []).map((item) => {
    if (item.report_id !== updatedReport.id) return item;
    return {
      ...item,
      seen_by_admin: updatedReport.seen_by_admin,
      seen_by_id: updatedReport.seen_by_id,
      seen_by_name: updatedReport.seen_by_name,
      request_resolved: updatedReport.request_resolved,
      request_resolved_at: updatedReport.request_resolved_at,
      resolved_by_id: updatedReport.resolved_by_id,
      resolved_by_name: updatedReport.resolved_by_name,
    };
  });

  const attentionItems = (prev.lab_summary?.attention_items || []).map((item) => {
    if (item.report_id !== updatedReport.id) return item;
    return {
      ...item,
      request_resolved: updatedReport.request_resolved,
    };
  });

  const openNeedPi = memberUpdates.filter(
    (r) => r.submitted && r.report?.status === 'NEED_PI' && !r.report.request_resolved,
  ).length;
  const resolvedNeedPi = memberUpdates.filter(
    (r) => r.submitted && r.report?.status === 'NEED_PI' && r.report.request_resolved,
  ).length;

  return {
    ...prev,
    member_updates: memberUpdates,
    needs_your_input: needsYourInput,
    lab_summary: prev.lab_summary
      ? {
          ...prev.lab_summary,
          attention_items: attentionItems,
          counts: prev.lab_summary.counts
            ? {
                ...prev.lab_summary.counts,
                open_need_pi: openNeedPi,
                resolved_need_pi: resolvedNeedPi,
              }
            : prev.lab_summary.counts,
        }
      : prev.lab_summary,
  };
}

function MonthlyRollupView({ yearMonth }) {
  const { locale, t } = useI18n();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!yearMonth) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    adminApi
      .getMonthSummary(yearMonth)
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Unable to load monthly summary.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [yearMonth, retryKey]);

  if (loading) {
    return (
      <div className="max-w-5xl w-full py-12 text-sm text-[#515f74]">
        {t('monthly.loading')}
      </div>
    );
  }

  if (error || !summary) {
    return (
      <section
        role="alert"
        className="max-w-5xl w-full bg-white rounded-xl border border-[#e7a9a2] p-6 text-sm text-[#b42318] flex flex-wrap items-center justify-between gap-3"
      >
        <span>{error || 'Monthly digest not found.'}</span>
        <button
          type="button"
          onClick={() => setRetryKey((n) => n + 1)}
          className="px-3.5 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-xs font-medium text-[#194d79] hover:border-[#194d79] cursor-pointer"
        >
          Retry
        </button>
      </section>
    );
  }

  const weeks = summary.weeks || [];
  const overallUpdates = Array.isArray(summary.overall_updates)
    ? [...summary.overall_updates].sort((a, b) => {
        const weekCmp = String(a.week_start || a.week_key).localeCompare(
          String(b.week_start || b.week_key),
        );
        if (weekCmp !== 0) return weekCmp;
        const nameCmp = String(a.user_name || '').localeCompare(String(b.user_name || ''));
        if (nameCmp !== 0) return nameCmp;
        return String(a.report_id || '').localeCompare(String(b.report_id || ''));
      })
    : [];
  const updates = summary.project_updates || [];

  return (
    <div className="max-w-5xl w-full space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
          {summary.label}
        </h2>
        <span className="text-xs text-[#515f74] tabular-nums">
          Avg {Number(summary.average_submitted ?? 0).toFixed(1)} /{' '}
          {Number(summary.average_expected ?? 0).toFixed(1)} submitted
        </span>
      </div>

      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-4">
        <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
          {t('monthly.title')}
        </h3>
        <StatusCountsGrid counts={summary.counts} />
      </section>

      {weeks.length > 0 && (
        <section className="bg-white rounded-xl border border-[#e2e6ee] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#eef0f5] text-base font-semibold text-[#1c2430] tracking-tight">
            {t('monthly.weeklyBreakdown')}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#eef0f5] text-[#515f74]">
                  <th className="py-2.5 px-6 font-medium">{t('monthly.weekHeader')}</th>
                  <th className="py-2.5 px-4 text-right font-medium">{t('monthly.submittedHeader')}</th>
                  <th className="py-2.5 px-4 text-right font-medium">{t('status.ON_TRACK')}</th>
                  <th className="py-2.5 px-4 text-right font-medium">{t('status.SLOW')}</th>
                  <th className="py-2.5 px-4 text-right font-medium">{t('status.NEED_PI')}</th>
                  <th className="py-2.5 px-6 text-right font-medium">{t('status.MISSING')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef0f5]">
                {weeks.map((wk) => (
                  <tr key={wk.week_key} className="hover:bg-[#fcfcfd]">
                    <td className="py-2.5 px-6 font-medium">
                      <Link
                        to={`/admin/reports/${wk.week_key}`}
                        className="text-[#194d79] hover:underline"
                      >
                        {weekLongLabel(wk.week_key)} ({weekShortLabel(wk.week_key)})
                      </Link>
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-[#1c2430]">
                      {wk.submitted_count}/{wk.expected_count}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-[#1f6b3b]">
                      {wk.on_track}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-[#9a5b08]">
                      {wk.slow}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-[#b42318]">
                      {wk.need_pi}
                    </td>
                    <td className="py-2.5 px-6 text-right tabular-nums text-[#515f74]">
                      {wk.missing}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
        <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
          {t('monthly.overallProgress')}
        </h3>
        {overallUpdates.length === 0 ? (
          <p className="text-sm text-[#8a96a8]">
            {t('monthly.noOverallUpdates')}
          </p>
        ) : (
          <ul className="divide-y divide-[#eef0f5] -my-2">
            {overallUpdates.map((item) => {
              const range =
                item.week_start && item.week_end
                  ? formatWeekDateRange(item.week_start, item.week_end)
                  : '';
              return (
                <li
                  key={item.report_id || `${item.week_key}-${item.user_id}`}
                  className="py-3 flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {item.user_name && (
                        <span className="font-semibold text-[#1c2430]">{item.user_name}</span>
                      )}
                      <StatusPill
                        status={item.status}
                        resolved={item.request_resolved}
                      />
                      {range && <span className="text-[#8a96a8]">{range}</span>}
                    </div>
                    <p className="text-sm text-[#1c2430] leading-relaxed whitespace-pre-wrap">
                      {item.overall_text}
                    </p>
                  </div>
                  <Link
                    to={`/admin/reports/${item.week_key}`}
                    className="shrink-0 text-xs text-[#376593] hover:text-[#194d79] font-medium"
                  >
                    {weekShortLabel(item.week_key)} →
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
        <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
          {t('monthly.projectUpdates')}
        </h3>
        {updates.length === 0 ? (
          <p className="text-sm text-[#8a96a8]">{t('monthly.noProjectUpdatesRecorded')}</p>
        ) : (
          <ul className="divide-y divide-[#eef0f5] -my-2">
            {updates.map((item, idx) => (
              <li
                key={`${item.report_id}-${item.project_id}-${idx}`}
                className="py-3 flex flex-wrap items-start justify-between gap-3"
              >
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Link
                      to={`/admin/projects/${item.project_id}`}
                      className="font-semibold text-[#194d79] hover:underline"
                    >
                      {item.project_title}
                    </Link>
                    {item.stage_label && (
                      <span className="px-2 py-0.5 rounded bg-[#f2f4f8] text-[#376593]">
                        {item.stage_label}
                      </span>
                    )}
                    {item.user_name && (
                      <span className="text-[#515f74]">{item.user_name}</span>
                    )}
                  </div>
                  <p className="text-sm text-[#1c2430] leading-relaxed">{item.body_text}</p>
                </div>
                <Link
                  to={`/admin/reports/${item.week_key}`}
                  className="shrink-0 text-xs text-[#376593] hover:text-[#194d79] font-medium"
                >
                  {weekShortLabel(item.week_key)} →
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const DEFAULT_PEEK_WIDTH = 440;
const MIN_PEEK_WIDTH = 340;
const MAX_PEEK_WIDTH = 680;
const PEEK_WIDTH_STORAGE_KEY = 'labplatform_admin_peek_w';

function clampPeekWidth(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_PEEK_WIDTH;
  return Math.max(MIN_PEEK_WIDTH, Math.min(MAX_PEEK_WIDTH, Math.round(num)));
}

function loadPeekWidth() {
  try {
    const raw = window.localStorage.getItem(PEEK_WIDTH_STORAGE_KEY);
    if (!raw) return DEFAULT_PEEK_WIDTH;
    return clampPeekWidth(Number(raw));
  } catch {
    return DEFAULT_PEEK_WIDTH;
  }
}

export default function ReportsOverview() {
  const { locale, t } = useI18n();
  const { weekKey, yearMonth } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const expandParam = searchParams.get('expand');
  const isMonthMode = Boolean(yearMonth);

  const [selectedYear, setSelectedYear] = useState(() =>
    parseYearFromAdminRoute(location.pathname, weekKey, yearMonth),
  );
  const loadedYearRef = useRef(null);
  const pendingNavYearRef = useRef(null);
  const [timeline, setTimeline] = useState(null);
  const [loadingTimeline, setLoadingTimeline] = useState(true);
  const [timelineError, setTimelineError] = useState('');
  const [timelineRetryKey, setTimelineRetryKey] = useState(0);

  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(!isMonthMode);
  const [overviewError, setOverviewError] = useState('');
  const [overviewRetryKey, setOverviewRetryKey] = useState(0);

  const [expandedUserId, setExpandedUserId] = useState(null);
  const [highlightedUserId, setHighlightedUserId] = useState(null);
  const highlightTimerRef = useRef(null);
  const handledExpandRef = useRef(null);
  const prevRouteYearRef = useRef(parseYearFromAdminRoute(location.pathname, weekKey, yearMonth));

  const [replyDrafts, setReplyDrafts] = useState({});
  const [replyErrors, setReplyErrors] = useState({});
  const [actionError, setActionError] = useState('');
  const sidebar = useSidebarState();
  const [peekWidth, setPeekWidth] = useState(() => loadPeekWidth());
  const collapseBtnRef = useRef(null);
  const expandBtnRef = useRef(null);
  const sidebarShellRef = useRef(null);
  const peekAsideRef = useRef(null);
  const peekCloseBtnRef = useRef(null);
  const peekRestoreFocusRef = useRef(null);
  const expandedUserIdRef = useRef(expandedUserId);
  expandedUserIdRef.current = expandedUserId;

  const closePeekPanel = useCallback(() => {
    setExpandedUserId(null);
    const prev = peekRestoreFocusRef.current;
    peekRestoreFocusRef.current = null;
    if (prev && prev.isConnected && typeof prev.focus === 'function') {
      requestAnimationFrame(() => {
        if (prev.isConnected) prev.focus();
      });
    }
  }, []);

  const togglePeekForUser = useCallback((userId, triggerEl = null) => {
    if (expandedUserIdRef.current === userId) {
      closePeekPanel();
      return;
    }
    if (triggerEl instanceof HTMLElement) {
      peekRestoreFocusRef.current = triggerEl;
    } else if (!expandedUserIdRef.current && document.activeElement instanceof HTMLElement) {
      peekRestoreFocusRef.current = document.activeElement;
    }
    setExpandedUserId(userId);
    setHighlightedUserId(null);
  }, [closePeekPanel]);
  useSidebarFocusHandoff(sidebar.collapsed, collapseBtnRef, expandBtnRef);

  const handleSetPeekWidth = useCallback((nextWidth) => {
    const clamped = clampPeekWidth(nextWidth);
    setPeekWidth(clamped);
    try {
      window.localStorage.setItem(PEEK_WIDTH_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleResetPeekWidth = useCallback(() => {
    handleSetPeekWidth(DEFAULT_PEEK_WIDTH);
  }, [handleSetPeekWidth]);

  useEffect(() => {
    if (!expandedUserId) return undefined;
    peekCloseBtnRef.current?.focus();
    function onKeyDown(e) {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        closePeekPanel();
        return;
      }
      // On mobile (< lg), the peek panel renders as a fixed slide-over over a backdrop; trap Tab focus.
      if (
        e.key === 'Tab' &&
        typeof window !== 'undefined' &&
        window.innerWidth < 1024 &&
        peekAsideRef.current
      ) {
        const focusable = Array.from(
          peekAsideRef.current.querySelectorAll(FOCUSABLE_SELECTOR),
        ).filter((el) => el instanceof HTMLElement);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!peekAsideRef.current.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expandedUserId, closePeekPanel]);
  const [seenBusyId, setSeenBusyId] = useState(null);
  const [resolveBusyId, setResolveBusyId] = useState(null);
  const [feedbackBusyId, setFeedbackBusyId] = useState(null);
  const [remindBusyKey, setRemindBusyKey] = useState(null);
  const [waiveFormOpen, setWaiveFormOpen] = useState(false);
  const [waiveNoteDraft, setWaiveNoteDraft] = useState('');
  const [waiveBusy, setWaiveBusy] = useState(false);
  const [remindNotice, setRemindNotice] = useState('');
  const weekHeadingRef = useRef(null);
  const updatePillRef = useRef(null);
  const timelineYearRef = useRef(selectedYear ?? timeline?.year);
  timelineYearRef.current = selectedYear ?? timeline?.year;

  useEffect(() => {
    const routeYear = parseYearFromAdminRoute(location.pathname, weekKey, yearMonth);
    if (routeYear !== null && routeYear !== prevRouteYearRef.current) {
      prevRouteYearRef.current = routeYear;
      pendingNavYearRef.current = null;
      setSelectedYear((prev) => (prev === routeYear ? prev : routeYear));
    }
  }, [location.pathname, weekKey, yearMonth]);

  useEffect(() => {
    if (
      (selectedYear !== null && loadedYearRef.current === selectedYear) ||
      (selectedYear === null && loadedYearRef.current !== null)
    ) {
      setTimelineError('');
      setLoadingTimeline(false);
      pendingNavYearRef.current = null;
      return undefined;
    }
    let active = true;
    setLoadingTimeline(true);
    setTimelineError('');
    adminApi
      .getTimeline(selectedYear ?? undefined)
      .then((data) => {
        if (!active) return;
        setTimeline(data);
        loadedYearRef.current = data.year;
        if (prevRouteYearRef.current === null) {
          prevRouteYearRef.current = data.year;
        }
        if (pendingNavYearRef.current === data.year) {
          pendingNavYearRef.current = null;
          const firstWeek = data.months?.[0]?.weeks?.[0]?.week_key;
          const target =
            data.current_week_key && data.current_week_key.startsWith(`${data.year}-`)
              ? data.current_week_key
              : firstWeek;
          if (target) {
            navigate(`/admin/reports/${target}`);
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        pendingNavYearRef.current = null;
        setTimelineError(err?.message || 'Unable to load timeline.');
      })
      .finally(() => {
        if (active) setLoadingTimeline(false);
      });
    return () => {
      active = false;
    };
  }, [selectedYear, timelineRetryKey, navigate]);

  const activeWeekKey = isMonthMode ? null : weekKey || timeline?.current_week_key || null;

  const hasOverview = Boolean(overview);
  const hasActiveMutation = Boolean(
    seenBusyId || resolveBusyId || feedbackBusyId || remindBusyKey || waiveBusy,
  );

  const fetchWeekUpdate = useCallback(async (targetWeekKey) => {
    const yr = timelineYearRef.current;
    const [freshOverview, freshTimeline] = await Promise.all([
      adminApi.getWeekOverview(targetWeekKey),
      yr != null
        ? adminApi.getTimeline(yr).catch(() => null)
        : adminApi.getTimeline().catch(() => null),
    ]);
    return { overview: freshOverview, timeline: freshTimeline };
  }, []);

  const {
    hasPendingUpdate,
    invalidate: invalidatePendingUpdates,
    consumePending,
  } = useLiveUpdateCheck({
    enabled: !isMonthMode && Boolean(activeWeekKey) && !loadingOverview && !overviewError && hasOverview,
    resourceKey: activeWeekKey,
    currentData: overview,
    getFingerprint: buildWeekOverviewFingerprint,
    fetcher: fetchWeekUpdate,
    isBusy: hasActiveMutation,
  });

  const handleApplyPendingUpdate = useCallback(() => {
    const shouldRestoreFocus =
      typeof document !== 'undefined' && document.activeElement === updatePillRef.current;
    const data = consumePending();
    if (!data?.overview) return;

    setOverview(data.overview);
    if (data.timeline) {
      setTimeline(data.timeline);
    }
    const openId = expandedUserIdRef.current;
    if (openId) {
      const stillExists = (data.overview.member_updates || []).some(
        (row) => row.user_id === openId && row.submitted && row.report,
      );
      if (!stillExists) {
        setExpandedUserId(null);
        peekRestoreFocusRef.current = null;
      }
    }
    if (shouldRestoreFocus) {
      weekHeadingRef.current?.focus();
    }
  }, [consumePending]);

  useEffect(() => {
    if (isMonthMode || !activeWeekKey) return undefined;
    let active = true;
    setLoadingOverview(true);
    setOverviewError('');
    setActionError('');
    setReplyErrors({});
    setRemindNotice('');
    setExpandedUserId(null);
    peekRestoreFocusRef.current = null;
    setHighlightedUserId(null);

    adminApi
      .getWeekOverview(activeWeekKey)
      .then((data) => {
        if (!active) return;
        setOverview(data);
      })
      .catch((err) => {
        if (!active) return;
        setOverview(null);
        setOverviewError(err?.message || 'Unable to load weekly overview.');
      })
      .finally(() => {
        if (active) setLoadingOverview(false);
      });

    return () => {
      active = false;
    };
  }, [isMonthMode, activeWeekKey, overviewRetryKey]);

  const triggerHighlight = useCallback((userId) => {
    setHighlightedUserId(userId);
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedUserId(null);
    }, 1500);
  }, []);

  useEffect(
    () => () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    },
    [],
  );

  const jumpToMemberRow = useCallback(
    (userId) => {
      setExpandedUserId(userId);
      triggerHighlight(userId);
      requestAnimationFrame(() => {
        const el = document.getElementById(`member-row-${userId}`);
        el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      });
    },
    [triggerHighlight],
  );

  useEffect(() => {
    handledExpandRef.current = null;
  }, [activeWeekKey, location.key]);

  useEffect(() => {
    if (isMonthMode || !overview || !activeWeekKey || !expandParam) return;
    if (overview.week_key !== activeWeekKey) return;
    const key = `${overview.week_key}:${expandParam}:${location.key}`;
    if (handledExpandRef.current === key) return;
    handledExpandRef.current = key;
    jumpToMemberRow(expandParam);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('expand');
    setSearchParams(nextParams, { replace: true });
  }, [
    isMonthMode,
    overview,
    activeWeekKey,
    expandParam,
    location.key,
    jumpToMemberRow,
    searchParams,
    setSearchParams,
  ]);

  const hasUnsavedReplyDraft = useMemo(
    () => Object.values(replyDrafts).some((val) => String(val || '').trim().length > 0),
    [replyDrafts],
  );

  useEffect(() => {
    if (!hasUnsavedReplyDraft) return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedReplyDraft]);

  function handleRetryTimeline() {
    loadedYearRef.current = null;
    setTimelineRetryKey((n) => n + 1);
  }

  function handleYearChange(year) {
    pendingNavYearRef.current = year;
    setSelectedYear(year);
  }

  function handleSelectWeek(wk) {
    const yr = Number(String(wk || '').slice(0, 4));
    pendingNavYearRef.current = null;
    if (Number.isFinite(yr) && yr >= 1990 && yr <= 2100) {
      setSelectedYear(yr);
    }
    navigate(`/admin/reports/${wk}`);
  }

  function handleSelectMonth(ym) {
    const yr = Number(String(ym || '').slice(0, 4));
    pendingNavYearRef.current = null;
    if (Number.isFinite(yr) && yr >= 1990 && yr <= 2100) {
      setSelectedYear(yr);
    }
    navigate(`/admin/months/${ym}`);
  }

  async function handleToggleSeen(reportId, nextSeen) {
    if (seenBusyId) return;
    setSeenBusyId(reportId);
    setActionError('');
    try {
      const updated = await adminApi.setReportSeen(reportId, nextSeen);
      setOverview((prev) => patchReportIntoOverview(prev, updated));
      invalidatePendingUpdates();
    } catch (err) {
      setActionError(err?.message || 'Unable to update seen status.');
    } finally {
      setSeenBusyId(null);
    }
  }

  async function handleToggleResolve(reportId, nextResolved) {
    if (resolveBusyId) return;
    setResolveBusyId(reportId);
    setActionError('');
    try {
      const updated = await adminApi.setReportResolved(reportId, nextResolved);
      setOverview((prev) => patchReportIntoOverview(prev, updated));
      invalidatePendingUpdates();
    } catch (err) {
      setActionError(err?.message || 'Unable to update request status.');
    } finally {
      setResolveBusyId(null);
    }
  }

  async function handleSendFeedback(reportId, alsoResolve) {
    if (feedbackBusyId) return;
    const text = (replyDrafts[reportId] || '').trim();
    if (!text) {
      setReplyErrors((prev) => ({
        ...prev,
        [reportId]: 'Please enter a note before sending a reply.',
      }));
      return;
    }
    setFeedbackBusyId(reportId);
    setReplyErrors((prev) => ({ ...prev, [reportId]: '' }));
    try {
      const updated = await adminApi.addReportFeedback(reportId, {
        body_text: text,
        also_resolve: alsoResolve,
      });
      setOverview((prev) => patchReportIntoOverview(prev, updated));
      setReplyDrafts((prev) => ({ ...prev, [reportId]: '' }));
      invalidatePendingUpdates();
    } catch (err) {
      setReplyErrors((prev) => ({
        ...prev,
        [reportId]: err?.message || 'Unable to send reply.',
      }));
    } finally {
      setFeedbackBusyId(null);
    }
  }

  async function handleRemind(userId = null) {
    if (!overview || remindBusyKey) return;
    const key = userId || 'all';
    setRemindBusyKey(key);
    setActionError('');
    setRemindNotice('');
    try {
      const res = await adminApi.remindWeek(overview.week_key, userId);
      const remindedSet = new Set([
        ...(res.reminded_user_ids || []),
        ...(res.already_reminded_user_ids || []),
      ]);
      setOverview((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          member_updates: (prev.member_updates || []).map((row) =>
            remindedSet.has(row.user_id)
              ? { ...row, has_reminder: true, reminded_at: row.reminded_at || new Date().toISOString() }
              : row,
          ),
        };
      });
      invalidatePendingUpdates();
      if (userId) {
        setRemindNotice(
          res.count_created > 0
            ? 'In-app reminder sent (no email or WeChat).'
            : 'In-app reminder was already sent.',
        );
      } else {
        setRemindNotice(
          res.count_created > 0
            ? `In-app reminders sent (${res.count_created}) — no email or WeChat.`
            : 'All missing members were already reminded.',
        );
      }
    } catch (err) {
      setActionError(err?.message || 'Unable to send in-app reminders.');
    } finally {
      setRemindBusyKey(null);
    }
  }

  const activeTimelineWeek = useMemo(() => {
    if (!timeline?.months || !activeWeekKey) return null;
    for (const m of timeline.months) {
      const found = (m.weeks || []).find((w) => w.week_key === activeWeekKey);
      if (found) return found;
    }
    return null;
  }, [timeline, activeWeekKey]);

  const sortedRows = useMemo(() => {
    const rows = (overview?.member_updates || []).filter(
      (r) => r.submitted || r.expected_this_week,
    );
    return [...rows].sort((a, b) => {
      const diff = rowUrgencyRank(a) - rowUrgencyRank(b);
      if (diff !== 0) return diff;
      return String(a.user_name || '').localeCompare(String(b.user_name || ''));
    });
  }, [overview]);

  const submittedRows = useMemo(
    () => sortedRows.filter((r) => r.submitted && r.report),
    [sortedRows],
  );
  const missingRows = useMemo(
    () => sortedRows.filter((r) => !r.submitted && r.expected_this_week),
    [sortedRows],
  );
  const unremindedMissingRows = missingRows.filter((r) => !r.has_reminder);
  const projectGroups = useMemo(() => {
    const byProject = new Map();
    for (const row of submittedRows) {
      for (const pu of row.report?.project_updates || []) {
        if (!byProject.has(pu.project_id)) {
          byProject.set(pu.project_id, {
            project_id: pu.project_id,
            project_title: pu.project_title,
            entries: [],
          });
        }
        byProject.get(pu.project_id).entries.push({
          id: pu.id,
          user_id: row.user_id,
          user_name: row.user_name,
          stage_label: pu.stage_label || '',
          body_text: pu.body_text,
        });
      }
    }
    return Array.from(byProject.values());
  }, [submittedRows]);
  const counts = overview?.lab_summary?.counts || {};
  const expectedCount = Number(counts.expected ?? sortedRows.length);
  const submittedCount = Number(counts.submitted ?? submittedRows.length);
  async function handleSetWeekWaived(waived, note = null) {
    if (!overview || waiveBusy) return;
    setWaiveBusy(true);
    setActionError('');
    try {
      const updated = await adminApi.setWeekWaived(overview.week_key, { waived, note });
      setOverview(updated);
      setWaiveFormOpen(false);
      setWaiveNoteDraft('');
      invalidatePendingUpdates();
    } catch (err) {
      setActionError(err?.message || 'Unable to update week waiver.');
    } finally {
      setWaiveBusy(false);
    }
  }

  const isDraftWeek = activeTimelineWeek?.due_tag === 'Draft';
  const hideKpiGrid = submittedCount === 0;
  const hideRemindButtons = isDraftWeek || submittedCount === 0;
  const earlierOpenRequests = (
    Array.isArray(overview?.earlier_open_requests) ? overview.earlier_open_requests : []
  ).filter((item) => Number(item.open_count ?? item.member_names?.length ?? 0) > 0);
  const totalEarlierOpen = earlierOpenRequests.reduce(
    (sum, item) => sum + Number(item.open_count ?? item.member_names?.length ?? 0),
    0,
  );
  const selectedMemberRow = !isMonthMode && expandedUserId
    ? submittedRows.find((r) => r.user_id === expandedUserId) || null
    : null;
  const peekOpen = Boolean(selectedMemberRow);

  return (
    <div
      ref={sidebarShellRef}
      data-sidebar-shell=""
      style={{
        '--sidebar-w': `${sidebar.effectiveWidth}px`,
        '--sidebar-panel-w': `${sidebar.width}px`,
        '--peek-w': `${peekOpen ? peekWidth : 0}px`,
        '--peek-panel-w': `${peekWidth}px`,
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

      <Timeline
        className={`lg:overflow-hidden transition-[width,opacity,visibility] duration-200 ease-out lg:shrink-0 ${
          sidebar.collapsed
            ? 'lg:w-0 lg:opacity-0 lg:invisible'
            : 'lg:w-[var(--sidebar-w)] lg:opacity-100'
        }`}
        year={selectedYear ?? timeline?.year}
        availableYears={timeline?.available_years || []}
        onYearChange={handleYearChange}
        months={timeline?.months || []}
        activeWeekKey={activeWeekKey}
        currentWeekKey={timeline?.current_week_key || null}
        activeYearMonth={isMonthMode ? yearMonth : null}
        onSelectWeek={handleSelectWeek}
        onSelectMonth={handleSelectMonth}
        renderWeekMeta={renderAdminWeekMeta}
        loading={loadingTimeline}
        error={timelineError}
        onRetry={handleRetryTimeline}
        headerAction={
          !sidebar.collapsed ? (
            <SidebarToggleButton
              ref={collapseBtnRef}
              collapsed={false}
              onClick={sidebar.toggleCollapsed}
              className="hidden lg:inline-flex"
            />
          ) : null
        }
      />

      {!sidebar.collapsed && (
        <SidebarResizeHandle
          width={sidebar.width}
          onResizeEnd={sidebar.setWidth}
          onReset={sidebar.resetWidth}
          containerRef={sidebarShellRef}
        />
      )}

      <main
        className={`flex-1 min-w-0 bg-[#f9f9fd] p-6 sm:p-8 ${
          peekOpen
            ? sidebar.collapsed
              ? 'lg:pl-14 lg:pr-6'
              : 'lg:pl-8 lg:pr-6'
            : 'lg:pl-[max(3.5rem,calc(50vw-32rem-var(--sidebar-w)))] lg:pr-8'
        } transition-[padding] duration-200 ease-out`}
      >
        {isMonthMode ? (
          <MonthlyRollupView yearMonth={yearMonth} />
        ) : !activeWeekKey && timelineError ? (
          <section
            role="alert"
            className="max-w-5xl w-full bg-white rounded-xl border border-[#e7a9a2] p-6 text-sm text-[#b42318] flex flex-wrap items-center justify-between gap-3"
          >
            <span>{timelineError}</span>
            <button
              type="button"
              onClick={handleRetryTimeline}
              className="px-3.5 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-xs font-medium text-[#194d79] hover:border-[#194d79] cursor-pointer"
            >
              Retry
            </button>
          </section>
        ) : !activeWeekKey && !loadingTimeline ? (
          <section className="max-w-5xl w-full bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
            No reporting weeks available.
          </section>
        ) : loadingOverview ? (
          <div className="max-w-5xl w-full py-12 text-sm text-[#515f74]">
            Loading weekly reports...
          </div>
        ) : overviewError || !overview ? (
          <section
            role="alert"
            className="max-w-5xl w-full bg-white rounded-xl border border-[#e7a9a2] p-6 text-sm text-[#b42318] flex flex-wrap items-center justify-between gap-3"
          >
            <span>{overviewError || 'Weekly overview not found.'}</span>
            <button
              type="button"
              onClick={() => setOverviewRetryKey((n) => n + 1)}
              className="px-3.5 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-xs font-medium text-[#194d79] hover:border-[#194d79] cursor-pointer"
            >
              Retry
            </button>
          </section>
        ) : (
          <div className="max-w-5xl w-full space-y-6">
            {/* Header Row */}
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h2
                  ref={weekHeadingRef}
                  tabIndex={-1}
                  className="text-2xl font-semibold tracking-tight text-[#194d79] focus:outline-none"
                >
                  {weekLongLabel(overview.week_key, locale)}
                </h2>
                <span className="text-sm text-[#515f74] tabular-nums">
                  {formatWeekDateRange(overview.week_start, overview.week_end, locale)}
                </span>
                {isDraftWeek && <StatusPill status="DRAFT" variant="badge" />}
                {overview.is_waived && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#f1f3f7] text-[#515f74] border border-[#dce2ec]">
                    {t('admin.weekWaivedBadge')}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {hasPendingUpdate && (
                  <button
                    ref={updatePillRef}
                    type="button"
                    onClick={handleApplyPendingUpdate}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#c7d9ea] bg-[#eef4f9] px-3 py-1 text-xs font-medium text-[#194d79] hover:bg-[#dfe9f4] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#194d79]/40"
                  >
                    <RefreshIcon />
                    <span>{t('common.updatesAvailable')}</span>
                  </button>
                )}
                {!isDraftWeek && (expectedCount > 0 || submittedCount > 0) && (
                  <span className="text-xs font-medium text-[#515f74] tabular-nums">
                    {expectedCount > 0
                      ? t('admin.reportedRatio', {
                          submitted: submittedCount,
                          expected: expectedCount,
                        })
                      : t('admin.reportedCount', { submitted: submittedCount })}
                  </span>
                )}
                {overview.is_waived ? (
                  <button
                    type="button"
                    disabled={waiveBusy}
                    onClick={() => handleSetWeekWaived(false, null)}
                    className="px-2.5 py-1 rounded-full border border-[#d6dce6] bg-white text-xs font-medium text-[#515f74] hover:border-[#194d79] hover:text-[#194d79] transition cursor-pointer disabled:opacity-60"
                  >
                    {t('admin.unwaiveWeek')}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={waiveBusy}
                    onClick={() => {
                      setWaiveNoteDraft(overview.waived_note || '');
                      setWaiveFormOpen((prev) => !prev);
                    }}
                    className="px-2.5 py-1 rounded-full border border-[#d6dce6] bg-white text-xs font-medium text-[#515f74] hover:border-[#194d79] hover:text-[#194d79] transition cursor-pointer disabled:opacity-60"
                  >
                    {t('admin.waiveWeek')}
                  </button>
                )}
              </div>
            </div>

            {waiveFormOpen && !overview.is_waived && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSetWeekWaived(true, waiveNoteDraft.trim() || null);
                }}
                className="rounded-xl border border-[#e2e6ee] bg-white px-4 py-3 flex flex-wrap items-center gap-2 text-xs"
              >
                <input
                  type="text"
                  value={waiveNoteDraft}
                  onChange={(e) => setWaiveNoteDraft(e.target.value)}
                  placeholder={t('admin.waiveNotePlaceholder')}
                  className="flex-1 min-w-[200px] rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-1.5 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
                />
                <button
                  type="button"
                  onClick={() => setWaiveFormOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-[#d6dce6] text-[#515f74] cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={waiveBusy}
                  className="academic-blue px-3 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-60"
                >
                  {t('admin.waiveConfirm')}
                </button>
              </form>
            )}

            {overview.is_waived && (
              <div className="rounded-xl border border-[#dce2ec] bg-[#f1f3f7] px-4 py-2.5 text-xs text-[#515f74] flex flex-wrap items-center gap-2">
                <span>{t('admin.waivedAdminBanner')}</span>
                {overview.waived_note && (
                  <span className="font-medium text-[#1c2430]">
                    {locale === 'zh-CN' ? `（${overview.waived_note}）` : `(${overview.waived_note})`}
                  </span>
                )}
              </div>
            )}

            {actionError && (
              <div
                role="alert"
                className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-4 py-2.5 text-xs text-[#b42318]"
              >
                {actionError}
              </div>
            )}

            {/* Quiet 1-line cross-week link for earlier unresolved NEED_PI requests */}
            {earlierOpenRequests.length > 0 && totalEarlierOpen > 0 && (
              <div className="rounded-lg border border-[#e2e6ee] bg-white px-4 py-2 text-xs text-[#515f74] flex flex-wrap items-center gap-x-1.5 gap-y-1">
                <span>
                  {totalEarlierOpen === 1
                    ? t('admin.earlierUnresolvedOne')
                    : t('admin.earlierUnresolvedMany', { count: totalEarlierOpen })}
                </span>
                {earlierOpenRequests.map((req, idx) => (
                  <span key={req.week_key} className="inline-flex items-center">
                    <Link
                      to={`/admin/reports/${req.week_key}`}
                      title={
                        req.member_names?.length
                          ? `${req.open_count} open: ${req.member_names.join(', ')}`
                          : `${req.open_count} open`
                      }
                      className="font-medium text-[#194d79] hover:underline underline-offset-2 whitespace-nowrap"
                    >
                      {req.week_key.slice(0, 4) !== overview.week_key.slice(0, 4)
                        ? `${weekShortLabel(req.week_key)} (${req.week_key.slice(0, 4)}) →`
                        : `${weekShortLabel(req.week_key)} →`}
                    </Link>
                    {idx < earlierOpenRequests.length - 1 && (
                      <span className="text-[#8a96a8]">,</span>
                    )}
                  </span>
                ))}
              </div>
            )}

            {/* 1. Member Updates (Who did what — Need PI pinned first, zero duplication) */}
            <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
                  {t('admin.memberUpdates')}
                </h3>
                {submittedRows.length > 0 && missingRows.length === 0 && (
                  <span className="text-xs text-[#515f74]">
                    {t('admin.allSubmitted', { count: expectedCount || submittedRows.length })}
                  </span>
                )}
              </div>

              {hideKpiGrid ? (
                <p className="py-3 text-sm text-[#8a96a8]">
                  {isDraftWeek
                    ? t('admin.draftEmpty')
                    : sortedRows.length === 0
                      ? t('admin.noTrackedMembers')
                      : t('admin.awaitingCheckins')}
                </p>
              ) : (
                <div className="divide-y divide-[#eef0f5] -my-1">
                  {submittedRows.map((row) => {
                    const rep = row.report;
                    const isExp = expandedUserId === row.user_id;
                    const isHi = highlightedUserId === row.user_id;
                    const hasOpenPiRequest =
                      rep.status === 'NEED_PI' && !rep.request_resolved;

                    return (
                      <div
                        key={row.user_id}
                        id={`member-row-${row.user_id}`}
                        className={`scroll-mt-20 ${isHi ? 'row-highlight' : ''}`.trim()}
                      >
                        {/* Clean Compact Row (click opens right peek panel) */}
                        <div
                          role="button"
                          tabIndex={0}
                          aria-expanded={isExp}
                          onClick={(e) => {
                            togglePeekForUser(row.user_id, e.currentTarget);
                          }}
                          onKeyDown={(e) => {
                            if (e.key !== 'Enter' && e.key !== ' ') return;
                            if (
                              e.target !== e.currentTarget &&
                              e.target.closest?.('button, a, input, select, textarea')
                            ) {
                              return;
                            }
                            e.preventDefault();
                            togglePeekForUser(row.user_id, e.currentTarget);
                          }}
                          className={`py-3.5 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 items-start cursor-pointer -mx-2 px-2 rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#194d79]/40 ${
                            isExp ? 'bg-[#eef4f9]/70' : 'hover:bg-[#fcfcfd]'
                          }`}
                        >
                          <div className="md:col-span-3 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-[#1c2430]">
                                {row.user_name}
                              </span>
                              {rep.edited_after_seen && (
                                <StatusPill status="EDITED" variant="badge" />
                              )}
                            </div>
                            <StatusPill
                              status={rep.status}
                              resolved={rep.request_resolved}
                            />
                          </div>

                          <div className="md:col-span-6 space-y-1 min-w-0">
                            <p className="text-xs leading-relaxed text-[#1c2430] line-clamp-2">
                              {rep.overall_text}
                            </p>
                            {hasOpenPiRequest && rep.blocker_text && (
                              <p className="text-xs leading-relaxed text-[#b42318] line-clamp-2">
                                {rep.blocker_text}
                              </p>
                            )}
                            {(rep.feedback?.length || 0) > 0 && (
                              <div className="text-xs font-medium text-[#194d79]">
                                {t('admin.replied')}
                              </div>
                            )}
                          </div>

                          <div
                            className="md:col-span-3 flex flex-wrap items-center md:justify-end gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {hasOpenPiRequest && (
                              <button
                                type="button"
                                disabled={resolveBusyId === rep.id}
                                onClick={() => handleToggleResolve(rep.id, true)}
                                className="px-2.5 py-1 rounded-md border border-[#c7d9ea] bg-[#eef4f9] text-[#194d79] hover:bg-[#194d79] hover:text-white text-xs font-medium transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
                              >
                                {resolveBusyId === rep.id ? t('common.saving') : t('admin.resolve')}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={seenBusyId === rep.id}
                              onClick={() => handleToggleSeen(rep.id, !rep.seen_by_admin)}
                              title={t('admin.seenTitle')}
                              className={`px-2 py-1 rounded-md text-xs font-medium transition cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                                rep.seen_by_admin
                                  ? 'bg-[#eef4f9] text-[#194d79]'
                                  : 'text-[#515f74] hover:bg-[#f1f3f7] hover:text-[#194d79]'
                              }`}
                            >
                              {rep.seen_by_admin ? t('admin.seenDone') : t('admin.seen')}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 2. Not reported yet (Who didn't report + Remind / Remind All) */}
            {!hideRemindButtons && !overview.is_waived && missingRows.length > 0 && (
              <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
                    {t('admin.notReportedYet', { count: missingRows.length })}
                  </h3>
                  <div className="flex items-center gap-3">
                    {remindNotice && (
                      <span className="text-xs text-[#1f6b3b]">{remindNotice}</span>
                    )}
                    {unremindedMissingRows.length > 0 ? (
                      <span className="relative group inline-flex items-center">
                        <button
                          type="button"
                          disabled={remindBusyKey === 'all'}
                          onClick={() => handleRemind(null)}
                          aria-describedby="remind-all-tooltip"
                          className="text-xs text-[#376593] hover:text-[#194d79] font-medium cursor-pointer disabled:opacity-60 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
                        >
                          {remindBusyKey === 'all'
                            ? t('admin.sending')
                            : `${t('admin.remindAll')} (${unremindedMissingRows.length})`}
                        </button>
                        <span
                          id="remind-all-tooltip"
                          role="tooltip"
                          className="pointer-events-none absolute right-0 bottom-full mb-2 w-max max-w-[16rem] rounded-lg bg-[#1c2430] px-2.5 py-1.5 text-xs leading-snug text-white shadow-md opacity-0 translate-y-0.5 transition-all duration-150 group-hover:opacity-100 group-hover:translate-y-0 group-has-[:focus-visible]:opacity-100 group-has-[:focus-visible]:translate-y-0 z-20"
                        >
                          {t('admin.remindTooltip')}
                        </span>
                      </span>
                    ) : (
                      <span className="text-xs text-[#515f74]">{t('admin.allMissingReminded')}</span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {missingRows.map((row) => (
                    <div
                      key={row.user_id}
                      id={`member-row-${row.user_id}`}
                      className="scroll-mt-20 rounded-xl bg-[#f5f7fb] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-medium text-[#1c2430] truncate">
                        {row.user_name}
                      </span>
                      <button
                        type="button"
                        disabled={row.has_reminder || remindBusyKey === row.user_id}
                        onClick={() => handleRemind(row.user_id)}
                        title={
                          row.has_reminder
                            ? t('admin.remindTitleAlready')
                            : t('admin.remindTitleSend')
                        }
                        className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                          row.has_reminder
                            ? 'text-[#8a96a8] cursor-default'
                            : 'text-[#376593] hover:text-[#194d79] cursor-pointer disabled:opacity-60'
                        }`}
                      >
                        {remindBusyKey === row.user_id
                          ? t('admin.sending')
                          : row.has_reminder
                            ? t('admin.reminderSent')
                            : t('admin.remindInApp')}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 3. Project Updates (cleanly grouped by project) */}
            {projectGroups.length > 0 && (
              <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-4">
                <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
                  {t('admin.projectUpdates')}
                </h3>

                <div className="space-y-5">
                  {projectGroups.map((group) => (
                    <div key={group.project_id} className="space-y-1">
                      <Link
                        to={`/admin/projects/${group.project_id}`}
                        className="inline-block text-sm font-semibold text-[#194d79] hover:underline"
                      >
                        {group.project_title}
                      </Link>
                      <div className="divide-y divide-[#eef0f5]">
                        {group.entries.map((entry) => (
                          <div
                            key={entry.id}
                            className="py-3 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 items-start"
                          >
                            <div className="md:col-span-3 space-y-0.5 min-w-0">
                              <button
                                type="button"
                                onClick={() => jumpToMemberRow(entry.user_id)}
                                className="block text-left text-xs font-semibold text-[#1c2430] hover:text-[#194d79] hover:underline cursor-pointer"
                              >
                                {entry.user_name}
                              </button>
                              {entry.stage_label && (
                                <div className="text-xs text-[#515f74]">
                                  {t('admin.stageLabel')} {entry.stage_label}
                                </div>
                              )}
                            </div>
                            <p className="md:col-span-9 text-xs leading-relaxed text-[#1c2430]">
                              {entry.body_text}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* Notion-style resizable Right Peek Panel (shrinks <main> on desktop, slide-over on mobile) */}
      {peekOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/25 lg:hidden"
            aria-hidden="true"
            onClick={closePeekPanel}
          />
          <SidebarResizeHandle
            width={peekWidth}
            onResizeEnd={handleSetPeekWidth}
            onReset={handleResetPeekWidth}
            containerRef={sidebarShellRef}
            side="right"
            minWidth={MIN_PEEK_WIDTH}
            maxWidth={MAX_PEEK_WIDTH}
            cssVarPrefix="--peek"
            ariaLabel="Resize detail panel"
          />
          <aside
            ref={peekAsideRef}
            role="complementary"
            aria-label="Member report detail"
            className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white shadow-2xl lg:shadow-none lg:static lg:z-auto lg:max-w-none lg:w-[var(--peek-w)] lg:shrink-0 lg:overflow-hidden transition-[width] duration-200 ease-out"
          >
            {(() => {
              const row = selectedMemberRow;
              const rep = row.report;
              const metaLine = formatAcademicMeta(row);
              const hasOpenPiRequest = rep.status === 'NEED_PI' && !rep.request_resolved;
              const strip = row.four_week_strip;
              const draftText = replyDrafts[rep.id] || '';
              const isDraftEmpty = !draftText.trim();
              const rowReplyError = replyErrors[rep.id] || '';

              return (
                <div className="h-full lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[var(--peek-panel-w)] lg:border-l border-[#e2e6ee] bg-white flex flex-col text-xs">
                  {/* Peek Header */}
                  <div className="px-5 py-4 border-b border-[#e8ecf2] flex items-start justify-between gap-3 shrink-0">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[#1c2430] tracking-tight truncate">
                          {row.user_name}
                        </h3>
                        <StatusPill status={rep.status} resolved={rep.request_resolved} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#515f74]">
                        {metaLine && <span>{metaLine}</span>}
                        <span className="text-[#8a96a8] truncate">{row.email}</span>
                      </div>
                    </div>
                    <button
                      ref={peekCloseBtnRef}
                      type="button"
                      onClick={closePeekPanel}
                      aria-label="Close detail panel"
                      className="w-8 h-8 rounded-full border border-[#d6dce6] text-[#515f74] hover:text-[#1c2430] hover:bg-[#f4f6f9] flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
                    >
                      <svg
                        viewBox="0 0 16 16"
                        className="w-3.5 h-3.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <path d="M4 4L12 12M12 4L4 12" />
                      </svg>
                    </button>
                  </div>

                  {/* Scrollable Body */}
                  <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
                    {strip && (
                      <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-[#eef0f5]">
                        {(strip.dots || []).map((dot) => {
                          const short = weekShortLabel(dot.week_key);
                          const label = statusDotLabel(dot);
                          const isActiveDot = dot.week_key === overview.week_key;
                          return (
                            <button
                              key={dot.week_key}
                              type="button"
                              aria-current={isActiveDot ? 'page' : undefined}
                              onClick={() =>
                                navigate(
                                  `/admin/reports/${dot.week_key}?expand=${row.user_id}`,
                                )
                              }
                              aria-label={`${row.user_name} ${short}: ${label}`}
                              title={`${short}: ${label}`}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md transition cursor-pointer ${
                                isActiveDot
                                  ? 'bg-[#eef4f9] text-[#194d79] ring-1 ring-[#c7d9ea] font-semibold'
                                  : 'text-[#515f74] hover:bg-[#eef4f9] hover:text-[#194d79]'
                              }`}
                            >
                              <span className="tabular-nums">{short}</span>
                              <StatusMarker item={dot} size="sm" />
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {rep.edited_after_seen && (
                      <p className="text-xs text-[#376593] bg-[#eef4f9] border border-[#c7d9ea] rounded-lg px-3 py-2">
                        {rep.seen_by_name
                          ? `Edited since seen by ${rep.seen_by_name}`
                          : 'Edited since seen'}
                      </p>
                    )}

                    {(rep.status === 'NEED_PI' || rep.blocker_text) && (
                      <div
                        className={`rounded-xl border p-3.5 flex flex-wrap items-start justify-between gap-3 ${
                          rep.request_resolved
                            ? 'border-[#d6dce6] bg-[#f9f9fd]'
                            : 'border-[#e7a9a2] bg-[#fffaf8]'
                        }`}
                      >
                        <div className="space-y-0.5 min-w-0 flex-1">
                          <div
                            className={`font-semibold ${
                              rep.request_resolved ? 'text-[#515f74]' : 'text-[#b42318]'
                            }`}
                          >
                            {rep.request_resolved
                              ? 'Request (Resolved)'
                              : 'Open Request for PI'}
                          </div>
                          <p className="text-sm text-[#1c2430] leading-relaxed">
                            {rep.blocker_text}
                          </p>
                          {rep.request_resolved && rep.resolved_by_name && (
                            <div className="text-xs text-[#515f74] pt-0.5">
                              Resolved by {rep.resolved_by_name}
                            </div>
                          )}
                        </div>
                        {rep.status === 'NEED_PI' && (
                          <button
                            type="button"
                            disabled={resolveBusyId === rep.id}
                            onClick={() =>
                              handleToggleResolve(rep.id, !rep.request_resolved)
                            }
                            className={`shrink-0 px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer disabled:opacity-60 ${
                              rep.request_resolved
                                ? 'border-[#d6dce6] bg-white text-[#515f74] hover:border-[#194d79] hover:text-[#194d79]'
                                : 'border-[#c7d9ea] bg-[#eef4f9] text-[#194d79] hover:bg-[#194d79] hover:text-white'
                            }`}
                          >
                            {rep.request_resolved ? t('admin.reopen') : t('admin.markResolved')}
                          </button>
                        )}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="font-semibold text-[#515f74] uppercase tracking-wider text-xs">
                        {t('admin.thisWeeksProgress')}
                      </div>
                      <div className="bg-[#f9f9fd] rounded-xl border border-[#eef0f5] p-3.5">
                        <p className="text-sm text-[#1c2430] leading-relaxed whitespace-pre-wrap">
                          {rep.overall_text || t('admin.noProgressProvided')}
                        </p>
                      </div>
                    </div>

                    {(rep.project_updates || []).length > 0 && (
                      <div className="space-y-1.5">
                        <div className="font-semibold text-[#515f74] uppercase tracking-wider text-xs">
                          {t('admin.projectUpdates')}
                        </div>
                        <div className="space-y-2">
                          {rep.project_updates.map((pu) => (
                            <div
                              key={pu.id}
                              className="bg-[#f9f9fd] rounded-xl border border-[#eef0f5] p-3.5 space-y-0.5"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Link
                                  to={`/admin/projects/${pu.project_id}`}
                                  className="font-semibold text-[#194d79] hover:underline"
                                >
                                  {pu.project_title}
                                </Link>
                                {pu.stage_label && (
                                  <span className="text-[#515f74]">
                                    {t('admin.stageLabel')} {pu.stage_label}
                                  </span>
                                )}
                              </div>
                              <p className="text-sm text-[#1c2430] leading-relaxed">
                                {pu.body_text}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="font-semibold text-[#515f74] uppercase tracking-wider text-xs">
                        {t('admin.nextWeeksGoal')}
                      </div>
                      <div className="bg-[#f9f9fd] rounded-xl border border-[#eef0f5] p-3.5">
                        <p className="text-sm text-[#1c2430] leading-relaxed">
                          {rep.next_goal_text || t('admin.noGoalSpecified')}
                        </p>
                      </div>
                    </div>

                    {/* Append-Only Feedback Thread & Composer */}
                    <div className="pt-4 border-t border-[#e8ecf2] space-y-3">
                      {(rep.feedback || []).length > 0 && (
                        <div className="space-y-2">
                          {rep.feedback.map((fb) => (
                            <div
                              key={fb.id}
                              className="flex items-start gap-2.5 bg-[#f9f9fd] border border-[#dce6f2] rounded-xl px-3.5 py-2.5"
                            >
                              <UserAvatar
                                user={{
                                  name: fb.author_name,
                                  avatar_url: fb.author_avatar_url,
                                  role: 'ADMIN',
                                  is_active: true,
                                }}
                                size="sm"
                                className="w-6 h-6 mt-0.5"
                              />
                              <div className="flex-1 min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-semibold text-[#194d79]">
                                    {fb.author_name}
                                  </span>
                                  <span className="text-[#8a96a8]">
                                    {formatTimestamp(fb.created_at, locale)}
                                  </span>
                                </div>
                                <p className="text-[#1c2430] leading-relaxed">
                                  {fb.body_text}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <textarea
                          rows={2}
                          value={draftText}
                          onChange={(e) => {
                            setReplyDrafts((prev) => ({
                              ...prev,
                              [rep.id]: e.target.value,
                            }));
                            if (rowReplyError) {
                              setReplyErrors((prev) => ({
                                ...prev,
                                [rep.id]: '',
                              }));
                            }
                          }}
                          placeholder={t('admin.replyPlaceholder', { name: row.user_name })}
                          className="w-full rounded-xl border border-[#d6dce6] bg-white px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79] resize-none"
                        />
                        {rowReplyError && (
                          <p role="alert" className="text-xs text-[#b42318]">
                            {rowReplyError}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={feedbackBusyId === rep.id || isDraftEmpty}
                          onClick={() => handleSendFeedback(rep.id, false)}
                          className="px-3.5 py-1.5 rounded-full border border-[#c7d9ea] bg-[#eef4f9] text-[#194d79] hover:bg-[#dfe9f4] font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {t('admin.sendReply')}
                        </button>
                        {hasOpenPiRequest && (
                          <button
                            type="button"
                            disabled={feedbackBusyId === rep.id || isDraftEmpty}
                            onClick={() => handleSendFeedback(rep.id, true)}
                            className="academic-blue px-3.5 py-1.5 rounded-full font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {t('admin.replyAndResolve')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </aside>
        </>
      )}
    </div>
  );
}
