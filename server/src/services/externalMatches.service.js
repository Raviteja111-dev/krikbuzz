import { logger as defaultLogger } from '../utils/logger.js';
import { toExternalMatchSnapshot } from '../repositories/externalMatches.repository.js';
import {
  normalizeBallByBall,
  normalizeProviderMatch,
  normalizeScorecard,
} from './cricketDataProvider.js';
import {
  normalizeOpenCricketDeliveries,
  normalizeOpenCricketMatch,
  normalizeOpenCricketScorecard,
} from '../providers/openCricketProvider.js';

const PROVIDER = 'cricketdata';
const PROVIDER_NAME = 'CricketData API';

function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function matchSignature(snapshot) {
  return JSON.stringify({
    name: snapshot.name,
    match_type: snapshot.match_type,
    status: snapshot.status,
    provider_status: snapshot.provider_status,
    venue: snapshot.venue,
    date: snapshot.date,
    start_time: snapshot.start_time,
    teams: snapshot.teams,
    team_info: snapshot.team_info,
    score: snapshot.score,
  });
}

function scorecardSignature(scorecard) {
  return JSON.stringify(scorecard?.innings ?? []);
}

function commentarySignature(commentary) {
  return JSON.stringify(commentary ?? []);
}

function mergeUniqueDeliveries(existing, incoming) {
  const map = new Map();
  for (const delivery of [...(Array.isArray(existing) ? existing : []), ...(Array.isArray(incoming) ? incoming : [])]) {
    if (!delivery || typeof delivery !== 'object') continue;
    const id = String(delivery.id ?? '').trim();
    const sequence = [
      delivery.inning ?? '',
      delivery.over ?? '',
      delivery.batter ?? '',
      delivery.bowler ?? '',
      delivery.runs ?? 0,
      delivery.wickets ?? 0,
    ].join('|');
    map.set(id || `seq:${sequence}`, delivery);
  }
  return Array.from(map.values()).slice(-200);
}

function overRank(over) {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(String(over ?? '').trim());
  if (!match) return -1;
  const major = Number(match[1]);
  const minor = match[2] === undefined ? 0 : Number(match[2]);
  return major * 100 + Math.min(minor, 99);
}

function selectLatestBall(commentary, latestScore) {
  const entries = Array.isArray(commentary)
    ? commentary.filter((entry) => entry && typeof entry === 'object')
    : [];
  if (entries.length === 0) return null;
  const targetInning = String(latestScore?.inning ?? '').trim().toLowerCase();
  let candidates = entries;
  if (targetInning) {
    const matching = entries.filter(
      (entry) => String(entry.inning ?? '').trim().toLowerCase() === targetInning,
    );
    if (matching.length > 0) candidates = matching;
  }
  let best = candidates[0];
  let bestRank = overRank(best.over);
  let bestTime = best.timestamp ? new Date(best.timestamp).getTime() : -Infinity;
  for (const entry of candidates.slice(1)) {
    const rank = overRank(entry.over);
    const time = entry.timestamp ? new Date(entry.timestamp).getTime() : -Infinity;
    if (
      rank > bestRank ||
      (rank === bestRank && time > bestTime) ||
      (rank === bestRank && time === bestTime)
    ) {
      best = entry;
      bestRank = rank;
      bestTime = time;
    }
  }
  return best;
}

export function toExternalEvent(snapshot) {
  const latestScore = snapshot.score.at(-1) ?? null;
  const latestBall = selectLatestBall(snapshot.commentary, latestScore);
  return {
    type: 'external_match',
    data_source: 'external',
    provider: snapshot.provider,
    matchId: snapshot.id,
    provider_match_id: snapshot.provider_match_id,
    name: snapshot.name,
    status: snapshot.status,
    provider_status: snapshot.provider_status,
    teams: snapshot.teams,
    score: snapshot.score,
    overs: latestScore?.overs ?? null,
    wickets: latestScore?.wickets ?? null,
    innings: latestScore?.inning ?? null,
    latest_ball: latestBall,
    last_updated: snapshot.last_provider_sync_at,
  };
}

export function createExternalMatchesService({
  provider,
  secondaryProvider = null,
  repository,
  quota,
  secondaryQuota = null,
  publish = () => {},
  logger = defaultLogger,
  dailyLimit = 100,
  secondaryMonthlyLimit = 1000,
  pollIntervalMs = 3_600_000,
  maxScorecardsPerSync = 2,
  maxCommentaryPerSync = 1,
  staleAfterMs = Math.max(pollIntervalMs * 2, 300_000),
  now = () => new Date(),
} = {}) {
  if (!provider || typeof provider.fetchCurrentMatches !== 'function') {
    throw new Error('createExternalMatchesService requires a CricketData provider');
  }
  if (!repository || typeof repository.listMatches !== 'function') {
    throw new Error('createExternalMatchesService requires an external matches repository');
  }
  if (!quota || typeof quota.reserve !== 'function') {
    throw new Error('createExternalMatchesService requires a quota service');
  }

  let syncing = false;
  let activeProviderName = 'cricketdata';

  function currentNow() {
    const value = now();
    return value instanceof Date ? value : new Date(value);
  }

  function notReadyReason() {
    if (typeof provider.notReadyReason === 'function') return provider.notReadyReason();
    return provider.isReady?.() ? null : 'not_configured';
  }

  function snapshotOf(row, at = currentNow()) {
    return toExternalMatchSnapshot(row, { now: at, staleAfterMs });
  }

  function publishSnapshot(snapshot) {
    try {
      publish(snapshot.id, toExternalEvent(snapshot));
    } catch (error) {
      logger.warn('External match publish failed', {
        matchId: snapshot.id,
        code: error?.code ?? 'PUBLISH_ERROR',
      });
    }
  }

  function shouldUseSecondary(code) {
    return [
      'QUOTA_EXCEEDED',
      'QUOTA_EXHAUSTED',
      'TIMEOUT',
      'UNAVAILABLE',
      'NETWORK',
      'DISABLED',
      'NOT_CONFIGURED',
    ].includes(code);
  }

  async function callWithQuota(endpoint, fn, providerName = 'cricketdata') {
    const isSecondary = providerName === 'opencricket';
    const providerQuota = isSecondary ? secondaryQuota : quota;
    const reservation = isSecondary
      ? await providerQuota.reserveMonthly({ monthlyLimit: secondaryMonthlyLimit })
      : await providerQuota.reserve({ dailyLimit });
    if (!reservation.allowed) {
      return { ok: false, code: 'QUOTA_EXHAUSTED' };
    }

    try {
      const result = await fn();
      return { ok: true, data: result?.data, info: result?.info ?? null };
    } catch (error) {
      const code = error?.code ?? 'PROVIDER_ERROR';
      if (code === 'QUOTA_EXCEEDED') {
        if (isSecondary) await providerQuota.markMonthlyExhausted({ monthlyLimit: secondaryMonthlyLimit });
        else await providerQuota.markExhausted({ dailyLimit });
      }
      logger.warn('External cricket API request failed', {
        provider: providerName,
        endpoint,
        code,
      });
      return { ok: false, code };
    }
  }

  async function getProviderStatus() {
    const readyReason = notReadyReason();
    const quotaStatus = await quota.getStatus({ dailyLimit });
    let secondaryQuotaStatus = null;
    if (secondaryQuota) {
      secondaryQuotaStatus = await secondaryQuota.getMonthlyStatus({ monthlyLimit: secondaryMonthlyLimit });
    }
    const state = await repository.getProviderState(PROVIDER);
    const secondaryState = await repository.getProviderState('opencricket');
    const at = currentNow();
    const lastSyncAt = toIso(state?.last_sync_at);
    const lastSyncMs = lastSyncAt ? new Date(lastSyncAt).getTime() : NaN;

    let status;
    if (readyReason === 'disabled') status = 'disabled';
    else if (readyReason === 'not_configured') status = 'not_configured';
    else if (quotaStatus.exhausted) status = 'quota_exhausted';
    else if (!lastSyncAt) status = 'pending';
    else if (state.last_sync_status === 'error') status = 'unavailable';
    else if (!Number.isFinite(lastSyncMs) || at.getTime() - lastSyncMs > staleAfterMs) status = 'stale';
    else status = 'ok';

    let secondaryStatus = 'not_configured';
    if (secondaryProvider?.isReady?.()) {
      secondaryStatus = secondaryQuotaStatus?.exhausted
        ? 'quota_exhausted'
        : secondaryState?.last_sync_status === 'error'
          ? 'unavailable'
          : secondaryState?.last_sync_status === 'ok'
            ? 'ok'
            : 'pending';
    }

    const activeStatus = activeProviderName === 'opencricket' ? secondaryStatus : status;
    const activeQuota =
      activeProviderName === 'opencricket' ? secondaryQuotaStatus : quotaStatus;
    const activeState =
      activeProviderName === 'opencricket' ? secondaryState : state;
    const activeLastSyncAt =
      activeProviderName === 'opencricket'
        ? toIso(activeState?.last_sync_at)
        : lastSyncAt;

    return {
      provider: activeProviderName,
      name: activeProviderName === 'opencricket' ? 'OpenCricket API' : PROVIDER_NAME,
      active_provider: activeProviderName,
      active_provider_name: activeProviderName === 'opencricket' ? 'OpenCricket API' : 'CricketData API',
      providers: {
        cricketdata: {
          provider: 'cricketdata',
          name: PROVIDER_NAME,
          status,
          quota: quotaStatus,
          last_error_code: state?.last_error_code ?? null,
        },
        opencricket: {
          provider: 'opencricket',
          name: 'OpenCricket API',
          status: secondaryStatus,
          quota: secondaryQuotaStatus,
          last_error_code: secondaryState?.last_error_code ?? null,
          capabilities: secondaryProvider?.capabilities ?? null,
        },
      },
      enabled: provider.isEnabled?.() ?? false,
      configured: provider.isConfigured?.() ?? false,
      ready: readyReason === null,
      status: activeStatus,
      quota: activeQuota,
      last_sync_at: activeLastSyncAt,
      last_sync_status: activeState?.last_sync_status ?? null,
      last_error_code: activeState?.last_error_code ?? null,
      poll_interval_ms: pollIntervalMs,
      max_scorecards_per_sync: maxScorecardsPerSync,
      stale_after_ms: staleAfterMs,
    };
  }

  async function syncOnce() {
    if (syncing) return { ok: false, skipped: true, reason: 'in_flight' };

    const readyReason = notReadyReason();
    const secondaryReady =
      secondaryProvider &&
      typeof secondaryProvider.isReady === 'function' &&
      secondaryProvider.isReady();
    if (readyReason && !secondaryReady) {
      return {
        ok: false,
        skipped: true,
        reason: readyReason,
        provider: await getProviderStatus(),
      };
    }

    syncing = true;
    try {
      let listCall = await callWithQuota(
        'currentMatches',
        () => provider.fetchCurrentMatches({ offset: 0 }),
        'cricketdata',
      );
      let listProvider = 'cricketdata';

      if (
        !listCall.ok &&
        secondaryReady &&
        secondaryQuota &&
        shouldUseSecondary(listCall.code)
      ) {
        listProvider = 'opencricket';
        listCall = await callWithQuota(
          'currentMatches',
          () => secondaryProvider.fetchCurrentMatches({ limit: 100 }),
          'opencricket',
        );
      }

      activeProviderName = listCall.ok ? listProvider : activeProviderName;

      if (!listCall.ok) {
        const stateStatus = listCall.code === 'QUOTA_EXHAUSTED' ? 'quota_exhausted' : 'error';
        await repository.setProviderState({
          provider: listProvider,
          lastSyncAt: currentNow(),
          lastSyncStatus: stateStatus,
          lastErrorCode: listCall.code,
        });
        if (stateStatus === 'error') {
          await repository.markProviderFailure({
            status: 'unavailable',
            errorCode: listCall.code,
          });
        }
        return { ok: false, error: listCall.code, skipped: false };
      }

      const normalized = [];
      const seen = new Set();
      for (const raw of listCall.data ?? []) {
        const match =
          listProvider === 'opencricket'
            ? normalizeOpenCricketMatch(raw)
            : normalizeProviderMatch(raw);
        if (!match || seen.has(match.provider_match_id)) continue;
        seen.add(match.provider_match_id);
        normalized.push(match);
      }

      const existingRows = await repository.listMatches();
      const existingByProviderId = new Map(
        existingRows.map((row) => [`${row.provider}:${row.provider_match_id}`, row]),
      );

      let changed = 0;
      const upserted = [];
      for (const match of normalized) {
        const beforeRow =
          existingByProviderId.get(`${match.provider}:${match.provider_match_id}`) ?? null;
        const row = await repository.upsertMatch(match);
        if (!row) continue;
        upserted.push(row);

        const at = currentNow();
        const before = beforeRow ? snapshotOf(beforeRow, at) : null;
        const after = snapshotOf(row, at);
        if (!before || matchSignature(before) !== matchSignature(after)) {
          changed += 1;
          publishSnapshot(after);
        }
      }

      const liveRows = upserted.filter((row) => row.status === 'live');
      let scorecards = 0;
      let quotaExhausted = false;

      for (const row of liveRows.slice(0, Math.max(0, maxScorecardsPerSync))) {
        const call = await callWithQuota(
          'match_scorecard',
          () =>
            listProvider === 'opencricket'
              ? secondaryProvider.fetchScorecard(row.provider_match_id)
              : provider.fetchScorecard(row.provider_match_id),
          listProvider,
        );
        if (!call.ok) {
          if (call.code === 'QUOTA_EXHAUSTED') {
            quotaExhausted = true;
            break;
          }
          if (call.code === 'UNAUTHORIZED' || call.code === 'FEATURE_UNAVAILABLE') break;
          continue;
        }
        const scorecard =
          listProvider === 'opencricket'
            ? normalizeOpenCricketScorecard(call.data)
            : normalizeScorecard(call.data);
        const beforeSig = scorecardSignature(row.scorecard);
        const updatedRow = await repository.updateScorecard(row.id, {
          scorecard,
          errorCode: null,
        });
        scorecards += 1;
        if (updatedRow && beforeSig !== scorecardSignature(updatedRow.scorecard)) {
          changed += 1;
          publishSnapshot(snapshotOf(updatedRow));
        }
      }

      let commentaryDeliveries = 0;
      if (!quotaExhausted) {
        for (const row of liveRows.slice(0, Math.max(0, maxCommentaryPerSync))) {
          const canFetchCommentary =
            listProvider === 'cricketdata' ||
            secondaryProvider?.capabilities?.ballByBall === true;
          if (!canFetchCommentary) {
            await repository.updateCommentary(row.id, {
              commentary: null,
              available: false,
              status: 'unavailable',
              errorCode: 'FEATURE_UNAVAILABLE',
            });
            continue;
          }
          const call = await callWithQuota(
            'match_bbb',
            () =>
              listProvider === 'opencricket'
                ? secondaryProvider.fetchBallByBall(row.provider_match_id)
                : provider.fetchBallByBall(row.provider_match_id),
            listProvider,
          );
          if (!call.ok) {
            if (call.code === 'QUOTA_EXHAUSTED') {
              quotaExhausted = true;
              break;
            }
            const unavailable =
              call.code === 'FEATURE_UNAVAILABLE' || call.code === 'UNAUTHORIZED';
            const updatedRow = await repository.updateCommentary(row.id, {
              commentary: null,
              available: false,
              status: unavailable ? 'unavailable' : 'error',
              errorCode: call.code,
            });
            if (updatedRow && row.commentary_available) {
              changed += 1;
              publishSnapshot(snapshotOf(updatedRow));
            }
            continue;
          }

          const commentaryRaw =
            listProvider === 'opencricket'
              ? normalizeOpenCricketDeliveries(call.data)
              : normalizeBallByBall(call.data);
          const commentary = mergeUniqueDeliveries(row.commentary, commentaryRaw);
          const available = commentary.length > 0;
          const beforeSig = commentarySignature(row.commentary);
          const updatedRow = await repository.updateCommentary(row.id, {
            commentary,
            available,
            status: available ? 'synced' : 'unavailable',
            errorCode: null,
          });
          commentaryDeliveries += 1;
          if (
            updatedRow &&
            (beforeSig !== commentarySignature(updatedRow.commentary) ||
              Boolean(row.commentary_available) !== available)
          ) {
            changed += 1;
            publishSnapshot(snapshotOf(updatedRow));
          }
        }
      }

      await repository.setProviderState({
        provider: listProvider,
        lastSyncAt: currentNow(),
        lastSyncStatus: 'ok',
        lastErrorCode: quotaExhausted ? 'QUOTA_EXHAUSTED' : null,
      });

      return {
        ok: true,
        synced: upserted.length,
        changed,
        scorecards,
        commentary: commentaryDeliveries,
        quota_exhausted: quotaExhausted,
        provider: await getProviderStatus(),
      };
    } catch (error) {
      const code = error?.code ?? 'UNEXPECTED';
      logger.error('CricketData sync failed', { code });
      try {
        await repository.setProviderState({
          provider: activeProviderName,
          lastSyncAt: currentNow(),
          lastSyncStatus: 'error',
          lastErrorCode: code,
        });
        await repository.markProviderFailure({ status: 'unavailable', errorCode: code });
      } catch (stateError) {
        logger.warn('CricketData sync state update failed', {
          code: stateError?.code ?? 'STATE_ERROR',
        });
      }
      return { ok: false, error: code, skipped: false };
    } finally {
      syncing = false;
    }
  }

  async function listForApi() {
    const providerStatus = await getProviderStatus();
    const at = currentNow();
    if (providerStatus.status === 'disabled' || providerStatus.status === 'not_configured') {
      return {
        matches: [],
        provider: providerStatus,
        stale: false,
        fetched_at: at.toISOString(),
      };
    }

    const rows = await repository.listMatches();
    const matches = rows.map((row) => snapshotOf(row, at));
    const stale =
      matches.some((match) => match.stale) ||
      providerStatus.status === 'quota_exhausted' ||
      providerStatus.status === 'unavailable' ||
      providerStatus.status === 'stale';

    return {
      matches,
      provider: providerStatus,
      stale,
      fetched_at: at.toISOString(),
    };
  }

  async function getMatch(id) {
    const row = await repository.findById(id);
    if (!row) return null;
    return snapshotOf(row);
  }

  async function getScorecard(id) {
    const row = await repository.findById(id);
    if (!row) return null;
    const snapshot = snapshotOf(row);
    const providerStatus = await getProviderStatus();
    const innings = Array.isArray(row.scorecard?.innings) ? row.scorecard.innings : [];
    const stale =
      snapshot.stale ||
      providerStatus.status === 'quota_exhausted' ||
      providerStatus.status === 'unavailable' ||
      providerStatus.status === 'stale';
    return {
      match_id: snapshot.id,
      provider_match_id: snapshot.provider_match_id,
      data_source: 'external',
      available: innings.length > 0,
      scorecard: row.scorecard ?? { provider_match_id: snapshot.provider_match_id, innings: [] },
      last_synced_at: snapshot.last_scorecard_sync_at,
      stale,
      provider: providerStatus,
    };
  }

  async function getCommentary(id) {
    const row = await repository.findById(id);
    if (!row) return null;
    const snapshot = snapshotOf(row);
    const providerStatus = await getProviderStatus();
    const commentary = Array.isArray(row.commentary) ? row.commentary : [];
    const available = Boolean(row.commentary_available && commentary.length > 0);
    const stale =
      snapshot.stale ||
      providerStatus.status === 'quota_exhausted' ||
      providerStatus.status === 'unavailable' ||
      providerStatus.status === 'stale';
    let reason = null;
    if (!available) {
      if (row.commentary_status === 'not_synced') reason = 'not_synced';
      else if (row.commentary_status === 'error') reason = 'provider_error';
      else reason = 'not_available';
    }
    return {
      match_id: snapshot.id,
      provider_match_id: snapshot.provider_match_id,
      data_source: 'external',
      available,
      status: row.commentary_status ?? 'not_synced',
      reason,
      commentary,
      last_synced_at: snapshot.last_commentary_sync_at,
      stale,
      provider: providerStatus,
    };
  }

  return {
    syncOnce,
    getProviderStatus,
    listForApi,
    getMatch,
    getScorecard,
    getCommentary,
    isReady: () => notReadyReason() === null,
    staleAfterMs,
  };
}
