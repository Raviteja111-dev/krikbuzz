import { validateOverCommentary } from '../ai/geminiCommentary.service.js';
import { logger as defaultLogger } from '../utils/logger.js';

export function createCommentaryService({
  pool,
  geminiService,
  publish = () => {},
  hub = null,
  logger = defaultLogger,
  maxAttempts = 2,
} = {}) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('createCommentaryService requires a database pool');
  }
  if (!geminiService || typeof geminiService.generateOverCommentary !== 'function') {
    throw new Error('createCommentaryService requires a Gemini commentary service');
  }

  async function processCompletedOver({
    matchId,
    gameNo,
    innings,
    overNumber,
  } = {}) {
    if (!matchId || !Number.isInteger(gameNo) || !Number.isInteger(innings) || !Number.isInteger(overNumber)) {
      return { skipped: true, replaced: 0, reason: 'invalid-target' };
    }
    if (hub && typeof hub.count === 'function' && hub.count(matchId) === 0) {
      return { skipped: true, replaced: 0, reason: 'no-subscribers' };
    }

    const result = await pool.query(
      `select seq, over_number, ball_number, batter, bowler, batter_runs, extra_runs,
              extra_type, total_runs, is_wicket, wicket_type, commentary_source
       from balls
       where match_id = $1 and game_no = $2 and innings = $3 and over_number = $4
       order by seq asc`,
      [matchId, gameNo, innings, overNumber],
    );
    const deliveries = result.rows;
    if (deliveries.length === 0) {
      return { skipped: true, replaced: 0, reason: 'no-deliveries' };
    }
    if (deliveries.every((delivery) => delivery.commentary_source !== 'template')) {
      return { skipped: true, replaced: 0, reason: 'already-processed' };
    }

    let mapping = null;
    let lastError = null;
    const attempts = Math.max(1, Number.isInteger(maxAttempts) ? maxAttempts : 1);
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const raw = await geminiService.generateOverCommentary(deliveries, {
          matchId,
          innings,
          over: overNumber,
        });
        mapping = validateOverCommentary(deliveries, raw);
        break;
      } catch (error) {
        lastError = error;
        logger.warn('Gemini over commentary failed; keeping templates', {
          matchId,
          gameNo,
          innings,
          over: overNumber,
          attempt,
          message: error?.message,
        });
      }
    }
    if (!mapping) {
      return { skipped: false, fallback: true, replaced: 0, error: lastError?.message };
    }

    const updates = [];
    for (const [seqKey, text] of Object.entries(mapping)) {
      const seq = Number(seqKey);
      const updateResult = await pool.query(
        `update balls
         set commentary = $1, commentary_source = 'gemini'
         where match_id = $2 and seq = $3 and commentary_source = 'template'
         returning seq, commentary`,
        [text, matchId, seq],
      );
      if (updateResult.rows[0]) {
        updates.push({ seq, text: updateResult.rows[0].commentary });
      }
    }

    for (const update of updates) {
      try {
        publish(matchId, { type: 'commentary', seq: update.seq, text: update.text });
      } catch (error) {
        logger.warn('Commentary publish failed', {
          matchId,
          seq: update.seq,
          message: error?.message,
        });
      }
    }

    return { skipped: false, fallback: false, replaced: updates.length, updates };
  }

  return { processCompletedOver };
}
