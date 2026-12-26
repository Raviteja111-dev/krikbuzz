import {
  CommentaryGenerationError,
  validateOverCommentaryDetailed,
} from '../ai/geminiCommentary.service.js';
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

    let squad = null;
    let squadContextAvailable = false;
    try {
      const squadResult = await pool.query(
        'select team1_squad, team2_squad from matches where id = $1',
        [matchId],
      );
      const matchRow = squadResult.rows[0];
      if (matchRow) {
        squad = {
          team1_squad: matchRow.team1_squad,
          team2_squad: matchRow.team2_squad,
        };
        const hasSquadData =
          (Array.isArray(matchRow.team1_squad) && matchRow.team1_squad.length > 0) ||
          (Array.isArray(matchRow.team2_squad) && matchRow.team2_squad.length > 0) ||
          (typeof matchRow.team1_squad === 'string' && matchRow.team1_squad.trim() !== '') ||
          (typeof matchRow.team2_squad === 'string' && matchRow.team2_squad.trim() !== '');
        squadContextAvailable = hasSquadData;
        if (!hasSquadData) {
          logger.warn('Match squad context unavailable for commentary validation', { matchId });
        }
      } else {
        logger.warn('Match squad context unavailable for commentary validation', { matchId });
      }
    } catch (error) {
      logger.warn('Match squad lookup failed; validating against delivery participants only', {
        matchId,
        message: error?.message,
      });
    }

    let detailed = null;
    let lastError = null;
    const attempts = Math.max(1, Number.isInteger(maxAttempts) ? maxAttempts : 1);
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        if (typeof geminiService.generateOverCommentaryDetailed === 'function') {
          const candidate = await geminiService.generateOverCommentaryDetailed(deliveries, {
            matchId,
            innings,
            over: overNumber,
            squad,
          });
          if (!candidate || candidate.structureValid !== true) {
            throw new CommentaryGenerationError(
              candidate?.structureError || 'Commentary response was malformed',
            );
          }
          detailed = candidate;
        } else {
          const raw = await geminiService.generateOverCommentary(deliveries, {
            matchId,
            innings,
            over: overNumber,
            squad,
          });
          const candidate = validateOverCommentaryDetailed(deliveries, raw, { squad });
          if (!candidate.structureValid) {
            throw new CommentaryGenerationError(
              candidate.structureError || 'Commentary response was malformed',
            );
          }
          detailed = candidate;
        }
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
    if (!detailed) {
      return {
        skipped: false,
        fallback: true,
        replaced: 0,
        error: lastError?.message,
        valid: {},
        rejected: {},
        missing: deliveries.map((delivery) => Number(delivery.seq)),
        squadContextAvailable,
      };
    }

    const updates = [];
    for (const [seqKey, text] of Object.entries(detailed.valid ?? {})) {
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

    const rejectedEntries = Object.values(detailed.rejected ?? {});
    const allRejected = updates.length === 0 && rejectedEntries.length > 0;
    return {
      skipped: false,
      fallback: allRejected,
      partial: !allRejected && rejectedEntries.length > 0,
      replaced: updates.length,
      updates,
      valid: detailed.valid ?? {},
      rejected: detailed.rejected ?? {},
      missing: detailed.missing ?? [],
      squadContextAvailable: detailed.squadContextAvailable ?? squadContextAvailable,
      ...(allRejected ? { error: rejectedEntries[0]?.message } : {}),
    };
  }

  return { processCompletedOver };
}
