import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  apiRequest,
  ApiError,
  SESSION_EXPIRED_MESSAGE,
  resetSessionExpiryState,
  setSessionExpiredHandler,
} from '../services/api.js';

export const AUTH_STORAGE_KEY = 'krikbuzz.auth.v1';

const AuthContext = createContext(null);

function readStoredSession() {
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed.token !== 'string' ||
      !parsed.token ||
      !parsed.user ||
      typeof parsed.user.id !== 'string' ||
      typeof parsed.user.role !== 'string'
    ) {
      return null;
    }
    return { token: parsed.token, user: parsed.user };
  } catch {
    return null;
  }
}

function writeStoredSession(session) {
  try {
    if (session) {
      window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    } else {
      window.localStorage.removeItem(AUTH_STORAGE_KEY);
    }
  } catch {
    // Storage may be unavailable (private mode or quota); the in-memory session still works.
  }
}

function toSession(data) {
  if (
    !data ||
    typeof data.token !== 'string' ||
    !data.token ||
    !data.user ||
    typeof data.user.id !== 'string' ||
    typeof data.user.role !== 'string'
  ) {
    throw new ApiError('The server returned an unexpected authentication response.', {
      status: 0,
    });
  }
  return { token: data.token, user: data.user };
}

function redirectToLogin() {
  if (typeof window === 'undefined') return;
  try {
    if (window.location.pathname !== '/login') {
      window.history.replaceState({}, '', '/login');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  } catch {
    // The session is still cleared even when history cannot be updated.
  }
}

export function AuthProvider({ children }) {
  const [state, setState] = useState(() => {
    const stored = readStoredSession();
    return {
      session: stored,
      status: stored ? 'verifying' : 'anonymous',
      notice: null,
    };
  });

  useEffect(() => {
    setSessionExpiredHandler(() => {
      writeStoredSession(null);
      setState({
        session: null,
        status: 'anonymous',
        notice: SESSION_EXPIRED_MESSAGE,
      });
      redirectToLogin();
    });
    return () => setSessionExpiredHandler(null);
  }, []);

  useEffect(() => {
    const stored = readStoredSession();
    if (!stored) return undefined;

    let cancelled = false;

    const verify = async () => {
      try {
        const data = await apiRequest('/api/auth/me', {
          headers: { Authorization: `Bearer ${stored.token}` },
        });
        if (cancelled) return;

        if (data?.user) {
          const next = { token: stored.token, user: data.user };
          writeStoredSession(next);
          setState({ session: next, status: 'authenticated', notice: null });
        } else {
          writeStoredSession(null);
          setState({ session: null, status: 'anonymous', notice: null });
        }
      } catch (error) {
        if (cancelled) return;

        if (error instanceof ApiError && error.status === 401) {
          writeStoredSession(null);
          setState((previous) => ({
            session: null,
            status: 'anonymous',
            notice: previous.notice ?? SESSION_EXPIRED_MESSAGE,
          }));
          return;
        }

        if (error instanceof ApiError && error.status === 403) {
          writeStoredSession(null);
          setState({
            session: null,
            status: 'anonymous',
            notice: error.message || 'Your account is not available. Please contact support.',
          });
          return;
        }

        // Keep a cached session during transient network or 5xx failures.
        setState((previous) => ({
          session: stored,
          status: 'authenticated',
          notice: previous.notice ?? null,
        }));
      }
    };

    verify();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    resetSessionExpiryState();
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: credentials,
    });
    const next = toSession(data);
    writeStoredSession(next);
    setState({ session: next, status: 'authenticated', notice: null });
    return next.user;
  }, []);

  const signup = useCallback(async (payload) => {
    resetSessionExpiryState();
    const data = await apiRequest('/api/auth/signup', {
      method: 'POST',
      body: payload,
    });
    const next = toSession(data);
    writeStoredSession(next);
    setState({ session: next, status: 'authenticated', notice: null });
    return next.user;
  }, []);

  const logout = useCallback(() => {
    writeStoredSession(null);
    resetSessionExpiryState();
    setState({ session: null, status: 'anonymous', notice: null });
  }, []);

  const clearNotice = useCallback(() => {
    setState((previous) => (previous.notice ? { ...previous, notice: null } : previous));
  }, []);

  const value = useMemo(
    () => ({
      user: state.session?.user ?? null,
      token: state.session?.token ?? null,
      status: state.status,
      notice: state.notice,
      isAuthenticated: state.status === 'authenticated',
      login,
      signup,
      logout,
      clearNotice,
    }),
    [state, login, signup, logout, clearNotice],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export function useOptionalAuth() {
  return useContext(AuthContext);
}
