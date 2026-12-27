const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_TEXT = 300;

export class OpenCricketProviderError extends Error {
  constructor(code, message, { status = 0 } = {}) {
    super(message);
    this.name = 'OpenCricketProviderError';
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
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function normalizeOpenCricketMatch(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const providerMatchId = clampText(raw.id, 120);
  if (!providerMatchId) return null;

  const teams = Array.isArray(raw.teams)
    ? raw.teams
        .map((team) => {
          if (typeof team === 'string') {
            const name = clampText(team, 160);
            return name ? { id: '', name, short_name: '', img: '' } : null;
          }
          if (!team || typeof team !== 'object') return null;
          return {
            id: clampText(team.id, 120),
            name: clampText(team.name, 160),
            short_name: clampText(team.short_name ?? team.shortName ?? '', 16),
            img: clampText(team.img, 500),
          };
        })
        .filter((team) => team && team.name)
        .slice(0, 8)
    : [];
  const teamNameById = new Map(
    teams.filter((team) => team.id).map((team) => [team.id, team.name]),
  );
  const innings = Array.isArray(raw.innings) ? raw.innings : [];
  const score = innings
    .filter((inning) => inning && typeof inning === 'object')
    .map((inning) => {
      const total =
        inning.total && typeof inning.total === 'object'
          ? inning.total
          : {
              runs: inning.runs,
              wickets: inning.wickets,
              overs: inning.overs,
              balls: inning.balls,
            };
      const overs = clampText(total.overs ?? '0', 16) || '0';
      const runs = asNonNegativeInt(total.runs, 0);
      const wickets = Math.min(10, asNonNegativeInt(total.wickets, 0));
      const match = overs.match(/^(\d+)(?:\.(\d+))?$/);
      const legalBalls = match
        ? Number(match[1]) * 6 + Math.min(Math.max(Number(match[2]?.slice(0, 1) ?? 0), 0), 5)
        : asNonNegativeInt(total.balls, 0);
      return {
        team:
          clampText(inning.team, 160) ||
          teamNameById.get(clampText(inning.team_id, 120)) ||
          '',
        inning: `Innings ${asNonNegativeInt(inning.number, 0)}`,
        runs,
        wickets,
        overs,
        legal_balls: legalBalls,
        run_rate: legalBalls > 0 ? Math.round((runs * 600) / legalBalls) / 100 : 0,
      };
    })
    .slice(0, 16);

  const result = clampText(raw.result, 300);
  const statusText = clampText(raw.status ?? raw.state, 300);
  let status = 'upcoming';
  if (raw.completed || result || /won|tied|draw|abandoned|no result|cancelled|completed|finished/i.test(statusText)) {
    status = 'completed';
  } else if (/live|in progress|innings break/i.test(statusText) || raw.live === true) {
    status = 'live';
  }

  return {
    provider: 'opencricket',
    provider_match_id: providerMatchId,
    name:
      clampText(raw.event_name, 240) ||
      `${teams[0]?.name ?? 'Team 1'} vs ${teams[1]?.name ?? 'Team 2'}`,
    match_type: clampText(raw.format, 40),
    status,
    provider_status: result || statusText || '',
    venue: clampText(raw.venue?.name, 240),
    match_date: clampText(raw.date, 40),
    start_time: parseStartTime(raw.start_time ?? raw.date),
    teams: teams.map(({ id, ...team }) => team),
    team_info: teams.map(({ id, ...team }) => team),
    score,
    fantasy_enabled: false,
    series_id: clampText(raw.competition?.id, 120) || null,
    series_name: clampText(raw.competition?.name ?? raw.competition?.title, 160) || null,
  };
}

export function normalizeOpenCricketScorecard(raw) {
  const data = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? raw : [];
  const entries = Array.isArray(data) ? data : Array.isArray(data.innings) ? data.innings : [];
  const innings = entries
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry, index) => {
      const batting = Array.isArray(entry.batting)
        ? entry.batting
            .map((player) => {
              const name = clampText(player.name ?? player.player?.name, 120);
              const balls = asNonNegativeInt(player.balls ?? player.b, 0);
              const runs = asNonNegativeInt(player.runs ?? player.r, 0);
              return {
                name,
                runs,
                balls,
                fours: asNonNegativeInt(player.fours ?? player['4s'], 0),
                sixes: asNonNegativeInt(player.sixes ?? player['6s'], 0),
                strike_rate: asNumber(
                  player.strike_rate ?? player.sr,
                  balls > 0 ? Math.round((runs * 10000) / balls) / 100 : 0,
                ),
                dismissal: clampText(
                  typeof player.dismissal === 'object' && player.dismissal !== null
                    ? player.dismissal.text
                    : player.dismissal,
                  200,
                ),
              };
            })
            .filter((player) => player.name)
        : [];
      const bowling = Array.isArray(entry.bowling)
        ? entry.bowling
            .map((player) => {
              const overs = clampText(player.overs ?? player.o ?? '0', 16) || '0';
              return {
                name: clampText(player.name ?? player.player?.name, 120),
                overs,
                maidens: asNonNegativeInt(player.maidens ?? player.m, 0),
                runs: asNonNegativeInt(player.runs ?? player.r, 0),
                wickets: asNonNegativeInt(player.wickets ?? player.w, 0),
                economy: asNumber(player.economy ?? player.eco, 0),
              };
            })
            .filter((player) => player.name)
        : [];
      const result = {
        inning: clampText(entry.team ?? entry.name, 160) || `Innings ${index + 1}`,
        batting,
        bowling,
      };
      const extrasRaw = entry.extras;
      if (extrasRaw && typeof extrasRaw === 'object' && !Array.isArray(extrasRaw)) {
        const wides = asNonNegativeInt(extrasRaw.wides ?? extrasRaw.w ?? extrasRaw.wide, 0);
        const noBalls = asNonNegativeInt(
          extrasRaw.no_balls ?? extrasRaw.noBalls ?? extrasRaw.nb,
          0,
        );
        const byes = asNonNegativeInt(extrasRaw.byes ?? extrasRaw.b, 0);
        const legByes = asNonNegativeInt(extrasRaw.leg_byes ?? extrasRaw.legByes ?? extrasRaw.lb, 0);
        const penalties = asNonNegativeInt(extrasRaw.penalties ?? extrasRaw.penalty ?? extrasRaw.p, 0);
        const totalRaw = extrasRaw.total ?? extrasRaw.runs ?? extrasRaw.r;
        const hasAny = totalRaw !== undefined || Object.keys(extrasRaw).length > 0;
        if (hasAny) {
          result.extras = {
            wides,
            no_balls: noBalls,
            byes,
            leg_byes: legByes,
            penalties,
            total:
              totalRaw !== undefined
                ? asNonNegativeInt(totalRaw, wides + noBalls + byes + legByes + penalties)
                : wides + noBalls + byes + legByes + penalties,
          };
        }
      }
      const fowRaw = entry.fow ?? entry.fall_of_wickets ?? entry.fallOfWickets;
      if (Array.isArray(fowRaw) && fowRaw.length > 0) {
        const fow = fowRaw
          .map((item, fowIndex) => {
            if (!item || typeof item !== 'object') return null;
            const runs = Number(item.runs ?? item.r ?? item.score);
            if (!Number.isFinite(runs)) return null;
            return {
              wicket: asNonNegativeInt(item.wicket ?? item.w ?? fowIndex + 1, fowIndex + 1) || fowIndex + 1,
              runs,
              over: clampText(item.over ?? item.o, 16) || null,
              batter: clampText(item.batter?.name ?? item.batter ?? item.batsman, 120) || null,
              dismissal: clampText(item.dismissal, 200) || null,
            };
          })
          .filter(Boolean);
        if (fow.length > 0) result.fall_of_wickets = fow;
      }
      const partnershipsRaw = entry.partnerships;
      if (Array.isArray(partnershipsRaw) && partnershipsRaw.length > 0) {
        const partnerships = partnershipsRaw
          .map((item, pIndex) => {
            if (!item || typeof item !== 'object') return null;
            const runs = Number(item.runs ?? item.r ?? item.total);
            if (!Number.isFinite(runs)) return null;
            const batters = [];
            for (const key of ['batter1', 'batter2', 'batsman1', 'batsman2']) {
              const name = clampText(item[key]?.name ?? item[key], 120);
              if (name && !batters.includes(name)) batters.push(name);
            }
            return {
              wicket: asNonNegativeInt(item.wicket ?? item.w ?? pIndex + 1, pIndex + 1) || pIndex + 1,
              runs,
              balls:
                item.balls !== undefined || item.b !== undefined
                  ? asNonNegativeInt(item.balls ?? item.b, 0)
                  : null,
              batters,
              unbroken: item.unbroken === true,
            };
          })
          .filter(Boolean);
        if (partnerships.length > 0) result.partnerships = partnerships;
      }
      const totalRaw = entry.total;
      if (totalRaw && typeof totalRaw === 'object') {
        const runs = asNonNegativeInt(totalRaw.runs, 0);
        const wickets = Math.min(10, asNonNegativeInt(totalRaw.wickets, 0));
        const overs = clampText(totalRaw.overs ?? '0', 16) || '0';
        if (runs > 0 || wickets > 0 || oversToLegalBallsLocal(overs) > 0) {
          const legalBalls = oversToLegalBallsLocal(overs);
          result.runs = runs;
          result.wickets = wickets;
          result.overs = overs;
          result.legal_balls = legalBalls;
          result.run_rate = legalBalls > 0 ? Math.round((runs * 600) / legalBalls) / 100 : 0;
        }
      }
      return result;
    })
    .filter((entry) => entry.batting.length > 0 || entry.bowling.length > 0)
    .slice(0, 6);
  return { innings };
}

function oversToLegalBallsLocal(overs) {
  const match = String(overs ?? '').trim().match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) return 0;
  return Number(match[1]) * 6 + Math.min(Math.max(Number(match[2]?.slice(0, 1) ?? 0), 0), 5);
}

export function normalizeOpenCricketDeliveries(raw) {
  const data = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? raw : {};
  const entries = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data.deliveries)
      ? data.deliveries
      : Array.isArray(raw)
        ? raw
        : [];
  return entries
    .map((entry, index) => {
      if (!entry || typeof entry !== 'object') return null;
      const over = asNonNegativeInt(entry.over, 0);
      const ball = asNonNegativeInt(entry.ball, 0);
      const overLabel = over > 0 || ball > 0 ? `${over}.${ball}` : '';
      const runs = asNumber(entry.runs?.total ?? entry.runs?.batter ?? entry.runs, 0);
      const wickets = Array.isArray(entry.wickets) ? entry.wickets.length : asNonNegativeInt(entry.wickets, 0);
      return {
        id: clampText(entry.id, 120) || `delivery-${over}-${ball}-${index + 1}`,
        inning: clampText(entry.innings, 80),
        over: overLabel,
        batter: clampText(entry.batter?.name ?? entry.batter_name, 120),
        bowler: clampText(entry.bowler?.name ?? entry.bowler_name, 120),
        runs: asNonNegativeInt(runs, 0),
        wickets: asNonNegativeInt(wickets, 0),
        wicket: Boolean(wickets),
        commentary: clampText(entry.commentary ?? entry.code, 500),
        timestamp: null,
      };
    })
    .filter((entry) => entry && (entry.commentary || entry.batter || entry.bowler || entry.over));
}

export function createOpenCricketProvider({
  config = {},
  fetchImpl = globalThis.fetch,
  logger = null,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  plan = 'starter',
} = {}) {
  const apiKey = typeof config.OPENCRICKET_API_KEY === 'string' ? config.OPENCRICKET_API_KEY.trim() : '';
  const baseUrl = clampText(
    config.OPENCRICKET_API_BASE_URL || 'https://opencricketapi.com/v1',
    300,
  ).replace(/\/+$/, '');
  const normalizedPlan = clampText(plan, 40).toLowerCase();
  const liveAndDeliveriesEnabled = normalizedPlan === 'developer' || normalizedPlan === 'pro';

  function notReadyReason() {
    if (!apiKey) return 'not_configured';
    return null;
  }

  async function request(endpoint, params = {}) {
    const reason = notReadyReason();
    if (reason) {
      throw new OpenCricketProviderError('NOT_CONFIGURED', 'OpenCricket API key is not configured.');
    }
    if (typeof fetchImpl !== 'function') {
      throw new OpenCricketProviderError('NETWORK', 'A fetch implementation is required.');
    }
    let url;
    try {
      url = new URL(`${baseUrl}/${endpoint}`);
    } catch {
      throw new OpenCricketProviderError('INVALID_RESPONSE', 'OpenCricket API base URL is invalid.');
    }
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
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
      });
    } catch (error) {
      if (error?.name === 'AbortError' || controller.signal.aborted) {
        throw new OpenCricketProviderError('TIMEOUT', 'OpenCricket API request timed out.');
      }
      throw new OpenCricketProviderError('NETWORK', 'Unable to reach OpenCricket API.');
    } finally {
      clearTimeout(timer);
    }

    if (!response || typeof response !== 'object') {
      throw new OpenCricketProviderError('INVALID_RESPONSE', 'OpenCricket API returned no response.');
    }
    if (response.status === 429) {
      throw new OpenCricketProviderError('QUOTA_EXCEEDED', 'OpenCricket API monthly quota reached.', {
        status: 429,
      });
    }
    if (response.status === 401 || response.status === 403) {
      throw new OpenCricketProviderError(
        response.status === 403 ? 'FEATURE_UNAVAILABLE' : 'UNAUTHORIZED',
        response.status === 403
          ? 'OpenCricket endpoint is not included in the configured plan.'
          : 'OpenCricket API rejected the configured API key.',
        { status: response.status },
      );
    }
    if (response.ok === false) {
      throw new OpenCricketProviderError('UNAVAILABLE', 'OpenCricket API is temporarily unavailable.', {
        status: Number(response.status) || 0,
      });
    }
    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new OpenCricketProviderError('INVALID_RESPONSE', 'OpenCricket API returned invalid JSON.');
    }
    if (payload?.error) {
      const code = clampText(payload.error.code, 80).toUpperCase();
      if (code.includes('QUOTA') || code.includes('LIMIT')) {
        throw new OpenCricketProviderError('QUOTA_EXCEEDED', 'OpenCricket API quota reached.');
      }
      throw new OpenCricketProviderError('PROVIDER_ERROR', 'OpenCricket API returned an unsuccessful response.');
    }
    if (!Object.prototype.hasOwnProperty.call(payload ?? {}, 'data')) {
      throw new OpenCricketProviderError('INVALID_RESPONSE', 'OpenCricket API response contained no data.');
    }
    return { data: payload.data, meta: payload.meta && typeof payload.meta === 'object' ? payload.meta : null };
  }

  async function fetchCurrentMatches({ limit = 100 } = {}) {
    const result = await request('matches', { limit });
    if (!Array.isArray(result.data)) {
      throw new OpenCricketProviderError('INVALID_RESPONSE', 'OpenCricket API returned an invalid match list.');
    }
    return result;
  }

  async function fetchMatchInfo(id) {
    const matchId = clampText(id, 120);
    if (!matchId) throw new OpenCricketProviderError('INVALID_RESPONSE', 'A provider match id is required.');
    const result = await request(`matches/${encodeURIComponent(matchId)}`);
    if (!result.data || typeof result.data !== 'object' || Array.isArray(result.data)) {
      throw new OpenCricketProviderError('INVALID_RESPONSE', 'OpenCricket API returned an invalid match payload.');
    }
    return result;
  }

  async function fetchScorecard(id) {
    const matchId = clampText(id, 120);
    if (!matchId) throw new OpenCricketProviderError('INVALID_RESPONSE', 'A provider match id is required.');
    return request(`matches/${encodeURIComponent(matchId)}/scorecard`);
  }

  async function unsupported() {
    throw new OpenCricketProviderError(
      liveAndDeliveriesEnabled ? 'PROVIDER_ERROR' : 'FEATURE_UNAVAILABLE',
      liveAndDeliveriesEnabled
        ? 'OpenCricket live or delivery support could not be verified for this request.'
        : 'OpenCricket live scores and ball-by-ball deliveries require a Developer plan.',
    );
  }

  return {
    provider: 'opencricket',
    isEnabled: () => Boolean(apiKey),
    isConfigured: () => Boolean(apiKey),
    isReady: () => notReadyReason() === null,
    notReadyReason,
    capabilities: {
      currentMatches: true,
      matchDetails: true,
      scorecards: true,
      liveScores: liveAndDeliveriesEnabled,
      ballByBall: liveAndDeliveriesEnabled,
    },
    fetchCurrentMatches,
    fetchMatchInfo,
    fetchScorecard,
    fetchLiveMatches: liveAndDeliveriesEnabled
      ? () => request('live')
      : unsupported,
    fetchLiveMatch: liveAndDeliveriesEnabled
      ? (id) => request(`live/${encodeURIComponent(clampText(id, 120))}`)
      : unsupported,
    fetchBallByBall: liveAndDeliveriesEnabled
      ? (id) => request(`matches/${encodeURIComponent(clampText(id, 120))}/deliveries`)
      : unsupported,
  };
}
