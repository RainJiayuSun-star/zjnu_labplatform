import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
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
import ReportsOverview from './pages/admin/ReportsOverview.jsx';
import ProjectsManager from './pages/admin/ProjectsManager.jsx';
import AnalyticsPage from './pages/admin/AnalyticsPage.jsx';
import LabSettingsPage from './pages/admin/LabSettingsPage.jsx';

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-[#f9f9fd] flex items-center justify-center text-sm text-[#515f74]">
      Loading workspace...
    </div>
  );
}

function AuthErrorScreen({ message, onRetry }) {
  return (
    <div className="min-h-screen bg-[#f9f9fd] flex items-center justify-center p-5">
      <div
        role="alert"
        className="w-full max-w-sm bg-white rounded-2xl border border-[#e7a9a2] p-6 space-y-4 text-center"
      >
        <div className="space-y-1">
          <h1 className="text-lg font-semibold tracking-tight text-[#194d79]">
            Unable to connect
          </h1>
          <p className="text-xs text-[#515f74] leading-relaxed">{message}</p>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="academic-blue px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
        >
          Retry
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
  const location = useLocation();
  const navigate = useNavigate();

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

  const inAdminArea = location.pathname.startsWith('/admin');
  const adminNavItems =
    isAdmin && inAdminArea
      ? [
          {
            label: 'Reports',
            to: '/admin/reports',
            active:
              location.pathname.startsWith('/admin/reports') ||
              location.pathname.startsWith('/admin/months'),
          },
          {
            label: 'Projects',
            to: '/admin/projects',
            active: location.pathname.startsWith('/admin/projects'),
          },
          {
            label: 'Analytics',
            to: '/admin/analytics',
            active: location.pathname.startsWith('/admin/analytics'),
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
          <span>Your session expired. Sign in again to save changes.</span>
          <Link
            to="/login"
            state={{ from: `${location.pathname}${location.search}` }}
            className="font-semibold text-[#194d79] hover:underline whitespace-nowrap"
          >
            Sign in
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
    <Routes>
      <Route path="/login" element={<SignInPage />} />

      <Route element={<ProtectedShell />}>
        <Route path="/" element={<RoleHomeRedirect />} />
        <Route path="/account" element={<AccountSettingsPage />} />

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
            <Route path="settings" element={<LabSettingsPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<RoleHomeRedirect />} />
    </Routes>
  );
}
