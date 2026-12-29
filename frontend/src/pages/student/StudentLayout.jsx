import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { authApi } from '../../api/auth.js';
import { directionsApi } from '../../api/directions.js';
import { meApi } from '../../api/me.js';
import { projectsApi } from '../../api/projects.js';
import StatusPill from '../../components/StatusPill.jsx';
import Timeline from '../../components/Timeline.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import StudentRightRail from './StudentRightRail.jsx';

export function weekShortLabel(weekKey) {
  if (!weekKey || typeof weekKey !== 'string') return 'Week';
  const match = weekKey.match(/W(\d{2})$/i);
  return match ? `W${match[1]}` : weekKey;
}

export function weekLongLabel(weekKey) {
  if (!weekKey || typeof weekKey !== 'string') return 'Week';
  const match = weekKey.match(/W(\d{2})$/i);
  return match ? `Week ${Number(match[1])}` : weekKey;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatWeekDateRange(weekStart, weekEnd) {
  const parse = (raw) => {
    if (!raw || typeof raw !== 'string') return null;
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  };
  const s = parse(weekStart);
  const e = parse(weekEnd);
  if (!s || !e) return '';
  if (s.year !== e.year) {
    return `${SHORT_MONTHS[s.month - 1]} ${s.day}, ${s.year} – ${SHORT_MONTHS[e.month - 1]} ${e.day}, ${e.year}`;
  }
  return `${SHORT_MONTHS[s.month - 1]} ${s.day} – ${SHORT_MONTHS[e.month - 1]} ${e.day}, ${e.year}`;
}

export function formatShortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatTimestamp(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getJoinedYear(joinedAt) {
  if (!joinedAt) return null;
  const d = new Date(joinedAt);
  if (Number.isNaN(d.getTime())) return null;
  return d.getFullYear();
}

function renderStudentWeekMeta(week) {
  if (!week.submitted && week.has_reminder) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-medium bg-[#fef6e7] text-[#9a5b08] border border-[#f5d7a3] leading-none whitespace-nowrap">
        Reminder
      </span>
    );
  }
  if (week.submitted) {
    if (week.seen_by_admin && week.edited_after_seen) {
      return <StatusPill status="EDITED" />;
    }
    if (week.seen_by_admin) {
      return <StatusPill status="SEEN" label="Seen" />;
    }
    if (week.status === 'NEED_PI') {
      return <StatusPill status="NEED_PI" resolved={week.request_resolved} />;
    }
    if (week.status) {
      return <StatusPill status={week.status} />;
    }
    return <span className="text-xs text-[#1f6b3b]">Saved</span>;
  }
  if (week.due_tag === 'Due Fri') {
    return <span className="text-xs text-[#b45309] font-medium">Due Fri</span>;
  }
  if (week.due_tag) {
    return <span className="text-xs text-[#8a96a8]">{week.due_tag}</span>;
  }
  return <span className="text-xs text-[#8a96a8]">Draft</span>;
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
  const params = useParams();
  const location = useLocation();
  const navigate = useNavigate();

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
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectDetailsCache, setProjectDetailsCache] = useState({});
  const projectDetailsCacheRef = useRef({});
  const [lastWeekKey, setLastWeekKey] = useState(null);
  const [backLink, setBackLink] = useState({ to: '/student/weeks', label: 'Weekly Reports' });
  const [pendingProjectBlock, setPendingProjectBlock] = useState(null);
  const [currentWeekProjectIds, setCurrentWeekProjectIds] = useState(() => new Set());
  const blockSeqRef = useRef(0);
  const pendingNavYearRef = useRef(null);

  const isWeekRoute = location.pathname.startsWith('/student/weeks');
  const isMonthRoute = location.pathname.startsWith('/student/months/');
  const isProjectRoute = location.pathname.startsWith('/student/projects/');
  const isDirectionRoute = location.pathname.startsWith('/student/directions/');

  const routeWeekKey = isWeekRoute ? params.weekKey || null : null;
  const routeYearMonth = isMonthRoute ? params.yearMonth || null : null;
  const selectedProjectId =
    isProjectRoute && params.id && params.id !== 'new' ? params.id : null;
  const selectedDirectionId = isDirectionRoute ? params.id || null : null;

  const activeWeekKey = routeWeekKey || lastWeekKey || timeline?.current_week_key || null;

  useEffect(() => {
    if (routeWeekKey) {
      setLastWeekKey(routeWeekKey);
      const yr = Number(routeWeekKey.slice(0, 4));
      if (Number.isFinite(yr) && yr >= 1990 && yr <= 2100) {
        setSelectedYear((prev) => (prev === null || prev === yr ? prev : yr));
      }
    }
  }, [routeWeekKey]);

  useEffect(() => {
    if (routeYearMonth) {
      const yr = Number(routeYearMonth.slice(0, 4));
      if (Number.isFinite(yr) && yr >= 1990 && yr <= 2100) {
        setSelectedYear((prev) => (prev === null || prev === yr ? prev : yr));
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
      setTimelineLoading(true);
      setTimelineError('');
      try {
        const data = await meApi.getTimeline(yearArg ?? undefined);
        fetchedYearRef.current = data.year;
        setTimeline(data);
        setSelectedYear((prev) => (prev === null ? data.year : prev));
        if (pendingNavYearRef.current === data.year) {
          pendingNavYearRef.current = null;
          if (data.months?.length > 0 && data.months[0].weeks?.length > 0) {
            const preferred =
              data.year === Number(data.current_week_key?.slice(0, 4))
                ? data.current_week_key
                : data.months[0].weeks[0].week_key;
            navigate(`/student/weeks/${preferred}`);
          }
        }
        return data;
      } catch (err) {
        setTimelineError(err?.message || 'Unable to load timeline.');
        return null;
      } finally {
        setTimelineLoading(false);
      }
    },
    [navigate],
  );

  const refreshTimeline = useCallback(() => loadTimeline(selectedYear), [loadTimeline, selectedYear]);

  useEffect(() => {
    if (selectedYear !== null && fetchedYearRef.current === selectedYear) {
      return;
    }
    loadTimeline(selectedYear);
  }, [selectedYear, loadTimeline]);

  const refreshProjects = useCallback(async () => {
    setProjectsLoading(true);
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
    } catch {
      // Keep previous list on transient error
    } finally {
      setProjectsLoading(false);
    }
  }, [isAlumni]);

  const refreshDirections = useCallback(async () => {
    if (isAlumni) {
      setDirections([]);
      return [];
    }
    try {
      const data = await directionsApi.list();
      const openLab = (Array.isArray(data) ? data : []).filter(
        (d) => d.status === 'OPEN' && d.visibility === 'LAB',
      );
      setDirections(openLab);
      return openLab;
    } catch {
      return [];
    }
  }, [isAlumni]);

  useEffect(() => {
    refreshProjects();
    refreshDirections();
    if (!isAlumni) {
      authApi
        .listActiveUsers()
        .then((users) => {
          setDirectoryUsers(Array.isArray(users) ? users : []);
        })
        .catch(() => {
          setDirectoryUsers([]);
        });
    } else {
      setDirectoryUsers([]);
    }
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
      const targetWeek = activeWeekKey || timeline?.current_week_key;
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
    [activeWeekKey, timeline, isAlumni, ensureProjectDetail, isWeekRoute, routeWeekKey, navigate],
  );

  const clearPendingProjectBlock = useCallback(() => {
    setPendingProjectBlock(null);
  }, []);

  const usersById = useMemo(() => {
    const map = new Map();
    directoryUsers.forEach((u) => map.set(u.id, u));
    return map;
  }, [directoryUsers]);

  const joinedYear = getJoinedYear(timeline?.joined_at);
  const timelineFooter = timeline ? (
    <>
      {joinedYear && (
        <div className="flex items-center justify-between">
          <span>Lab tenure</span>
          <span className="font-semibold text-[#194d79]">{joinedYear} – Present</span>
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
      usersById,
      projectsLoading,
      refreshProjects,
      refreshDirections,
      projectDetailsCache,
      ensureProjectDetail,
      cacheProjectDetail,
      pendingProjectBlock,
      clearPendingProjectBlock,
      setCurrentWeekProjectIds,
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
      usersById,
      projectsLoading,
      refreshProjects,
      refreshDirections,
      projectDetailsCache,
      ensureProjectDetail,
      cacheProjectDetail,
      pendingProjectBlock,
      clearPendingProjectBlock,
      backLink,
    ],
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-4rem)]">
      <Timeline
        className="lg:col-span-3 xl:col-span-2"
        year={timeline?.year ?? selectedYear ?? undefined}
        availableYears={timeline?.available_years ?? []}
        onYearChange={handleYearChange}
        months={timeline?.months ?? []}
        activeWeekKey={isWeekRoute ? activeWeekKey : null}
        activeYearMonth={isMonthRoute ? routeYearMonth : null}
        onSelectWeek={handleSelectWeek}
        onSelectMonth={handleSelectMonth}
        renderWeekMeta={renderStudentWeekMeta}
        footer={timelineFooter}
      />

      <main className="lg:col-span-6 xl:col-span-7 p-6 sm:p-8 bg-[#f9f9fd] min-w-0 flex flex-col justify-between">
        <Outlet context={outletContext} />
      </main>

      <StudentRightRail
        myProjects={myProjects}
        otherProjects={otherProjects}
        directions={directions}
        usersById={usersById}
        isAlumni={isAlumni}
        loading={projectsLoading}
        targetWeekKey={activeWeekKey}
        loggedProjectIds={currentWeekProjectIds}
        selectedProjectId={selectedProjectId}
        selectedDirectionId={selectedDirectionId}
        onLogProjectInWeek={handleLogProjectInWeek}
      />
    </div>
  );
}
