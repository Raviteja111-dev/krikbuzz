// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import MatchCentreSection from '../../client/src/components/home/MatchCentreSection.jsx';
import {
  buildSocketUrl,
  getReconnectDelay,
  lastSeqStorageKey,
} from '../../client/src/utils/liveEvents.js';

function jsonResponse(body) {
  return {
    ok: true,
    status: 200,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: async () => body,
  };
}

function makeSnapshot(lastSeq = 101) {
  return {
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
      batters: [],
      bowlers: [],
    },
    batters: [],
    bowlers: [],
    recent_balls: [],
    last_seq: lastSeq,
    updated_at: '2026-12-22T13:00:05.000Z',
  };
}

function makeBallRow(seq, commentary = `Template ${seq}`) {
  return {
    seq,
    match_id: 'demo',
    game_no: 1,
    innings: 1,
    over: Math.floor((seq - 1) / 6) + 1,
    ball: ((seq - 1) % 6) + 1,
    batter: 'Rohan Mehta',
    bowler: 'Sanjay Iyer',
    batter_runs: 1,
    extra_type: null,
    extra_runs: 0,
    runs: 1,
    total_runs: 1,
    is_wicket: false,
    wicket_type: null,
    commentary,
    created_at: '2026-12-22T13:00:07.500Z',
  };
}

function makeBallEvent(seq, commentary = `Live ${seq}`) {
  return {
    type: 'ball',
    seq,
    matchId: 'demo',
    game_no: 1,
    innings: 1,
    over: Math.floor((seq - 1) / 6) + 1,
    ball: ((seq - 1) % 6) + 1,
    batter: 'Rohan Mehta',
    bowler: 'Sanjay Iyer',
    runs: 1,
    batter_runs: 1,
    extras: 0,
    total_runs: 1,
    wicket: false,
    wicket_type: null,
    commentary,
    created_at: '2026-12-22T13:00:07.500Z',
  };
}

function createFakeSocketFactory() {
  const sockets = [];
  const factory = (url) => {
    const listeners = new Map();
    const socket = {
      url,
      readyState: 0,
      addEventListener(type, listener) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(listener);
      },
      removeEventListener(type, listener) {
        listeners.get(type)?.delete(listener);
      },
      send: vi.fn(),
      close: vi.fn(() => {
        if (socket.readyState === 3) return;
        socket.readyState = 3;
        emit('close');
      }),
      open() {
        socket.readyState = 1;
        emit('open');
      },
      serverClose() {
        socket.readyState = 3;
        emit('close');
      },
      emitMessage(payload) {
        emit('message', { data: JSON.stringify(payload) });
      },
      emitError() {
        emit('error', new Error('socket error'));
      },
    };
    function emit(type, event) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    }
    sockets.push(socket);
    return socket;
  };
  return { factory, sockets };
}

describe('live match socket client', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('builds same-origin ws/wss URLs and bounded exponential reconnect delays', () => {
    expect(buildSocketUrl('demo', 5, { protocol: 'https:', host: 'example.test' })).toBe(
      'wss://example.test/ws?matchId=demo&since=5',
    );
    expect(buildSocketUrl('demo', 5, { protocol: 'http:', host: 'localhost:3000' })).toBe(
      'ws://localhost:3000/ws?matchId=demo&since=5',
    );
    expect(getReconnectDelay(0, { random: () => 0 })).toBe(1000);
    expect(getReconnectDelay(2, { random: () => 0 })).toBe(4000);
    expect(getReconnectDelay(20, { random: () => 0 })).toBe(30000);
    expect(getReconnectDelay(2, { random: () => 1, maxMs: 5000 })).toBe(4250);
  });

  it('replays from snapshot last_seq, dedupes, backfills gaps and reconnects with the last seq', async () => {
    const { factory, sockets } = createFakeSocketFactory();
    const ballsRequests = [];
    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/matches') return jsonResponse({ matches: [makeSnapshot(101)] });
      if (url.startsWith('/api/matches/demo/balls?since=')) {
        ballsRequests.push(url);
        return jsonResponse({ balls: [makeBallRow(103), makeBallRow(104)] });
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

    render(
      <MatchCentreSection
        createSocket={factory}
        reconnectBaseMs={5}
        reconnectMaxMs={10}
      />,
    );

    expect(
      await screen.findByRole('heading', {
        level: 3,
        name: 'Demo Match — Mumbai Strikers vs Chennai Chargers',
      }),
    ).toBeInTheDocument();
    await waitFor(() => expect(sockets).toHaveLength(1));
    expect(sockets[0].url).toContain('matchId=demo&since=101');

    act(() => sockets[0].open());
    expect(screen.getByText('Live updates connected')).toBeInTheDocument();

    await act(async () => {
      sockets[0].emitMessage(makeBallEvent(102, 'Live 102 commentary'));
      await Promise.resolve();
    });
    expect(screen.getByText(/Live 102 commentary/)).toBeInTheDocument();
    expect(window.localStorage.getItem(lastSeqStorageKey('demo'))).toBe('102');

    await act(async () => {
      sockets[0].emitMessage(makeBallEvent(102, 'Duplicate 102'));
      await Promise.resolve();
    });
    const feed = screen.getByRole('list', { name: 'Live ball feed' });
    expect(feed.querySelectorAll('li')).toHaveLength(1);
    expect(feed).not.toHaveTextContent('Duplicate 102');

    await act(async () => {
      sockets[0].emitMessage(makeBallEvent(104, 'Live 104 after gap'));
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => expect(ballsRequests).toEqual(['/api/matches/demo/balls?since=102']));
    await waitFor(() => expect(feed.querySelectorAll('li')).toHaveLength(3));
    expect(feed).toHaveTextContent('Template 103');
    expect(feed).toHaveTextContent('Template 104');
    expect(window.localStorage.getItem(lastSeqStorageKey('demo'))).toBe('104');

    await act(async () => {
      sockets[0].serverClose();
    });
    expect(screen.getByText('Reconnecting live updates…')).toBeInTheDocument();

    await waitFor(() => expect(sockets).toHaveLength(2));
    expect(sockets[1].url).toContain('since=104');
    act(() => sockets[1].open());
    expect(screen.getByText('Live updates connected')).toBeInTheDocument();

    await act(async () => {
      sockets[1].emitMessage(makeBallEvent(105, 'Live 105 after reconnect'));
      await Promise.resolve();
    });
    expect(screen.getByText(/Live 105 after reconnect/)).toBeInTheDocument();
    expect(window.localStorage.getItem(lastSeqStorageKey('demo'))).toBe('105');
  });
});
