import { useEffect, useState } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { meApi } from './api/me.js';
import { useAuth } from './context/AuthContext.jsx';
import { I18nProvider, useI18n } from './i18n/I18nContext.jsx';
import { useEventStream } from './utils/useEventStream.js';
import Header from './components/Header.jsx';
import ForcePasswordChangeModal from './components/ForcePasswordChangeModal.jsx';
import SignInPage from './pages/shared/SignInPage.jsx';
import AccountSettingsPage from './pages/shared/AccountSettingsPage.jsx';
import StudentLayout from './pages/student/StudentLayout.jsx';
import WeekWorkspace from './pages/student/WeekWorkspace.jsx';
import StudentMonthlySummary from './pages/student/StudentMonthlySummary.jsx';
import ProjectBlueprint from './pages/student/ProjectBlueprint.jsx';
import NewProjectForm from './pages/student/NewProjectForm.jsx';
import OpenDirectionDetail from './pages/student/OpenDirectionDetail.jsx';
import AdminLayout from './pages/admin/AdminLayout.jsx';
import AdminReflectionsPage from './pages/admin/ReflectionsPage.jsx';
import ReportsOverview from './pages/admin/ReportsOverview.jsx';
import StudentReflectionsPage from './pages/student/ReflectionsPage.jsx';
import ProjectsManager from './pages/admin/ProjectsManager.jsx';
import AnalyticsPage from './pages/admin/AnalyticsPage.jsx';
import LabSettingsPage from './pages/admin/LabSettingsPage.jsx';

function LoadingScreen() {
  const { t } = useI18n();
  return (
    <div className="min-h-screen bg-[#f9f9fd] flex items-center justify-center text-sm text-[#515f74]">
      {t('common.loadingWorkspace')}
    </div>
  );
}

function AuthErrorScreen({ message, onRetry }) {
  const { t } = useI18n();
  return (
    <div className="min-h-screen bg-[#f9f9fd] flex items-center justify-center p-5">
      <div
        role="alert"
        className="w-full max-w-sm bg-white rounded-2xl border border-[#e7a9a2] p-6 space-y-4 text-center"
      >
        <div className="space-y-1">
          <h1 className="text-lg font-semibold tracking-tight text-[#194d79]">
            {t('common.unableToConnect')}
          </h1>
          <p className="text-xs text-[#515f74] leading-relaxed">{message}</p>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="academic-blue px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
        >
          {t('common.retry')}
        </button>
      </div>
    </div>
  );
}

function RoleHomeRedirect() {
  const { user, loading, authError, isAdmin, retryAuth } = useAuth();
  if (loading) return <LoadingScreen />;
  if (authError && !user) return <AuthErrorScreen message={authError} onRetry={retryAuth} />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={isAdmin ? '/admin/reports' : '/student/weeks'} replace />;
}

function ProtectedShell() {
  const { user, loading, authError, sessionExpired, isAdmin, logout, refreshMe, retryAuth } =
    useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const inAdminArea = location.pathname.startsWith('/admin');
  const [hasStudentReflections, setHasStudentReflections] = useState(false);

  useEffect(() => {
    if (!user || inAdminArea) return undefined;
    let active = true;
    const refresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      meApi
        .listReflections()
        .then((res) => {
          if (!active) return;
          setHasStudentReflections(Array.isArray(res?.items) && res.items.length > 0);
        })
        .catch(() => {
          if (active) setHasStudentReflections(false);
        });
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
  }, [user, inAdminArea, location.pathname]);

  useEventStream(
    ['reflection.updated'],
    () => {
      if (!user || inAdminArea) return;
      meApi
        .listReflections()
        .then((res) => {
          setHasStudentReflections(Array.isArray(res?.items) && res.items.length > 0);
        })
        .catch(() => {});
    },
    { enabled: Boolean(user && !inAdminArea) },
  );

  if (loading) return <LoadingScreen />;
  if (authError && !user) return <AuthErrorScreen message={authError} onRetry={retryAuth} />;
  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  const adminNavItems =
    isAdmin && inAdminArea
      ? [
          {
            label: t('nav.reports'),
            to: '/admin/reports',
            active:
              location.pathname.startsWith('/admin/reports') ||
              location.pathname.startsWith('/admin/months'),
          },
          {
            label: t('nav.projects'),
            to: '/admin/projects',
            active: location.pathname.startsWith('/admin/projects'),
          },
          {
            label: t('nav.analytics'),
            to: '/admin/analytics',
            active: location.pathname.startsWith('/admin/analytics'),
          },
          {
            label: t('nav.reflections'),
            to: '/admin/reflections',
            active: location.pathname.startsWith('/admin/reflections'),
          },
        ]
      : hasStudentReflections
        ? [
            {
              label: t('nav.reflections'),
              to: '/student/reflections',
              active: location.pathname.startsWith('/student/reflections'),
            },
          ]
        : [];

  async function handleForcedSignOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-[#f9f9fd] text-[#1c2430] flex flex-col">
      <Header inert={Boolean(user.must_change_password)} navItems={adminNavItems} />

      {!user.must_change_password && sessionExpired && (
        <div
          role="alert"
          className="bg-[#fef6e7] border-b border-[#f5d7a3] px-5 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#7a4606]"
        >
          <span>{t('common.sessionExpired')}</span>
          <Link
            to="/login"
            state={{ from: `${location.pathname}${location.search}` }}
            className="font-semibold text-[#194d79] hover:underline whitespace-nowrap"
          >
            {t('auth.signIn')}
          </Link>
        </div>
      )}

      {user.must_change_password ? (
        <ForcePasswordChangeModal
          user={user}
          onComplete={refreshMe}
          onSignOut={handleForcedSignOut}
        />
      ) : (
        <div className="flex-1">
          <Outlet />
        </div>
      )}
    </div>
  );
}

function RequireAdmin() {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <Navigate to="/student/weeks" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <I18nProvider>
      <Routes>
      <Route path="/login" element={<SignInPage />} />

      <Route element={<ProtectedShell />}>
        <Route path="/" element={<RoleHomeRedirect />} />
        <Route path="/account" element={<AccountSettingsPage />} />
        <Route path="/student/reflections/:id?" element={<StudentReflectionsPage />} />

        {/* Student workspace routes */}
        <Route path="/student" element={<StudentLayout />}>
          <Route index element={<Navigate to="/student/weeks" replace />} />
          <Route path="weeks/:weekKey?" element={<WeekWorkspace />} />
          <Route path="months/:yearMonth" element={<StudentMonthlySummary />} />
          <Route path="projects/new" element={<NewProjectForm />} />
          <Route path="projects/:id" element={<ProjectBlueprint />} />
          <Route path="directions/:id" element={<OpenDirectionDetail />} />
        </Route>

        {/* Administrator workspace routes */}
        <Route path="/admin" element={<RequireAdmin />}>
          <Route element={<AdminLayout />}>
            <Route index element={<Navigate to="/admin/reports" replace />} />
            <Route path="reports/:weekKey?" element={<ReportsOverview />} />
            <Route path="months/:yearMonth" element={<ReportsOverview />} />
            <Route path="projects/:id?" element={<ProjectsManager />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="reflections/:id?" element={<AdminReflectionsPage />} />
            <Route path="settings" element={<LabSettingsPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<RoleHomeRedirect />} />
    </Routes>
    </I18nProvider>
  );
}
