import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { authApi } from '../api/auth.js';
import { SESSION_EXPIRED_EVENT } from '../api/client.js';
import { clearAllDraftsForUser } from '../utils/drafts.js';

const AuthContext = createContext(null);

export function getUserInitials(name) {
  const cleaned = String(name || '').trim();
  if (!cleaned) return 'U';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);
  const userRef = useRef(null);
  const mountReqSeqRef = useRef(0);

  userRef.current = user;

  const refreshMe = useCallback(async () => {
    try {
      const current = await authApi.me();
      setUser(current);
      setAuthError('');
      setSessionExpired(false);
      return current;
    } catch (err) {
      if (err?.status === 401) {
        setUser(null);
        setAuthError('');
        setSessionExpired(false);
        return null;
      }
      throw err;
    }
  }, []);

  const loadSession = useCallback(async () => {
    const reqSeq = ++mountReqSeqRef.current;
    setLoading(true);
    setAuthError('');
    try {
      const current = await authApi.me();
      if (reqSeq !== mountReqSeqRef.current) return current;
      setUser(current);
      setSessionExpired(false);
      return current;
    } catch (err) {
      if (reqSeq !== mountReqSeqRef.current) return null;
      if (err?.status === 401) {
        setUser(null);
        setAuthError('');
        setSessionExpired(false);
      } else {
        setAuthError(err?.message || 'Unable to verify your session. Please try again.');
      }
      return null;
    } finally {
      if (reqSeq === mountReqSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadSession();
    return () => {
      mountReqSeqRef.current += 1;
    };
  }, [loadSession]);

  useEffect(() => {
    function handleSessionExpired() {
      if (userRef.current) {
        setSessionExpired(true);
      }
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
  }, []);

  const login = useCallback(async ({ email, password }) => {
    const loggedIn = await authApi.login({ email, password });
    setUser(loggedIn);
    setAuthError('');
    setSessionExpired(false);
    return loggedIn;
  }, []);

  const logout = useCallback(async () => {
    const currentUserId = userRef.current?.id;
    try {
      await authApi.logout();
    } finally {
      if (currentUserId) {
        clearAllDraftsForUser(currentUserId);
      }
      setUser(null);
      setAuthError('');
      setSessionExpired(false);
    }
  }, []);

  const dismissSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  const value = useMemo(() => {
    const isAlumni = Boolean(user && user.is_active === false);
    const isAdmin = Boolean(user && user.role === 'ADMIN' && user.is_active);
    const canEditAcademic = Boolean(
      user && (user.role === 'STUDENT' || user.participates_in_reports),
    );
    return {
      user,
      loading,
      authError,
      sessionExpired,
      isAdmin,
      isAlumni,
      canEditAcademic,
      login,
      logout,
      refreshMe,
      retryAuth: loadSession,
      dismissSessionExpired,
      setUser,
    };
  }, [
    user,
    loading,
    authError,
    sessionExpired,
    login,
    logout,
    refreshMe,
    loadSession,
    dismissSessionExpired,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
