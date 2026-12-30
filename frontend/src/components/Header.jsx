import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import AccountMenu from './AccountMenu.jsx';

export default function Header({ navItems = [], inert = false, children }) {
  const { user, isAdmin, isAlumni } = useAuth();
  const location = useLocation();
  const homePath = isAdmin ? '/admin/reports' : '/student/weeks';
  const inStudentArea = location.pathname.startsWith('/student');
  const onAccountPage = location.pathname === '/account';

  return (
    <div className="sticky top-0 z-30" inert={inert ? true : undefined}>
      <header className="bg-[#f9f9fd]/95 backdrop-blur-md border-b border-[#c2c7d0]/40 px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-4">
        <Link
          to={user ? homePath : '/login'}
          className="serif-heading text-base sm:text-lg lg:text-[20px] font-bold text-[#194d79] tracking-tight leading-tight min-w-0 truncate"
        >
          <span className="sm:hidden">ZJNU NeuroLab</span>
          <span className="hidden sm:inline">ZJNU Neuroscience Laboratory for Teacher Education</span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-3 lg:gap-5 shrink-0">
          {navItems.length > 0 && (
            <nav className="flex items-center gap-1" aria-label="Primary navigation">
              {navItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`px-3.5 py-1.5 text-[13px] rounded-full transition whitespace-nowrap ${
                    item.active
                      ? 'font-semibold bg-[#eef4f9] text-[#194d79]'
                      : 'font-medium text-[#515f74] hover:text-[#194d79] hover:bg-[#f1f3f7]'
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          )}
          {isAdmin && inStudentArea && (
            <Link
              to="/admin/reports"
              className="px-3 py-1 rounded-full text-xs font-medium bg-[#eef4f9] text-[#194d79] border border-[#c7d9ea] hover:bg-[#e1ecf6] transition whitespace-nowrap"
            >
              Back to Admin View
            </Link>
          )}
          {children}
          {user && <AccountMenu />}
        </div>
      </header>

      {isAlumni && (
        <div
          role="status"
          className="bg-[#f1f3f7] border-b border-[#dce2ec] px-5 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#515f74]"
        >
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full bg-white border border-[#d6dce6] font-semibold text-[#194d79]">
              Alumni · Read-Only
            </span>
            <span>Your account is archived. You can browse past reports and download your history.</span>
          </div>
          {!onAccountPage && (
            <Link
              to="/account"
              className="font-medium text-[#194d79] hover:underline whitespace-nowrap"
            >
              Download my history →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
