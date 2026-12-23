import { describe, expect, it } from 'vitest';
import {
  DELIVERY_TEMPLATES,
  InvalidDeliveryError,
  bucketForRuns,
  buildScorecard,
  calculateRunRate,
  createDeliveryInput,
  formatOvers,
  generateTemplateCommentary,
  isLegalDelivery,
  normalizeDeliveryInput,
  pickWeightedDelivery,
  pointsForPrediction,
} from '../../server/src/services/scoring/rules.js';

const player = { batter: 'Rohan Mehta', bowler: 'Sanjay Iyer' };

describe('scoring rules', () => {
  it('encodes every delivery type with the expected runs, extras and wickets', () => {
    const expected = {
      dot: { batter_runs: 0, extra_type: null, extra_runs: 0, is_wicket: false },
      single: { batter_runs: 1, extra_type: null, extra_runs: 0, is_wicket: false },
      two: { batter_runs: 2, extra_type: null, extra_runs: 0, is_wicket: false },
      three: { batter_runs: 3, extra_type: null, extra_runs: 0, is_wicket: false },
      four: { batter_runs: 4, extra_type: null, extra_runs: 0, is_wicket: false },
      six: { batter_runs: 6, extra_type: null, extra_runs: 0, is_wicket: false },
      wide: { batter_runs: 0, extra_type: 'wide', extra_runs: 1, is_wicket: false },
      no_ball: { batter_runs: 0, extra_type: 'no_ball', extra_runs: 1, is_wicket: false },
      bye: { batter_runs: 0, extra_type: 'bye', extra_runs: 1, is_wicket: false },
      leg_bye: { batter_runs: 0, extra_type: 'leg_bye', extra_runs: 1, is_wicket: false },
      wicket: { batter_runs: 0, extra_type: null, extra_runs: 0, is_wicket: true },
      run_out: { batter_runs: 0, extra_type: null, extra_runs: 0, is_wicket: true },
    };

    expect(Object.keys(DELIVERY_TEMPLATES).sort()).toEqual(Object.keys(expected).sort());
    for (const [type, values] of Object.entries(expected)) {
      expect(createDeliveryInput(type, player)).toMatchObject({ ...player, ...values });
    }
    expect(createDeliveryInput('wicket', { ...player, wicketType: 'lbw' }).wicket_type).toBe('lbw');
    expect(createDeliveryInput('run_out', player).wicket_type).toBe('run_out');
    expect(() => createDeliveryInput('mystery', player)).toThrow(InvalidDeliveryError);
  });

  it('treats only wides and no-balls as illegal deliveries', () => {
    expect(isLegalDelivery(null)).toBe(true);
    expect(isLegalDelivery('bye')).toBe(true);
    expect(isLegalDelivery('leg_bye')).toBe(true);
    expect(isLegalDelivery('wide')).toBe(false);
    expect(isLegalDelivery('no_ball')).toBe(false);
  });

  it('formats overs in cricket notation including the last legal ball', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(1)).toBe('0.1');
    expect(formatOvers(10)).toBe('1.4');
    expect(formatOvers(64)).toBe('10.4');
    expect(formatOvers(119)).toBe('19.5');
    expect(formatOvers(120)).toBe('20.0');
    expect(formatOvers(-5)).toBe('0.0');
  });

  it('calculates run rate from legal balls and returns 0 before the first ball', () => {
    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(104, 64)).toBe(9.75);
    expect(calculateRunRate(1, 3)).toBe(2);
    expect(calculateRunRate(100, 120)).toBe(5);
  });

  it('normalizes valid delivery inputs and fills defaults', () => {
    expect(normalizeDeliveryInput({ ...player, batter_runs: 4 })).toEqual({
      ...player,
      batter_runs: 4,
      extra_type: null,
      extra_runs: 0,
      is_wicket: false,
      wicket_type: null,
      commentary: '',
    });
    expect(
      normalizeDeliveryInput({ ...player, extra_type: 'bye', extra_runs: 2, commentary: '  Byes  ' }),
    ).toMatchObject({ extra_type: 'bye', extra_runs: 2, commentary: 'Byes' });
  });

  it.each([
    [{ ...player, batter_runs: -1 }, /batter_runs/],
    [{ ...player, batter_runs: 1.5 }, /batter_runs/],
    [{ ...player, extra_type: 'wide', extra_runs: 0 }, /wide must include/],
    [{ ...player, extra_type: 'wide', batter_runs: 1, extra_runs: 1 }, /wide cannot include/],
    [{ ...player, extra_type: 'no_ball', extra_runs: 0 }, /no-ball must include/],
    [{ ...player, extra_type: 'bye', extra_runs: 1, batter_runs: 1 }, /cannot include batter_runs/],
    [{ ...player, extra_type: 'leg_bye', extra_runs: 0 }, /leg_bye must include/],
    [{ ...player, extra_type: 'penalty', extra_runs: 1 }, /extra_type/],
    [{ ...player, extra_runs: 1 }, /extra_type/],
    [{ ...player, is_wicket: true }, /wicket_type/],
    [{ ...player, is_wicket: true, wicket_type: 'obstructing' }, /wicket_type/],
    [{ ...player, wicket_type: 'bowled' }, /only allowed/],
    [{ batter: '', bowler: 'Sanjay Iyer' }, /batter is required/],
    [{ batter: 'Rohan Mehta', bowler: '   ' }, /bowler is required/],
    [null, /object/],
  ])('rejects an invalid delivery input %#', (input, pattern) => {
    expect(() => normalizeDeliveryInput(input)).toThrow(InvalidDeliveryError);
    expect(() => normalizeDeliveryInput(input)).toThrow(pattern);
  });

  it('selects weighted outcomes deterministically for boundary samples', () => {
    expect(pickWeightedDelivery(() => 0)).toBe('dot');
    expect(pickWeightedDelivery(() => 0.9999)).toBe('run_out');
    expect(pickWeightedDelivery(() => 1.5)).toBe('run_out');
  });

  it('generates deterministic template commentary for every outcome family', () => {
    const cases = [
      [{ is_wicket: true, wicket_type: 'bowled' }, /^OUT! Rohan Mehta bowled by Sanjay Iyer\.$/],
      [{ extra_type: 'wide', extra_runs: 1 }, /Wide from Sanjay Iyer, 1 extra run added/],
      [{ extra_type: 'no_ball', extra_runs: 1 }, /No-ball called/],
      [{ extra_type: 'bye', extra_runs: 2 }, /Byes!/],
      [{ extra_type: 'leg_bye', extra_runs: 1 }, /1 leg bye/],
      [{ batter_runs: 6 }, /SIX!/],
      [{ batter_runs: 4 }, /FOUR!/],
      [{ batter_runs: 3 }, /three runs/],
      [{ batter_runs: 2 }, /couple/],
      [{ batter_runs: 1 }, /single/],
      [{ batter_runs: 0 }, /No run/],
    ];

    for (const [overrides, pattern] of cases) {
      const normalized = normalizeDeliveryInput({
        ...player,
        batter_runs: 0,
        extra_type: null,
        extra_runs: 0,
        is_wicket: false,
        wicket_type: null,
        ...overrides,
      });
      expect(generateTemplateCommentary(normalized)).toMatch(pattern);
    }
  });

  it('derives batter and bowler statistics from stored deliveries', () => {
    const balls = [
      { batter: 'A', bowler: 'X', batter_runs: 4, extra_type: null, extra_runs: 0, is_wicket: false, wicket_type: null },
      { batter: 'A', bowler: 'X', batter_runs: 0, extra_type: 'wide', extra_runs: 1, is_wicket: false, wicket_type: null },
      { batter: 'A', bowler: 'X', batter_runs: 0, extra_type: 'bye', extra_runs: 1, is_wicket: false, wicket_type: null },
      { batter: 'A', bowler: 'X', batter_runs: 0, extra_type: null, extra_runs: 0, is_wicket: true, wicket_type: 'bowled' },
    ];
    const scorecard = buildScorecard({
      innings: { runs: 6, wickets: 1, legal_balls: 3 },
      balls,
    });

    expect(scorecard).toMatchObject({
      runs: 6,
      wickets: 1,
      legal_balls: 3,
      overs: '0.3',
      run_rate: 12,
    });
    expect(scorecard.batters).toEqual([
      {
        name: 'A',
        runs: 4,
        balls: 3,
        fours: 1,
        sixes: 0,
        is_out: true,
        strike_rate: 133.33,
      },
    ]);
    expect(scorecard.bowlers).toEqual([
      { name: 'X', balls: 3, runs: 5, wickets: 1, economy: 10, overs: '0.3' },
    ]);
  });

  it('returns an empty zeroed scorecard when no balls have been bowled', () => {
    expect(buildScorecard({ innings: { runs: 0, wickets: 0, legal_balls: 0 }, balls: [] })).toEqual({
      runs: 0,
      wickets: 0,
      legal_balls: 0,
      overs: '0.0',
      run_rate: 0,
      batters: [],
      bowlers: [],
    });
    expect(buildScorecard({ innings: null, balls: [] }).runs).toBe(0);
  });

  it('maps actual over runs to prediction buckets and 10/3/0 points', () => {
    expect(bucketForRuns(0)).toBe('0-5');
    expect(bucketForRuns(5)).toBe('0-5');
    expect(bucketForRuns(6)).toBe('6-10');
    expect(bucketForRuns(10)).toBe('6-10');
    expect(bucketForRuns(11)).toBe('11+');

    expect(pointsForPrediction('0-5', 4)).toBe(10);
    expect(pointsForPrediction('6-10', 8)).toBe(10);
    expect(pointsForPrediction('11+', 15)).toBe(10);
    expect(pointsForPrediction('6-10', 4)).toBe(3);
    expect(pointsForPrediction('6-10', 12)).toBe(3);
    expect(pointsForPrediction('0-5', 7)).toBe(3);
    expect(pointsForPrediction('11+', 9)).toBe(3);
    expect(pointsForPrediction('0-5', 12)).toBe(0);
    expect(pointsForPrediction('11+', 2)).toBe(0);
  });
});
