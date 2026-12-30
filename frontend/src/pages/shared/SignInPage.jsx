import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import Header from '../../components/Header.jsx';

function resolveSafeRedirect(from, fallback) {
  if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && from !== '/login') {
    return from;
  }
  return fallback;
}

export default function SignInPage() {
  const { user, loading, sessionExpired, isAdmin, login } = useAuth();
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
      setError(err?.message || 'Unable to sign in. Please check your email and password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f9f9fd] flex flex-col">
      <Header />

      <main className="flex-1 flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm bg-white rounded-2xl border border-[#e2e6ee] shadow-sm p-7 space-y-5">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[#194d79]">Sign in</h1>
            <p className="text-xs text-[#515f74]">
              ZJNU Neuroscience Laboratory for Teacher Education
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div className="space-y-1">
              <label htmlFor="signin-email" className="block font-medium text-[#1c2430]">
                School Email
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
                className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="signin-password" className="block font-medium text-[#1c2430]">
                Password
              </label>
              <input
                id="signin-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                required
                className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-3 py-2 text-xs text-[#b42318]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full academic-blue py-2.5 rounded-lg font-medium transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {submitting ? 'Signing in...' : 'Sign in with School Email'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
