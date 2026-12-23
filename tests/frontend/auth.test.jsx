// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../../client/src/App.jsx';
import { AUTH_STORAGE_KEY } from '../../client/src/context/AuthContext.jsx';

const fanUser = {
  id: 'fan-1',
  name: 'Cricket Fan',
  email: 'fan@example.com',
  role: 'fan',
};

const adminUser = {
  id: 'admin-1',
  name: 'Site Admin',
  email: 'admin@example.com',
  role: 'admin',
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

function installFetch(handlers = {}) {
  const fetchMock = vi.fn(async (url, options = {}) => {
    const method = (options.method || 'GET').toUpperCase();
    const key = `${method} ${url}`;
    const handler = handlers[key];
    if (handler) {
      return typeof handler === 'function' ? handler(options) : handler;
    }
    if (key === 'GET /api/health') {
      return jsonResponse({ status: 'ok' });
    }
    if (key === 'GET /api/matches') {
      return jsonResponse({ matches: [] });
    }
    throw new Error(`Unexpected fetch: ${key}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function callsTo(fetchMock, url) {
  return fetchMock.mock.calls.filter(([calledUrl]) => calledUrl === url);
}

function storedSession() {
  const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
}

describe('authentication UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.pushState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows Log in and Sign up links when logged out', async () => {
    installFetch();
    render(<App />);

    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup');
    expect(await screen.findByText('API connected — the Krikbuzz backend is responding.')).toBeInTheDocument();
  });

  it('navigates from the header to the signup form and validates client-side', async () => {
    window.history.pushState({}, '', '/signup');
    const fetchMock = installFetch();
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));

    expect(await screen.findByText('Name is required.')).toBeInTheDocument();
    expect(screen.getByText('Email is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    expect(callsTo(fetchMock, '/api/auth/signup')).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'A' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'not-an-email' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));

    expect(await screen.findByText('Name must be at least 2 characters.')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters.')).toBeInTheDocument();
    expect(callsTo(fetchMock, '/api/auth/signup')).toHaveLength(0);
  });

  it('signs up a fan, persists the session and updates the header', async () => {
    window.history.pushState({}, '', '/signup');
    const fetchMock = installFetch({
      'POST /api/auth/signup': (options) => {
        const body = JSON.parse(options.body);
        expect(body).toEqual({
          name: 'Cricket Fan',
          email: 'fan@example.com',
          password: 'securepassword',
        });
        return jsonResponse({ token: 'fan-token', user: fanUser }, { status: 201 });
      },
    });

    render(<App />);

    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Cricket Fan' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ' fan@example.com ' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'securepassword' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));

    expect(await screen.findByText('Cricket Fan')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /log out/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 1, name: /every ball/i }),
    ).toBeInTheDocument();
    expect(storedSession()).toEqual({ token: 'fan-token', user: fanUser });
    expect(callsTo(fetchMock, '/api/auth/signup')).toHaveLength(1);
  });

  it('shows a server signup error without logging the user in', async () => {
    window.history.pushState({}, '', '/signup');
    installFetch({
      'POST /api/auth/signup': jsonResponse(
        { error: 'An account with this email already exists.' },
        { ok: false, status: 409 },
      ),
    });

    render(<App />);

    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Cricket Fan' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'fan@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'securepassword' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with this email already exists.',
    );
    expect(screen.getByRole('heading', { level: 1, name: /create your fan account/i })).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it('logs in an admin and shows the trusted admin badge', async () => {
    window.history.pushState({}, '', '/login');
    installFetch({
      'POST /api/auth/login': jsonResponse({ token: 'admin-token', user: adminUser }),
    });

    render(<App />);

    expect(await screen.findByRole('heading', { level: 1, name: /welcome back/i })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'admin@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'adminpassword' } });
    fireEvent.click(screen.getByRole('button', { name: /^log in$/i }));

    expect(await screen.findByText('Site Admin')).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /log out/i })).toBeInTheDocument();
    expect(storedSession()).toEqual({ token: 'admin-token', user: adminUser });
  });

  it('shows invalid credential errors from the login endpoint', async () => {
    window.history.pushState({}, '', '/login');
    installFetch({
      'POST /api/auth/login': jsonResponse(
        { error: 'Invalid email or password.' },
        { ok: false, status: 401 },
      ),
    });

    render(<App />);

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'fan@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrongpassword' } });
    fireEvent.click(screen.getByRole('button', { name: /^log in$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');
    expect(storedSession()).toBeNull();
  });

  it('verifies a stored session on load and refreshes the user from /api/auth/me', async () => {
    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({
        token: 'stored-token',
        user: { ...fanUser, name: 'Cached Name' },
      }),
    );
    const fetchMock = installFetch({
      'GET /api/auth/me': jsonResponse({
        user: { ...adminUser, name: 'Refreshed Admin' },
      }),
    });

    render(<App />);

    expect(await screen.findByText('Refreshed Admin')).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();
    expect(callsTo(fetchMock, '/api/auth/me')).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/me',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer stored-token' }),
      }),
    );
    expect(storedSession()).toEqual({
      token: 'stored-token',
      user: { ...adminUser, name: 'Refreshed Admin' },
    });
  });

  it('clears an invalid stored session and keeps the UI logged out', async () => {
    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ token: 'stale-token', user: fanUser }),
    );
    installFetch({
      'GET /api/auth/me': jsonResponse(
        { error: 'Invalid or expired token.' },
        { ok: false, status: 401 },
      ),
    });

    render(<App />);

    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument();
    await waitFor(() => expect(storedSession()).toBeNull());
    expect(screen.queryByText('Cricket Fan')).not.toBeInTheDocument();
  });

  it('redirects an authenticated user away from the login page', async () => {
    window.history.pushState({}, '', '/login');
    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ token: 'stored-token', user: fanUser }),
    );
    installFetch({
      'GET /api/auth/me': jsonResponse({ user: fanUser }),
    });

    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: /every ball/i }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });

  it('logs out and clears persisted auth', async () => {
    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ token: 'stored-token', user: fanUser }),
    );
    installFetch({
      'GET /api/auth/me': jsonResponse({ user: fanUser }),
    });

    render(<App />);

    expect(await screen.findByText('Cricket Fan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /log out/i }));

    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });
});
