import { ModerationUnavailableError } from '../ai/groqModeration.service.js';

export class ChatError extends Error {
  constructor(message, { status = 400, expose = true } = {}) {
    super(message);
    this.name = 'ChatError';
    this.status = status;
    this.expose = expose;
  }
}

export const CHAT_TEXT_MAX = 500;

export function validateChatText(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ChatError('Invalid chat request body', { status: 400 });
  }
  if (typeof body.text !== 'string') {
    throw new ChatError('Message text is required', { status: 400 });
  }
  const text = body.text.trim();
  if (text.length === 0) {
    throw new ChatError('Message text is required', { status: 400 });
  }
  if (text.length > CHAT_TEXT_MAX) {
    throw new ChatError(`Message must be at most ${CHAT_TEXT_MAX} characters`, { status: 400 });
  }
  return text;
}

function toMessage(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    user: row.user_name ?? row.user,
    text: row.text,
    created_at:
      row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}

export function parseChatLimit(rawLimit) {
  if (rawLimit === undefined || rawLimit === null || rawLimit === '') return 50;
  const parsed = Number(rawLimit);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
    throw new ChatError('limit must be an integer between 1 and 100', { status: 400 });
  }
  return parsed;
}

export function createChatService({
  pool,
  moderationService,
  publish = () => {},
} = {}) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('createChatService requires a database pool');
  }
  if (!moderationService || typeof moderationService.moderateChatText !== 'function') {
    throw new Error('createChatService requires a moderation service');
  }

  async function ensureMatchExists(matchId) {
    const result = await pool.query('select id from matches where id = $1', [matchId]);
    if (!result.rows[0]) throw new ChatError('Match not found', { status: 404 });
  }

  async function listMessages(matchId, { limit = 50 } = {}) {
    const safeLimit = Number.isInteger(limit) && limit >= 1 && limit <= 100 ? limit : 50;
    await ensureMatchExists(matchId);
    const result = await pool.query(
      `select m.id, m.user_id, m.text, m.created_at, p.name as user_name
       from chat_messages m
       join profiles p on p.id = m.user_id
       where m.match_id = $1
       order by m.created_at desc, m.id desc
       limit $2`,
      [matchId, safeLimit],
    );
    return result.rows.reverse().map(toMessage);
  }

  async function createMessage(matchId, user, body) {
    const text = validateChatText(body);
    if (!user?.id) throw new ChatError('Authentication required', { status: 401 });
    await ensureMatchExists(matchId);

    let moderation;
    try {
      moderation = await moderationService.moderateChatText(text);
    } catch (error) {
      if (error instanceof ModerationUnavailableError) throw error;
      throw new ModerationUnavailableError('Chat moderation provider is unavailable', {
        cause: error,
      });
    }

    if (!moderation || moderation.allowed !== true) {
      throw new ChatError('Message rejected by moderation', { status: 422 });
    }

    const insertResult = await pool.query(
      `insert into chat_messages (user_id, match_id, text, moderation_status)
       values ($1, $2, $3, 'approved')
       returning id, user_id, text, created_at`,
      [user.id, matchId, text],
    );
    const row = insertResult.rows[0];
    let userName = user.name;
    if (!userName) {
      const profileResult = await pool.query('select name from profiles where id = $1', [
        user.id,
      ]);
      userName = profileResult.rows[0]?.name ?? 'Fan';
    }
    const message = toMessage({ ...row, user_name: userName });
    publish(matchId, { type: 'chat', message });
    return message;
  }

  return { listMessages, createMessage };
}
