// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../../client/src/App.jsx';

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

function callsTo(fetchMock, url) {
  return fetchMock.mock.calls.filter(([calledUrl]) => calledUrl === url);
}

describe('Krikbuzz Live app shell', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders the home page and reports API health', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/matches') return jsonResponse({ matches: [] });
      return jsonResponse({ status: 'ok' });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: /every ball/i })).toBeInTheDocument();
    expect(
      await screen.findByText('API connected — the Krikbuzz backend is responding.'),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/health',
      expect.objectContaining({
        headers: expect.objectContaining({ Accept: 'application/json' }),
      }),
    );
  });

  it('shows an error state and retries when the API is unreachable', async () => {
    let healthCalls = 0;
    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/matches') return jsonResponse({ matches: [] });
      if (url === '/api/external-matches') {
        return jsonResponse({ matches: [], provider: { status: 'pending' } });
      }
      healthCalls += 1;
      if (healthCalls === 1) throw new TypeError('network down');
      return jsonResponse({ status: 'ok' });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    expect(await screen.findByText('Unable to reach the Krikbuzz server.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));

    expect(
      await screen.findByText('API connected — the Krikbuzz backend is responding.'),
    ).toBeInTheDocument();
    expect(callsTo(fetchMock, '/api/health')).toHaveLength(2);
  });

  it('renders an honest empty match state instead of fake scores', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url === '/api/matches') return jsonResponse({ matches: [] });
        return jsonResponse({ status: 'ok' });
      }),
    );

    render(<App />);

    expect(await screen.findByText('No live match on the air yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /open match centre/i })).toHaveAttribute(
      'href',
      '/#match-centre',
    );
  });

  it('renders the not-found page for unknown routes', () => {
    window.history.pushState({}, '', '/unknown-route');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ status: 'ok' })));

    render(<App />);

    expect(
      screen.getByRole('heading', { level: 1, name: /out of bounds/i }),
    ).toBeInTheDocument();
  });
});
