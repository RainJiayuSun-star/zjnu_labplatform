import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useI18n } from '../../i18n/I18nContext.jsx';
import SignInBackdrop from '../../components/SignInBackdrop.jsx';

function resolveSafeRedirect(from, fallback) {
  if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && from !== '/login') {
    return from;
  }
  return fallback;
}

export default function SignInPage() {
  const { user, loading, sessionExpired, isAdmin, login } = useAuth();
  const { locale, setLocale, t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!loading && user && !sessionExpired) {
    const home = isAdmin ? '/admin/reports' : '/student/weeks';
    return <Navigate to={user.must_change_password ? home : resolveSafeRedirect(location.state?.from, home)} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const signedIn = await login({ email: email.trim(), password });
      const defaultHome =
        signedIn?.role === 'ADMIN' && signedIn?.is_active
          ? '/admin/reports'
          : '/student/weeks';
      const target = signedIn?.must_change_password
        ? defaultHome
        : resolveSafeRedirect(location.state?.from, defaultHome);
      navigate(target, { replace: true });
    } catch (err) {
      setError(err?.message || t('auth.defaultError'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden overflow-y-auto bg-[#03070d] text-[#f3f5f8] flex flex-col justify-between">
      <SignInBackdrop controlsClassName="relative z-20 order-last flex items-center justify-center gap-0.5 px-6 pt-4 pb-6" />

      <header className="relative z-20 order-first px-6 pt-6 pb-4 flex items-center justify-between gap-4">
        <span className="text-xs sm:text-sm font-medium tracking-tight text-white/75 pointer-events-none truncate">
          {t('brand.full')}
        </span>
        <div
          className="inline-flex items-center rounded-full border border-white/15 bg-black/25 backdrop-blur-sm p-0.5 shrink-0"
          role="group"
          aria-label={t('auth.toggleLangLabel')}
        >
          <button
            type="button"
            onClick={() => setLocale('zh-CN')}
            aria-pressed={locale === 'zh-CN'}
            className={`px-2.5 py-0.5 rounded-full text-xs font-medium transition cursor-pointer ${
              locale === 'zh-CN' ? 'bg-white/20 text-white' : 'text-white/60 hover:text-white'
            }`}
          >
            中文
          </button>
          <button
            type="button"
            onClick={() => setLocale('en')}
            aria-pressed={locale === 'en'}
            className={`px-2.5 py-0.5 rounded-full text-xs font-medium transition cursor-pointer ${
              locale === 'en' ? 'bg-white/20 text-white' : 'text-white/60 hover:text-white'
            }`}
          >
            EN
          </button>
        </div>
      </header>

      <main className="relative z-10 w-full max-w-sm mx-auto px-5 py-4">
        <div className="w-full rounded-3xl border border-white/20 bg-white/[0.06] backdrop-blur-[28px] backdrop-saturate-150 shadow-[0_32px_90px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.28),inset_0_-1px_0_rgba(255,255,255,0.06)] p-8 space-y-6">
          <h1 className="text-2xl font-semibold tracking-tight text-white">{t('auth.signIn')}</h1>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <label htmlFor="signin-email" className="block font-medium text-white/85">
                {t('auth.email')}
              </label>
              <input
                id="signin-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                required
                placeholder="name@zjnu.edu.cn"
                className="signin-input w-full rounded-xl border border-white/15 bg-black/25 px-3.5 py-2.5 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-[#8ec5ff] focus:bg-black/35 transition"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="signin-password" className="block font-medium text-white/85">
                {t('auth.password')}
              </label>
              <input
                id="signin-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                required
                className="signin-input w-full rounded-xl border border-white/15 bg-black/25 px-3.5 py-2.5 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-[#8ec5ff] focus:bg-black/35 transition"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[#f87171]/35 bg-[#3a1214]/80 px-3.5 py-2.5 text-xs text-[#fecaca]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-full bg-[#e6eef8] hover:bg-white text-[#07111e] font-medium py-2.5 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {submitting ? t('auth.signingIn') : t('auth.signInWithEmail')}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
