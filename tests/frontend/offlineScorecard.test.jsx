// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { useMatches } from '../../client/src/hooks/useMatches.js';
import {
  STORAGE_KEY,
  clearOfflineMatches,
  readOfflineMatches,
  writeOfflineMatches,
} from '../../client/src/utils/offlineScorecard.js';

const savedMatch = {
  id: 'demo',
  name: 'Demo Match — Mumbai Strikers vs Chennai Chargers',
  team1: 'Mumbai Strikers',
  team2: 'Chennai Chargers',
  status: 'live',
  last_seq: 42,
  scorecard: { runs: 88, wickets: 3, overs: '9.2', run_rate: 9.43 },
};

function OfflineHarness() {
  const { status, matches, stale, offline, error } = useMatches({ pollIntervalMs: 60000 });
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="stale">{String(stale)}</span>
      <span data-testid="offline">{String(offline)}</span>
      <span data-testid="error">{error ?? ''}</span>
      {matches.map((match) => (
        <p key={match.id}>
          {match.name} — {match.scorecard.runs}/{match.scorecard.wickets}
        </p>
      ))}
    </div>
  );
}

describe('offline scorecard cache', () => {
  afterEach(() => {
    cleanup();
    clearOfflineMatches();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('persists, reads and clears a validated matches snapshot', () => {
    expect(readOfflineMatches()).toBeNull();

    writeOfflineMatches([savedMatch, { invalid: true }]);
    const snapshot = readOfflineMatches();
    expect(snapshot.matches).toEqual([savedMatch]);
    expect(Date.parse(snapshot.savedAt)).not.toBeNaN();

    window.localStorage.setItem(STORAGE_KEY, '{broken json');
    expect(readOfflineMatches()).toBeNull();

    writeOfflineMatches([]);
    expect(readOfflineMatches()).toBeNull();
  });

  it('shows the last saved scorecard with an offline stale indicator when fetch fails offline', async () => {
    writeOfflineMatches([savedMatch]);
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network down'); }));

    render(<OfflineHarness />);

    expect(
      await screen.findByText('Demo Match — Mumbai Strikers vs Chennai Chargers — 88/3'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('status')).toHaveTextContent('ready');
    expect(screen.getByTestId('stale')).toHaveTextContent('true');
    expect(screen.getByTestId('offline')).toHaveTextContent('true');
    expect(screen.getByTestId('error')).toHaveTextContent('');
  });

  it('does not use the cache for online server failures and reports the error', async () => {
    writeOfflineMatches([savedMatch]);
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 503,
        headers: { get: () => 'application/json' },
        json: async () => ({ error: 'Service unavailable' }),
      })),
    );

    render(<OfflineHarness />);

    expect(await screen.findByText('Service unavailable')).toBeInTheDocument();
    expect(screen.getByTestId('status')).toHaveTextContent('error');
    expect(screen.getByTestId('stale')).toHaveTextContent('false');
    expect(screen.getByTestId('offline')).toHaveTextContent('false');
  });
});
