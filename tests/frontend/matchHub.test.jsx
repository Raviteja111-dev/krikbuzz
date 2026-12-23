// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../../client/src/App.jsx';

function jsonResponse(body, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: async () => body,
  };
}

function snapshot({
  id,
  name,
  team1,
  team2,
  status,
  innings = 1,
  runs = 0,
  wickets = 0,
  legalBalls = 0,
  overs = '0.0',
  runRate = 0,
  chase = null,
  recentBalls = [],
  battingTeam,
}) {
  const batting = battingTeam ?? team1;
  const bowling = batting === team1 ? team2 : team1;
  return {
    id,
    name,
    team1,
    team2,
    game_no: 1,
    current_game_no: 1,
    current_innings: innings,
    status,
    simulated: true,
    batting_team: batting,
    bowling_team: bowling,
    striker: status === 'live' ? 'Kabir Chopra' : null,
    non_striker: status === 'live' ? 'Rohan Mehta' : null,
    current_bowler: status === 'live' ? 'Vivek Nayak' : null,
    chase,
    scorecard: {
      runs,
      wickets,
      legal_balls: legalBalls,
      overs,
      run_rate: runRate,
      batters: [],
      bowlers: [],
    },
    batters: [],
    bowlers: [],
    recent_balls: recentBalls,
    last_seq: recentBalls.at(-1)?.seq ?? 0,
    updated_at: '2026-12-22T13:00:05.000Z',
  };
}

const matches = [
  snapshot({
    id: 'demo',
    name: 'Demo Match — Mumbai Strikers vs Chennai Chargers',
    team1: 'Mumbai Strikers',
    team2: 'Chennai Chargers',
    status: 'live',
    runs: 104,
    wickets: 2,
    legalBalls: 64,
    overs: '10.4',
    runRate: 9.75,
    recentBalls: [
      {
        seq: 101,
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
        created_at: '2026-12-22T13:00:05.000Z',
      },
    ],
  }),
  snapshot({
    id: 'live-2',
    name: 'Bengaluru Blazers vs Delhi Dynamos',
    team1: 'Bengaluru Blazers',
    team2: 'Delhi Dynamos',
    status: 'live',
    innings: 2,
    runs: 34,
    wickets: 5,
    legalBalls: 49,
    overs: '8.1',
    runRate: 4.16,
    battingTeam: 'Delhi Dynamos',
    chase: { target: 146, runs_needed: 112, balls_left: 71, required_run_rate: 9.46 },
  }),
  snapshot({
    id: 'upcoming-1',
    name: 'Punjab Panthers vs Hyderabad Hawks',
    team1: 'Punjab Panthers',
    team2: 'Hyderabad Hawks',
    status: 'upcoming',
  }),
  snapshot({
    id: 'completed-1',
    name: 'Kolkata Kings vs Rajasthan Rangers',
    team1: 'Kolkata Kings',
    team2: 'Rajasthan Rangers',
    status: 'completed',
    innings: 2,
    runs: 197,
    wickets: 2,
    legalBalls: 115,
    overs: '19.1',
    runRate: 10.28,
    battingTeam: 'Kolkata Kings',
    chase: { target: 194, runs_needed: 0, balls_left: 5, required_run_rate: 0 },
  }),
];

function installFetch(overrides = {}) {
  const fetchMock = vi.fn(async (url) => {
    if (overrides[url]) return overrides[url]();
    if (url === '/api/health') return jsonResponse({ status: 'ok' });
    if (url === '/api/matches') return jsonResponse({ matches });
    if (/^\/api\/matches\/[^/]+\/predictions\/target$/.test(url)) {
      return jsonResponse({ game_no: 1, current_innings: 1, targets: [] });
    }
    if (/^\/api\/matches\/[^/]+\/leaderboard$/.test(url)) {
      return jsonResponse({ leaderboard: [] });
    }
    if (/^\/api\/matches\/[^/]+\/chat\?limit=50$/.test(url)) {
      return jsonResponse({ messages: [] });
    }
    if (/^\/api\/matches\/[^/]+\/summaries$/.test(url)) {
      return jsonResponse({ summaries: [] });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('multi-match home hub and match page', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders mobile-first match cards for live, upcoming and completed fixtures', async () => {
    installFetch();

    render(<App />);

    expect(await screen.findByTestId('match-card-demo')).toBeInTheDocument();
    expect(screen.getByTestId('match-card-live-2')).toBeInTheDocument();
    expect(screen.getByTestId('match-card-upcoming-1')).toBeInTheDocument();
    expect(screen.getByTestId('match-card-completed-1')).toBeInTheDocument();

    expect(screen.getByLabelText('Mumbai Strikers 104/2')).toBeInTheDocument();
    expect(screen.getByLabelText('Delhi Dynamos 34/5')).toBeInTheDocument();
    expect(screen.getByText('Need 112 runs from 71 balls')).toBeInTheDocument();
    expect(screen.getByText('Yet to begin · Game 1 · Innings 1')).toBeInTheDocument();
    expect(
      screen.getByText('Kolkata Kings won by 8 wickets with 5 balls left'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Simulated demo data').length).toBeGreaterThanOrEqual(5);
  });

  it('filters the fixture list by status and links each card to its match page', async () => {
    installFetch();

    render(<App />);

    await screen.findByTestId('match-card-demo');
    fireEvent.click(screen.getByRole('button', { name: /^Upcoming/ }));

    expect(screen.getByTestId('match-card-upcoming-1')).toBeInTheDocument();
    expect(screen.queryByTestId('match-card-demo')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Completed/ }));
    expect(screen.getByTestId('match-card-completed-1')).toBeInTheDocument();
    expect(screen.queryByTestId('match-card-upcoming-1')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^All/ }));
    const links = screen
      .getAllByRole('link', { name: /open match centre/i })
      .filter((link) => link.getAttribute('href')?.startsWith('/match/'));
    expect(links).toHaveLength(4);
    expect(links.some((link) => link.getAttribute('href') === '/match/demo')).toBe(true);
    expect(links.some((link) => link.getAttribute('href') === '/match/live-2')).toBe(true);
  });

  it('shows the detailed match centre on the dedicated match route', async () => {
    window.history.pushState({}, '', '/match/live-2');
    installFetch();

    render(<App />);

    expect(
      await screen.findByRole('heading', {
        level: 3,
        name: 'Bengaluru Blazers vs Delhi Dynamos',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Chase')).toBeInTheDocument();
    expect(screen.getAllByText('Kabir Chopra').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('match-3d-view')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Pitch view' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /all matches/i })).toHaveAttribute(
      'href',
      '/#match-centre',
    );
    expect(screen.queryByTestId('match-centre-demo')).not.toBeInTheDocument();
    expect(screen.queryByTestId('match-centre-completed-1')).not.toBeInTheDocument();
  });

  it('shows an honest not-found state for an unknown match id', async () => {
    window.history.pushState({}, '', '/match/missing');
    installFetch();

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Match not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /browse all matches/i })).toHaveAttribute(
      'href',
      '/#match-centre',
    );
  });
});
