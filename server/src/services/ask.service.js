import { logger as defaultLogger } from '../utils/logger.js';

export class AskError extends Error {
  constructor(message, { status = 400, expose = true } = {}) {
    super(message);
    this.name = 'AskError';
    this.status = status;
    this.expose = expose;
  }
}

export const ASK_REFUSAL = "I don't have enough match data to answer that yet.";
export const ASK_MAX_LENGTH = 300;

export function validateQuestion(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AskError('Invalid question request body', { status: 400 });
  }
  if (typeof body.question !== 'string') {
    throw new AskError('question is required', { status: 400 });
  }
  const question = body.question.trim();
  if (question.length === 0) throw new AskError('question is required', { status: 400 });
  if (question.length > ASK_MAX_LENGTH) {
    throw new AskError(`question must be at most ${ASK_MAX_LENGTH} characters`, { status: 400 });
  }
  return question;
}

export function classifyQuestion(question) {
  const text = question.toLowerCase();
  if (/\b(top\s+scorer|highest\s+(?:run\s+)?scorer|most\s+runs|leading\s+run\s+scorer)\b/.test(text)) {
    return 'top_scorer';
  }
  if (/\b(top\s+wicket[\s-]*taker|most\s+wickets|leading\s+wicket[\s-]*taker|best\s+bowler)\b/.test(text)) {
    return 'top_wicket_taker';
  }
  if (/\b(last\s+over|previous\s+over)\b/.test(text) && /\bruns?\b/.test(text)) {
    return 'last_over_runs';
  }
  if (/\b(run\s+rate|scoring\s+rate)\b/.test(text)) {
    return 'run_rate';
  }
  if (/\bboundar(?:y|ies)\b/.test(text) || (/\b(fours?|sixes?)\b/.test(text) && /\bhow\s+many\b/.test(text))) {
    return 'boundary_count';
  }
  if (/\bovers?\s+(?:completed|bowled)\b/.test(text) || /\bhow\s+many\s+overs?\b/.test(text)) {
    return 'overs_completed';
  }
  if (/\bwickets?\s+(?:fallen|lost)\b/.test(text) || /\b(?:how\s+many|number\s+of)\s+wickets?\b/.test(text)) {
    return 'wickets_fallen';
  }
  if (/\b(current\s+score|what(?:'s|\s+is)\s+the\s+score|score(?:card)?|how\s+many\s+runs)\b/.test(text)) {
    return 'current_score';
  }
  if (/\b(who\s+is\s+batting|strike\s+rate|economy|who\s+will\s+win|prediction|weather)\b/.test(text)) {
    return null;
  }
  return null;
}

function plural(count, singular, pluralForm = `${singular}s`) {
  return count === 1 ? singular : pluralForm;
}

function oversNotation(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function buildBatterStats(balls) {
  const map = new Map();
  for (const ball of balls) {
    const current = map.get(ball.batter) ?? { name: ball.batter, runs: 0 };
    current.runs += ball.batter_runs ?? 0;
    map.set(ball.batter, current);
  }
  return [...map.values()].sort((left, right) => {
    if (right.runs !== left.runs) return right.runs - left.runs;
    return left.name.localeCompare(right.name);
  });
}

function buildBowlerWickets(balls) {
  const map = new Map();
  for (const ball of balls) {
    const current = map.get(ball.bowler) ?? { name: ball.bowler, wickets: 0 };
    if (ball.is_wicket && ball.wicket_type !== 'run_out') current.wickets += 1;
    map.set(ball.bowler, current);
  }
  return [...map.values()].sort((left, right) => {
    if (right.wickets !== left.wickets) return right.wickets - left.wickets;
    return left.name.localeCompare(right.name);
  });
}

export function computeGroundedAnswer(intent, { innings, balls }) {
  if (!innings || balls.length === 0) return null;
  const team = innings.batting_team;

  if (intent === 'top_scorer') {
    const scorer = buildBatterStats(balls)[0];
    if (!scorer) return null;
    return {
      facts: { intent, player: scorer.name, runs: scorer.runs },
      answer: `${scorer.name} is currently the top scorer with ${scorer.runs} ${plural(scorer.runs, 'run')}.`,
    };
  }

  if (intent === 'top_wicket_taker') {
    const bowler = buildBowlerWickets(balls)[0];
    if (!bowler) return null;
    if (bowler.wickets === 0) {
      return {
        facts: { intent, player: bowler.name, wickets: 0 },
        answer: 'No bowler has taken a wicket yet.',
      };
    }
    return {
      facts: { intent, player: bowler.name, wickets: bowler.wickets },
      answer: `${bowler.name} is the top wicket-taker with ${bowler.wickets} ${plural(bowler.wickets, 'wicket')}.`,
    };
  }

  if (intent === 'wickets_fallen') {
    return {
      facts: { intent, team, wickets: innings.wickets },
      answer: `${team} have lost ${innings.wickets} ${plural(innings.wickets, 'wicket')}.`,
    };
  }

  if (intent === 'run_rate') {
    if (innings.legal_balls === 0) return null;
    const runRate = Number(((innings.runs * 6) / innings.legal_balls).toFixed(2));
    return {
      facts: {
        intent,
        team,
        runs: innings.runs,
        legal_balls: innings.legal_balls,
        run_rate: runRate,
      },
      answer: `${team} are scoring at ${runRate.toFixed(2)} runs per over.`,
    };
  }

  if (intent === 'last_over_runs') {
    const completedOvers = Math.floor(innings.legal_balls / 6);
    if (completedOvers === 0) return null;
    const lastOver = completedOvers;
    const runs = balls
      .filter((ball) => ball.over_number === lastOver)
      .reduce((sum, ball) => sum + (ball.total_runs ?? 0), 0);
    return {
      facts: { intent, team, over: lastOver, runs },
      answer: `The last completed over (over ${lastOver}) went for ${runs} ${plural(runs, 'run')}.`,
    };
  }

  if (intent === 'overs_completed') {
    const completedOvers = Math.floor(innings.legal_balls / 6);
    return {
      facts: {
        intent,
        team,
        overs: completedOvers,
        legal_balls: innings.legal_balls,
      },
      answer: `${team} have completed ${completedOvers} ${plural(completedOvers, 'over')}.`,
    };
  }

  if (intent === 'current_score') {
    const overs = oversNotation(innings.legal_balls);
    return {
      facts: {
        intent,
        team,
        runs: innings.runs,
        wickets: innings.wickets,
        legal_balls: innings.legal_balls,
        overs,
      },
      answer: `${team} are ${innings.runs}/${innings.wickets} after ${overs} overs.`,
    };
  }

  if (intent === 'boundary_count') {
    let fours = 0;
    let sixes = 0;
    for (const ball of balls) {
      if (ball.batter_runs === 4) fours += 1;
      if (ball.batter_runs === 6) sixes += 1;
    }
    const boundaries = fours + sixes;
    return {
      facts: { intent, team, fours, sixes, boundaries },
      answer: `${team} have hit ${fours} ${plural(fours, 'four')} and ${sixes} ${plural(sixes, 'six', 'sixes')} (${boundaries} ${plural(boundaries, 'boundary', 'boundaries')}).`,
    };
  }

  return null;
}

export function createAskService({
  pool,
  askAiService,
  logger = defaultLogger,
} = {}) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('createAskService requires a database pool');
  }

  async function getInningsContext(matchId) {
    const matchResult = await pool.query('select id from matches where id = $1', [matchId]);
    if (!matchResult.rows[0]) throw new AskError('Match not found', { status: 404 });

    const gameResult = await pool.query(
      `select * from match_games where match_id = $1
       order by (status = 'in_progress') desc, game_no desc limit 1`,
      [matchId],
    );
    const game = gameResult.rows[0];
    if (!game) return null;

    const inningsResult = await pool.query(
      `select * from innings where match_id = $1 and game_no = $2
       order by (status = 'in_progress') desc, innings_number desc limit 1`,
      [matchId, game.game_no],
    );
    const innings = inningsResult.rows[0];
    if (!innings) return null;

    const ballsResult = await pool.query(
      `select seq, over_number, ball_number, batter, bowler, batter_runs, extra_type,
              extra_runs, total_runs, is_wicket, wicket_type, is_legal
       from balls where match_id = $1 and game_no = $2 and innings = $3
       order by seq asc`,
      [matchId, game.game_no, innings.innings_number],
    );
    return { game, innings, balls: ballsResult.rows };
  }

  async function answerQuestion(matchId, body) {
    const question = validateQuestion(body);
    const context = await getInningsContext(matchId);
    if (!context || context.balls.length === 0) {
      return { answer: ASK_REFUSAL, grounded: false, intent: null };
    }
    const intent = classifyQuestion(question);
    if (!intent) {
      return { answer: ASK_REFUSAL, grounded: false, intent: null };
    }
    const computed = computeGroundedAnswer(intent, context);
    if (!computed) {
      return { answer: ASK_REFUSAL, grounded: false, intent };
    }

    let answer = computed.answer;
    if (askAiService && typeof askAiService.phraseAnswer === 'function') {
      try {
        const phrased = await askAiService.phraseAnswer(question, computed.facts, {
          fallbackAnswer: computed.answer,
        });
        if (typeof phrased === 'string' && phrased.trim().length > 0) {
          answer = phrased.trim();
        }
      } catch (error) {
        logger.warn('Gemini Ask phrasing failed; using deterministic answer', {
          matchId,
          intent,
          message: error?.message,
        });
      }
    }
    return { answer, grounded: true, intent };
  }

  return { answerQuestion };
}
