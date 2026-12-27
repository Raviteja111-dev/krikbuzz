function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function mapFollow(row) {
  if (!row) return null;
  return {
    match_id: row.match_id,
    source: row.source,
    created_at: toIso(row.created_at),
  };
}

function mapPreferences(row) {
  if (!row) return null;
  return {
    wickets: Boolean(row.wickets),
    boundaries: Boolean(row.boundaries),
    innings_end: Boolean(row.innings_end),
    match_start: Boolean(row.match_start),
    result: Boolean(row.result),
    browser_alerts: Boolean(row.browser_alerts),
    updated_at: toIso(row.updated_at),
  };
}

function mapNotification(row) {
  if (!row) return null;
  return {
    id: row.id,
    match_id: row.match_id,
    source: row.source,
    event_type: row.event_type,
    event_key: row.event_key,
    title: row.title,
    body: row.body ?? '',
    data: row.data && typeof row.data === 'object' ? row.data : {},
    created_at: toIso(row.created_at),
    delivered_at: toIso(row.delivered_at),
    read_at: toIso(row.read_at),
  };
}

export function createNotificationsRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('createNotificationsRepository requires a database pool');
  }

  async function listFollows(userId) {
    const result = await pool.query(
      `select match_id, source, created_at
       from match_follows
       where user_id = $1
       order by created_at desc`,
      [userId],
    );
    return result.rows.map(mapFollow);
  }

  async function findByUserAndMatch(userId, matchId, source = null) {
    const params = [userId, matchId];
    let sql = 'select match_id, source, created_at from match_follows where user_id = $1 and match_id = $2';
    if (source) {
      params.push(source);
      sql += ' and source = $3';
    }
    const result = await pool.query(sql, params);
    return result.rows.map(mapFollow);
  }

  async function addFollow(userId, matchId, source) {
    const result = await pool.query(
      `insert into match_follows (user_id, match_id, source)
       values ($1, $2, $3)
       on conflict (user_id, match_id) do update
       set source = excluded.source
       returning match_id, source, created_at`,
      [userId, matchId, source],
    );
    return mapFollow(result.rows[0]);
  }

  async function removeFollow(userId, matchId, source = null) {
    const params = [userId, matchId];
    let sql = 'delete from match_follows where user_id = $1 and match_id = $2';
    if (source) {
      params.push(source);
      sql += ' and source = $3';
    }
    sql += ' returning match_id, source, created_at';
    const result = await pool.query(sql, params);
    return result.rows.map(mapFollow);
  }

  async function getPreferences(userId) {
    await pool.query(
      'insert into notification_preferences (user_id) values ($1) on conflict (user_id) do nothing',
      [userId],
    );
    const result = await pool.query(
      'select * from notification_preferences where user_id = $1',
      [userId],
    );
    return mapPreferences(result.rows[0]);
  }

  async function updatePreferences(userId, updates) {
    await pool.query(
      'insert into notification_preferences (user_id) values ($1) on conflict (user_id) do nothing',
      [userId],
    );
    const allowed = ['wickets', 'boundaries', 'innings_end', 'match_start', 'result', 'browser_alerts'];
    const keys = allowed.filter((key) => typeof updates?.[key] === 'boolean');
    if (keys.length === 0) return getPreferences(userId);
    const assignments = keys.map((key, index) => `${key} = $${index + 2}`);
    const values = [userId, ...keys.map((key) => updates[key])];
    const result = await pool.query(
      `update notification_preferences
       set ${assignments.join(', ')}, updated_at = now()
       where user_id = $1
       returning *`,
      values,
    );
    return mapPreferences(result.rows[0]);
  }

  async function listFollowerPreferences(matchId) {
    const result = await pool.query(
      `select f.user_id, f.source,
              coalesce(p.wickets, true) as wickets,
              coalesce(p.boundaries, true) as boundaries,
              coalesce(p.innings_end, true) as innings_end,
              coalesce(p.match_start, true) as match_start,
              coalesce(p.result, true) as result,
              coalesce(p.browser_alerts, false) as browser_alerts
       from match_follows f
       left join notification_preferences p on p.user_id = f.user_id
       where f.match_id = $1`,
      [matchId],
    );
    return result.rows.map((row) => ({
      user_id: row.user_id,
      source: row.source,
      wickets: Boolean(row.wickets),
      boundaries: Boolean(row.boundaries),
      innings_end: Boolean(row.innings_end),
      match_start: Boolean(row.match_start),
      result: Boolean(row.result),
      browser_alerts: Boolean(row.browser_alerts),
    }));
  }

  async function createNotification({
    userId,
    matchId,
    source,
    eventType,
    eventKey,
    title,
    body,
    data,
  }) {
    const result = await pool.query(
      `insert into match_notifications (
         user_id, match_id, source, event_type, event_key, title, body, data
       ) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       on conflict (user_id, match_id, event_key) do nothing
       returning *`,
      [
        userId,
        matchId,
        source,
        eventType,
        eventKey,
        title,
        body ?? '',
        JSON.stringify(data ?? {}),
      ],
    );
    return mapNotification(result.rows[0] ?? null);
  }

  async function markDelivered(notificationId) {
    const result = await pool.query(
      'update match_notifications set delivered_at = now() where id = $1 returning *',
      [notificationId],
    );
    return mapNotification(result.rows[0] ?? null);
  }

  async function listNotifications(userId, { limit = 50, unreadOnly = false } = {}) {
    const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 50;
    const params = [userId, safeLimit];
    let where = 'user_id = $1';
    if (unreadOnly) where += ' and read_at is null';
    const result = await pool.query(
      `select * from match_notifications
       where ${where}
       order by created_at desc
       limit $2`,
      params,
    );
    return result.rows.map(mapNotification);
  }

  async function countUnread(userId) {
    const result = await pool.query(
      'select count(*)::int as count from match_notifications where user_id = $1 and read_at is null',
      [userId],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async function markRead(userId, notificationId) {
    const result = await pool.query(
      `update match_notifications
       set read_at = coalesce(read_at, now())
       where user_id = $1 and id::text = $2
       returning *`,
      [userId, String(notificationId)],
    );
    return mapNotification(result.rows[0] ?? null);
  }

  async function markAllRead(userId) {
    const result = await pool.query(
      `update match_notifications
       set read_at = coalesce(read_at, now())
       where user_id = $1 and read_at is null
       returning id`,
      [userId],
    );
    return result.rows.length;
  }

  return {
    listFollows,
    findByUserAndMatch,
    addFollow,
    removeFollow,
    getPreferences,
    updatePreferences,
    listFollowerPreferences,
    createNotification,
    markDelivered,
    listNotifications,
    countUnread,
    markRead,
    markAllRead,
  };
}

export { mapPreferences, mapNotification };
