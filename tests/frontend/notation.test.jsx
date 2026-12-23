// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import LiveBallFeed from '../../client/src/components/home/LiveBallFeed.jsx';
import MatchScoreboard from '../../client/src/components/home/MatchScoreboard.jsx';
import {
  formatDeliveryPosition,
  formatInningsOrdinal,
  formatMatchResult,
  formatOversNotation,
} from '../../client/src/utils/format.js';

afterEach(() => {
  cleanup();
});

describe('match notation formatting', () => {
  it('formats zero-based over notation, innings ordinals and delivery positions', () => {
    expect(formatOversNotation(1, 1)).toBe('0.1');
    expect(formatOversNotation(9, 1)).toBe('8.1');
    expect(formatOversNotation(20, 6)).toBe('19.6');
    expect(formatOversNotation(undefined, undefined)).toBe('0.0');
    expect(formatInningsOrdinal(1)).toBe('1st inn');
    expect(formatInningsOrdinal(2)).toBe('2nd inn');
    expect(formatDeliveryPosition(2, 9, 1)).toBe('2nd inn · 8.1');
  });

  it('shows corrected over notation in the live feed and recent ball chips', () => {
    const event = {
      type: 'ball',
      seq: 42,
      matchId: 'live-2',
      innings: 2,
      over: 9,
      ball: 1,
      batter: 'Kabir Chopra',
      bowler: 'Vivek Nayak',
      runs: 1,
      batter_runs: 1,
      extras: 0,
      total_runs: 1,
      wicket: false,
      extra_type: null,
      commentary: 'Nudged away for a single.',
    };

    render(<LiveBallFeed events={[event]} commentaryBySeq={{}} />);
    expect(screen.getByText('2nd inn · 8.1')).toBeInTheDocument();

    render(
      <MatchScoreboard
        match={{
          id: 'live-2',
          name: 'Bengaluru Blazers vs Delhi Dynamos',
          team1: 'Bengaluru Blazers',
          team2: 'Delhi Dynamos',
          status: 'live',
          current_game_no: 1,
          current_innings: 2,
          batting_team: 'Delhi Dynamos',
          bowling_team: 'Bengaluru Blazers',
          scorecard: { runs: 34, wickets: 5, legal_balls: 49, overs: '8.1', run_rate: 4.16 },
          recent_balls: [
            {
              seq: 42,
              innings: 2,
              over: 9,
              ball: 1,
              batter_runs: 1,
              extra_type: null,
              extra_runs: 0,
              runs: 1,
              total_runs: 1,
              is_wicket: false,
              commentary: 'Nudged away for a single.',
            },
          ],
        }}
      />,
    );
    expect(screen.getByTitle(/2nd inn · 8\.1/)).toBeInTheDocument();
    expect(screen.getByText('Simulated demo data')).toBeInTheDocument();
  });

  it('lists the newest eight deliveries first in the live feed', () => {
    const events = Array.from({ length: 10 }, (_, index) => {
      const seq = index + 1;
      return {
        type: 'ball',
        seq,
        matchId: 'demo',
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
        extra_type: null,
        commentary: `Ball ${seq}`,
      };
    });

    render(<LiveBallFeed events={events} commentaryBySeq={{}} />);

    const items = screen.getByRole('list', { name: 'Live ball feed' }).querySelectorAll('li');
    expect(items).toHaveLength(8);
    expect(items[0]).toHaveTextContent('#10');
    expect(items[7]).toHaveTextContent('#3');
  });

  it('derives completed match results from grounded scores', () => {
    expect(
      formatMatchResult({
        status: 'completed',
        batting_team: 'Kolkata Kings',
        bowling_team: 'Rajasthan Rangers',
        scorecard: { runs: 197, wickets: 2 },
        chase: { target: 194, balls_left: 5 },
      }),
    ).toBe('Kolkata Kings won by 8 wickets with 5 balls left');
    expect(
      formatMatchResult({
        status: 'completed',
        batting_team: 'Team A',
        bowling_team: 'Team B',
        scorecard: { runs: 180, wickets: 10 },
        chase: { target: 195, balls_left: 0 },
      }),
    ).toBe('Team B won by 14 runs');
    expect(
      formatMatchResult({
        status: 'completed',
        batting_team: 'Team A',
        bowling_team: 'Team B',
        scorecard: { runs: 194, wickets: 6 },
        chase: { target: 195, balls_left: 0 },
      }),
    ).toBe('Match tied');
  });
});
