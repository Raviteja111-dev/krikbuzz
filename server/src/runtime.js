import { createAuthService } from './services/auth.service.js';
import { createProfilesRepository } from './repositories/profiles.repository.js';
import { createMatchesRepository } from './repositories/matches.repository.js';
import {
  createSupabaseAdminClient,
  createSupabaseAuthClient,
} from './config/supabase.js';
import { assertRuntimeConfig } from './config/env.js';
import { createPool } from './db/pool.js';
import { acquirePgSessionLock, simulatorLockKeyFor } from './db/advisoryLock.js';
import { createDeliveryService } from './services/scoring/commitDelivery.js';
import { createSimulationService } from './services/scoring/generator.js';
import { createPredictionService } from './services/predictions.service.js';
import { createChatService } from './services/chat.service.js';
import { createCommentaryService } from './services/commentary.service.js';
import { createAskService } from './services/ask.service.js';
import { createInningsSummaryService } from './services/inningsSummary.service.js';
import { createGroqModerationService } from './ai/groqModeration.service.js';
import { createGeminiCommentaryService } from './ai/geminiCommentary.service.js';
import { createGeminiAskService } from './ai/geminiAsk.service.js';
import { createGeminiInningsSummaryService } from './ai/geminiInningsSummary.service.js';
import { createSimulatorManager } from './services/simulatorManager.js';
import { createRedisEventBridge } from './websocket/redisBridge.js';
import { createCricketDataProvider } from './services/cricketDataProvider.js';
import { createOpenCricketProvider } from './providers/openCricketProvider.js';
import { createCricketApiQuota } from './services/cricketApiQuota.js';
import { createExternalMatchesRepository } from './repositories/externalMatches.repository.js';
import { createExternalMatchesService } from './services/externalMatches.service.js';
import { createExternalSyncPoller } from './services/externalSyncPoller.js';
import { createAnalyticsService } from './services/analytics.service.js';
import { createNotificationsRepository } from './repositories/notifications.repository.js';
import { createNotificationsService } from './services/notifications.service.js';
import { createPlayersService } from './services/players.service.js';
import { createTournamentsService } from './services/tournaments.service.js';
import { createIntelligenceService } from './services/intelligence.service.js';
import { createGeminiIntelligenceService } from './ai/geminiIntelligence.service.js';
import { logger as defaultLogger } from './utils/logger.js';

export function createRuntimeHooks({
  predictionService,
  commentaryService,
  inningsSummaryService,
  logger = defaultLogger,
}) {
  const commentaryHandled = new WeakSet();

  const runCommentary = async (context) => {
    if (context && typeof context === 'object') {
      if (commentaryHandled.has(context)) return;
      commentaryHandled.add(context);
    }
    try {
      await commentaryService.processCompletedOver({
        matchId: context.matchId,
        gameNo: context.ballRow?.game_no,
        innings: context.ballRow?.innings,
        overNumber: context.ballRow?.over_number,
      });
    } catch (error) {
      logger.warn('AI commentary job failed; templates retained', {
        matchId: context.matchId,
        message: error?.message,
      });
    }
  };

  const runInningsSummary = async (context) => {
    try {
      await inningsSummaryService.processInningsEnd({
        matchId: context.matchId,
        gameNo: context.ballRow?.game_no,
        innings: context.ballRow?.innings,
      });
    } catch (error) {
      logger.warn('Innings summary job failed', {
        matchId: context.matchId,
        message: error?.message,
      });
    }
  };

  return {
    onInningsEnd: (context) => {
      const jobs = [runInningsSummary(context)];
      if (!context.overCompleted) jobs.push(runCommentary(context));
      return Promise.all(jobs);
    },
    onOverComplete: async (context) => {
      if (context.settledPredictions > 0) {
        try {
          await predictionService.broadcastLeaderboard(context.matchId);
        } catch (error) {
          logger.warn('Leaderboard broadcast failed', {
            matchId: context.matchId,
            message: error?.message,
          });
        }
      }
      await runCommentary(context);
    },
  };
}

export function createRuntime({ config, logger = defaultLogger, hub } = {}) {
  assertRuntimeConfig(config);

  const pool = createPool(config, {
    onError: (error) => {
      logger.error('PostgreSQL pool error', {
        message: error?.message,
        code: error?.code,
      });
    },
  });
  const adminClient = createSupabaseAdminClient(config);
  const authClient = createSupabaseAuthClient(config);
  const profilesRepo = createProfilesRepository(pool);
  const matchesRepo = createMatchesRepository(pool);
  const authService = createAuthService({
    profilesRepo,
    adminClient,
    authClient,
    logger,
  });

  const redisBridge = config.REDIS_URL
    ? createRedisEventBridge({ url: config.REDIS_URL, hub, logger })
    : null;

  let notificationsService = null;

  const publish = (matchId, payload, meta = null) => {
    const delivered = redisBridge
      ? redisBridge.publish(matchId, payload)
      : hub?.broadcast(matchId, payload);
    if (notificationsService) {
      Promise.resolve()
        .then(() => notificationsService.handlePublishedEvent(matchId, payload, meta))
        .catch((error) => {
          logger.warn('Notification publish hook failed', {
            matchId,
            message: error?.message,
          });
        });
    }
    return delivered;
  };

  const pollIntervalMs = Number(config.CRICKET_API_POLL_INTERVAL_MS) || 3_600_000;
  const dailyLimit = Number(config.CRICKET_API_DAILY_LIMIT) || 100;

  const externalMatchesRepository = createExternalMatchesRepository(pool);
  const cricketApiQuota = createCricketApiQuota({ pool });
  const openCricketQuota = createCricketApiQuota({ pool, provider: 'opencricket' });
  const cricketDataProvider = createCricketDataProvider({ config, logger });
  const openCricketProvider = createOpenCricketProvider({ config, logger });
  const externalMatchesService = createExternalMatchesService({
    provider: cricketDataProvider,
    secondaryProvider: openCricketProvider,
    repository: externalMatchesRepository,
    quota: cricketApiQuota,
    secondaryQuota: openCricketQuota,
    publish,
    logger,
    dailyLimit,
    pollIntervalMs,
  });
  const externalSyncPoller = createExternalSyncPoller({
    service: externalMatchesService,
    intervalMs: pollIntervalMs,
    enabled: config.CRICKET_API_ENABLED === true,
    logger,
  });

  const analyticsService = createAnalyticsService({
    pool,
    externalMatchesRepository,
    logger,
  });

  const notificationsRepository = createNotificationsRepository(pool);
  notificationsService = createNotificationsService({
    pool,
    repository: notificationsRepository,
    matchesRepository: matchesRepo,
    externalMatchesRepository,
    hub,
    publishUser: (userId, payload) =>
      redisBridge
        ? redisBridge.publishUser(userId, payload)
        : hub?.broadcastUser?.(userId, payload) ?? 0,
    logger,
  });

  const playersService = createPlayersService({ pool, logger });
  const tournamentsService = createTournamentsService({
    pool,
    externalMatchesRepository,
    matchesRepository: matchesRepo,
    logger,
  });

  const geminiIntelligenceService = createGeminiIntelligenceService({
    apiKey: config.GEMINI_API_KEY,
    model: config.GEMINI_ASK_MODEL,
    enabled: config.AI_COMMENTARY_ENABLED !== false,
    logger,
  });

  const intelligenceService = createIntelligenceService({
    pool,
    matchesRepository: matchesRepo,
    externalMatchesRepository,
    playersService,
    tournamentsService,
    externalMatchesService,
    aiService: geminiIntelligenceService,
    logger,
  });

  const predictionService = createPredictionService({
    pool,
    publish,
    logger,
  });

  const moderationService = createGroqModerationService({
    apiKey: config.GROQ_API_KEY,
    model: config.GROQ_MODERATION_MODEL,
    enabled: config.AI_MODERATION_ENABLED !== false,
    logger,
  });

  const chatService = createChatService({
    pool,
    moderationService,
    publish,
  });

  const geminiCommentaryService = createGeminiCommentaryService({
    apiKey: config.GEMINI_API_KEY,
    model: config.GEMINI_COMMENTARY_MODEL,
    enabled: config.AI_COMMENTARY_ENABLED !== false,
    logger,
  });

  const commentaryService = createCommentaryService({
    pool,
    geminiService: geminiCommentaryService,
    publish,
    hub,
    logger,
  });

  const geminiAskService = createGeminiAskService({
    apiKey: config.GEMINI_API_KEY,
    model: config.GEMINI_ASK_MODEL,
    enabled: config.AI_COMMENTARY_ENABLED !== false,
    logger,
  });

  const askService = createAskService({
    pool,
    askAiService: geminiAskService,
    logger,
  });

  const geminiInningsSummaryService = createGeminiInningsSummaryService({
    apiKey: config.GEMINI_API_KEY,
    model: config.GEMINI_COMMENTARY_MODEL,
    enabled: config.AI_COMMENTARY_ENABLED !== false,
    logger,
  });

  const inningsSummaryService = createInningsSummaryService({
    pool,
    geminiService: geminiInningsSummaryService,
    publish,
    logger,
  });

  const hooks = createRuntimeHooks({
    predictionService,
    commentaryService,
    inningsSummaryService,
    logger,
  });

  const deliveryService = createDeliveryService({
    pool,
    logger,
    publish,
    hooks,
  });

  const simulationService = createSimulationService({
    matchesRepository: matchesRepo,
    deliveryService,
  });

  const simulatorManager = createSimulatorManager({
    matchesRepository: matchesRepo,
    simulationService,
    acquireLock: (matchId) => acquirePgSessionLock(pool, simulatorLockKeyFor(matchId)),
    intervalMs: config.SIMULATOR_INTERVAL_MS,
    enabled: config.SIMULATOR_ENABLED !== false,
    poolMax: config.DB_POOL_MAX,
    logger,
  });

  return {
    pool,
    adminClient,
    authClient,
    profilesRepo,
    matchesRepo,
    authService,
    deliveryService,
    simulationService,
    predictionService,
    moderationService,
    chatService,
    commentaryService,
    askService,
    inningsSummaryService,
    externalMatchesRepository,
    externalMatchesService,
    analyticsService,
    notificationsRepository,
    notificationsService,
    playersService,
    tournamentsService,
    intelligenceService,
    cricketDataProvider,
    cricketApiQuota,
    externalSyncPoller,
    redisBridge,
    simulator: simulatorManager,
    simulatorManager,
    async startRealtime() {
      if (!redisBridge) return false;
      return redisBridge.start();
    },
    async startSimulator() {
      const result = await simulatorManager.start();
      if (result.started > 0) {
        logger.info('Simulators scheduled', {
          matchIds: result.matchIds,
          intervalMs: config.SIMULATOR_INTERVAL_MS,
        });
      }
      return result;
    },
    stopSimulator() {
      return simulatorManager.stop();
    },
    async startExternalSync() {
      const started = externalSyncPoller.start();
      if (started) {
        logger.info('CricketData sync scheduled', { intervalMs: pollIntervalMs });
      }
      return started;
    },
    stopExternalSync() {
      return externalSyncPoller.stop();
    },
    async close() {
      await externalSyncPoller.stop();
      await simulatorManager.stop();
      if (redisBridge) await redisBridge.close();
      await pool.end();
    },
  };
}
