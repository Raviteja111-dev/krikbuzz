// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import MatchCentreSection from '../../client/src/components/home/MatchCentreSection.jsx';
import { lastSeqStorageKey } from '../../client/src/utils/liveEvents.js';

function jsonResponse(body) {
  return {
    ok: true,
    status: 200,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: async () => body,
  };
}

function makeSnapshot({ id, name, team1, team2, lastSeq, runs, wicketText = '' }) {
  return {
    id,
    name,
    team1,
    team2,
    game_no: 1,
    current_game_no: 1,
    current_innings: 1,
    status: 'live',
    simulated: true,
    batting_team: team1,
    bowling_team: team2,
    scorecard: {
      runs,
      wickets: 1,
      legal_balls: 6,
      overs: '1.0',
      run_rate: runs,
      batters: [],
      bowlers: [],
    },
    batters: [],
    bowlers: [],
    recent_balls: [],
    last_seq: lastSeq,
    updated_at: '2026-12-22T13:00:05.000Z',
    wicketText,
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
      emitMessage(payload) {
        emit('message', { data: JSON.stringify(payload) });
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

const matches = [
  makeSnapshot({
    id: 'demo',
    name: 'Demo Match — Mumbai Strikers vs Chennai Chargers',
    team1: 'Mumbai Strikers',
    team2: 'Chennai Chargers',
    lastSeq: 10,
    runs: 12,
  }),
  makeSnapshot({
    id: 'live-2',
    name: 'Bengaluru Blazers vs Delhi Dynamos',
    team1: 'Bengaluru Blazers',
    team2: 'Delhi Dynamos',
    lastSeq: 20,
    runs: 34,
  }),
];

describe('multi-match match centre isolation', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders one isolated match centre per match with its own socket and state', async () => {
    const fetchMock = vi.fn(async (url) => {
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
    const { factory, sockets } = createFakeSocketFactory();

    render(
      <MatchCentreSection
        createSocket={factory}
        reconnectBaseMs={5}
        reconnectMaxMs={10}
      />,
    );

    await waitFor(() => expect(sockets).toHaveLength(2));
    const demoSocket = sockets.find((socket) => socket.url.includes('matchId=demo'));
    const live2Socket = sockets.find((socket) => socket.url.includes('matchId=live-2'));
    expect(demoSocket.url).toContain('matchId=demo&since=10');
    expect(live2Socket.url).toContain('matchId=live-2&since=20');

    act(() => {
      demoSocket.open();
      live2Socket.open();
    });
    expect(screen.getAllByText('Live updates connected')).toHaveLength(2);

    const demoContainer = screen.getByTestId('match-centre-demo');
    const live2Container = screen.getByTestId('match-centre-live-2');

    await act(async () => {
      live2Socket.emitMessage({
        type: 'ball',
        seq: 21,
        matchId: 'live-2',
        game_no: 1,
        innings: 1,
        over: 4,
        ball: 3,
        batter: 'Kabir Chopra',
        bowler: 'Vivek Nayak',
        runs: 4,
        batter_runs: 4,
        extras: 0,
        total_runs: 4,
        wicket: false,
        wicket_type: null,
        commentary: 'Live-2 only boundary',
        created_at: '2026-12-22T13:00:08.000Z',
      });
      await Promise.resolve();
    });
    expect(live2Container).toHaveTextContent('Live-2 only boundary');
    expect(demoContainer).not.toHaveTextContent('Live-2 only boundary');

    await act(async () => {
      demoSocket.emitMessage({
        type: 'chat',
        message: {
          id: 'message-1',
          user_id: 'u1',
          user: 'Asha Fan',
          text: 'Demo room only',
          created_at: '2026-12-22T13:00:09.000Z',
        },
      });
      await Promise.resolve();
    });
    expect(demoContainer).toHaveTextContent('Demo room only');
    expect(live2Container).not.toHaveTextContent('Demo room only');

    await act(async () => {
      live2Socket.emitMessage({
        type: 'leaderboard',
        leaderboard: [
          {
            rank: 1,
            user_id: 'u2',
            name: 'Live Two Leader',
            points: 20,
            correct_predictions: 2,
            prediction_count: 2,
          },
        ],
      });
      await Promise.resolve();
    });
    expect(live2Container).toHaveTextContent('Live Two Leader');
    expect(demoContainer).not.toHaveTextContent('Live Two Leader');

    expect(window.localStorage.getItem(lastSeqStorageKey('live-2'))).toBe('21');
    expect(window.localStorage.getItem(lastSeqStorageKey('demo'))).toBeNull();
  });
});
