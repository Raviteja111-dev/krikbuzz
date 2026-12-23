// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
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

const externalMatch = {
  id: 'ext-1',
  provider: 'cricketdata',
  provider_match_id: 'provider-1',
  data_source: 'external',
  simulated: false,
  name: 'Mumbai Indians vs Chennai Super Kings',
  match_type: 't20',
  status: 'live',
  provider_status: 'Mumbai Indians batting',
  venue: 'Wankhede Stadium',
  team1: 'Mumbai Indians',
  team2: 'Chennai Super Kings',
  score: [
    {
      team: 'Mumbai Indians',
      inning: 'Mumbai Indians Innings',
      runs: 120,
      wickets: 3,
      overs: '14.2',
      legal_balls: 86,
    },
  ],
  scorecard: null,
  commentary: [],
  commentary_available: true,
  commentary_status: 'synced',
  provider_sync_status: 'synced',
  last_provider_sync_at: '2026-12-23T09:30:00.000Z',
  stale: false,
};

function provider(overrides = {}) {
  return {
    provider: 'cricketdata',
    name: 'CricketData API',
    enabled: true,
    configured: true,
    ready: true,
    status: 'ok',
    quota: { provider: 'cricketdata', date: '2026-12-23', used: 3, limit: 100, remaining: 97, exhausted: false },
    last_sync_at: '2026-12-23T09:30:00.000Z',
    last_sync_status: 'ok',
    last_error_code: null,
    ...overrides,
  };
}

function installHomeFetch(externalHandler) {
  const fetchMock = vi.fn(async (url) => {
    if (url === '/api/matches') return jsonResponse({ matches: [] });
    if (url === '/api/external-matches') return externalHandler();
    if (url === '/api/health') return jsonResponse({ status: 'ok' });
    return jsonResponse({ status: 'ok' });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function installDetailFetch({ match, providerStatus, scorecard, commentary, detailStatus = 200 }) {
  const fetchMock = vi.fn(async (url) => {
    if (url === '/api/external-matches/ext-1') {
      if (detailStatus !== 200) {
        return jsonResponse({ error: 'External match not found' }, { ok: false, status: detailStatus });
      }
      return jsonResponse({ match, provider: providerStatus });
    }
    if (url === '/api/external-matches/ext-1/scorecard') return jsonResponse(scorecard);
    if (url === '/api/external-matches/ext-1/commentary') return jsonResponse(commentary);
    if (url === '/api/health') return jsonResponse({ status: 'ok' });
    return jsonResponse({ status: 'ok' });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('external CricketData matches UI', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders a clearly attributed real-match card with score and source badge', async () => {
    installHomeFetch(() =>
      jsonResponse({
        matches: [externalMatch],
        provider: provider(),
        stale: false,
        fetched_at: '2026-12-23T09:30:00.000Z',
      }),
    );

    render(<App />);

    const card = await screen.findByTestId('external-match-ext-1');
    expect(card).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Mumbai Indians vs Chennai Super Kings' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Mumbai Indians 120/3')).toBeInTheDocument();
    expect(screen.getByText('14.2 ov')).toBeInTheDocument();
    expect(screen.getByText('Mumbai Indians batting')).toBeInTheDocument();
    expect(screen.getAllByText('CricketData API').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Ball-by-ball commentary available')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /open scorecard/i })).toHaveAttribute(
      'href',
      '/external-match/ext-1',
    );
    expect(within(card).queryByText('Simulated demo data')).not.toBeInTheDocument();
  });

  it('shows a loading state and then an honest empty state when no real matches are returned', async () => {
    let resolveExternal;
    const externalPromise = new Promise((resolve) => {
      resolveExternal = resolve;
    });
    installHomeFetch(() => externalPromise);

    render(<App />);
    expect(screen.getByText('Loading real cricket matches…')).toBeInTheDocument();

    await act(async () => {
      resolveExternal(
        jsonResponse({
          matches: [],
          provider: provider({ status: 'pending', quota: { used: 0, limit: 100 } }),
          stale: false,
        }),
      );
    });

    expect(await screen.findByText('Waiting for the first CricketData sync')).toBeInTheDocument();
  });

  it('keeps cached real matches visible with quota-exhausted and unavailable notices', async () => {
    const fetchMock = installHomeFetch(() =>
      jsonResponse({
        matches: [externalMatch],
        provider: provider({
          status: 'quota_exhausted',
          quota: { provider: 'cricketdata', date: '2026-12-23', used: 100, limit: 100, remaining: 0, exhausted: true },
        }),
        stale: true,
      }),
    );

    render(<App />);

    expect(
      await screen.findByText('Free CricketData API quota exhausted for today'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('external-match-ext-1')).toBeInTheDocument();
    expect(screen.getByLabelText('Mumbai Indians 120/3')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/external-matches')).toBe(true);

    cleanup();
    installHomeFetch(() =>
      jsonResponse({
        matches: [externalMatch],
        provider: provider({ status: 'unavailable', last_error_code: 'NETWORK' }),
        stale: true,
      }),
    );

    render(<App />);
    expect(
      await screen.findByText('CricketData API is temporarily unavailable'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('external-match-ext-1')).toBeInTheDocument();
  });

  it('renders scorecard tables and ball-by-ball commentary on the external match route', async () => {
    window.history.pushState({}, '', '/external-match/ext-1');
    installDetailFetch({
      match: externalMatch,
      providerStatus: provider(),
      scorecard: {
        available: true,
        scorecard: {
          provider_match_id: 'provider-1',
          innings: [
            {
              inning: 'Mumbai Indians Innings',
              batting: [
                { name: 'R Sharma', runs: 50, balls: 30, fours: 4, sixes: 2, strike_rate: 166.67 },
              ],
              bowling: [{ name: 'M Pathirana', overs: '4', runs: 24, wickets: 2, economy: 6 }],
            },
          ],
        },
      },
      commentary: {
        available: true,
        commentary: [
          {
            id: 'ball-1',
            over: '14.2',
            batter: 'R Sharma',
            bowler: 'M Pathirana',
            runs: 4,
            wickets: 0,
            commentary: 'FOUR! R Sharma drives through the covers.',
          },
        ],
      },
    });

    render(<App />);

    const batch = await screen.findByRole('heading', { level: 2, name: 'Match scorecard' });
    expect(batch).toBeInTheDocument();
    const battingTable = screen.getByRole('table', { name: 'Mumbai Indians Innings batting' });
    expect(battingTable).toBeInTheDocument();
    expect(within(battingTable).getByText('R Sharma')).toBeInTheDocument();
    expect(within(battingTable).getByText('50')).toBeInTheDocument();
    const bowlingTable = screen.getByRole('table', { name: 'Mumbai Indians Innings bowling' });
    expect(within(bowlingTable).getByText('M Pathirana')).toBeInTheDocument();
    expect(screen.getByText('FOUR! R Sharma drives through the covers.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /all real matches/i })).toHaveAttribute(
      'href',
      '/#real-matches',
    );
  });

  it('shows explicit unavailable scorecard and commentary states and a 404 state', async () => {
    window.history.pushState({}, '', '/external-match/ext-1');
    installDetailFetch({
      match: { ...externalMatch, scorecard: null, commentary: [], commentary_available: false },
      providerStatus: provider({ status: 'quota_exhausted' }),
      scorecard: { available: false, scorecard: { innings: [] } },
      commentary: { available: false, status: 'unavailable', reason: 'not_available', commentary: [] },
    });

    render(<App />);

    expect(await screen.findByTestId('external-match-detail-ext-1')).toBeInTheDocument();
    expect(
      screen.getByText('Detailed scorecard statistics are not available for this match.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Ball-by-ball commentary is not available for this match from CricketData API.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Free CricketData API quota exhausted for today')).toBeInTheDocument();

    cleanup();
    window.history.pushState({}, '', '/external-match/missing');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url === '/api/external-matches/missing') {
          return jsonResponse({ error: 'External match not found' }, { ok: false, status: 404 });
        }
        return jsonResponse({ status: 'ok' });
      }),
    );

    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Real match not found' })).toBeInTheDocument();
  });
});
