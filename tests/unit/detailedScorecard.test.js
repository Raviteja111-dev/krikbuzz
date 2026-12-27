import { describe, expect, it } from 'vitest';
import {
  buildDetailedScorecard,
  maxBallsFromFormat,
  powerplayFromFormat,
  powerplayOversForFormat,
} from '../../server/src/services/scoring/detailedScorecard.js';
import { buildExternalShare, buildSimulatorShare } from '../../server/src/services/share.service.js';

describe('detailed scorecard', () => {
  const balls = [
    {
      over_number: 1,
      batter: 'Rohan Mehta',
      non_striker: 'Arjun Nair',
      bowler: 'Ravi Deshmukh',
      batter_runs: 4,
      extra_runs: 0,
      total_runs: 4,
      is_legal: true,
    },
    {
      over_number: 1,
      batter: 'Rohan Mehta',
      non_striker: 'Arjun Nair',
      bowler: 'Ravi Deshmukh',
      batter_runs: 0,
      extra_runs: 1,
      total_runs: 1,
      extra_type: 'wide',
      is_legal: false,
    },
    {
      over_number: 1,
      batter: 'Arjun Nair',
      non_striker: 'Rohan Mehta',
      bowler: 'Ravi Deshmukh',
      batter_runs: 0,
      extra_runs: 1,
      total_runs: 1,
      extra_type: 'no_ball',
      is_legal: false,
    },
    {
      over_number: 1,
      batter: 'Rohan Mehta',
      non_striker: 'Arjun Nair',
      bowler: 'Ravi Deshmukh',
      batter_runs: 0,
      extra_runs: 1,
      total_runs: 1,
      extra_type: 'bye',
      is_legal: true,
    },
    {
      over_number: 1,
      batter: 'Arjun Nair',
      non_striker: 'Rohan Mehta',
      bowler: 'Ravi Deshmukh',
      batter_runs: 6,
      extra_runs: 0,
      total_runs: 6,
      is_legal: true,
    },
    {
      over_number: 1,
      batter: 'Rohan Mehta',
      non_striker: 'Arjun Nair',
      bowler: 'Ravi Deshmukh',
      batter_runs: 0,
      extra_runs: 0,
      total_runs: 0,
      is_legal: true,
      is_wicket: true,
      wicket_type: 'caught',
      fielder: 'Sanjay Iyer',
    },
    {
      over_number: 2,
      batter: 'Arjun Nair',
      non_striker: 'Vikram Singh',
      bowler: 'Ashwin Kulkarni',
      batter_runs: 2,
      extra_runs: 0,
      total_runs: 2,
      is_legal: true,
    },
    {
      over_number: 2,
      batter: 'Vikram Singh',
      non_striker: 'Arjun Nair',
      bowler: 'Ashwin Kulkarni',
      batter_runs: 0,
      extra_runs: 0,
      total_runs: 0,
      is_legal: true,
      is_wicket: true,
      wicket_type: 'run_out',
      fielder: 'Farhan Ali',
    },
    {
      over_number: 2,
      batter: 'Arjun Nair',
      non_striker: 'Vikram Singh',
      bowler: 'Ashwin Kulkarni',
      batter_runs: 0,
      extra_runs: 1,
      total_runs: 1,
      extra_type: 'leg_bye',
      is_legal: true,
    },
  ];

  it('maps formats to powerplay overs and max balls', () => {
    expect(powerplayFromFormat('T20')).toBe(6);
    expect(powerplayFromFormat('ODI')).toBe(10);
    expect(powerplayFromFormat('T10')).toBeNull();
    expect(powerplayFromFormat('Test')).toBeNull();
    expect(powerplayOversForFormat('T20')).toBe(6);
    expect(maxBallsFromFormat('T20')).toBe(120);
    expect(maxBallsFromFormat('T10')).toBe(60);
    expect(maxBallsFromFormat('ODI')).toBe(300);
  });

  it('builds extras, dismissals, fall of wickets, partnerships, powerplay and chase context', () => {
    const scorecard = buildDetailedScorecard({
      matchType: 'T20',
      inningsNumber: 2,
      target: 31,
      innings: { runs: 16, wickets: 2, legal_balls: 7 },
      balls,
      battingSquad: ['Rohan Mehta', 'Arjun Nair', 'Vikram Singh', 'Sameer Khan'],
    });

    expect(scorecard.runs).toBe(16);
    expect(scorecard.wickets).toBe(2);
    expect(scorecard.overs).toBe('1.1');
    expect(scorecard.extras).toEqual({
      wides: 1,
      no_balls: 1,
      byes: 1,
      leg_byes: 1,
      penalties: 0,
      total: 4,
    });

    const rohan = scorecard.batters.find((entry) => entry.name === 'Rohan Mehta');
    expect(rohan.dismissal).toBe('c Sanjay Iyer b Ravi Deshmukh');
    expect(rohan.dismissal_bowler).toBe('Ravi Deshmukh');
    expect(rohan.dismissal_type).toBe('caught');
    expect(rohan.balls).toBe(3);
    expect(rohan.runs).toBe(4);

    const vikram = scorecard.batters.find((entry) => entry.name === 'Vikram Singh');
    expect(vikram.dismissal).toBe('run out (Farhan Ali)');
    expect(vikram.dismissal_bowler).toBeNull();

    expect(scorecard.fall_of_wickets).toHaveLength(2);
    expect(scorecard.fall_of_wickets[0]).toMatchObject({
      wicket: 1,
      runs: 13,
      over: '0.4',
      batter: 'Rohan Mehta',
      bowler: 'Ravi Deshmukh',
      wicket_type: 'caught',
      fielder: 'Sanjay Iyer',
    });
    expect(scorecard.fall_of_wickets[1]).toMatchObject({
      wicket: 2,
      runs: 15,
      over: '1.0',
      batter: 'Vikram Singh',
      bowler: null,
      wicket_type: 'run_out',
    });

    expect(scorecard.partnerships).toHaveLength(3);
    expect(scorecard.partnerships[0]).toMatchObject({
      wicket: 1,
      runs: 13,
      balls: 4,
      batter_out: 'Rohan Mehta',
      unbroken: false,
    });
    expect(scorecard.partnerships[1]).toMatchObject({
      wicket: 2,
      runs: 2,
      balls: 2,
      batter_out: 'Vikram Singh',
      unbroken: false,
    });
    expect(scorecard.partnerships[2]).toMatchObject({
      wicket: 3,
      runs: 1,
      balls: 1,
      batter_out: null,
      unbroken: true,
    });

    expect(scorecard.powerplay).toMatchObject({
      overs: 6,
      runs: 16,
      wickets: 2,
      legal_balls: 7,
      completed: false,
    });

    const ravi = scorecard.bowlers.find((entry) => entry.name === 'Ravi Deshmukh');
    expect(ravi).toMatchObject({
      balls: 4,
      runs: 12,
      wickets: 1,
      wides: 1,
      no_balls: 1,
    });

    expect(scorecard.did_not_bat).toEqual(['Sameer Khan']);
    expect(scorecard.balls_remaining).toBe(113);
    expect(scorecard.overs_remaining).toBe('18.5');
    expect(scorecard.target).toBe(31);
    expect(scorecard.chase).toEqual({
      target: 31,
      runs_needed: 15,
      balls_remaining: 113,
      required_run_rate: 0.8,
    });
  });

  it('counts maiden overs and dot balls without treating wides or no-balls as legal', () => {
    const sixDots = Array.from({ length: 6 }, (_, index) => ({
      over_number: 1,
      ball_number: index + 1,
      batter: 'A Batter',
      non_striker: 'B Batter',
      bowler: 'C Bowler',
      batter_runs: 0,
      extra_runs: 0,
      total_runs: 0,
      is_legal: true,
    }));
    const maiden = buildDetailedScorecard({ matchType: 'T20', balls: sixDots });
    expect(maiden.bowlers[0]).toMatchObject({ maidens: 1, dot_balls: 6, runs: 0 });

    const withWide = buildDetailedScorecard({
      matchType: 'T20',
      balls: [
        ...sixDots.slice(0, 5),
        {
          over_number: 1,
          batter: 'A Batter',
          bowler: 'C Bowler',
          batter_runs: 0,
          extra_runs: 1,
          total_runs: 1,
          extra_type: 'wide',
          is_legal: false,
        },
      ],
    });
    expect(withWide.bowlers[0].maidens).toBe(0);
    expect(withWide.bowlers[0].balls).toBe(5);
  });
});

describe('share service', () => {
  it('builds a simulator share summary from stored snapshot data', () => {
    const share = buildSimulatorShare({
      id: 'demo',
      name: 'Demo Match - Mumbai Strikers vs Chennai Chargers',
      team1: 'Mumbai Strikers',
      team2: 'Chennai Chargers',
      batting_team: 'Chennai Chargers',
      bowling_team: 'Mumbai Strikers',
      status: 'completed',
      match_type: 'T20',
      chase: { target: 161 },
      scorecard: {
        runs: 158,
        wickets: 6,
        overs: '20.0',
        batters: [
          { name: 'Sanjay Iyer', runs: 64, balls: 41 },
          { name: 'Prem Kumar', runs: 22, balls: 18 },
        ],
        bowlers: [
          { name: 'Rahul Verma', wickets: 2, runs: 28, overs: '4.0' },
          { name: 'Imran Qureshi', wickets: 1, runs: 35, overs: '4.0' },
        ],
      },
    });

    expect(share.available).toBe(true);
    expect(share.source).toBe('simulated');
    expect(share.path).toBe('/match/demo');
    expect(share.result).toBe('Mumbai Strikers won by 2 runs');
    expect(share.performers.top_batter).toEqual({ name: 'Sanjay Iyer', runs: 64, balls: 41 });
    expect(share.performers.top_bowler).toEqual({
      name: 'Rahul Verma',
      wickets: 2,
      runs: 28,
      overs: '4.0',
    });
    expect(share.text).toContain('Demo Match - Mumbai Strikers vs Chennai Chargers');
    expect(share.text).toContain('Mumbai Strikers won by 2 runs');
    expect(share.text).toContain('Top scorer: Sanjay Iyer 64 (41 balls)');
    expect(share.text).toContain('Shared from Krikbuzz Live');
    expect(share.note).toContain('Simulated demo match data');
  });

  it('builds an external share summary and handles incomplete data honestly', () => {
    const share = buildExternalShare({
      id: 'ext-1',
      provider: 'cricketdata',
      name: 'Mumbai Indians vs Chennai Super Kings',
      status: 'live',
      provider_status: 'Chennai Super Kings need 24 runs in 18 balls',
      match_type: 't20',
      venue: 'Wankhede Stadium',
      start_time: '2026-12-23T09:30:00.000Z',
      teams: ['Mumbai Indians', 'Chennai Super Kings'],
      score: [
        { team: 'Mumbai Indians', inning: 'Mumbai Indians Innings', r: 170, w: 6, o: '20' },
        { team: 'Chennai Super Kings', inning: 'Chennai Super Kings Innings', r: 147, w: 4, o: '17' },
      ],
      scorecard: null,
    });

    expect(share.available).toBe(true);
    expect(share.source).toBe('external');
    expect(share.path).toBe('/external-match/ext-1');
    expect(share.provider).toBe('cricketdata');
    expect(share.scores).toHaveLength(2);
    expect(share.scores[1].display).toBe('147/4 (17 ov)');
    expect(share.result).toBe('Chennai Super Kings need 24 runs in 18 balls');
    expect(share.performers).toEqual({ top_batter: null, top_bowler: null });
    expect(share.text).toContain('Chennai Super Kings need 24 runs in 18 balls');
    expect(share.text).not.toContain('Top scorer');
    expect(buildExternalShare(null)).toBeNull();
    expect(buildSimulatorShare(null)).toBeNull();
  });
});
