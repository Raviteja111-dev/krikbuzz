// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider, AUTH_STORAGE_KEY } from '../../client/src/context/AuthContext.jsx';
import AskPanel from '../../client/src/components/home/AskPanel.jsx';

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

function installFetch(handlers = {}) {
  const fetchMock = vi.fn(async (url, options = {}) => {
    const method = (options.method || 'GET').toUpperCase();
    const key = `${method} ${url}`;
    if (handlers[key]) {
      return typeof handlers[key] === 'function' ? handlers[key](options) : handlers[key];
    }
    if (key === 'GET /api/auth/me') return jsonResponse({ user: fanUser });
    throw new Error(`Unexpected fetch: ${key}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Ask the Match panel', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('prompts anonymous visitors to log in without calling the API', () => {
    const fetchMock = installFetch();
    render(<AskPanel matchId="demo" />);

    expect(
      screen.getByText('Log in as a fan to ask the match a question.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Ask the match a question' })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks a suggested question with auth and renders the grounded answer', async () => {
    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ token: 'fan-token', user: fanUser }),
    );
    let resolveAsk;
    const fetchMock = installFetch({
      'POST /api/matches/demo/ask': () =>
        new Promise((resolve) => {
          resolveAsk = resolve;
        }),
    });

    render(
      <AuthProvider>
        <AskPanel matchId="demo" />
      </AuthProvider>,
    );

    fireEvent.click(
      await screen.findByRole('button', { name: 'Who is the top scorer?' }),
    );
    expect(screen.getByText('Checking the match data…')).toBeInTheDocument();

    const postCall = fetchMock.mock.calls.find(
      ([url, options]) => url === '/api/matches/demo/ask' && options.method === 'POST',
    );
    expect(postCall[1].body).toBe(JSON.stringify({ question: 'Who is the top scorer?' }));
    expect(postCall[1].headers.Authorization).toBe('Bearer fan-token');

    resolveAsk(
      jsonResponse({
        answer: 'Rohan Mehta is currently the top scorer with 14 runs.',
      }),
    );
    expect(
      await screen.findByText('Rohan Mehta is currently the top scorer with 14 runs.'),
    ).toBeInTheDocument();
  });

  it('shows refusal answers and API errors, and submits a typed question on Enter', async () => {
    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ token: 'fan-token', user: fanUser }),
    );
    let asks = 0;
    const fetchMock = installFetch({
      'POST /api/matches/demo/ask': () => {
        asks += 1;
        if (asks === 1) {
          return jsonResponse({
            answer: "I don't have enough match data to answer that yet.",
          });
        }
        return jsonResponse({ error: 'AI question quota exceeded. Please try again shortly.' }, {
          ok: false,
          status: 429,
        });
      },
    });

    render(
      <AuthProvider>
        <AskPanel matchId="demo" />
      </AuthProvider>,
    );

    const input = await screen.findByRole('textbox', { name: 'Ask the match a question' });
    fireEvent.change(input, { target: { value: 'Tell me a joke' } });
    fireEvent.submit(input.closest('form'));
    expect(
      await screen.findByText("I don't have enough match data to answer that yet."),
    ).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'What is the current score?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await waitFor(() =>
      expect(
        screen.getByText('AI question quota exceeded. Please try again shortly.'),
      ).toBeInTheDocument(),
    );
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/matches/demo/ask')).toHaveLength(2);
  });
});
