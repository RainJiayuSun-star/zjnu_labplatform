import { Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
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

function RoleHomeRedirect() {
  const { user, loading, isAdmin } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={isAdmin ? '/admin/reports' : '/student/weeks'} replace />;
}

function ProtectedShell() {
  const { user, loading, isAdmin, logout, refreshMe } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (loading) return <LoadingScreen />;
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
      <div inert={user.must_change_password ? true : undefined}>
        <Header navItems={adminNavItems} />
      </div>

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
