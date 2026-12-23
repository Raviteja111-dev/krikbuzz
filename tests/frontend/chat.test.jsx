// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider, AUTH_STORAGE_KEY } from '../../client/src/context/AuthContext.jsx';
import ChatPanel from '../../client/src/components/home/ChatPanel.jsx';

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

const fanUser = {
  id: 'fan-1',
  name: 'Cricket Fan',
  email: 'fan@example.com',
  role: 'fan',
};

const historyMessage = {
  id: 'msg-1',
  user_id: 'fan-2',
  user: 'Asha',
  text: 'Great shot!',
  created_at: '2026-12-22T13:01:00.000Z',
};

function installFetch(handlers = {}) {
  const fetchMock = vi.fn(async (url, options = {}) => {
    const method = (options.method || 'GET').toUpperCase();
    const key = `${method} ${url}`;
    if (handlers[key]) {
      return typeof handlers[key] === 'function' ? handlers[key](options) : handlers[key];
    }
    if (key === 'GET /api/auth/me') return jsonResponse({ user: fanUser });
    if (key === 'GET /api/matches/demo/chat?limit=50') {
      return jsonResponse({ messages: [historyMessage] });
    }
    throw new Error(`Unexpected fetch: ${key}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('fan chat panel', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('loads approved history, merges and dedupes live messages, and prompts anonymous fans to log in', async () => {
    installFetch();

    render(
      <ChatPanel
        matchId="demo"
        liveMessages={[
          historyMessage,
          {
            id: 'msg-2',
            user_id: 'fan-3',
            user: 'Bhav',
            text: 'Live reaction',
            created_at: '2026-12-22T13:02:00.000Z',
          },
        ]}
      />,
    );

    expect(await screen.findByText('Great shot!')).toBeInTheDocument();
    expect(screen.getByText('Live reaction')).toBeInTheDocument();
    expect(screen.getByText('Log in as a fan to join the chat.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Chat message' })).not.toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Chat messages' });
    expect(list.querySelectorAll('li')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument();
  });

  it('sends an authenticated message, renders it once and clears the input', async () => {
    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ token: 'fan-token', user: fanUser }),
    );
    const fetchMock = installFetch({
      'POST /api/matches/demo/chat': () =>
        jsonResponse(
          {
            message: {
              id: 'msg-3',
              user_id: 'fan-1',
              user: 'Cricket Fan',
              text: 'What a shot!',
              created_at: '2026-12-22T13:03:00.000Z',
            },
          },
          { status: 201 },
        ),
    });

    render(
      <AuthProvider>
        <ChatPanel matchId="demo" />
      </AuthProvider>,
    );

    const input = await screen.findByRole('textbox', { name: 'Chat message' });
    fireEvent.change(input, { target: { value: '  What a shot!  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => expect(screen.getAllByText('What a shot!')).toHaveLength(1));
    expect(input).toHaveValue('');

    const postCall = fetchMock.mock.calls.find(
      ([url, options]) => url === '/api/matches/demo/chat' && options.method === 'POST',
    );
    expect(postCall).toBeTruthy();
    expect(postCall[1].body).toBe(JSON.stringify({ text: 'What a shot!' }));
    expect(postCall[1].headers.Authorization).toBe('Bearer fan-token');
  });

  it('shows moderation and outage feedback without adding the rejected message', async () => {
    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ token: 'fan-token', user: fanUser }),
    );
    installFetch({
      'GET /api/matches/demo/chat?limit=50': () => jsonResponse({ messages: [] }),
      'POST /api/matches/demo/chat': () =>
        jsonResponse({ error: 'Message rejected by moderation' }, { ok: false, status: 422 }),
    });

    render(
      <AuthProvider>
        <ChatPanel matchId="demo" />
      </AuthProvider>,
    );

    const input = await screen.findByRole('textbox', { name: 'Chat message' });
    fireEvent.change(input, { target: { value: 'rude message' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('Message rejected by moderation')).toBeInTheDocument();
    expect(screen.queryByText('rude message')).not.toBeInTheDocument();
    expect(input).toHaveValue('rude message');
  });
});
