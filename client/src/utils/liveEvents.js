export function ballRowToEvent(row) {
  return {
    type: 'ball',
    seq: row.seq,
    matchId: row.match_id,
    game_no: row.game_no,
    innings: row.innings,
    over: row.over,
    ball: row.ball,
    batter: row.batter,
    bowler: row.bowler,
    runs: row.total_runs ?? row.runs ?? 0,
    batter_runs: row.batter_runs ?? 0,
    extras: row.extra_runs ?? 0,
    extra_type: row.extra_type ?? null,
    total_runs: row.total_runs ?? row.runs ?? 0,
    wicket: Boolean(row.is_wicket),
    wicket_type: row.wicket_type ?? null,
    commentary: row.commentary ?? '',
    created_at: row.created_at,
  };
}

export function getReconnectDelay(
  attempt,
  { baseMs = 1000, maxMs = 30000, random = Math.random } = {},
) {
  const exponential = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt));
  const jitter = Math.floor(random() * Math.min(250, exponential * 0.25));
  return Math.min(maxMs, exponential + jitter);
}

export function lastSeqStorageKey(matchId) {
  return `krikbuzz.liveSeq.${matchId}`;
}

export function readStoredSeq(matchId) {
  try {
    const raw = window.localStorage.getItem(lastSeqStorageKey(matchId));
    if (raw === null) return null;
    if (!/^\d+$/.test(raw)) return null;
    const value = Number(raw);
    return Number.isSafeInteger(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeStoredSeq(matchId, seq) {
  try {
    window.localStorage.setItem(lastSeqStorageKey(matchId), String(seq));
  } catch {
    // Storage can be unavailable in private browsing; live updates still work.
  }
}

export function computeInitialSince(matchId, snapshotSeq) {
  const stored = readStoredSeq(matchId);
  const snapshot = Number.isSafeInteger(snapshotSeq) && snapshotSeq >= 0 ? snapshotSeq : 0;
  if (stored === null) return snapshot;
  return stored <= snapshot ? stored : snapshot;
}

export function buildSocketUrl(matchId, since, { protocol, host } = {}) {
  const locationProtocol =
    protocol ?? (typeof window !== 'undefined' ? window.location.protocol : 'http:');
  const locationHost = host ?? (typeof window !== 'undefined' ? window.location.host : 'localhost');
  const wsProtocol = locationProtocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProtocol}//${locationHost}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
}
