import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { authApi } from '../../api/auth.js';
import { directionsApi } from '../../api/directions.js';
import { meApi } from '../../api/me.js';
import { projectsApi } from '../../api/projects.js';
import {
  SidebarResizeHandle,
  SidebarToggleButton,
  useSidebarFocusHandoff,
  useSidebarState,
} from '../../components/SidebarControls.jsx';
import StatusPill, { StatusMarker } from '../../components/StatusPill.jsx';
import Timeline from '../../components/Timeline.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { weekLongLabel } from '../../utils/dates.js';
import { useEventStream } from '../../utils/useEventStream.js';
import StudentRightRail from './StudentRightRail.jsx';

function getJoinedYear(joinedAt) {
  if (!joinedAt) return null;
  const d = new Date(joinedAt);
  if (Number.isNaN(d.getTime())) return null;
  return d.getFullYear();
}

function renderCompactMarker(status, label) {
  return (
    <span title={label} className="inline-flex items-center">
      <StatusMarker status={status} size="sm" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

function renderStudentWeekMeta(week, t) {
  if (week.is_waived && !week.submitted) {
    return (
      <span className="text-xs font-medium text-[#515f74] whitespace-nowrap">
        {t('status.WAIVED')}
      </span>
    );
  }
  if (week.is_private && !week.submitted) {
    return (
      <span className="text-xs font-medium text-[#515f74] whitespace-nowrap">
        {t('audience.privateOnly')}
      </span>
    );
  }
  if (!week.submitted && week.expected !== false && week.has_reminder) {
    return (
      <span className="text-xs font-medium text-[#9a5b08] whitespace-nowrap">
        {t('status.REMINDER')}
      </span>
    );
  }
  if (week.submitted) {
    if (week.status === 'NEED_PI' && !week.request_resolved) {
      return <StatusPill status="NEED_PI" resolved={false} />;
    }
    if (week.seen_by_admin && week.edited_after_seen) {
      return renderCompactMarker('EDITED', t('student.editedSinceSeen'));
    }
    if (week.seen_by_admin) {
      return renderCompactMarker('RESOLVED', t('status.SEEN'));
    }
    if (week.status === 'NEED_PI') {
      return renderCompactMarker('RESOLVED', t('status.RESOLVED'));
    }
    if (week.status === 'SLOW') {
      return renderCompactMarker('SLOW', t('status.SLOW'));
    }
    if (week.status === 'ON_TRACK') {
      return renderCompactMarker('ON_TRACK', t('status.ON_TRACK'));
    }
    return renderCompactMarker('ON_TRACK', t('student.timelineSaved'));
  }
  if (week.expected === false) {
    return null;
  }
  if (week.due_tag === 'Due Fri') {
    return (
      <span className="text-xs text-[#b45309] font-medium whitespace-nowrap">
        {t('status.DUE_FRI')}
      </span>
    );
  }
  if (week.due_tag) {
    const tagText = week.due_tag === 'Draft' ? t('status.DRAFT') : week.due_tag;
    return <span className="text-xs text-[#8a96a8] whitespace-nowrap">{tagText}</span>;
  }
  return <span className="text-xs text-[#8a96a8] whitespace-nowrap">{t('status.DRAFT')}</span>;
}

function parseYearFromRoute(pathname, weekKey, yearMonth) {
  const fromParam = weekKey || yearMonth || '';
  let match = fromParam.match(/^(\d{4})-/);
  if (!match && typeof pathname === 'string') {
    match = pathname.match(/^\/student\/(?:weeks|months)\/(\d{4})-/);
  }
  if (!match) return null;
  const yr = Number(match[1]);
  return Number.isFinite(yr) && yr >= 1990 && yr <= 2100 ? yr : null;
}

export default function StudentLayout() {
  const { isAlumni } = useAuth();
  const { t, locale } = useI18n();
  const params = useParams();
  const location = useLocation();
  const [pendingReflections, setPendingReflections] = useState(0);
  const [pendingInvitations, setPendingInvitations] = useState([]);
  const [inviteBusyId, setInviteBusyId] = useState(null);
  const [inviteError, setInviteError] = useState('');

  const refreshInvitations = useCallback(() => {
    if (isAlumni) {
      setPendingInvitations([]);
      return Promise.resolve();
    }
    return projectsApi
      .listMyInvitations()
      .then((items) => {
        setPendingInvitations(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        // Keep last known invitations on transient error.
      });
  }, [isAlumni]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      meApi
        .listReflections()
        .then((res) => {
          if (!active) return;
          setPendingReflections(Number(res?.pending_count ?? 0));
        })
        .catch(() => {
          if (active) setPendingReflections(0);
        });
      if (!isAlumni) {
        projectsApi
          .listMyInvitations()
          .then((items) => {
            if (!active) return;
            setPendingInvitations(Array.isArray(items) ? items : []);
          })
          .catch(() => {});
      }
    };
    refresh();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', refresh);
    };
  }, [location.pathname, isAlumni]);

  useEventStream(
    ['project.updated', 'reflection.updated', 'report.updated'],
    (payload) => {
      if (payload?.type === 'reflection.updated') {
        meApi
          .listReflections()
          .then((res) => setPendingReflections(Number(res?.pending_count ?? 0)))
          .catch(() => {});
      } else if (payload?.type === 'project.updated' && !isAlumni) {
        refreshInvitations();
        refreshProjects();
      } else if (payload?.type === 'report.updated') {
        refreshTimeline();
      }
    },
    { enabled: true },
  );
  const navigate = useNavigate();

  const leftSidebar = useSidebarState('labplatform_student_left_sidebar', { maxWidth: 340 });
  const rightSidebar = useSidebarState('labplatform_student_right_sidebar', { maxWidth: 340 });
  const shellRef = useRef(null);
  const leftCollapseRef = useRef(null);
  const leftExpandRef = useRef(null);
  const rightCollapseRef = useRef(null);
  const rightExpandRef = useRef(null);
  useSidebarFocusHandoff(leftSidebar.collapsed, leftCollapseRef, leftExpandRef);
  useSidebarFocusHandoff(rightSidebar.collapsed, rightCollapseRef, rightExpandRef);

  const [selectedYear, setSelectedYear] = useState(() =>
    parseYearFromRoute(location.pathname, params.weekKey, params.yearMonth),
  );
  const fetchedYearRef = useRef(undefined);
  const [timeline, setTimeline] = useState(null);
  const [timelineLoading, setTimelineLoading] = useState(true);
  const [timelineError, setTimelineError] = useState('');

  const [myProjects, setMyProjects] = useState([]);
  const [otherProjects, setOtherProjects] = useState([]);
  const [directions, setDirections] = useState([]);
  const [directoryUsers, setDirectoryUsers] = useState([]);
  const [directoryLoading, setDirectoryLoading] = useState(() => !isAlumni);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState('');
  const [directionsError, setDirectionsError] = useState('');
  const [projectDetailsCache, setProjectDetailsCache] = useState({});
  const projectDetailsCacheRef = useRef({});
  const [lastWeekKey, setLastWeekKey] = useState(null);
  const [backLink, setBackLink] = useState({ to: '/student/weeks', label: 'Weekly Reports' });
  const [pendingProjectBlock, setPendingProjectBlock] = useState(null);
  const [currentWeekDraftProjectIds, setCurrentWeekDraftProjectIds] = useState(() => new Set());
  const [currentWeekSavedProjectIds, setCurrentWeekSavedProjectIds] = useState(() => new Set());
  const [currentWeekEditable, setCurrentWeekEditable] = useState(true);
  const blockSeqRef = useRef(0);
  const pendingNavYearRef = useRef(null);
  const timelineReqSeqRef = useRef(0);

  const isWeekRoute = location.pathname.startsWith('/student/weeks');

  useEffect(() => {
    if (!isWeekRoute) {
      setCurrentWeekEditable(true);
    }
  }, [isWeekRoute]);
  const isMonthRoute = location.pathname.startsWith('/student/months/');
  const isProjectRoute = location.pathname.startsWith('/student/projects/');
  const isDirectionRoute = location.pathname.startsWith('/student/directions/');

  const routeWeekKey = isWeekRoute ? params.weekKey || null : null;
  const routeYearMonth = isMonthRoute ? params.yearMonth || null : null;
  const selectedProjectId =
    isProjectRoute && params.id && params.id !== 'new' ? params.id : null;
  const selectedDirectionId = isDirectionRoute ? params.id || null : null;

  const defaultWeekKey = timeline?.default_week_key || timeline?.current_week_key || null;
  const activeWeekKey = routeWeekKey || lastWeekKey || defaultWeekKey;

  useEffect(() => {
    if (routeWeekKey) {
      setLastWeekKey(routeWeekKey);
      const yr = Number(routeWeekKey.slice(0, 4));
      if (Number.isFinite(yr) && yr >= 1990 && yr <= 2100) {
        setSelectedYear((prev) => {
          if (prev === null || prev === yr) return prev;
          pendingNavYearRef.current = null;
          return yr;
        });
      }
    }
  }, [routeWeekKey]);

  useEffect(() => {
    if (routeYearMonth) {
      const yr = Number(routeYearMonth.slice(0, 4));
      if (Number.isFinite(yr) && yr >= 1990 && yr <= 2100) {
        setSelectedYear((prev) => {
          if (prev === null || prev === yr) return prev;
          pendingNavYearRef.current = null;
          return yr;
        });
      }
    }
  }, [routeYearMonth]);

  useEffect(() => {
    if (!timeline) return;
    if (isWeekRoute && activeWeekKey) {
      let monthLabel = '';
      for (const m of timeline.months || []) {
        if (m.weeks?.some((w) => w.week_key === activeWeekKey)) {
          monthLabel = m.label;
          break;
        }
      }
      const wLabel = weekLongLabel(activeWeekKey);
      setBackLink({
        to: `/student/weeks/${activeWeekKey}`,
        label: monthLabel ? `${monthLabel} · ${wLabel}` : wLabel,
      });
    } else if (isMonthRoute && routeYearMonth) {
      const found = (timeline.months || []).find((m) => m.year_month === routeYearMonth);
      setBackLink({
        to: `/student/months/${routeYearMonth}`,
        label: found ? `${found.label} Summary` : `${routeYearMonth} Summary`,
      });
    }
  }, [timeline, isWeekRoute, isMonthRoute, activeWeekKey, routeYearMonth]);

  const loadTimeline = useCallback(
    async (yearArg) => {
      const reqSeq = ++timelineReqSeqRef.current;
      setTimelineLoading(true);
      setTimelineError('');
      try {
        const data = await meApi.getTimeline(yearArg ?? undefined);
        if (reqSeq !== timelineReqSeqRef.current) return null;
        fetchedYearRef.current = data.year;
        setTimeline(data);
        setSelectedYear((prev) => (prev === null ? data.year : prev));
        if (pendingNavYearRef.current === data.year) {
          pendingNavYearRef.current = null;
          if (data.months?.length > 0 && data.months[0].weeks?.length > 0) {
            const targetDefault = data.default_week_key || data.current_week_key;
            const preferred =
              data.year === Number(targetDefault?.slice(0, 4))
                ? targetDefault
                : data.months[0].weeks[0].week_key;
            navigate(`/student/weeks/${preferred}`);
          }
        }
        return data;
      } catch (err) {
        if (reqSeq !== timelineReqSeqRef.current) return null;
        pendingNavYearRef.current = null;
        setTimelineError(err?.message || 'Unable to load timeline.');
        return null;
      } finally {
        if (reqSeq === timelineReqSeqRef.current) {
          setTimelineLoading(false);
        }
      }
    },
    [navigate],
  );

  const refreshTimeline = useCallback(() => loadTimeline(selectedYear), [loadTimeline, selectedYear]);

  useEffect(() => {
    if (selectedYear !== null && fetchedYearRef.current === selectedYear) {
      timelineReqSeqRef.current += 1;
      setTimelineLoading(false);
      setTimelineError('');
      pendingNavYearRef.current = null;
      return;
    }
    loadTimeline(selectedYear);
  }, [selectedYear, loadTimeline]);

  const refreshProjects = useCallback(async () => {
    setProjectsLoading(true);
    setProjectsError('');
    try {
      if (isAlumni) {
        const mine = await projectsApi.list({ scope: 'mine' });
        setMyProjects(Array.isArray(mine) ? mine : []);
        setOtherProjects([]);
      } else {
        const [mine, all] = await Promise.all([
          projectsApi.list({ scope: 'mine' }),
          projectsApi.list({ scope: 'all' }),
        ]);
        setMyProjects(Array.isArray(mine) ? mine : []);
        const others = (Array.isArray(all) ? all : [])
          .filter((p) => !p.is_member && (p.status === 'ACTIVE' || p.status === 'COMPLETED'))
          .sort((a, b) => {
            if (a.status === b.status) return 0;
            return a.status === 'ACTIVE' ? -1 : 1;
          });
        setOtherProjects(others);
      }
    } catch (err) {
      setProjectsError(err?.message || 'Unable to load projects.');
    } finally {
      setProjectsLoading(false);
    }
  }, [isAlumni]);

  const refreshDirections = useCallback(async () => {
    if (isAlumni) {
      setDirections([]);
      setDirectionsError('');
      return [];
    }
    setDirectionsError('');
    try {
      const data = await directionsApi.list();
      const openLab = (Array.isArray(data) ? data : []).filter(
        (d) => d.status === 'OPEN' && d.visibility === 'LAB',
      );
      setDirections(openLab);
      return openLab;
    } catch (err) {
      setDirectionsError(err?.message || 'Unable to load open directions.');
      return [];
    }
  }, [isAlumni]);

  useEffect(() => {
    refreshProjects();
    refreshDirections();
    if (!isAlumni) {
      let active = true;
      setDirectoryLoading(true);
      authApi
        .listActiveUsers()
        .then((users) => {
          if (active) setDirectoryUsers(Array.isArray(users) ? users : []);
        })
        .catch(() => {
          if (active) setDirectoryUsers([]);
        })
        .finally(() => {
          if (active) setDirectoryLoading(false);
        });
      return () => {
        active = false;
      };
    }
    setDirectoryUsers([]);
    setDirectoryLoading(false);
    return undefined;
  }, [isAlumni, refreshProjects, refreshDirections]);

  const ensureProjectDetail = useCallback(async (projectId, { force = false } = {}) => {
    if (!projectId) return null;
    if (!force && projectDetailsCacheRef.current[projectId]) {
      return projectDetailsCacheRef.current[projectId];
    }
    try {
      const detail = await projectsApi.get(projectId);
      projectDetailsCacheRef.current = {
        ...projectDetailsCacheRef.current,
        [projectId]: detail,
      };
      setProjectDetailsCache((prev) => ({ ...prev, [projectId]: detail }));
      return detail;
    } catch {
      return null;
    }
  }, []);

  const cacheProjectDetail = useCallback((detail) => {
    if (!detail?.id) return;
    if (projectDetailsCacheRef.current[detail.id] === detail) return;
    projectDetailsCacheRef.current = {
      ...projectDetailsCacheRef.current,
      [detail.id]: detail,
    };
    setProjectDetailsCache((prev) => ({ ...prev, [detail.id]: detail }));
  }, []);

  const handleYearChange = useCallback((nextYear) => {
    pendingNavYearRef.current = nextYear;
    setSelectedYear(nextYear);
  }, []);

  const handleSelectWeek = useCallback(
    (weekKey) => {
      setLastWeekKey(weekKey);
      navigate(`/student/weeks/${weekKey}`);
    },
    [navigate],
  );

  const handleSelectMonth = useCallback(
    (yearMonth) => {
      navigate(`/student/months/${yearMonth}`);
    },
    [navigate],
  );

  const handleLogProjectInWeek = useCallback(
    (projectId) => {
      const targetWeek = activeWeekKey || defaultWeekKey;
      if (!targetWeek || isAlumni) return;
      ensureProjectDetail(projectId);
      blockSeqRef.current += 1;
      setPendingProjectBlock({
        weekKey: targetWeek,
        projectId,
        seq: blockSeqRef.current,
      });
      if (!isWeekRoute || routeWeekKey !== targetWeek) {
        navigate(`/student/weeks/${targetWeek}`);
      }
    },
    [activeWeekKey, defaultWeekKey, isAlumni, ensureProjectDetail, isWeekRoute, routeWeekKey, navigate],
  );

  const clearPendingProjectBlock = useCallback(() => {
    setPendingProjectBlock(null);
  }, []);

  const setCurrentWeekProjectStates = useCallback(({ draftIds, savedIds }) => {
    setCurrentWeekDraftProjectIds(draftIds instanceof Set ? draftIds : new Set());
    setCurrentWeekSavedProjectIds(savedIds instanceof Set ? savedIds : new Set());
  }, []);

  const usersById = useMemo(() => {
    const map = new Map();
    directoryUsers.forEach((u) => map.set(u.id, u));
    return map;
  }, [directoryUsers]);

  const joinedYear = getJoinedYear(timeline?.joined_at);
  const tenureLabel = joinedYear
    ? isAlumni
      ? `${joinedYear} – ${timeline?.tenure_end_year || 'Alumni'}`
      : `${joinedYear} – Present`
    : null;
  const timelineFooter = timeline ? (
    <>
      {tenureLabel && (
        <div className="flex items-center justify-between">
          <span>Lab tenure</span>
          <span className="font-semibold text-[#194d79]">{tenureLabel}</span>
        </div>
      )}
      <div className="flex items-center justify-between">
        <span>Logged weeks</span>
        <span className="font-semibold text-[#194d79]">
          {timeline.logged_weeks_total} {timeline.logged_weeks_total === 1 ? 'week' : 'weeks'}
        </span>
      </div>
    </>
  ) : null;

  const outletContext = useMemo(
    () => ({
      timeline,
      timelineLoading,
      timelineError,
      refreshTimeline,
      selectedYear,
      activeWeekKey,
      myProjects,
      otherProjects,
      directions,
      directoryUsers,
      directoryLoading,
      usersById,
      projectsLoading,
      projectsError,
      directionsError,
      refreshProjects,
      refreshDirections,
      pendingInvitations,
      refreshInvitations,
      projectDetailsCache,
      ensureProjectDetail,
      cacheProjectDetail,
      pendingProjectBlock,
      clearPendingProjectBlock,
      setCurrentWeekProjectStates,
      setCurrentWeekEditable,
      backLink,
    }),
    [
      timeline,
      timelineLoading,
      timelineError,
      refreshTimeline,
      selectedYear,
      activeWeekKey,
      myProjects,
      otherProjects,
      directions,
      directoryUsers,
      directoryLoading,
      usersById,
      projectsLoading,
      projectsError,
      directionsError,
      refreshProjects,
      refreshDirections,
      pendingInvitations,
      refreshInvitations,
      projectDetailsCache,
      ensureProjectDetail,
      cacheProjectDetail,
      pendingProjectBlock,
      clearPendingProjectBlock,
      setCurrentWeekProjectStates,
      setCurrentWeekEditable,
      backLink,
    ],
  );

  const stickySidebarClass = isAlumni
    ? 'lg:sticky lg:top-[6.25rem] lg:self-start lg:h-[calc(100vh-6.25rem)] lg:overflow-y-auto'
    : 'lg:sticky lg:top-16 lg:self-start lg:h-[calc(100vh-4rem)] lg:overflow-y-auto';

  return (
    <div
      ref={shellRef}
      data-sidebar-shell=""
      style={{
        '--sidebar-w': `${leftSidebar.effectiveWidth}px`,
        '--sidebar-panel-w': `${leftSidebar.width}px`,
        '--right-sidebar-w': `${rightSidebar.effectiveWidth}px`,
        '--right-sidebar-panel-w': `${rightSidebar.width}px`,
      }}
      className="relative flex flex-col lg:flex-row min-h-[calc(100vh-4rem)] bg-[#f9f9fd]"
    >
      {leftSidebar.collapsed && (
        <SidebarToggleButton
          ref={leftExpandRef}
          collapsed
          onClick={leftSidebar.toggleCollapsed}
          className={`hidden lg:inline-flex lg:fixed ${isAlumni ? 'lg:top-[7.25rem]' : 'lg:top-20'} lg:left-4 lg:z-20 bg-white border border-[#e2e6ee] shadow-xs`}
        />
      )}

      {rightSidebar.collapsed && (
        <SidebarToggleButton
          ref={rightExpandRef}
          side="right"
          collapsed
          onClick={rightSidebar.toggleCollapsed}
          className={`hidden lg:inline-flex lg:fixed ${isAlumni ? 'lg:top-[7.25rem]' : 'lg:top-20'} lg:right-4 lg:z-20 bg-white border border-[#e2e6ee] shadow-xs`}
        />
      )}

      <Timeline
        className={`${stickySidebarClass} lg:overflow-hidden transition-[width,opacity,visibility] duration-200 ease-out lg:shrink-0 ${
          leftSidebar.collapsed
            ? 'lg:w-0 lg:opacity-0 lg:invisible'
            : 'lg:w-[var(--sidebar-w)] lg:opacity-100'
        }`}
        year={selectedYear ?? timeline?.year ?? undefined}
        availableYears={timeline?.available_years ?? []}
        onYearChange={handleYearChange}
        months={timeline?.months ?? []}
        activeWeekKey={isWeekRoute ? activeWeekKey : null}
        currentWeekKey={timeline?.current_week_key || null}
        activeYearMonth={isMonthRoute ? routeYearMonth : null}
        onSelectWeek={handleSelectWeek}
        onSelectMonth={handleSelectMonth}
        renderWeekMeta={(week) => renderStudentWeekMeta(week, t)}
        loading={timelineLoading}
        error={timelineError}
        onRetry={refreshTimeline}
        headerAction={
          !leftSidebar.collapsed ? (
            <SidebarToggleButton
              ref={leftCollapseRef}
              collapsed={false}
              onClick={leftSidebar.toggleCollapsed}
              className="hidden lg:inline-flex"
            />
          ) : null
        }
        footer={timelineFooter}
      />

      {!leftSidebar.collapsed && (
        <SidebarResizeHandle
          width={leftSidebar.width}
          maxWidth={340}
          onResizeEnd={leftSidebar.setWidth}
          onReset={leftSidebar.resetWidth}
          containerRef={shellRef}
        />
      )}

      <main
        className={`flex-1 min-w-0 bg-[#f9f9fd] p-6 sm:p-8 flex flex-col transition-[padding] duration-200 ease-out ${
          leftSidebar.collapsed ? 'lg:pl-14' : ''
        } ${rightSidebar.collapsed ? 'lg:pr-14' : ''}`.trim()}
      >
        <div className="max-w-5xl mx-auto w-full space-y-6">
          <div className="space-y-2">
          {!isAlumni && timeline?.current_week_key && (() => {
            const currentKey = timeline.current_week_key;
            const currentWeekObj = (timeline.months || [])
              .flatMap((m) => m.weeks || [])
              .find((w) => w.week_key === currentKey);
            const currentPath = `/student/weeks/${encodeURIComponent(currentKey)}`;
            const onCurrentWeek =
              location.pathname === currentPath || location.pathname === '/student/weeks';
            const weekLabel = weekLongLabel(currentKey, locale);
            const isSubmitted = Boolean(currentWeekObj?.submitted);
            const isWaived = Boolean(currentWeekObj?.is_waived);
            const waivedNote = currentWeekObj?.waived_note || '';
            const isPrivate = Boolean(currentWeekObj?.is_private && !isSubmitted);
            const isExpected = currentWeekObj?.expected !== false;
            const isDraft = currentWeekObj?.due_tag === 'Draft';

            if (!isWaived && !isSubmitted && !isPrivate && (!isExpected || isDraft)) return null;

            const toneClass = isWaived
              ? 'border-[#dce2ec] bg-[#f1f3f7] text-[#515f74]'
              : isSubmitted
                ? 'border-[#cfe3d5] bg-[#f4faf6] text-[#1f6b3b]'
                : isPrivate
                  ? 'border-[#dce2ec] bg-[#f1f3f7] text-[#515f74]'
                  : 'border-[#c7d9ea] bg-[#eef4f9] text-[#194d79]';
            const message = isWaived
              ? `${t('nav.currentWeekBannerWaived', { week: weekLabel })}${
                  waivedNote
                    ? locale === 'zh-CN'
                      ? `（${waivedNote}）`
                      : ` (${waivedNote})`
                    : ''
                }`
              : isSubmitted
                ? t('nav.currentWeekBannerSubmitted', { week: weekLabel })
                : isPrivate
                  ? t('nav.currentWeekBannerPrivate', { week: weekLabel })
                  : t('nav.currentWeekBannerDue', { week: weekLabel });
            const actionLabel = isSubmitted || isWaived
              ? t('nav.currentWeekBannerActionView')
              : t('nav.currentWeekBannerActionGo');

            return (
              <div
                className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${toneClass}`}
              >
                <span>{message}</span>
                {!onCurrentWeek && (
                  <Link
                    to={currentPath}
                    className="font-semibold hover:underline underline-offset-2 whitespace-nowrap"
                  >
                    {actionLabel}
                  </Link>
                )}
              </div>
            );
          })()}
          {!isAlumni && inviteError && (
            <div
              role="alert"
              className="rounded-xl border border-[#f5c2bc] bg-[#fdecea] px-4 py-2.5 text-xs text-[#b42318]"
            >
              {inviteError}
            </div>
          )}
          {!isAlumni && pendingInvitations.length > 0 && pendingInvitations.map((inv) => {
            const busy = inviteBusyId === inv.project_id;
            return (
              <div
                key={inv.project_id}
                className="rounded-xl border border-[#c7d9ea] bg-[#eef4f9] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#194d79]"
              >
                <span>
                  {t('projects.inviteBannerText', {
                    inviter: inv.invited_by_name,
                    title: inv.project_title,
                  })}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    to={`/student/projects/${encodeURIComponent(inv.project_id)}`}
                    className="font-semibold hover:underline underline-offset-2 whitespace-nowrap mr-1"
                  >
                    {t('projects.inviteView')}
                  </Link>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setInviteBusyId(inv.project_id);
                      setInviteError('');
                      try {
                        await projectsApi.declineInvitation(inv.project_id);
                        setPendingInvitations((prev) =>
                          prev.filter((item) => item.project_id !== inv.project_id),
                        );
                      } catch (err) {
                        setInviteError(err?.message || t('projects.inviteActionError'));
                      } finally {
                        setInviteBusyId(null);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] font-medium hover:text-[#b42318] hover:border-[#e7a9a2] cursor-pointer disabled:opacity-60"
                  >
                    {busy ? t('projects.inviteDeclining') : t('projects.inviteDecline')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setInviteBusyId(inv.project_id);
                      setInviteError('');
                      try {
                        const accepted = await projectsApi.acceptInvitation(inv.project_id);
                        setPendingInvitations((prev) =>
                          prev.filter((item) => item.project_id !== inv.project_id),
                        );
                        cacheProjectDetail(accepted);
                        await refreshProjects();
                      } catch (err) {
                        setInviteError(err?.message || t('projects.inviteActionError'));
                      } finally {
                        setInviteBusyId(null);
                      }
                    }}
                    className="academic-blue px-2.5 py-1 rounded-lg font-medium cursor-pointer disabled:opacity-60"
                  >
                    {busy ? t('projects.inviteAccepting') : t('projects.inviteAccept')}
                  </button>
                </div>
              </div>
            );
          })}
          {pendingReflections > 0 && (
            <div
              role="status"
              className="rounded-xl border border-[#c7d9ea] bg-[#eef4f9] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#194d79]"
            >
              <span>{t('reflections.pendingBanner', { count: pendingReflections })}</span>
              <Link
                to="/student/reflections"
                className="font-semibold hover:underline underline-offset-2 whitespace-nowrap"
              >
                {t('reflections.title')} →
              </Link>
            </div>
          )}
          </div>
          <Outlet context={outletContext} />
        </div>
      </main>

      {!rightSidebar.collapsed && (
        <SidebarResizeHandle
          width={rightSidebar.width}
          maxWidth={340}
          onResizeEnd={rightSidebar.setWidth}
          onReset={rightSidebar.resetWidth}
          containerRef={shellRef}
          side="right"
          cssVarPrefix="--right-sidebar"
          ariaLabel="Resize projects sidebar"
        />
      )}

      <StudentRightRail
        className={`${stickySidebarClass} lg:overflow-hidden transition-[width,opacity,visibility] duration-200 ease-out lg:shrink-0 ${
          rightSidebar.collapsed
            ? 'lg:w-0 lg:opacity-0 lg:invisible'
            : 'lg:w-[var(--right-sidebar-w)] lg:opacity-100'
        }`}
        headerAction={
          !rightSidebar.collapsed ? (
            <SidebarToggleButton
              ref={rightCollapseRef}
              side="right"
              collapsed={false}
              onClick={rightSidebar.toggleCollapsed}
              className="hidden lg:inline-flex"
            />
          ) : null
        }
        myProjects={myProjects}
        otherProjects={otherProjects}
        directions={directions}
        usersById={usersById}
        directoryLoading={directoryLoading}
        isAlumni={isAlumni}
        loading={projectsLoading}
        projectsError={projectsError}
        directionsError={directionsError}
        onRetryProjects={refreshProjects}
        onRetryDirections={refreshDirections}
        targetWeekKey={activeWeekKey}
        canLogInTargetWeek={!isAlumni && !timeline?.is_read_only && currentWeekEditable}
        draftProjectIds={currentWeekDraftProjectIds}
        savedProjectIds={currentWeekSavedProjectIds}
        selectedProjectId={selectedProjectId}
        selectedDirectionId={selectedDirectionId}
        onLogProjectInWeek={handleLogProjectInWeek}
      />
    </div>
  );
}
