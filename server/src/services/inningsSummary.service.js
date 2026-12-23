import {
  buildInningsFacts,
  buildTemplateInningsSummary,
  validateInningsSummary,
} from '../ai/geminiInningsSummary.service.js';
import { logger as defaultLogger } from '../utils/logger.js';

export class InningsSummaryError extends Error {
  constructor(message, { status = 400, expose = true } = {}) {
    super(message);
    this.name = 'InningsSummaryError';
    this.status = status;
    this.expose = expose;
  }
}

function toSummary(row) {
  return {
    id: row.id,
    match_id: row.match_id,
    game_no: row.game_no,
    innings: row.innings,
    summary: row.summary,
    highlights: row.highlights,
    generation_source: row.generation_source,
    created_at:
      row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}

export function createInningsSummaryService({
  pool,
  geminiService,
  publish = () => {},
  logger = defaultLogger,
  maxAttempts = 2,
} = {}) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('createInningsSummaryService requires a database pool');
  }

  async function ensureMatchExists(matchId) {
    const result = await pool.query('select id from matches where id = $1', [matchId]);
    if (!result.rows[0]) throw new InningsSummaryError('Match not found', { status: 404 });
  }

  async function listSummaries(matchId) {
    await ensureMatchExists(matchId);
    const result = await pool.query(
      `select * from innings_summaries
       where match_id = $1
       order by game_no asc, innings asc`,
      [matchId],
    );
    return result.rows.map(toSummary);
  }

  async function processInningsEnd({ matchId, gameNo, innings: inningsNumber } = {}) {
    if (
      !matchId ||
      !Number.isInteger(gameNo) ||
      (inningsNumber !== 1 && inningsNumber !== 2)
    ) {
      return { skipped: true, reason: 'invalid-target' };
    }

    const existing = await pool.query(
      `select * from innings_summaries
       where match_id = $1 and game_no = $2 and innings = $3`,
      [matchId, gameNo, inningsNumber],
    );
    if (existing.rows[0]) {
      return { skipped: true, reason: 'already-exists', summary: toSummary(existing.rows[0]) };
    }

    const inningsResult = await pool.query(
      `select * from innings
       where match_id = $1 and game_no = $2 and innings_number = $3`,
      [matchId, gameNo, inningsNumber],
    );
    const innings = inningsResult.rows[0];
    if (!innings) return { skipped: true, reason: 'innings-not-found' };

    const ballsResult = await pool.query(
      `select seq, over_number, ball_number, batter, bowler, batter_runs, extra_type,
              extra_runs, total_runs, is_wicket, wicket_type
       from balls where match_id = $1 and game_no = $2 and innings = $3
       order by seq asc`,
      [matchId, gameNo, inningsNumber],
    );
    const balls = ballsResult.rows;
    const facts = buildInningsFacts({ innings, balls });
    if (!facts) return { skipped: true, reason: 'no-deliveries' };

    const template = buildTemplateInningsSummary(facts);
    let generated = null;
    let source = 'template';
    const attempts = Math.max(1, Number.isInteger(maxAttempts) ? maxAttempts : 1);
    if (geminiService && typeof geminiService.generateInningsSummary === 'function') {
      for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
          const output = await geminiService.generateInningsSummary({
            innings,
            balls,
            facts,
          });
          generated = validateInningsSummary(output, facts);
          source = 'gemini';
          break;
        } catch (error) {
          logger.warn('Gemini innings summary failed; using template', {
            matchId,
            gameNo,
            innings: inningsNumber,
            attempt,
            message: error?.message,
          });
        }
      }
    }

    const content = generated ?? template;
    const insertResult = await pool.query(
      `insert into innings_summaries
         (match_id, game_no, innings, summary, highlights, generation_source)
       values ($1, $2, $3, $4, $5::jsonb, $6)
       on conflict (match_id, game_no, innings) do nothing
       returning *`,
      [
        matchId,
        gameNo,
        inningsNumber,
        content.summary,
        JSON.stringify(content.highlights),
        source,
      ],
    );
    if (!insertResult.rows[0]) {
      const conflictResult = await pool.query(
        `select * from innings_summaries
         where match_id = $1 and game_no = $2 and innings = $3`,
        [matchId, gameNo, inningsNumber],
      );
      return {
        skipped: true,
        reason: 'already-exists',
        summary: conflictResult.rows[0] ? toSummary(conflictResult.rows[0]) : null,
      };
    }

    const summary = toSummary(insertResult.rows[0]);
    try {
      publish(matchId, {
        type: 'innings_summary',
        matchId,
        game_no: summary.game_no,
        innings: summary.innings,
        summary: summary.summary,
        highlights: summary.highlights,
        generation_source: summary.generation_source,
      });
    } catch (error) {
      logger.warn('Innings summary publish failed', {
        matchId,
        message: error?.message,
      });
    }
    return { skipped: false, source, summary };
  }

  return { processInningsEnd, listSummaries };
}
