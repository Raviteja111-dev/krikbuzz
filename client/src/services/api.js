export class ApiError extends Error {
  constructor(message, { status = 0, data = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export const SESSION_EXPIRED_MESSAGE = 'Session expired. Please log in again.';

const AUTH_FLOW_PATHS = new Set(['/api/auth/login', '/api/auth/signup']);
let sessionExpiredHandler = null;
let sessionExpiryNotified = false;

export function setSessionExpiredHandler(handler) {
  sessionExpiredHandler = typeof handler === 'function' ? handler : null;
  sessionExpiryNotified = false;
}

export function resetSessionExpiryState() {
  sessionExpiryNotified = false;
}

function notifySessionExpired() {
  if (sessionExpiryNotified) return;
  sessionExpiryNotified = true;
  try {
    sessionExpiredHandler?.();
  } catch {
    // Session expiry handling must never mask the original API error.
  }
}

export async function apiRequest(path, { method = 'GET', body, headers = {}, signal } = {}) {
  let response;

  try {
    response = await fetch(path, {
      method,
      signal,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('Unable to reach the Krikbuzz server.', { status: 0 });
  }

  let data = null;
  const contentType = response.headers?.get?.('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      `Request failed with status ${response.status}`;
    const authorization = Object.entries(headers).find(
      ([name]) => name.toLowerCase() === 'authorization',
    )?.[1];
    if (
      response.status === 401 &&
      authorization &&
      !AUTH_FLOW_PATHS.has(path)
    ) {
      notifySessionExpired();
    }
    throw new ApiError(message, { status: response.status, data });
  }

  return data;
}

export function getHealth(signal) {
  return apiRequest('/api/health', { signal });
}

export function getMatches(signal) {
  return apiRequest('/api/matches', { signal });
}

export function getMatchBalls(matchId, since = 0, signal) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`, { signal });
}

function authHeaders(token) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function getPredictionTarget(matchId, signal) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/predictions/target`, { signal });
}

export function getMyPredictions(matchId, token, signal) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/predictions/me`, {
    headers: authHeaders(token),
    signal,
  });
}

export function submitPrediction(matchId, prediction, token) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
    method: 'POST',
    body: prediction,
    headers: authHeaders(token),
  });
}

export function getLeaderboard(matchId, signal) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`, { signal });
}

export function getChatMessages(matchId, signal, limit = 50) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/chat?limit=${limit}`, {
    signal,
  });
}

export function sendChatMessage(matchId, text, token) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
    method: 'POST',
    body: { text },
    headers: authHeaders(token),
  });
}

export function askMatchQuestion(matchId, question, token) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
    method: 'POST',
    body: { question },
    headers: authHeaders(token),
  });
}

export function getInningsSummaries(matchId, signal) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/summaries`, { signal });
}

export function getExternalMatches(signal) {
  return apiRequest('/api/external-matches', { signal });
}

export function getExternalMatch(matchId, signal) {
  return apiRequest(`/api/external-matches/${encodeURIComponent(matchId)}`, { signal });
}

export function getExternalScorecard(matchId, signal) {
  return apiRequest(`/api/external-matches/${encodeURIComponent(matchId)}/scorecard`, { signal });
}

export function getExternalCommentary(matchId, signal) {
  return apiRequest(`/api/external-matches/${encodeURIComponent(matchId)}/commentary`, {
    signal,
  });
}

export function getExternalProviderStatus(signal) {
  return apiRequest('/api/external-matches/provider-status', { signal });
}
