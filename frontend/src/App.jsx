import { Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import Header from './components/Header.jsx';
import ForcePasswordChangeModal from './components/ForcePasswordChangeModal.jsx';
import SignInPage from './pages/shared/SignInPage.jsx';
import AccountSettingsPage from './pages/shared/AccountSettingsPage.jsx';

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

function WorkspacePlaceholder({ title, description }) {
  return (
    <main className="max-w-3xl mx-auto px-5 sm:px-6 py-10 space-y-3">
      <h1 className="text-2xl font-semibold tracking-tight text-[#194d79]">{title}</h1>
      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 text-sm text-[#515f74]">
        {description}
      </section>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<SignInPage />} />

      <Route element={<ProtectedShell />}>
        <Route path="/" element={<RoleHomeRedirect />} />
        <Route path="/account" element={<AccountSettingsPage />} />

        {/* Student workspace routes (implemented in Task 7) */}
        <Route
          path="/student/weeks/:weekKey?"
          element={
            <WorkspacePlaceholder
              title="Weekly Reports"
              description="Student weekly reporting workspace will be mounted here."
            />
          }
        />
        <Route
          path="/student/months/:yearMonth"
          element={
            <WorkspacePlaceholder
              title="Monthly Summary"
              description="Student monthly summary view will be mounted here."
            />
          }
        />
        <Route
          path="/student/projects/new"
          element={
            <WorkspacePlaceholder
              title="New Project"
              description="Project creation form will be mounted here."
            />
          }
        />
        <Route
          path="/student/projects/:id"
          element={
            <WorkspacePlaceholder
              title="Project Blueprint"
              description="Project detail view will be mounted here."
            />
          }
        />
        <Route
          path="/student/directions/:id"
          element={
            <WorkspacePlaceholder
              title="Open Research Direction"
              description="Research direction detail view will be mounted here."
            />
          }
        />

        {/* Administrator workspace routes (implemented in Task 8) */}
        <Route element={<RequireAdmin />}>
          <Route
            path="/admin/reports/:weekKey?"
            element={
              <WorkspacePlaceholder
                title="Lab Weekly Reports"
                description="Administrator reports overview will be mounted here."
              />
            }
          />
          <Route
            path="/admin/months/:yearMonth"
            element={
              <WorkspacePlaceholder
                title="Monthly Lab Digest"
                description="Administrator monthly summary view will be mounted here."
              />
            }
          />
          <Route
            path="/admin/projects/:id?"
            element={
              <WorkspacePlaceholder
                title="Projects & Open Directions"
                description="Administrator projects and directions workspace will be mounted here."
              />
            }
          />
          <Route
            path="/admin/analytics"
            element={
              <WorkspacePlaceholder
                title="Analytics"
                description="Administrator attendance matrix and project freshness analytics will be mounted here."
              />
            }
          />
          <Route
            path="/admin/settings"
            element={
              <WorkspacePlaceholder
                title="Lab Settings"
                description="Administrator member directory and lab settings will be mounted here."
              />
            }
          />
        </Route>
      </Route>

      <Route path="*" element={<RoleHomeRedirect />} />
    </Routes>
  );
}
