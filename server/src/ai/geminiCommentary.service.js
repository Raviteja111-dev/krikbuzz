import {
  DEFAULT_GEMINI_BASE_URL,
  buildGeminiGenerationConfig,
  extractGeminiText,
  geminiGenerateContentUrl,
  geminiHeaders,
} from './geminiShared.js';

export class CommentaryGenerationError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'CommentaryGenerationError';
    if (options.cause) this.cause = options.cause;
  }
}

const CRICKET_STOPWORDS = new Set([
  'ball',
  'balls',
  'bat',
  'batsman',
  'batter',
  'batters',
  'boundary',
  'bowl',
  'bowled',
  'bowler',
  'bowlers',
  'bye',
  'byes',
  'caught',
  'cover',
  'crease',
  'deep',
  'delivery',
  'down',
  'drive',
  'drives',
  'edge',
  'extra',
  'extras',
  'field',
  'fielder',
  'fine',
  'forward',
  'four',
  'fours',
  'front',
  'full',
  'game',
  'gully',
  'hit',
  'hits',
  'hook',
  'in',
  'inside',
  'keeper',
  'leg',
  'length',
  'line',
  'long',
  'loose',
  'man',
  'match',
  'mid',
  'middle',
  'off',
  'on',
  'out',
  'outside',
  'over',
  'overs',
  'pace',
  'pad',
  'pads',
  'pitch',
  'play',
  'plays',
  'point',
  'pull',
  'run',
  'runs',
  'seam',
  'short',
  'side',
  'single',
  'silly',
  'six',
  'sixes',
  'slip',
  'spin',
  'square',
  'start',
  'stump',
  'stumps',
  'sweep',
  'swing',
  'team',
  'the',
  'third',
  'through',
  'tie',
  'top',
  'turn',
  'up',
  'wide',
  'wicket',
  'wickets',
  'wicketkeeper',
  'win',
  'will',
  'mark',
  'may',
  'can',
  'cook',
  'bell',
  'wood',
  'root',
  'brown',
  'green',
  'white',
  'black',
  'gray',
  'grey',
  'hall',
  'hill',
  'king',
  'page',
  'rose',
  'stone',
  'young',
]);

function normalizeName(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function playerAliases(name) {
  const normalized = normalizeName(name);
  if (!normalized) return [];
  const tokens = normalized.split(' ').filter(Boolean);
  if (tokens.length === 1 && CRICKET_STOPWORDS.has(normalized)) return [];
  const aliases = new Set([normalized]);
  if (tokens.length > 1) {
    for (const token of tokens) {
      if (token.length >= 3 && !CRICKET_STOPWORDS.has(token)) aliases.add(token);
    }
  }
  return [...aliases];
}

function extractSquadNames(source) {
  const names = [];
  const visit = (value) => {
    if (!value) return;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) return;
      if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        try {
          visit(JSON.parse(trimmed));
          return;
        } catch {
          names.push(trimmed);
          return;
        }
      }
      names.push(trimmed);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (typeof value === 'object') {
      if (typeof value.name === 'string') {
        names.push(value.name);
        return;
      }
      for (const key of ['team1_squad', 'team2_squad', 'squads', 'squad', 'players']) {
        if (key in value) visit(value[key]);
      }
    }
  };
  visit(source);
  return names
    .filter((name) => typeof name === 'string' && name.trim())
    .map((name) => name.trim());
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function aliasMentioned(text, alias) {
  const parts = alias.split(' ').filter(Boolean).map(escapeRegExp);
  if (parts.length === 0) return false;
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])${parts.join('[\\s_-]+')}(?![\\p{L}\\p{N}])`,
    'iu',
  );
  return pattern.test(text);
}

function findNonParticipatingSquadPlayer(text, delivery, squadNames) {
  if (!Array.isArray(squadNames) || squadNames.length === 0) return null;
  const allowedAliases = new Set();
  for (const participant of [delivery?.batter, delivery?.bowler]) {
    const normalized = normalizeName(participant);
    if (!normalized) continue;
    allowedAliases.add(normalized);
    for (const token of normalized.split(' ')) {
      if (token.length >= 2) allowedAliases.add(token);
    }
    for (const alias of playerAliases(participant)) allowedAliases.add(alias);
  }
  const participantNames = new Set([
    normalizeName(delivery?.batter),
    normalizeName(delivery?.bowler),
  ]);
  const seen = new Set();
  for (const squadName of squadNames) {
    const normalized = normalizeName(squadName);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    if (participantNames.has(normalized)) continue;
    for (const alias of playerAliases(squadName)) {
      if (allowedAliases.has(alias)) continue;
      if (aliasMentioned(text, alias)) return squadName;
    }
  }
  return null;
}

function claimsWicketContradiction(text) {
  return (
    /\bnot\s+(?:given\s+)?out\b/i.test(text) ||
    /\bno\s+(?:wicket|dismissal)\b/i.test(text) ||
    /\bsurvives?\b|\bsurvived\b/i.test(text)
  );
}

function claimsDismissal(text) {
  if (
    /\b(?:takes?|took|taking|gets?|got|picks?\s+up|claimed?|collects?)\s+(?:the\s+|a\s+|his\s+|her\s+|another\s+|first\s+|second\s+|third\s+|fourth\s+|fifth\s+)?wicket\b/i.test(
      text,
    )
  ) {
    return true;
  }
  if (/(?:^|[.!?]\s*)wicket\s*[!.]+\s*$/i.test(text)) return true;

  if (
    /\b(?:is|was|are|were|has\s+been|have\s+been|been|gets?|got|given|declared|sent)\s+(?:clean\s+)?out\b(?!\s+(?:of|to|side|back|in|into|toward|towards|through|on|at|for)\b)/i.test(
      text,
    )
  ) {
    return true;
  }
  if (/(?:^|[.!?]\s*)out(?:\s*[!?.]+|\s*$)/i.test(text)) return true;

  if (/\bclean(?:ly)?\s+bowled\b/i.test(text)) return true;
  if (/\bbowled\s+(?:him|her|them|the\s+batter|batter|out)\b/i.test(text)) return true;
  if (/(?:^|[.!?]\s*)bowled\s*[!.]+\s*(?:\s|$)/i.test(text)) return true;
  const passiveBowled = /\b(?:is|was|has\s+been|have\s+been|been|gets?|got)\s+(?:clean\s+|straight\s+|simply\s+)?bowled\b/gi;
  for (const match of text.matchAll(passiveBowled)) {
    const before = text.slice(0, match.index).trimEnd();
    if (/\b(?:ball|delivery|over|bowler|arm|action)$/i.test(before)) continue;
    return true;
  }

  if (
    /\b(?:is|was|are|were|has\s+been|have\s+been|been|gets?|got)\s+(?:well\s+|comfortably\s+|easily\s+|safely\s+|superbly\s+)?caught\b/i.test(
      text,
    )
  ) {
    return true;
  }
  if (/\bcaught\s+(?:by|behind|at)\b/i.test(text)) return true;
  if (/(?:^|[.!?]\s*)caught\s*[!.]+\s*(?:\s|$)/i.test(text)) return true;

  if (/\brun[- ]out\b/i.test(text)) return true;
  if (/\bstumped\b/i.test(text)) return true;
  if (/\btrapped\s+(?:lbw|in\s+front|leg\s+before)\b/i.test(text)) return true;
  if (/\b(?:is|was|has\s+been|have\s+been|been|gets?|got|given)\s+(?:plumb\s+|clearly\s+)?l\.?b\.?w\.?\b/i.test(text)) {
    return true;
  }
  if (/(?:^|[.!?]\s*)l\.?b\.?w\.?\s*[!.]+\s*(?:\s|$)/i.test(text)) return true;
  if (/\b(?:is|was|has\s+been|have\s+been|been|gets?|got)\s+(?:dismissed|removed)\b/i.test(text)) {
    return true;
  }
  return false;
}

function parseJsonObject(text) {
  const withoutFences = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(withoutFences);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed;
  } catch (error) {
    throw new CommentaryGenerationError('Commentary response was not valid JSON', {
      cause: error,
    });
  }
}

function groundedNumbers(delivery) {
  const values = [
    delivery.seq,
    delivery.over_number,
    delivery.ball_number,
    delivery.batter_runs,
    delivery.extra_runs,
    delivery.total_runs,
  ];
  if (delivery.is_wicket) values.push(1);
  if (delivery.over_number !== undefined && delivery.ball_number !== undefined) {
    values.push(Number(`${delivery.over_number}.${delivery.ball_number}`));
  }
  return new Set(values.filter((value) => Number.isFinite(Number(value))).map(Number));
}

function validateGrounding(seq, text, delivery, { squadNames = [] } = {}) {
  const allowed = groundedNumbers(delivery);
  for (const raw of text.match(/\d+(?:\.\d+)?/g) ?? []) {
    if (!allowed.has(Number(raw))) {
      throw new CommentaryGenerationError(
        `Commentary for seq ${seq} contains an ungrounded number`,
      );
    }
  }

  if (!delivery.is_wicket && claimsDismissal(text)) {
    throw new CommentaryGenerationError(
      `Commentary for seq ${seq} claims a dismissal that did not happen`,
    );
  }
  if (delivery.is_wicket && claimsWicketContradiction(text)) {
    throw new CommentaryGenerationError(
      `Commentary for seq ${seq} contradicts the recorded wicket`,
    );
  }

  const nonParticipant = findNonParticipatingSquadPlayer(text, delivery, squadNames);
  if (nonParticipant) {
    throw new CommentaryGenerationError(
      `Commentary for seq ${seq} mentions a non-participating squad player`,
    );
  }

  if (/\bsix(?:es)?\b/i.test(text) && Number(delivery.batter_runs) !== 6 && Number(delivery.total_runs) !== 6) {
    throw new CommentaryGenerationError(`Commentary for seq ${seq} invents a six`);
  }
  if (
    /\bfours?\b/i.test(text) &&
    Number(delivery.batter_runs) !== 4 &&
    Number(delivery.extra_runs) !== 4 &&
    Number(delivery.total_runs) !== 4
  ) {
    throw new CommentaryGenerationError(`Commentary for seq ${seq} invents a four`);
  }
}

export function validateOverCommentaryDetailed(deliveries, mapping, options = {}) {
  const squadNames = extractSquadNames(options.squad ?? options.squads ?? null);
  const squadContextAvailable = squadNames.length > 0;
  const requestedSeqs = new Set(deliveries.map((delivery) => Number(delivery.seq)));
  const missingSeqs = [...requestedSeqs];
  const invalidStructure = (message, extra = {}) => ({
    structureValid: false,
    structureError: message,
    valid: {},
    rejected: {},
    missing: extra.missing ?? missingSeqs,
    unknown: extra.unknown ?? [],
    squadContextAvailable,
  });

  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) {
    return invalidStructure('Commentary response must be a JSON object');
  }
  const keys = Object.keys(mapping);
  const unknownKeys = keys.filter((key) => {
    const seq = Number(key);
    return !Number.isInteger(seq) || !requestedSeqs.has(seq);
  });
  if (unknownKeys.length > 0) {
    return invalidStructure(`Commentary response contains unknown seq ${unknownKeys[0]}`, {
      unknown: unknownKeys,
      missing: [...requestedSeqs].filter((seq) => !keys.some((key) => Number(key) === seq)),
    });
  }
  if (keys.length !== requestedSeqs.size) {
    return invalidStructure('Commentary response must cover each requested seq once', {
      missing: [...requestedSeqs].filter((seq) => !keys.some((key) => Number(key) === seq)),
    });
  }
  for (const key of keys) {
    if (typeof mapping[key] !== 'string') {
      return invalidStructure(`Commentary for seq ${key} must be text`, {
        missing: [],
      });
    }
  }

  const deliveriesBySeq = new Map(
    deliveries.map((delivery) => [Number(delivery.seq), delivery]),
  );
  const valid = {};
  const rejected = {};
  for (const key of keys) {
    const seq = Number(key);
    const trimmed = mapping[key].trim();
    if (trimmed.length === 0 || trimmed.length > 400) {
      rejected[seq] = {
        seq,
        message: `Commentary for seq ${key} is empty or too long`,
      };
      continue;
    }
    try {
      validateGrounding(seq, trimmed, deliveriesBySeq.get(seq), { squadNames });
      valid[seq] = trimmed;
    } catch (error) {
      rejected[seq] = { seq, message: error?.message ?? 'Invalid commentary' };
    }
  }
  return {
    structureValid: true,
    structureError: null,
    valid,
    rejected,
    missing: [],
    unknown: [],
    squadContextAvailable,
  };
}

export function validateOverCommentary(deliveries, mapping, options = {}) {
  const result = validateOverCommentaryDetailed(deliveries, mapping, options);
  if (!result.structureValid) {
    throw new CommentaryGenerationError(result.structureError || 'Commentary response was malformed');
  }
  const firstRejected = Object.values(result.rejected)[0];
  if (firstRejected) {
    throw new CommentaryGenerationError(firstRejected.message);
  }
  return result.valid;
}

export function createGeminiCommentaryService({
  apiKey,
  model = 'gemini-3.5-flash-lite',
  enabled = true,
  baseUrl = DEFAULT_GEMINI_BASE_URL,
  fetchImpl,
  timeoutMs = 8000,
  logger = null,
} = {}) {
  async function generateOverCommentaryDetailed(deliveries, { matchId, innings, over, squad } = {}) {
    if (!enabled || !apiKey) {
      throw new CommentaryGenerationError('Gemini commentary is not configured');
    }
    const fetchFn = fetchImpl ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') {
      throw new CommentaryGenerationError('Gemini commentary is not configured');
    }
    if (!Array.isArray(deliveries) || deliveries.length === 0) {
      return {
        structureValid: true,
        structureError: null,
        valid: {},
        rejected: {},
        missing: [],
        unknown: [],
        squadContextAvailable: extractSquadNames(squad).length > 0,
      };
    }

    const deliveryData = deliveries.map((delivery) => ({
      seq: delivery.seq,
      over: delivery.over_number,
      ball: delivery.ball_number,
      batter: delivery.batter,
      bowler: delivery.bowler,
      batter_runs: delivery.batter_runs,
      extras: delivery.extra_runs,
      extra_type: delivery.extra_type,
      total_runs: delivery.total_runs,
      wicket: delivery.is_wicket,
      wicket_type: delivery.wicket_type,
    }));
    const seqList = deliveryData.map((delivery) => delivery.seq);
    const prompt = [
      `Rewrite live cricket commentary for match ${matchId ?? 'demo'}, innings ${innings ?? '?'}, over ${over ?? '?'}.`,
      'Return ONLY a JSON object whose keys are the exact seq values below and whose values are one vivid, accurate sentence per delivery.',
      'Use only the supplied delivery data. Do not invent names, events or statistics.',
      'Mention only the batter and bowler named for each delivery; never mention other squad players.',
      `The object must contain exactly these keys: ${JSON.stringify(seqList)}.`,
      `Deliveries: ${JSON.stringify(deliveryData)}`,
    ].join('\n');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchFn(geminiGenerateContentUrl(baseUrl, model), {
        method: 'POST',
        signal: controller.signal,
        headers: geminiHeaders(apiKey),
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: buildGeminiGenerationConfig({
            model,
            temperature: 0.3,
            maxOutputTokens: 1024,
            responseMimeType: 'application/json',
          }),
        }),
      });
    } catch (error) {
      logger?.warn?.('Gemini commentary request failed', {
        matchId,
        model,
        message: error?.message,
      });
      throw new CommentaryGenerationError('Gemini commentary request failed', { cause: error });
    } finally {
      clearTimeout(timeout);
    }

    if (!response?.ok) {
      logger?.warn?.('Gemini commentary provider returned an error', {
        matchId,
        model,
        status: response?.status,
      });
      throw new CommentaryGenerationError('Gemini commentary provider is unavailable');
    }
    let data;
    try {
      data = await response.json();
    } catch (error) {
      throw new CommentaryGenerationError('Gemini commentary returned invalid JSON', {
        cause: error,
      });
    }
    const text = extractGeminiText(data);
    if (!text) {
      throw new CommentaryGenerationError('Gemini commentary response was empty');
    }
    const mapping = parseJsonObject(text);
    return validateOverCommentaryDetailed(deliveries, mapping, { squad });
  }

  async function generateOverCommentary(deliveries, options = {}) {
    const detailed = await generateOverCommentaryDetailed(deliveries, options);
    if (!detailed.structureValid) {
      throw new CommentaryGenerationError(detailed.structureError || 'Commentary response was malformed');
    }
    const firstRejected = Object.values(detailed.rejected)[0];
    if (firstRejected) {
      throw new CommentaryGenerationError(firstRejected.message);
    }
    return { ...detailed.valid };
  }

  return { generateOverCommentary, generateOverCommentaryDetailed };
}
