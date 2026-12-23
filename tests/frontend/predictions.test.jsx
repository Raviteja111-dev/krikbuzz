// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider, AUTH_STORAGE_KEY } from '../../client/src/context/AuthContext.jsx';
import PredictionPanel from '../../client/src/components/home/PredictionPanel.jsx';
import LeaderboardPanel from '../../client/src/components/home/LeaderboardPanel.jsx';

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
      return typeof handlers[key] === 'function'
        ? handlers[key](options)
        : handlers[key];
    }
    if (key === 'GET /api/auth/me') return jsonResponse({ user: fanUser });
    if (key === 'GET /api/matches/demo/predictions/target') {
      return jsonResponse({
        game_no: 1,
        current_innings: 1,
        targets: [
          { innings: 1, over: 2 },
          { innings: 2, over: 1 },
        ],
      });
    }
    if (key === 'GET /api/matches/demo/predictions/me') {
      return jsonResponse({ predictions: [] });
    }
    if (key === 'GET /api/matches/demo/leaderboard') {
      return jsonResponse({
        leaderboard: [
          {
            rank: 1,
            user_id: 'fan-1',
            name: 'Cricket Fan',
            points: 10,
            correct_predictions: 1,
            prediction_count: 1,
          },
        ],
      });
    }
    throw new Error(`Unexpected fetch: ${key}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('prediction and leaderboard panels', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('asks anonymous visitors to log in and still shows the public leaderboard', async () => {
    installFetch();

    render(
      <>
        <PredictionPanel matchId="demo" />
        <LeaderboardPanel matchId="demo" />
      </>,
    );

    expect(
      await screen.findByText('Log in as a fan to predict the next over and earn points.'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Cricket Fan')).toBeInTheDocument();
    expect(screen.getByText('10')).toBeInTheDocument();
  });

  it('submits a locked prediction with auth, refreshes targets/history and shows scored history', async () => {
    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ token: 'fan-token', user: fanUser }),
    );
    let created = false;
    const fetchMock = installFetch({
      'POST /api/matches/demo/predictions': () => {
        created = true;
        return jsonResponse(
          {
            prediction: {
              id: 'pred-1',
              match_id: 'demo',
              game_no: 1,
              innings: 2,
              over: 1,
              bucket: '11+',
              status: 'pending',
              points: null,
              actual_runs: null,
            },
          },
          { status: 201 },
        );
      },
      'GET /api/matches/demo/predictions/me': () =>
        jsonResponse({
          predictions: created
            ? [
                {
                  id: 'pred-1',
                  innings: 2,
                  over: 1,
                  bucket: '11+',
                  status: 'pending',
                  points: null,
                  actual_runs: null,
                },
                {
                  id: 'pred-0',
                  innings: 1,
                  over: 1,
                  bucket: '0-5',
                  status: 'scored',
                  points: 10,
                  actual_runs: 3,
                },
              ]
            : [
                {
                  id: 'pred-0',
                  innings: 1,
                  over: 1,
                  bucket: '0-5',
                  status: 'scored',
                  points: 10,
                  actual_runs: 3,
                },
              ],
        }),
    });

    render(
      <AuthProvider>
        <PredictionPanel matchId="demo" />
      </AuthProvider>,
    );

    const overTwo = await screen.findByRole('radio', { name: 'Innings 1 · Over 2' });
    await waitFor(() => expect(overTwo).toBeChecked());
    fireEvent.click(screen.getByRole('radio', { name: 'Innings 2 · Over 1' }));
    fireEvent.click(screen.getByRole('radio', { name: '11+ runs' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lock prediction' }));

    expect(
      await screen.findByText('Prediction saved for innings 2, over 1.'),
    ).toBeInTheDocument();

    const postCall = fetchMock.mock.calls.find(
      ([url, options]) =>
        url === '/api/matches/demo/predictions' && options.method === 'POST',
    );
    expect(postCall).toBeTruthy();
    expect(postCall[1].body).toBe(JSON.stringify({ innings: 2, over: 1, bucket: '11+' }));
    expect(postCall[1].headers.Authorization).toBe('Bearer fan-token');

    await waitFor(() => expect(screen.getByText(/Scored · 3 runs · 10 pts/)).toBeInTheDocument());
    expect(screen.getByText(/Inn 2 · Over 1 · 11\+ runs/)).toBeInTheDocument();
  });

  it('shows the server validation error on a rejected prediction', async () => {
    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ token: 'fan-token', user: fanUser }),
    );
    installFetch({
      'POST /api/matches/demo/predictions': () =>
        jsonResponse({ error: 'Prediction target over has already started and is locked' }, {
          ok: false,
          status: 422,
        }),
      'GET /api/matches/demo/predictions/me': () => new Promise(() => {}),
    });

    render(
      <AuthProvider>
        <PredictionPanel matchId="demo" />
      </AuthProvider>,
    );

    await screen.findByRole('radio', { name: 'Innings 1 · Over 2' });
    fireEvent.click(screen.getByRole('button', { name: 'Lock prediction' }));

    expect(
      await screen.findByText('Prediction target over has already started and is locked'),
    ).toBeInTheDocument();
  });
});
