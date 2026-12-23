import { describe, expect, it, vi } from 'vitest';
import {
  classifyQuestion,
  computeGroundedAnswer,
  ASK_REFUSAL,
} from '../../server/src/services/ask.service.js';

const innings = {
  batting_team: 'Mumbai Strikers',
  runs: 16,
  wickets: 1,
  legal_balls: 7,
};

const balls = [
  { seq: 1, over_number: 1, batter: 'Rohan Mehta', bowler: 'Sanjay Iyer', batter_runs: 4, total_runs: 4, is_wicket: false, wicket_type: null },
  { seq: 2, over_number: 1, batter: 'Rohan Mehta', bowler: 'Sanjay Iyer', batter_runs: 6, total_runs: 6, is_wicket: false, wicket_type: null },
  { seq: 3, over_number: 1, batter: 'Rohan Mehta', bowler: 'Sanjay Iyer', batter_runs: 1, total_runs: 1, is_wicket: false, wicket_type: null },
  { seq: 4, over_number: 1, batter: 'Arjun Rao', bowler: 'Sanjay Iyer', batter_runs: 2, total_runs: 2, is_wicket: false, wicket_type: null },
  { seq: 5, over_number: 1, batter: 'Arjun Rao', bowler: 'Sanjay Iyer', batter_runs: 0, total_runs: 0, is_wicket: true, wicket_type: 'bowled' },
  { seq: 6, over_number: 1, batter: 'Rohan Mehta', bowler: 'Sanjay Iyer', batter_runs: 1, total_runs: 1, is_wicket: false, wicket_type: null },
  { seq: 7, over_number: 2, batter: 'Rohan Mehta', bowler: 'Vikram Singh', batter_runs: 2, total_runs: 2, is_wicket: false, wicket_type: null },
];

describe('Ask the Match classification and grounded facts', () => {
  it('classifies whitelisted cricket questions and refuses unsupported intents', () => {
    expect(classifyQuestion('Who is the top scorer?')).toBe('top_scorer');
    expect(classifyQuestion('Who has the most runs?')).toBe('top_scorer');
    expect(classifyQuestion('Who is the top wicket-taker?')).toBe('top_wicket_taker');
    expect(classifyQuestion('Who has the most wickets?')).toBe('top_wicket_taker');
    expect(classifyQuestion('What is the current run rate?')).toBe('run_rate');
    expect(classifyQuestion('How many runs in the last over?')).toBe('last_over_runs');
    expect(classifyQuestion('How many overs have been completed?')).toBe('overs_completed');
    expect(classifyQuestion('How many wickets have fallen?')).toBe('wickets_fallen');
    expect(classifyQuestion('What is the current score?')).toBe('current_score');
    expect(classifyQuestion('How many boundaries have been hit?')).toBe('boundary_count');
    expect(classifyQuestion('How many fours and sixes?')).toBe('boundary_count');
    expect(classifyQuestion('Who will win the match?')).toBeNull();
    expect(classifyQuestion('What is the weather?')).toBeNull();
    expect(classifyQuestion('Who is batting now?')).toBeNull();
  });

  it('computes exact deterministic facts and phrasings for every supported intent', () => {
    expect(computeGroundedAnswer('top_scorer', { innings, balls })).toEqual({
      facts: { intent: 'top_scorer', player: 'Rohan Mehta', runs: 14 },
      answer: 'Rohan Mehta is currently the top scorer with 14 runs.',
    });
    expect(computeGroundedAnswer('top_wicket_taker', { innings, balls })).toEqual({
      facts: { intent: 'top_wicket_taker', player: 'Sanjay Iyer', wickets: 1 },
      answer: 'Sanjay Iyer is the top wicket-taker with 1 wicket.',
    });
    expect(computeGroundedAnswer('wickets_fallen', { innings, balls })).toEqual({
      facts: { intent: 'wickets_fallen', team: 'Mumbai Strikers', wickets: 1 },
      answer: 'Mumbai Strikers have lost 1 wicket.',
    });
    expect(computeGroundedAnswer('run_rate', { innings, balls })).toEqual({
      facts: {
        intent: 'run_rate',
        team: 'Mumbai Strikers',
        runs: 16,
        legal_balls: 7,
        run_rate: 13.71,
      },
      answer: 'Mumbai Strikers are scoring at 13.71 runs per over.',
    });
    expect(computeGroundedAnswer('last_over_runs', { innings, balls })).toEqual({
      facts: { intent: 'last_over_runs', team: 'Mumbai Strikers', over: 1, runs: 14 },
      answer: 'The last completed over (over 1) went for 14 runs.',
    });
    expect(computeGroundedAnswer('overs_completed', { innings, balls })).toEqual({
      facts: {
        intent: 'overs_completed',
        team: 'Mumbai Strikers',
        overs: 1,
        legal_balls: 7,
      },
      answer: 'Mumbai Strikers have completed 1 over.',
    });
    expect(computeGroundedAnswer('current_score', { innings, balls })).toEqual({
      facts: {
        intent: 'current_score',
        team: 'Mumbai Strikers',
        runs: 16,
        wickets: 1,
        legal_balls: 7,
        overs: '1.1',
      },
      answer: 'Mumbai Strikers are 16/1 after 1.1 overs.',
    });
    expect(computeGroundedAnswer('boundary_count', { innings, balls })).toEqual({
      facts: {
        intent: 'boundary_count',
        team: 'Mumbai Strikers',
        fours: 1,
        sixes: 1,
        boundaries: 2,
      },
      answer: 'Mumbai Strikers have hit 1 four and 1 six (2 boundaries).',
    });
    expect(computeGroundedAnswer('unknown', { innings, balls })).toBeNull();
  });

  it('returns null when data is insufficient and marks the standard refusal', () => {
    expect(computeGroundedAnswer('current_score', { innings, balls: [] })).toBeNull();
    expect(
      computeGroundedAnswer('run_rate', {
        innings: { ...innings, legal_balls: 0 },
        balls,
      }),
    ).toBeNull();
    expect(
      computeGroundedAnswer('last_over_runs', {
        innings: { ...innings, legal_balls: 5 },
        balls,
      }),
    ).toBeNull();
    expect(ASK_REFUSAL).toBe("I don't have enough match data to answer that yet.");
  });
});
