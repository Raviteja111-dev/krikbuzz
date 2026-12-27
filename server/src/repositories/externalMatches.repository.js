function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return value;
}

function normalizeRow(row) {
  if (!row) return null;
  return {
    ...row,
    teams: parseJson(row.teams, []),
    team_info: parseJson(row.team_info, []),
    score: parseJson(row.score, []),
    scorecard: parseJson(row.scorecard, null),
    commentary: parseJson(row.commentary, null),
  };
}

function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function createExternalMatchesRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('createExternalMatchesRepository requires a database pool');
  }

  async function listMatches() {
    const result = await pool.query(
      `select * from external_matches
       order by case status when 'live' then 0 when 'upcoming' then 1 else 2 end,
                last_provider_sync_at desc, id asc`,
    );
    return result.rows.map(normalizeRow);
  }

  async function findById(id) {
    if (typeof id !== 'string' || id.trim() === '') return null;
    const result = await pool.query(
      'select * from external_matches where id::text = $1 limit 1',
      [id.trim()],
    );
    return normalizeRow(result.rows[0] ?? null);
  }

  async function findByProviderMatchId(provider, providerMatchId) {
    const result = await pool.query(
      `select * from external_matches
       where provider = $1 and provider_match_id = $2
       limit 1`,
      [provider, providerMatchId],
    );
    return normalizeRow(result.rows[0] ?? null);
  }

  async function upsertMatch(match) {
    const result = await pool.query(
      `insert into external_matches (
         provider, provider_match_id, data_source, name, match_type, status,
         provider_status, venue, match_date, start_time, teams, team_info, score,
         fantasy_enabled, series_id, series_name, provider_sync_status, last_provider_sync_at
       ) values (
         $1, $2, 'external', $3, $4, $5,
         $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12::jsonb,
         $13, $14, $15, 'synced', now()
       )
       on conflict (provider, provider_match_id) do update set
         name = excluded.name,
         match_type = excluded.match_type,
         status = excluded.status,
         provider_status = excluded.provider_status,
         venue = excluded.venue,
         match_date = excluded.match_date,
         start_time = excluded.start_time,
         teams = excluded.teams,
         team_info = excluded.team_info,
         score = excluded.score,
         fantasy_enabled = excluded.fantasy_enabled,
         series_id = excluded.series_id,
         series_name = excluded.series_name,
         provider_sync_status = 'synced',
         last_provider_sync_at = now(),
         last_error_code = null,
         updated_at = now()
       returning *`,
      [
        match.provider ?? 'cricketdata',
        match.provider_match_id,
        match.name,
        match.match_type || null,
        match.status,
        match.provider_status ?? '',
        match.venue ?? '',
        match.match_date ?? '',
        match.start_time ?? null,
        JSON.stringify(match.teams ?? []),
        JSON.stringify(match.team_info ?? []),
        JSON.stringify(match.score ?? []),
        Boolean(match.fantasy_enabled),
        match.series_id ?? null,
        match.series_name ?? null,
      ],
    );
    return normalizeRow(result.rows[0]);
  }

  async function updateScorecard(id, { scorecard, errorCode = null } = {}) {
    const result = await pool.query(
      `update external_matches
       set scorecard = $2::jsonb,
           provider_sync_status = 'synced',
           last_scorecard_sync_at = now(),
           last_provider_sync_at = now(),
           last_error_code = $3,
           updated_at = now()
       where id::text = $1
       returning *`,
      [id, JSON.stringify(scorecard ?? null), errorCode],
    );
    return normalizeRow(result.rows[0] ?? null);
  }

  async function updateCommentary(
    id,
    { commentary = null, available = false, status = 'unavailable', errorCode = null } = {},
  ) {
    const result = await pool.query(
      `update external_matches
       set commentary = $2::jsonb,
           commentary_available = $3,
           commentary_status = $4,
           last_commentary_sync_at = now(),
           last_provider_sync_at = now(),
           last_error_code = $5,
           updated_at = now()
       where id::text = $1
       returning *`,
      [id, JSON.stringify(commentary ?? null), Boolean(available), status, errorCode],
    );
    return normalizeRow(result.rows[0] ?? null);
  }

  async function markProviderFailure({ status = 'unavailable', errorCode = null } = {}) {
    await pool.query(
      `update external_matches
       set provider_sync_status = $1,
           last_error_code = $2,
           updated_at = now()`,
      [status, errorCode],
    );
  }

  async function getProviderState(provider = 'cricketdata') {
    const result = await pool.query(
      'select * from cricket_provider_state where provider = $1 limit 1',
      [provider],
    );
    return result.rows[0] ?? null;
  }

  async function setProviderState({
    provider = 'cricketdata',
    lastSyncAt = null,
    lastSyncStatus = null,
    lastErrorCode = null,
  } = {}) {
    const result = await pool.query(
      `insert into cricket_provider_state (
         provider, last_sync_at, last_sync_status, last_error_code, updated_at
       ) values ($1, $2, $3, $4, now())
       on conflict (provider) do update set
         last_sync_at = excluded.last_sync_at,
         last_sync_status = excluded.last_sync_status,
         last_error_code = excluded.last_error_code,
         updated_at = now()
       returning *`,
      [provider, lastSyncAt, lastSyncStatus, lastErrorCode],
    );
    return result.rows[0] ?? null;
  }

  return {
    listMatches,
    findById,
    findByProviderMatchId,
    upsertMatch,
    updateScorecard,
    updateCommentary,
    markProviderFailure,
    getProviderState,
    setProviderState,
  };
}

export function toExternalMatchSnapshot(row, { now = new Date(), staleAfterMs = 7_200_000 } = {}) {
  if (!row) return null;
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const lastSyncIso = toIso(row.last_provider_sync_at);
  const lastSyncMs = lastSyncIso ? new Date(lastSyncIso).getTime() : NaN;
  const isStale =
    row.provider_sync_status !== 'synced' ||
    !Number.isFinite(lastSyncMs) ||
    nowMs - lastSyncMs > staleAfterMs;

  const teams = Array.isArray(row.teams) ? row.teams : [];
  return {
    id: row.id,
    provider: row.provider,
    provider_match_id: row.provider_match_id,
    data_source: 'external',
    simulated: false,
    name: row.name,
    match_type: row.match_type ?? '',
    status: row.status,
    provider_status: row.provider_status ?? '',
    series_id: row.series_id ?? null,
    series_name: row.series_name ?? null,
    venue: row.venue ?? '',
    date: row.match_date ?? '',
    start_time: toIso(row.start_time),
    team1: teams[0]?.name ?? '',
    team2: teams[1]?.name ?? '',
    teams,
    team_info: Array.isArray(row.team_info) ? row.team_info : [],
    score: Array.isArray(row.score) ? row.score : [],
    scorecard: row.scorecard ?? null,
    commentary: Array.isArray(row.commentary) ? row.commentary : [],
    commentary_available: Boolean(row.commentary_available),
    commentary_status: row.commentary_status ?? 'not_synced',
    provider_sync_status: row.provider_sync_status ?? 'unavailable',
    last_provider_sync_at: lastSyncIso,
    last_scorecard_sync_at: toIso(row.last_scorecard_sync_at),
    last_commentary_sync_at: toIso(row.last_commentary_sync_at),
    stale: isStale,
    updated_at: toIso(row.updated_at),
  };
}
