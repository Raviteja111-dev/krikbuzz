import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { apiRequest, ApiError } from '../services/api.js';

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

export function AuthProvider({ children }) {
  const [state, setState] = useState(() => {
    const stored = readStoredSession();
    return { session: stored, status: stored ? 'verifying' : 'anonymous' };
  });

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
          setState({ session: next, status: 'authenticated' });
        } else {
          writeStoredSession(null);
          setState({ session: null, status: 'anonymous' });
        }
      } catch (error) {
        if (cancelled) return;

        if (error instanceof ApiError && [401, 403].includes(error.status)) {
          writeStoredSession(null);
          setState({ session: null, status: 'anonymous' });
          return;
        }

        // Keep a cached session during transient network or 5xx failures.
        setState({ session: stored, status: 'authenticated' });
      }
    };

    verify();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: credentials,
    });
    const next = toSession(data);
    writeStoredSession(next);
    setState({ session: next, status: 'authenticated' });
    return next.user;
  }, []);

  const signup = useCallback(async (payload) => {
    const data = await apiRequest('/api/auth/signup', {
      method: 'POST',
      body: payload,
    });
    const next = toSession(data);
    writeStoredSession(next);
    setState({ session: next, status: 'authenticated' });
    return next.user;
  }, []);

  const logout = useCallback(() => {
    writeStoredSession(null);
    setState({ session: null, status: 'anonymous' });
  }, []);

  const value = useMemo(
    () => ({
      user: state.session?.user ?? null,
      token: state.session?.token ?? null,
      status: state.status,
      isAuthenticated: state.status === 'authenticated',
      login,
      signup,
      logout,
    }),
    [state, login, signup, logout],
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
