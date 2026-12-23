import { describe, expect, it } from 'vitest';
import {
  deriveBattingState,
  formatOverNotation,
} from '../../server/src/services/scoring/rules.js';
import { generateDeliveryInput } from '../../server/src/services/scoring/generator.js';
import { NoActiveInningsError } from '../../server/src/services/scoring/commitDelivery.js';

const squad = Array.from({ length: 11 }, (_, index) => ({
  name: `Batter ${index + 1}`,
  role: index >= 7 ? 'bowler' : index === 5 ? 'wicketkeeper' : 'batter',
}));

const team1Squad = squad;
const team2Squad = Array.from({ length: 11 }, (_, index) => ({
  name: `Bowler ${index + 1}`,
  role: index >= 6 ? 'bowler' : 'batter',
}));

function ball(overrides = {}) {
  return {
    batter: 'Batter 1',
    bowler: 'Bowler 7',
    batter_runs: 0,
    extra_type: null,
    extra_runs: 0,
    is_wicket: false,
    wicket_type: null,
    is_legal: true,
    ...overrides,
  };
}

function makeState({ balls = [], wickets = 0, legalBalls = 0, runs = 0, inningsNumber = 1 } = {}) {
  return {
    id: 'test-match',
    team1: 'Team A',
    team2: 'Team B',
    team1_squad: team1Squad,
    team2_squad: team2Squad,
    innings: {
      innings_number: inningsNumber,
      batting_team: inningsNumber === 1 ? 'Team A' : 'Team B',
      bowling_team: inningsNumber === 1 ? 'Team B' : 'Team A',
      runs,
      wickets,
      legal_balls: legalBalls,
    },
    balls,
  };
}

describe('batting state derivation and strike-aware generator', () => {
  it('formats delivery positions with zero-based over notation', () => {
    expect(formatOverNotation(1, 1)).toBe('0.1');
    expect(formatOverNotation(9, 1)).toBe('8.1');
    expect(formatOverNotation(20, 6)).toBe('19.6');
  });

  it('moves to the next batter after a wicket and swaps ends after the over', () => {
    const balls = [
      ...Array.from({ length: 5 }, () => ball()),
      ball({ is_wicket: true, wicket_type: 'bowled' }),
    ];

    const state = deriveBattingState({ squad, balls });

    expect(state.dismissed.has('Batter 1')).toBe(true);
    expect(state.striker).toBe('Batter 2');
    expect(state.nonStriker).toBe('Batter 3');
    expect(state.legalBalls).toBe(6);

    const input = generateDeliveryInput({
      state: makeState({ balls, wickets: 1, legalBalls: 6 }),
      rng: () => 0,
    });
    expect(input.batter).toBe('Batter 2');
    expect(input.batter).not.toBe('Batter 1');
  });

  it('brings the next batter onto strike when a wicket falls mid-over', () => {
    const balls = [ball(), ball({ is_wicket: true, wicket_type: 'caught' })];

    const state = deriveBattingState({ squad, balls });

    expect(state.striker).toBe('Batter 3');
    expect(state.nonStriker).toBe('Batter 2');
    expect(state.legalBalls).toBe(2);
    expect(
      generateDeliveryInput({ state: makeState({ balls, wickets: 1, legalBalls: 2 }), rng: () => 0 })
        .batter,
    ).toBe('Batter 3');
  });

  it('rotates strike on odd runs and byes but not wides, no-balls or even runs', () => {
    const balls = [
      ball({ batter_runs: 1 }),
      ball({ batter: 'Batter 2', batter_runs: 2 }),
      ball({ batter: 'Batter 2', extra_type: 'bye', extra_runs: 1, batter_runs: 0 }),
      ball({ batter: 'Batter 1', extra_type: 'leg_bye', extra_runs: 2, batter_runs: 0 }),
      ball({ batter: 'Batter 1', extra_type: 'wide', extra_runs: 1, batter_runs: 0, is_legal: false }),
      ball({ batter: 'Batter 1', extra_type: 'no_ball', extra_runs: 1, batter_runs: 0, is_legal: false }),
    ];

    const state = deriveBattingState({ squad, balls });

    expect(state.striker).toBe('Batter 1');
    expect(state.nonStriker).toBe('Batter 2');
    expect(state.legalBalls).toBe(4);
  });

  it('retains strike after a single on the last ball of the over and swaps after dots', () => {
    const dots = Array.from({ length: 6 }, () => ball());
    const dotState = deriveBattingState({ squad, balls: dots });
    expect(dotState.striker).toBe('Batter 2');
    expect(dotState.nonStriker).toBe('Batter 1');

    const singleOffLastBall = [
      ...Array.from({ length: 5 }, () => ball()),
      ball({ batter_runs: 1 }),
    ];
    const singleState = deriveBattingState({ squad, balls: singleOffLastBall });
    expect(singleState.striker).toBe('Batter 1');
    expect(singleState.nonStriker).toBe('Batter 2');
  });

  it('never selects a dismissed batter and stops once all ten wickets fall', () => {
    const balls = [];
    let wickets = 0;
    let legalBalls = 0;

    while (wickets < 10) {
      const state = deriveBattingState({ squad, balls });
      const input = generateDeliveryInput({
        state: makeState({ balls, wickets, legalBalls, inningsNumber: 1 }),
        rng: () => 0.9999,
      });

      expect(state.dismissed.has(input.batter)).toBe(false);
      expect(input.batter).toBe(state.striker);
      expect(input.is_wicket).toBe(true);

      balls.push(ball({ batter: input.batter, is_wicket: true, wicket_type: input.wicket_type }));
      wickets += 1;
      legalBalls += 1;
    }

    const finalState = deriveBattingState({ squad, balls });
    expect(finalState.dismissed.size).toBe(10);
    expect(() =>
      generateDeliveryInput({
        state: makeState({ balls, wickets: 10, legalBalls, inningsNumber: 1 }),
        rng: () => 0.5,
      }),
    ).toThrow(NoActiveInningsError);
  });

  it('rejects simulation once the innings has used all 120 legal balls', () => {
    expect(() =>
      generateDeliveryInput({
        state: makeState({ legalBalls: 120, inningsNumber: 1 }),
        rng: () => 0,
      }),
    ).toThrow(NoActiveInningsError);
  });
});
