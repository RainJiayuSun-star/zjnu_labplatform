import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/I18nContext.jsx';
import AccountMenu from './AccountMenu.jsx';

export default function Header({ navItems = [], inert = false, children }) {
  const { user, isAdmin, isAlumni } = useAuth();
  const { t } = useI18n();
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
          <span className="sm:hidden">{t('brand.short')}</span>
          <span className="hidden sm:inline">{t('brand.full')}</span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-3 lg:gap-5 shrink-0">
          {navItems.length > 0 && (
            <nav className="flex items-center gap-1" aria-label={t('nav.primaryLabel')}>
              {navItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`px-3.5 py-1.5 text-[14px] font-medium rounded-full transition-colors whitespace-nowrap ${
                    item.active
                      ? 'bg-[#eef4f9] text-[#194d79]'
                      : 'text-[#515f74] hover:text-[#194d79] hover:bg-[#f1f3f7]'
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
              {t('nav.backToAdmin')}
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
              {t('account.alumniBadge')}
            </span>
            <span>{t('account.alumniBanner')}</span>
          </div>
          {!onAccountPage && (
            <Link
              to="/account"
              className="font-medium text-[#194d79] hover:underline whitespace-nowrap"
            >
              {t('account.downloadHistoryLink')}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
