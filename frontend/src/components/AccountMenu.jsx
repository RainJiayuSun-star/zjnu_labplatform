import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { getUserInitials, useAuth } from '../context/AuthContext.jsx';

export function UserAvatar({ user, size = 'sm', className = '' }) {
  const sizeClass = size === 'lg' ? 'w-12 h-12 text-sm' : 'w-8 h-8 text-xs';
  const isActiveAdmin = Boolean(user?.role === 'ADMIN' && user?.is_active);
  const isInactive = Boolean(user && user.is_active === false);
  const fallbackColors = isInactive
    ? 'bg-[#f1f3f7] border border-[#d6dce6] text-[#515f74]'
    : isActiveAdmin
      ? 'bg-[#194d79] text-white'
      : 'bg-[#eef4f9] border border-[#c7d9ea] text-[#194d79]';

  if (user?.avatar_url) {
    return (
      <img
        src={user.avatar_url}
        alt={user.name || 'User avatar'}
        className={`${sizeClass} rounded-full object-cover border border-[#c7d9ea] shrink-0 ${className}`.trim()}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} rounded-full ${fallbackColors} flex items-center justify-center font-semibold select-none shrink-0 ${className}`.trim()}
    >
      {getUserInitials(user?.name)}
    </div>
  );
}

export default function AccountMenu() {
  const { user, isAdmin, isAlumni, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const menuId = useId();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;

    function handleClickOutside(event) {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false);
      }
    }

    function handleEscape(event) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  if (!user) return null;

  const inAdminArea = location.pathname.startsWith('/admin');
  const inStudentArea = location.pathname.startsWith('/student');
  const showAdminViewLink = isAdmin && !inAdminArea;
  const showStudentViewLink = isAdmin && !inStudentArea;

  async function handleSignOut() {
    setOpen(false);
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="relative shrink-0" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Account menu for ${user.name}`}
        className="flex items-center gap-2.5 text-xs rounded-full pl-2.5 pr-1 py-1 hover:bg-[#eef4f9] transition cursor-pointer"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
      >
        <span className="font-medium text-[#1c2430] hidden sm:inline">{user.name}</span>
        <UserAvatar user={user} size="sm" />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          className="absolute right-0 mt-2 w-64 rounded-xl bg-white border border-[#dce2ec] shadow-lg overflow-hidden z-40"
        >
          <div className="px-4 py-3 border-b border-[#eef0f5] bg-[#fcfcfd] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1c2430] truncate">{user.name}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${
                  isAdmin
                    ? 'bg-[#194d79] text-white'
                    : isAlumni
                      ? 'bg-[#f1f3f7] text-[#515f74]'
                      : 'bg-[#eef4f9] text-[#194d79]'
                }`}
              >
                {isAdmin ? 'Administrator' : isAlumni ? 'Alumni' : 'Student'}
              </span>
            </div>
            <p className="text-xs text-[#515f74] truncate">{user.email}</p>
          </div>

          <div className="p-1.5 space-y-0.5 text-xs">
            <Link
              to="/account"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block w-full text-left px-3 py-2 rounded-lg text-[#1c2430] hover:bg-[#f4f7fb] hover:text-[#194d79] font-medium transition"
            >
              Account Settings
            </Link>

            {isAdmin && (
              <Link
                to="/admin/settings"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="block w-full text-left px-3 py-2 rounded-lg text-[#1c2430] hover:bg-[#f4f7fb] hover:text-[#194d79] font-medium transition"
              >
                Lab Settings
              </Link>
            )}

            {showAdminViewLink && (
              <Link
                to="/admin/reports"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="w-full text-left px-3 py-2 rounded-lg text-[#1c2430] hover:bg-[#f4f7fb] hover:text-[#194d79] transition flex items-center justify-between"
              >
                <span>Administrator View</span>
                <span className="text-[#515f74]" aria-hidden="true">→</span>
              </Link>
            )}

            {showStudentViewLink && (
              <Link
                to="/student/weeks"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="w-full text-left px-3 py-2 rounded-lg text-[#1c2430] hover:bg-[#f4f7fb] hover:text-[#194d79] transition flex items-center justify-between"
              >
                <span>Student View</span>
                <span className="text-[#515f74]" aria-hidden="true">→</span>
              </Link>
            )}
          </div>

          <div className="p-1.5 border-t border-[#eef0f5]">
            <button
              type="button"
              role="menuitem"
              onClick={handleSignOut}
              className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-[#b42318] hover:bg-[#fdecea] transition cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
