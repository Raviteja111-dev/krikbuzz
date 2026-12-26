// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import {
  AuthProvider,
  AUTH_STORAGE_KEY,
  useAuth,
} from '../../client/src/context/AuthContext.jsx';
import {
  apiRequest,
  setSessionExpiredHandler,
  SESSION_EXPIRED_MESSAGE,
} from '../../client/src/services/api.js';

const fanUser = {
  id: 'fan-1',
  name: 'Cricket Fan',
  email: 'fan@example.com',
  role: 'fan',
};

function jsonResponse(body, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    headers: {
      get: (name) => (name.toLowerCase() === 'content-type' ? 'application/json' : null),
    },
    json: async () => body,
  };
}

function ExpiryProbe() {
  const { user, token, notice, clearNotice } = useAuth();
  const [error, setError] = useState(null);

  const callProtected = async (path) => {
    setError(null);
    try {
      await apiRequest(path, { headers: { Authorization: `Bearer ${token}` } });
    } catch (caught) {
      setError(caught.message);
    }
  };

  return (
    <div>
      <p>{user?.name ?? 'anonymous'}</p>
      {notice ? <p role="alert">{notice}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      <button type="button" onClick={() => callProtected('/api/protected')}>
        Call protected
      </button>
      <button type="button" onClick={() => callProtected('/api/forbidden')}>
        Call forbidden
      </button>
      <button type="button" onClick={clearNotice}>
        Clear notice
      </button>
    </div>
  );
}

function storeSession(token = 'stored-token', user = fanUser) {
  window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token, user }));
}

function storedSession() {
  const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
}

describe('expired session handling', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    setSessionExpiredHandler(null);
    window.history.replaceState({}, '', '/');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('dedupes simultaneous authenticated 401 responses and ignores login 401s', async () => {
    const handler = vi.fn();
    setSessionExpiredHandler(handler);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url === '/api/auth/login') {
          return jsonResponse({ error: 'Invalid email or password.' }, { ok: false, status: 401 });
        }
        return jsonResponse({ error: 'Invalid or expired token.' }, { ok: false, status: 401 });
      }),
    );

    await expect(
      Promise.allSettled([
        apiRequest('/api/matches/demo/chat', {
          method: 'POST',
          body: { text: 'hi' },
          headers: { Authorization: 'Bearer stored-token' },
        }),
        apiRequest('/api/matches/demo/ask', {
          method: 'POST',
          body: { question: 'score?' },
          headers: { Authorization: 'Bearer stored-token' },
        }),
      ]),
    ).resolves.toEqual([
      expect.objectContaining({ status: 'rejected' }),
      expect.objectContaining({ status: 'rejected' }),
    ]);
    expect(handler).toHaveBeenCalledTimes(1);

    await expect(
      apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'fan@example.com', password: 'wrongpassword' },
      }),
    ).rejects.toMatchObject({ status: 401 });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('clears the session, redirects to /login and shows the expiry message', async () => {
    storeSession();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url === '/api/auth/me') return jsonResponse({ user: fanUser });
        if (url === '/api/protected') {
          return jsonResponse({ error: 'Invalid or expired token.' }, { ok: false, status: 401 });
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    render(
      <AuthProvider>
        <ExpiryProbe />
      </AuthProvider>,
    );

    expect(await screen.findByText('Cricket Fan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Call protected' }));

    expect(await screen.findByText(SESSION_EXPIRED_MESSAGE)).toBeInTheDocument();
    await waitFor(() => expect(storedSession()).toBeNull());
    expect(window.location.pathname).toBe('/login');
    expect(screen.getByText('anonymous')).toBeInTheDocument();
  });

  it('handles 403 separately without clearing the session or redirecting', async () => {
    storeSession();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url === '/api/auth/me') return jsonResponse({ user: fanUser });
        if (url === '/api/forbidden') {
          return jsonResponse({ error: 'Forbidden' }, { ok: false, status: 403 });
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    render(
      <AuthProvider>
        <ExpiryProbe />
      </AuthProvider>,
    );

    expect(await screen.findByText('Cricket Fan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Call forbidden' }));

    expect(await screen.findByText('Forbidden')).toBeInTheDocument();
    expect(screen.queryByText(SESSION_EXPIRED_MESSAGE)).not.toBeInTheDocument();
    expect(storedSession()).toEqual({ token: 'stored-token', user: fanUser });
    expect(window.location.pathname).toBe('/');
  });
});
