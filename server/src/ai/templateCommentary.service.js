const WICKET_TEXT = {
  bowled: (bowler) => `bowled by ${bowler}`,
  caught: (bowler) => `caught off ${bowler}`,
  lbw: (bowler) => `lbw off ${bowler}`,
  run_out: () => 'run out',
  stumped: (bowler) => `stumped off ${bowler}`,
  caught_and_bowled: (bowler) => `caught and bowled by ${bowler}`,
  hit_wicket: (bowler) => `hit wicket off ${bowler}`,
};

export function generateTemplateCommentary(input) {
  const { batter, bowler, batter_runs: runs, extra_type: extraType, extra_runs: extraRuns } = input;

  if (input.is_wicket) {
    const describe = WICKET_TEXT[input.wicket_type] ?? (() => `out off ${bowler}`);
    return `OUT! ${batter} ${describe(bowler)}.`;
  }
  if (extraType === 'wide') {
    return `Wide from ${bowler}, ${extraRuns} extra ${extraRuns === 1 ? 'run' : 'runs'} added.`;
  }
  if (extraType === 'no_ball') {
    return `No-ball called on ${bowler}, ${extraRuns} extra ${extraRuns === 1 ? 'run' : 'runs'}.`;
  }
  if (extraType === 'bye') {
    return `Byes! They scamper through for ${extraRuns}.`;
  }
  if (extraType === 'leg_bye') {
    return `Off the pads for ${extraRuns} leg ${extraRuns === 1 ? 'bye' : 'byes'}.`;
  }
  if (runs === 6) return `SIX! ${batter} launches ${bowler} over the ropes.`;
  if (runs === 4) return `FOUR! ${batter} times it sweetly through the gap.`;
  if (runs === 3) return `Excellent running from ${batter}, three runs.`;
  if (runs === 2) return `Placed into the gap for a couple by ${batter}.`;
  if (runs === 1) return `Nudged away for a single by ${batter}.`;
  return `No run, ${bowler} keeps it tight to ${batter}.`;
}
