// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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

const liveMatch = {
  id: 'demo',
  name: 'Demo Match — Mumbai Strikers vs Chennai Chargers',
  team1: 'Mumbai Strikers',
  team2: 'Chennai Chargers',
  game_no: 1,
  current_game_no: 1,
  current_innings: 1,
  status: 'live',
  batting_team: 'Mumbai Strikers',
  bowling_team: 'Chennai Chargers',
  scorecard: {
    runs: 104,
    wickets: 2,
    legal_balls: 64,
    overs: '10.4',
    run_rate: 9.75,
    batters: [
      {
        name: 'Rohan Mehta',
        runs: 54,
        balls: 38,
        fours: 6,
        sixes: 1,
        strike_rate: 142.11,
        is_out: false,
      },
    ],
    bowlers: [
      { name: 'Sanjay Iyer', balls: 24, runs: 31, wickets: 2, economy: 7.75, overs: '4.0' },
    ],
  },
  batters: [
    {
      name: 'Rohan Mehta',
      runs: 54,
      balls: 38,
      fours: 6,
      sixes: 1,
      strike_rate: 142.11,
      is_out: false,
    },
  ],
  bowlers: [
    { name: 'Sanjay Iyer', balls: 24, runs: 31, wickets: 2, economy: 7.75, overs: '4.0' },
  ],
  recent_balls: [
    {
      seq: 100,
      match_id: 'demo',
      game_no: 1,
      innings: 1,
      over: 10,
      ball: 4,
      batter: 'Rohan Mehta',
      bowler: 'Sanjay Iyer',
      batter_runs: 4,
      extra_type: null,
      extra_runs: 0,
      runs: 4,
      total_runs: 4,
      is_wicket: false,
      wicket_type: null,
      commentary: 'FOUR! Rohan Mehta times it sweetly through the gap.',
      created_at: '2026-12-22T13:00:02.500Z',
    },
    {
      seq: 101,
      match_id: 'demo',
      game_no: 1,
      innings: 1,
      over: 10,
      ball: 4,
      batter: 'Rohan Mehta',
      bowler: 'Sanjay Iyer',
      batter_runs: 0,
      extra_type: null,
      extra_runs: 0,
      runs: 0,
      total_runs: 0,
      is_wicket: true,
      wicket_type: 'bowled',
      commentary: 'OUT! Rohan Mehta bowled by Sanjay Iyer.',
      created_at: '2026-12-22T13:00:05.000Z',
    },
  ],
  last_seq: 101,
  updated_at: '2026-12-22T13:00:05.000Z',
};

function installFetch({ matchesResult } = {}) {
  const fetchMock = vi.fn(async (url) => {
    if (url === '/api/health') return jsonResponse({ status: 'ok' });
    if (url === '/api/matches') {
      if (typeof matchesResult === 'function') return matchesResult();
      return matchesResult ?? jsonResponse({ matches: [liveMatch] });
    }
    if (url === '/api/matches/demo/predictions/target') {
      return jsonResponse({ game_no: 1, current_innings: 1, targets: [] });
    }
    if (url === '/api/matches/demo/leaderboard') {
      return jsonResponse({ leaderboard: [] });
    }
    if (url === '/api/matches/demo/chat?limit=50') {
      return jsonResponse({ messages: [] });
    }
    if (url === '/api/matches/demo/summaries') {
      return jsonResponse({ summaries: [] });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('match centre scoreboard', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/match/demo');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('shows a loading state while the initial snapshot is pending', () => {
    installFetch({
      matchesResult: () => new Promise(() => {}),
    });

    render(<App />);

    expect(screen.getByText('Loading live match…')).toBeInTheDocument();
  });

  it('renders the complete live scorecard, player stats and recent balls', async () => {
    const fetchMock = installFetch();

    render(<App />);

    expect(
      await screen.findByRole('heading', {
        level: 3,
        name: 'Demo Match — Mumbai Strikers vs Chennai Chargers',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Game 1 · Innings 1')).toBeInTheDocument();
    expect(
      screen.getByText('Mumbai Strikers batting · Chennai Chargers bowling'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Mumbai Strikers 104/2')).toBeInTheDocument();
    expect(screen.getByText('10.4')).toBeInTheDocument();
    expect(screen.getByText('9.75')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Batting' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Bowling' })).toBeInTheDocument();
    expect(screen.getByText('Rohan Mehta')).toBeInTheDocument();
    expect(screen.getByText('142.11')).toBeInTheDocument();
    expect(screen.getByText('Sanjay Iyer')).toBeInTheDocument();
    expect(screen.getByText('7.75')).toBeInTheDocument();

    const recent = screen.getByRole('list', { name: /recent ball outcomes/i });
    expect(recent).toHaveTextContent('4');
    expect(recent).toHaveTextContent('W');
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/matches')).toHaveLength(1);
  });

  it('shows an error state with a retry action when loading matches fails', async () => {
    let attempts = 0;
    installFetch({
      matchesResult: () => {
        attempts += 1;
        if (attempts === 1) throw new TypeError('network down');
        return jsonResponse({ matches: [liveMatch] });
      },
    });

    render(<App />);

    expect(await screen.findByText('Unable to load the match centre')).toBeInTheDocument();
    expect(screen.getByText('Unable to reach the Krikbuzz server.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));

    expect(
      await screen.findByRole('heading', {
        level: 3,
        name: 'Demo Match — Mumbai Strikers vs Chennai Chargers',
      }),
    ).toBeInTheDocument();
  });

  it('refreshes the scoreboard on the polling interval and keeps stale data if a poll fails', async () => {
    vi.useFakeTimers();
    let polls = 0;
    installFetch({
      matchesResult: () => {
        polls += 1;
        if (polls === 1) return jsonResponse({ matches: [liveMatch] });
        if (polls === 2) {
          return jsonResponse({
            matches: [
              {
                ...liveMatch,
                scorecard: { ...liveMatch.scorecard, runs: 110, overs: '10.5', run_rate: 10.15 },
                last_seq: 102,
              },
            ],
          });
        }
        throw new TypeError('network down');
      },
    });

    render(<App />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.getByLabelText('Mumbai Strikers 104/2')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(screen.getByLabelText('Mumbai Strikers 110/2')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(screen.getByLabelText('Mumbai Strikers 110/2')).toBeInTheDocument();
    expect(
      screen.getByText('Live updates are temporarily delayed — showing the last scorecard received.'),
    ).toBeInTheDocument();
  });
});
