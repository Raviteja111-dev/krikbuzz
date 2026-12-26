import {
  DEFAULT_GEMINI_BASE_URL,
  buildGeminiGenerationConfig,
  extractGeminiText,
  geminiGenerateContentUrl,
  geminiHeaders,
} from './geminiShared.js';

export class InningsSummaryGenerationError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'InningsSummaryGenerationError';
    if (options.cause) this.cause = options.cause;
  }
}

function extractNumbers(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? {});
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

export function buildInningsFacts({ innings, balls }) {
  if (!innings || !Array.isArray(balls) || balls.length === 0) return null;
  const legalBalls = innings.legal_balls ?? 0;
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const runRate = legalBalls > 0 ? Number(((innings.runs * 6) / legalBalls).toFixed(2)) : 0;
  const batterMap = new Map();
  const bowlerMap = new Map();
  let fours = 0;
  let sixes = 0;
  for (const ball of balls) {
    const batter = batterMap.get(ball.batter) ?? { name: ball.batter, runs: 0 };
    batter.runs += ball.batter_runs ?? 0;
    batterMap.set(ball.batter, batter);
    const bowler = bowlerMap.get(ball.bowler) ?? { name: ball.bowler, wickets: 0 };
    if (ball.is_wicket && ball.wicket_type !== 'run_out') bowler.wickets += 1;
    bowlerMap.set(ball.bowler, bowler);
    if (ball.batter_runs === 4) fours += 1;
    if (ball.batter_runs === 6) sixes += 1;
  }
  const batters = [...batterMap.values()].sort((a, b) =>
    b.runs !== a.runs ? b.runs - a.runs : a.name.localeCompare(b.name),
  );
  const bowlers = [...bowlerMap.values()].sort((a, b) =>
    b.wickets !== a.wickets ? b.wickets - a.wickets : a.name.localeCompare(b.name),
  );
  return {
    team: innings.batting_team,
    runs: innings.runs,
    wickets: innings.wickets,
    legal_balls: legalBalls,
    overs,
    run_rate: runRate,
    top_scorer: batters[0] ?? null,
    top_wicket_taker: bowlers[0] ?? null,
    fours,
    sixes,
    boundaries: fours + sixes,
  };
}

export function buildTemplateInningsSummary(facts) {
  const summary = `${facts.team} finished on ${facts.runs}/${facts.wickets} after ${facts.overs} overs at ${facts.run_rate.toFixed(2)} runs per over.`;
  const highlights = [
    facts.top_scorer
      ? `${facts.top_scorer.name} top-scored with ${facts.top_scorer.runs} ${facts.top_scorer.runs === 1 ? 'run' : 'runs'}.`
      : 'No batter faced enough deliveries to record a score.',
    facts.top_wicket_taker && facts.top_wicket_taker.wickets > 0
      ? `${facts.top_wicket_taker.name} led the attack with ${facts.top_wicket_taker.wickets} ${facts.top_wicket_taker.wickets === 1 ? 'wicket' : 'wickets'}.`
      : 'No bowler took a wicket in the innings.',
    `${facts.team} hit ${facts.fours} ${facts.fours === 1 ? 'four' : 'fours'} and ${facts.sixes} ${facts.sixes === 1 ? 'six' : 'sixes'} (${facts.boundaries} ${facts.boundaries === 1 ? 'boundary' : 'boundaries'}).`,
  ];
  return { summary, highlights };
}

function checkNumbers(text, allowedNumbers) {
  for (const number of extractNumbers(text)) {
    if (!allowedNumbers.has(number)) {
      throw new InningsSummaryGenerationError('Innings summary contains an ungrounded number');
    }
  }
}

export function validateInningsSummary(output, facts) {
  if (!output || typeof output !== 'object' || Array.isArray(output)) {
    throw new InningsSummaryGenerationError('Innings summary must be an object');
  }
  const summary = typeof output.summary === 'string' ? output.summary.trim() : '';
  if (summary.length === 0 || summary.length > 700) {
    throw new InningsSummaryGenerationError('Innings summary text is empty or too long');
  }
  if (!Array.isArray(output.highlights) || output.highlights.length !== 3) {
    throw new InningsSummaryGenerationError('Innings summary must include exactly 3 highlights');
  }
  const highlights = output.highlights.map((highlight) => {
    if (typeof highlight !== 'string') {
      throw new InningsSummaryGenerationError('Each highlight must be text');
    }
    const trimmed = highlight.trim();
    if (trimmed.length === 0 || trimmed.length > 320) {
      throw new InningsSummaryGenerationError('Highlight is empty or too long');
    }
    return trimmed;
  });
  const allowedNumbers = new Set(extractNumbers(facts));
  checkNumbers(summary, allowedNumbers);
  for (const highlight of highlights) checkNumbers(highlight, allowedNumbers);
  return { summary, highlights };
}

export function createGeminiInningsSummaryService({
  apiKey,
  model = 'gemini-3.5-flash-lite',
  enabled = true,
  baseUrl = DEFAULT_GEMINI_BASE_URL,
  fetchImpl,
  timeoutMs = 8000,
  logger = null,
} = {}) {
  async function generateInningsSummary({ innings, balls, facts }) {
    if (!enabled || !apiKey) {
      throw new InningsSummaryGenerationError('Gemini innings summary is not configured');
    }
    const fetchFn = fetchImpl ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') {
      throw new InningsSummaryGenerationError('Gemini innings summary is not configured');
    }
    if (!facts) {
      throw new InningsSummaryGenerationError('Innings facts are unavailable');
    }

    const prompt = [
      'Write a short cricket innings summary and exactly 3 highlights for fans.',
      'Use only the verified facts JSON below. Do not add or change any names or numbers.',
      'Return ONLY a JSON object with keys "summary" (one or two sentences) and "highlights" (an array of exactly 3 short strings).',
      `Verified facts (JSON): ${JSON.stringify(facts)}`,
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
      logger?.warn?.('Gemini innings summary request failed', {
        model,
        message: error?.message,
      });
      throw new InningsSummaryGenerationError('Gemini innings summary request failed', {
        cause: error,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response?.ok) {
      logger?.warn?.('Gemini innings summary provider returned an error', {
        model,
        status: response?.status,
      });
      throw new InningsSummaryGenerationError('Gemini innings summary provider is unavailable');
    }
    let data;
    try {
      data = await response.json();
    } catch (error) {
      throw new InningsSummaryGenerationError('Gemini innings summary returned invalid JSON', {
        cause: error,
      });
    }
    const text = extractGeminiText(data);
    if (!text) {
      throw new InningsSummaryGenerationError('Gemini innings summary response was empty');
    }
    let parsed;
    try {
      parsed = JSON.parse(
        text
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim(),
      );
    } catch (error) {
      throw new InningsSummaryGenerationError('Gemini innings summary was not valid JSON', {
        cause: error,
      });
    }
    return validateInningsSummary(parsed, facts);
  }

  return { generateInningsSummary };
}
