const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_TEXT = 300;

export class CricketProviderError extends Error {
  constructor(code, message, { status = 0 } = {}) {
    super(message);
    this.name = 'CricketProviderError';
    this.code = code;
    this.status = status;
  }
}

function clampText(value, max = MAX_TEXT) {
  if (value === undefined || value === null) return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function asNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function asNonNegativeInt(value, fallback = 0) {
  const number = Math.trunc(asNumber(value, fallback));
  return number >= 0 ? number : fallback;
}

function parseStartTime(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  let text = value.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text)) {
    text = `${text}Z`;
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function oversToLegalBalls(overs) {
  if (overs === undefined || overs === null || overs === '') return 0;
  let text;
  if (typeof overs === 'number') {
    if (!Number.isFinite(overs) || overs < 0) return 0;
    text = overs.toFixed(1);
  } else {
    text = String(overs).trim();
  }
  const match = text.match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) return 0;
  const whole = Number(match[1]);
  const balls = match[2] ? Number(match[2].slice(0, 1)) : 0;
  return whole * 6 + Math.min(Math.max(balls, 0), 5);
}

export function mapProviderStatus(raw) {
  const text = clampText(raw?.status, 300).toLowerCase();
  const completed =
    raw?.matchEnded === true ||
    /(won by|won the match|match tied|tied|draw|drawn|abandoned|cancelled|no result|completed|finished)/.test(
      text,
    );
  if (completed) return 'completed';

  const hasScore =
    Array.isArray(raw?.score) &&
    raw.score.some(
      (entry) =>
        asNumber(entry?.r ?? entry?.runs, 0) > 0 ||
        asNumber(entry?.w ?? entry?.wickets, 0) > 0 ||
        oversToLegalBalls(entry?.o ?? entry?.overs) > 0,
    );
  const started = raw?.matchStarted === true || hasScore;

  if (
    /(not started|yet to begin|upcoming|scheduled|fixture|match starts)/.test(text) &&
    !started &&
    raw?.matchStarted !== true
  ) {
    return 'upcoming';
  }
  if (started) return 'live';
  if (/(in progress|live|innings break|rain|delay|stumps|lunch|tea|drinks)/.test(text)) {
    return 'live';
  }
  return 'upcoming';
}

function normalizeTeamInfo(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry) => entry && typeof entry === 'object' && clampText(entry.name))
    .map((entry) => ({
      name: clampText(entry.name, 160),
      short_name: clampText(entry.shortname ?? entry.shortName ?? '', 16),
      img: clampText(entry.img, 500),
    }))
    .slice(0, 32);
}

function normalizeScore(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry) => {
      const runs = asNonNegativeInt(entry.r ?? entry.runs, 0);
      const wickets = Math.min(10, asNonNegativeInt(entry.w ?? entry.wickets, 0));
      const overs = clampText(entry.o ?? entry.overs ?? '0', 16) || '0';
      const legalBalls = oversToLegalBalls(overs);
      return {
        team: clampText(entry.team ?? entry.team_name, 160),
        inning: clampText(entry.inning ?? entry.title, 160),
        runs,
        wickets,
        overs,
        legal_balls: legalBalls,
        run_rate: legalBalls > 0 ? Math.round((runs * 600) / legalBalls) / 100 : 0,
      };
    })
    .slice(0, 16);
}

export function normalizeProviderMatch(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const providerMatchId = clampText(raw.id, 120);
  if (!providerMatchId) return null;

  const teamInfo = normalizeTeamInfo(raw.teamInfo);
  const infoByName = new Map(
    teamInfo.map((team) => [team.name.toLowerCase(), team]),
  );
  const rawTeams = Array.isArray(raw.teams)
    ? raw.teams.filter((name) => typeof name === 'string' && clampText(name))
    : [];
  const teamNames =
    rawTeams.length > 0 ? rawTeams.map((name) => clampText(name, 160)) : teamInfo.map((team) => team.name);
  const teams = teamNames
    .filter(Boolean)
    .slice(0, 8)
    .map((name) => {
      const info = infoByName.get(name.toLowerCase());
      return {
        name,
        short_name: info?.short_name ?? '',
        img: info?.img ?? '',
      };
    });

  const name =
    clampText(raw.name, 240) ||
    `${teams[0]?.name ?? 'Team 1'} vs ${teams[1]?.name ?? 'Team 2'}`;

  return {
    provider: 'cricketdata',
    provider_match_id: providerMatchId,
    name,
    match_type: clampText(raw.matchType, 40),
    status: mapProviderStatus(raw),
    provider_status: clampText(raw.status, 300),
    venue: clampText(raw.venue, 240),
    match_date: clampText(raw.date, 40),
    start_time: parseStartTime(raw.dateTimeGMT),
    teams,
    team_info: teamInfo,
    score: normalizeScore(raw.score),
    fantasy_enabled: Boolean(raw.fantasyEnabled),
    series_id: clampText(raw.series_id ?? raw.seriesId, 120) || null,
    series_name:
      clampText(
        typeof raw.series === 'string'
          ? raw.series
          : raw.series?.name ?? raw.series?.title ?? raw.seriesName ?? raw.series_name,
        160,
      ) || null,
    match_started: Boolean(raw.matchStarted),
    match_ended: Boolean(raw.matchEnded),
  };
}

function playerName(value) {
  if (typeof value === 'string') return clampText(value, 120);
  if (value && typeof value === 'object') return clampText(value.name, 120);
  return '';
}

function normalizeBatting(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry) => {
      const name =
        playerName(entry.batsman) ||
        playerName(entry.batter) ||
        playerName(entry.player) ||
        clampText(entry.name, 120);
      const runs = asNonNegativeInt(entry.r ?? entry.runs, 0);
      const balls = asNonNegativeInt(entry.b ?? entry.balls, 0);
      const fours = asNonNegativeInt(entry['4s'] ?? entry.fours, 0);
      const sixes = asNonNegativeInt(entry['6s'] ?? entry.sixes, 0);
      const strikeRate = balls > 0 ? Math.round((runs * 10000) / balls) / 100 : 0;
      const dismissal =
        clampText(entry['dismissal-text'], 200) ||
        clampText(
          typeof entry['dismissal-wicket'] === 'object'
            ? entry['dismissal-wicket']?.dismissal
            : entry['dismissal-wicket'],
          200,
        ) ||
        clampText(entry['dismissal-info']?.dismissal, 200) ||
        clampText(entry.dismissal, 200);
      return {
        name,
        runs,
        balls,
        fours,
        sixes,
        strike_rate: asNumber(entry.sr ?? entry.strikeRate ?? entry.strike_rate, strikeRate),
        dismissal,
      };
    })
    .filter((entry) => entry.name)
    .slice(0, 16);
}

function normalizeBowling(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry) => {
      const name =
        playerName(entry.bowler) ||
        playerName(entry.bowler_name) ||
        clampText(entry.name, 120);
      const overs = clampText(entry.o ?? entry.overs ?? '0', 16) || '0';
      const runs = asNonNegativeInt(entry.r ?? entry.runs, 0);
      const wickets = asNonNegativeInt(entry.w ?? entry.wickets, 0);
      const legalBalls = oversToLegalBalls(overs);
      const economy =
        legalBalls > 0
          ? Math.round((runs * 600) / legalBalls) / 100
          : asNumber(entry.eco ?? entry.economy ?? entry.econ, 0);
      return {
        name,
        overs,
        maidens: asNonNegativeInt(entry.m ?? entry.maidens, 0),
        runs,
        wickets,
        economy,
      };
    })
    .filter((entry) => entry.name)
    .slice(0, 16);
}

function pickNumber(entry, keys) {
  if (!entry || typeof entry !== 'object') return undefined;
  for (const key of keys) {
    if (entry[key] !== undefined && entry[key] !== null && entry[key] !== '') {
      const value = Number(entry[key]);
      if (Number.isFinite(value)) return value;
    }
  }
  return undefined;
}

function normalizeExtras(raw) {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    // Some providers send a list of extra entries; only aggregate when values exist.
    if (raw.length === 0) return null;
    const totals = { wides: 0, no_balls: 0, byes: 0, leg_byes: 0, penalties: 0 };
    let found = false;
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const type = clampText(item.type ?? item.extra_type ?? item.name, 40).toLowerCase();
      const runs = pickNumber(item, ['runs', 'r', 'value', 'total']);
      if (runs === undefined) continue;
      found = true;
      if (type.includes('wide')) totals.wides += runs;
      else if (type.includes('no')) totals.no_balls += runs;
      else if (type.includes('leg')) totals.leg_byes += runs;
      else if (type.includes('bye')) totals.byes += runs;
      else if (type.includes('penalt')) totals.penalties += runs;
    }
    if (!found) return null;
    return {
      ...totals,
      total:
        pickNumber(raw, ['total', 'r']) ??
        totals.wides + totals.no_balls + totals.byes + totals.leg_byes + totals.penalties,
    };
  }
  if (typeof raw === 'object') {
    const wides = pickNumber(raw, ['wides', 'w', 'wide']) ?? 0;
    const noBalls = pickNumber(raw, ['no_balls', 'noballs', 'nb', 'noBall']) ?? 0;
    const byes = pickNumber(raw, ['byes', 'b']) ?? 0;
    const legByes = pickNumber(raw, ['leg_byes', 'legbyes', 'lb']) ?? 0;
    const penalties = pickNumber(raw, ['penalties', 'penalty', 'p']) ?? 0;
    const total =
      pickNumber(raw, ['total', 'r', 'runs']) ?? wides + noBalls + byes + legByes + penalties;
    const hasAny =
      pickNumber(raw, ['total', 'r', 'runs']) !== undefined ||
      pickNumber(raw, ['wides', 'w', 'wide']) !== undefined ||
      pickNumber(raw, ['no_balls', 'noballs', 'nb', 'noBall']) !== undefined ||
      pickNumber(raw, ['byes', 'b']) !== undefined ||
      pickNumber(raw, ['leg_byes', 'legbyes', 'lb']) !== undefined ||
      pickNumber(raw, ['penalties', 'penalty', 'p']) !== undefined;
    if (!hasAny) return null;
    return { wides, no_balls: noBalls, byes, leg_byes: legByes, penalties, total };
  }
  return null;
}

function normalizeFallOfWickets(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const entries = raw
    .map((entry, index) => {
      if (typeof entry === 'string') {
        const match = entry.match(/(\d+)[/-](\d+)\s*(?:\(([\d.]+)\))?/);
        if (!match) return null;
        return {
          wicket: Number(match[1]),
          runs: Number(match[2]),
          over: match[3] ? clampText(match[3], 16) : null,
          batter: null,
          dismissal: entry,
        };
      }
      if (!entry || typeof entry !== 'object') return null;
      const wicket = pickNumber(entry, ['wicket', 'w', 'wicket_number']) ?? index + 1;
      const runs = pickNumber(entry, ['runs', 'r', 'score', 'team_runs']);
      if (runs === undefined) return null;
      return {
        wicket: Math.max(1, Math.trunc(wicket)),
        runs,
        over: clampText(entry.over ?? entry.o, 16) || null,
        batter: playerName(entry.batter ?? entry.batsman ?? entry.player) || null,
        dismissal: clampText(entry.dismissal ?? entry['dismissal-text'], 200) || null,
      };
    })
    .filter(Boolean)
    .slice(0, 20);
  return entries.length > 0 ? entries : null;
}

function normalizePartnerships(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const entries = raw
    .map((entry, index) => {
      if (!entry || typeof entry !== 'object') return null;
      const runs = pickNumber(entry, ['runs', 'r', 'total']);
      if (runs === undefined) return null;
      const batters = [];
      for (const key of ['batter1', 'batter2', 'batsman1', 'batsman2', 'player1', 'player2']) {
        const name = playerName(entry[key]);
        if (name && !batters.includes(name)) batters.push(name);
      }
      if (Array.isArray(entry.batters)) {
        for (const item of entry.batters) {
          const name = playerName(item);
          if (name && !batters.includes(name)) batters.push(name);
        }
      }
      return {
        wicket: pickNumber(entry, ['wicket', 'w', 'wicket_number']) ?? index + 1,
        runs,
        balls: pickNumber(entry, ['balls', 'b']) ?? null,
        batters,
        unbroken: entry.unbroken === true || entry.not_out === true,
      };
    })
    .filter(Boolean)
    .slice(0, 20);
  return entries.length > 0 ? entries : null;
}

function normalizePowerplay(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const overs = pickNumber(raw, ['overs', 'o']);
  const runs = pickNumber(raw, ['runs', 'r']);
  if (overs === undefined || runs === undefined) return null;
  return {
    overs,
    runs,
    wickets: pickNumber(raw, ['wickets', 'w']) ?? 0,
    legal_balls: oversToLegalBalls(overs),
  };
}

export function normalizeScorecard(raw) {
  const data = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? raw : {};
  const entries = Array.isArray(data.scorecard)
    ? data.scorecard
    : Array.isArray(data.scorecards)
      ? data.scorecards
      : Array.isArray(data.innings)
        ? data.innings
        : [];

  const innings = entries
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry, index) => {
      const extras = normalizeExtras(entry.extras ?? entry.extra);
      const fow = normalizeFallOfWickets(
        entry.fow ?? entry.fall_of_wickets ?? entry.fallOfWickets,
      );
      const partnerships =
        normalizePartnerships(entry.partnerships ?? entry.partnership) ?? null;
      const powerplay = normalizePowerplay(entry.powerplay ?? entry.power_play) ?? null;
      const didNotBatRaw = entry.did_not_bat ?? entry.didNotBat ?? entry.dnb;
      const didNotBat = Array.isArray(didNotBatRaw)
        ? didNotBatRaw.map((name) => playerName(name)).filter(Boolean)
        : [];
      const result = {
        inning: clampText(entry.inning ?? entry.title ?? entry.name, 160) || `Innings ${index + 1}`,
        batting: normalizeBatting(entry.batting ?? entry.batsmen),
        bowling: normalizeBowling(entry.bowling ?? entry.bowlers),
      };
      const total = entry.total && typeof entry.total === 'object' ? entry.total : entry;
      const runs = pickNumber(total, ['runs', 'r', 'total']);
      const wickets = pickNumber(total, ['wickets', 'w']);
      const overs = clampText(total.overs ?? total.o, 16);
      if (runs !== undefined && wickets !== undefined && overs) {
        const legalBalls = oversToLegalBalls(overs);
        result.runs = Math.max(0, Math.trunc(runs));
        result.wickets = Math.min(10, Math.max(0, Math.trunc(wickets)));
        result.overs = overs;
        result.legal_balls = legalBalls;
        result.run_rate = legalBalls > 0 ? Math.round((result.runs * 600) / legalBalls) / 100 : 0;
      }
      if (extras) result.extras = extras;
      if (fow) result.fall_of_wickets = fow;
      if (partnerships) result.partnerships = partnerships;
      if (powerplay) result.powerplay = powerplay;
      if (didNotBat.length > 0) result.did_not_bat = didNotBat;
      return result;
    })
    .filter((entry) => entry.batting.length > 0 || entry.bowling.length > 0)
    .slice(0, 6);

  return {
    provider_match_id: clampText(data.id, 120),
    innings,
  };
}

export function normalizeBallByBall(raw) {
  const data = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? raw : {};
  const entries = Array.isArray(data.bbb)
    ? data.bbb
    : Array.isArray(data.ballByBall)
      ? data.ballByBall
      : Array.isArray(data.commentary)
        ? data.commentary
        : Array.isArray(raw)
          ? raw
          : [];

  return entries
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry, index) => {
      const commentary = clampText(
        entry.text ?? entry.commentary ?? entry.dismissal ?? entry.description,
        500,
      );
      const batter =
        clampText(entry.bat ?? entry.batsman ?? entry.batter ?? entry.player, 120) || '';
      const bowler = clampText(entry.bowl ?? entry.bowler, 120) || '';
      const runs = asNonNegativeInt(entry.runs ?? entry.r, 0);
      const wickets = asNonNegativeInt(entry.wickets ?? entry.w, 0);
      const over = clampText(entry.over ?? entry.o, 24) || '';
      return {
        id: clampText(entry.id, 120) || `delivery-${index + 1}`,
        inning: clampText(entry.inning ?? entry.innings, 80),
        over,
        batter,
        bowler,
        runs,
        wickets,
        wicket: Boolean(entry.wicket ?? entry.isWicket ?? wickets > 0),
        commentary,
        timestamp: parseStartTime(entry.dateTimeGMT ?? entry.timestamp),
      };
    })
    .filter((entry) => entry.commentary || entry.batter || entry.bowler || entry.over)
    .slice(0, 200);
}

function isQuotaReason(reason) {
  return /hits?\s*(today|per day|limit)?.*exceed|daily.*(limit|quota)|quota.*(exceed|limit)|limit.*exceed|blocking|too many requests/i.test(
    reason,
  );
}

function classifyFailure(reason) {
  if (isQuotaReason(reason)) {
    return new CricketProviderError('QUOTA_EXCEEDED', 'CricketData API daily quota is exhausted.');
  }
  if (/(invalid api key|api key|unauthori[sz]ed|not authori[sz]ed|access denied)/i.test(reason)) {
    return new CricketProviderError('UNAUTHORIZED', 'CricketData API rejected the configured API key.');
  }
  if (
    /(not able to get bbb|bbb (?:not|un)available|ball[ -]by[ -]ball.*(?:not|un)available|not available|upgrade|paid|subscription|not included|not part|unavailable|blocked)/i.test(
      reason,
    )
  ) {
    return new CricketProviderError(
      'FEATURE_UNAVAILABLE',
      'This CricketData API endpoint is not available for the configured plan.',
    );
  }
  return new CricketProviderError('PROVIDER_ERROR', 'CricketData API returned an unsuccessful response.');
}

export function createCricketDataProvider({
  config = {},
  fetchImpl = globalThis.fetch,
  logger = null,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const enabled = config.CRICKET_API_ENABLED === true;
  const apiKey = typeof config.CRICKET_API_KEY === 'string' ? config.CRICKET_API_KEY.trim() : '';
  const baseUrl = clampText(config.CRICKET_API_BASE_URL || 'https://api.cricapi.com/v1', 300).replace(
    /\/+$/,
    '',
  );

  function notReadyReason() {
    if (!enabled) return 'disabled';
    if (!apiKey) return 'not_configured';
    return null;
  }

  function isReady() {
    return notReadyReason() === null;
  }

  async function request(endpoint, params = {}) {
    const reason = notReadyReason();
    if (reason) {
      throw new CricketProviderError(
        reason === 'disabled' ? 'DISABLED' : 'NOT_CONFIGURED',
        reason === 'disabled'
          ? 'CricketData API integration is disabled.'
          : 'CricketData API key is not configured.',
      );
    }
    if (typeof fetchImpl !== 'function') {
      throw new CricketProviderError('NETWORK', 'A fetch implementation is required.');
    }

    let url;
    try {
      url = new URL(`${baseUrl}/${endpoint}`);
    } catch {
      throw new CricketProviderError('INVALID_RESPONSE', 'CricketData API base URL is invalid.');
    }
    url.searchParams.set('apikey', apiKey);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();

    let response;
    try {
      response = await fetchImpl(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
    } catch (error) {
      if (error?.name === 'AbortError' || controller.signal.aborted) {
        throw new CricketProviderError('TIMEOUT', 'CricketData API request timed out.');
      }
      throw new CricketProviderError('NETWORK', 'Unable to reach CricketData API.');
    } finally {
      clearTimeout(timer);
    }

    if (!response || typeof response !== 'object') {
      throw new CricketProviderError('INVALID_RESPONSE', 'CricketData API returned no response.');
    }
    if (response.status === 429) {
      throw new CricketProviderError('QUOTA_EXCEEDED', 'CricketData API rate limit or quota reached.', {
        status: 429,
      });
    }
    if (response.status === 401 || response.status === 403) {
      throw new CricketProviderError('UNAUTHORIZED', 'CricketData API rejected the configured API key.', {
        status: response.status,
      });
    }
    if (response.ok === false) {
      throw new CricketProviderError('UNAVAILABLE', 'CricketData API is temporarily unavailable.', {
        status: Number(response.status) || 0,
      });
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new CricketProviderError('INVALID_RESPONSE', 'CricketData API returned invalid JSON.');
    }
    if (!payload || typeof payload !== 'object') {
      throw new CricketProviderError('INVALID_RESPONSE', 'CricketData API returned an invalid response.');
    }
    if (payload.status !== 'success') {
      const reasonText = clampText(payload.reason, 300);
      if (logger && typeof logger.warn === 'function') {
        logger.warn('CricketData API request was not successful', {
          endpoint,
          code: classifyFailure(reasonText).code,
        });
      }
      throw classifyFailure(reasonText);
    }
    if (payload.data === undefined || payload.data === null) {
      throw new CricketProviderError('INVALID_RESPONSE', 'CricketData API response contained no data.');
    }
    return {
      data: payload.data,
      info: payload.info && typeof payload.info === 'object' ? payload.info : null,
    };
  }

  async function fetchCurrentMatches({ offset = 0 } = {}) {
    const result = await request('currentMatches', { offset });
    if (!Array.isArray(result.data)) {
      throw new CricketProviderError('INVALID_RESPONSE', 'CricketData API returned an invalid match list.');
    }
    return result;
  }

  async function fetchById(endpoint, id) {
    const providerMatchId = clampText(id, 120);
    if (!providerMatchId) {
      throw new CricketProviderError('INVALID_RESPONSE', 'A provider match id is required.');
    }
    const result = await request(endpoint, { id: providerMatchId, offset: 0 });
    if (!result.data || typeof result.data !== 'object' || Array.isArray(result.data)) {
      throw new CricketProviderError('INVALID_RESPONSE', 'CricketData API returned an invalid match payload.');
    }
    return result;
  }

  return {
    provider: 'cricketdata',
    isEnabled: () => enabled,
    isConfigured: () => Boolean(apiKey),
    isReady,
    notReadyReason,
    fetchCurrentMatches,
    fetchMatchInfo: (id) => fetchById('match_info', id),
    fetchScorecard: (id) => fetchById('match_scorecard', id),
    fetchBallByBall: (id) => fetchById('match_bbb', id),
  };
}
