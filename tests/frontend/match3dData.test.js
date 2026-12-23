import { describe, expect, it } from 'vitest';
import {
  currentOverBalls,
  matchBarPositions,
  overBallChip,
  overBallColor,
  overBallHeight,
  overBallPosition,
  summarizeOver,
} from '../../client/src/components/match/match3dData.js';

function ball(overrides = {}) {
  return {
    seq: 1,
    innings: 2,
    over: 3,
    ball: 1,
    batter: 'Kabir Chopra',
    bowler: 'Vivek Nayak',
    runs: 1,
    batterRuns: 1,
    extras: 0,
    extraType: null,
    wicket: false,
    ...overrides,
  };
}

describe('match 3D view data', () => {
  it('selects the current innings, latest over and deduped deliveries in seq order', () => {
    const match = {
      current_innings: 2,
      this_over: [
        {
          seq: 30,
          innings: 2,
          over: 3,
          ball: 1,
          total_runs: 4,
          is_wicket: false,
        },
        {
          seq: 31,
          innings: 2,
          over: 3,
          ball: 2,
          total_runs: 0,
          is_wicket: true,
        },
      ],
    };
    const events = [
      { type: 'ball', seq: 20, innings: 1, over: 20, ball: 6, runs: 1, wicket: false },
      { type: 'ball', seq: 28, innings: 2, over: 2, ball: 6, runs: 6, wicket: false },
      {
        type: 'ball',
        seq: 30,
        innings: 2,
        over: 3,
        ball: 1,
        runs: 4,
        batter_runs: 4,
        wicket: false,
      },
      { type: 'chat', seq: 99, message: 'not a ball' },
      { type: 'ball', seq: 31, innings: 2, over: 3, ball: 2, runs: 0, wicket: true },
      {
        type: 'ball',
        seq: 32,
        innings: 2,
        over: 3,
        ball: 2,
        runs: 1,
        extra_type: 'wide',
        extra_runs: 1,
        wicket: false,
      },
    ];

    const deliveries = currentOverBalls(match, events);

    expect(deliveries.map((item) => item.seq)).toEqual([30, 31, 32]);
    expect(deliveries[0]).toMatchObject({ runs: 4, batterRuns: 4, wicket: false });
    expect(deliveries[1]).toMatchObject({ runs: 0, wicket: true });
    expect(deliveries[2]).toMatchObject({ runs: 1, extras: 1, extraType: 'wide' });
  });

  it('falls back to the snapshot this_over list and handles empty matches', () => {
    const match = {
      current_innings: 1,
      this_over: [{ seq: 8, innings: 1, over: 2, ball: 2, total_runs: 2, is_wicket: false }],
    };

    expect(currentOverBalls(match, []).map((item) => item.seq)).toEqual([8]);
    expect(currentOverBalls({ current_innings: 1 }, [])).toEqual([]);
    expect(currentOverBalls(null, [])).toEqual([]);
  });

  it('maps delivery outcomes to grounded chip labels, heights and colours', () => {
    expect(overBallChip(ball({ runs: 0, batterRuns: 0 }))).toBe('0');
    expect(overBallChip(ball({ runs: 4, batterRuns: 4 }))).toBe('4');
    expect(overBallChip(ball({ runs: 6, batterRuns: 6 }))).toBe('6');
    expect(overBallChip(ball({ runs: 1, extras: 1, extraType: 'wide' }))).toBe('wd');
    expect(overBallChip(ball({ runs: 1, extras: 1, extraType: 'no_ball' }))).toBe('nb');
    expect(overBallChip(ball({ runs: 2, extras: 2, extraType: 'bye' }))).toBe('2b');
    expect(overBallChip(ball({ runs: 0, wicket: true }))).toBe('W');

    expect(overBallHeight(ball({ runs: 0, batterRuns: 0 }))).toBe(0.35);
    expect(overBallHeight(ball({ runs: 4, batterRuns: 4 }))).toBe(1.7);
    expect(overBallHeight(ball({ runs: 6, batterRuns: 6 }))).toBe(2.35);
    expect(overBallHeight(ball({ runs: 0, wicket: true }))).toBe(0.5);

    expect(overBallColor(ball({ runs: 0, batterRuns: 0 }))).toBe('#64748b');
    expect(overBallColor(ball({ runs: 4, batterRuns: 4 }))).toBe('#4ade80');
    expect(overBallColor(ball({ runs: 6, batterRuns: 6 }))).toBe('#a78bfa');
    expect(overBallColor(ball({ runs: 1, extras: 1, extraType: 'wide' }))).toBe('#fbbf24');
    expect(overBallColor(ball({ runs: 0, wicket: true }))).toBe('#fb7185');
  });

  it('formats zero-based delivery positions and summarises the over', () => {
    expect(overBallPosition(ball({ over: 10, ball: 4 }))).toBe('9.4');
    expect(overBallPosition(ball({ over: 1, ball: 1 }))).toBe('0.1');

    expect(
      summarizeOver([
        ball({ runs: 4, batterRuns: 4 }),
        ball({ runs: 0, wicket: true }),
        ball({ runs: 1, extras: 1, extraType: 'wide' }),
      ]),
    ).toEqual({ deliveries: 3, runs: 5, wickets: 1 });
  });

  it('places one pillar per delivery along an arc with bounded heights', () => {
    const bars = matchBarPositions([
      ball({ seq: 1, runs: 0, batterRuns: 0 }),
      ball({ seq: 2, runs: 6, batterRuns: 6 }),
      ball({ seq: 3, runs: 0, wicket: true }),
    ]);

    expect(bars).toHaveLength(3);
    expect(bars.map((bar) => bar.key)).toEqual(['ball-1', 'ball-2', 'ball-3']);
    expect(bars[1].x).toBeCloseTo(0, 6);
    expect(bars[1].z).toBeCloseTo(-9.2, 6);
    expect(bars[0].x).toBeCloseTo(-bars[2].x, 6);
    expect(bars.every((bar) => bar.height >= 0.35 && bar.height <= 2.35)).toBe(true);
    expect(matchBarPositions([])).toEqual([]);
  });
});
