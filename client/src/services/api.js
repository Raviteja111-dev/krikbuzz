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
    const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

response = await fetch(`${API_BASE_URL}${path}`, {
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

export function getMatchAnalytics(matchId, signal) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/analytics`, { signal });
}

export function getMatchShare(matchId, signal) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/share`, { signal });
}

export function getExternalMatchAnalytics(matchId, signal) {
  return apiRequest(`/api/external-matches/${encodeURIComponent(matchId)}/analytics`, {
    signal,
  });
}

export function getExternalMatchShare(matchId, signal) {
  return apiRequest(`/api/external-matches/${encodeURIComponent(matchId)}/share`, { signal });
}

export function getPlayers(query = '', signal, limit = 50) {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (limit) params.set('limit', String(limit));
  const suffix = params.toString() ? `?${params.toString()}` : '';
  return apiRequest(`/api/players${suffix}`, { signal });
}

export function getPlayerProfile(name, signal) {
  return apiRequest(`/api/players/${encodeURIComponent(name)}`, { signal });
}

export function comparePlayers(playerA, playerB, signal) {
  const params = new URLSearchParams({ a: playerA, b: playerB });
  return apiRequest(`/api/players/compare?${params.toString()}`, { signal });
}

export function getTournaments(signal) {
  return apiRequest('/api/tournaments', { signal });
}

export function getTournament(id, signal) {
  return apiRequest(`/api/tournaments/${encodeURIComponent(id)}`, { signal });
}

export function getNotificationPreferences(token, signal) {
  return apiRequest('/api/notifications/preferences', {
    headers: authHeaders(token),
    signal,
  });
}

export function updateNotificationPreferences(preferences, token) {
  return apiRequest('/api/notifications/preferences', {
    method: 'PUT',
    body: preferences,
    headers: authHeaders(token),
  });
}

export function getFollows(token, signal) {
  return apiRequest('/api/notifications/follows', {
    headers: authHeaders(token),
    signal,
  });
}

export function getFollowState(matchId, token, source = null, signal) {
  const query = source ? `?source=${encodeURIComponent(source)}` : '';
  return apiRequest(`/api/notifications/follows/${encodeURIComponent(matchId)}${query}`, {
    headers: authHeaders(token),
    signal,
  });
}

export function followMatch(matchId, source, token) {
  return apiRequest('/api/notifications/follows', {
    method: 'POST',
    body: { match_id: matchId, source },
    headers: authHeaders(token),
  });
}

export function toggleFollow(matchId, source, token) {
  return apiRequest('/api/notifications/follows/toggle', {
    method: 'POST',
    body: { match_id: matchId, source },
    headers: authHeaders(token),
  });
}

export function unfollowMatch(matchId, token, source = null) {
  const query = source ? `?source=${encodeURIComponent(source)}` : '';
  return apiRequest(`/api/notifications/follows/${encodeURIComponent(matchId)}${query}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
}

export function getNotifications(token, { limit = 50, unread = false, signal } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (unread) params.set('unread', '1');
  return apiRequest(`/api/notifications?${params.toString()}`, {
    headers: authHeaders(token),
    signal,
  });
}

export function markNotificationRead(notificationId, token) {
  return apiRequest(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'POST',
    headers: authHeaders(token),
  });
}

export function markAllNotificationsRead(token) {
  return apiRequest('/api/notifications/read-all', {
    method: 'POST',
    headers: authHeaders(token),
  });
}

export function askIntelligence({ question, conversationId, matchId } = {}, token) {
  const body = { question };
  if (conversationId) body.conversation_id = conversationId;
  if (matchId) body.match_id = matchId;
  return apiRequest('/api/intelligence/chat', {
    method: 'POST',
    body,
    headers: authHeaders(token),
  });
}

export function getIntelligenceConversations(token, signal, limit = 20) {
  return apiRequest(`/api/intelligence/conversations?limit=${limit}`, {
    headers: authHeaders(token),
    signal,
  });
}

export function getIntelligenceConversation(conversationId, token, signal) {
  return apiRequest(`/api/intelligence/conversations/${encodeURIComponent(conversationId)}`, {
    headers: authHeaders(token),
    signal,
  });
}
