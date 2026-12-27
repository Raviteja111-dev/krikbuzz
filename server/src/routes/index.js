import { Router } from 'express';
import { createHealthRouter, createReadyRouter } from './health.routes.js';
import { createAuthRouter } from './auth.routes.js';
import { createMatchesRouter } from './matches.routes.js';
import { createExternalMatchesRouter } from './externalMatches.routes.js';
import { createNotificationsRouter } from './notifications.routes.js';
import { createPlayersRouter } from './players.routes.js';
import { createTournamentsRouter } from './tournaments.routes.js';
import { createIntelligenceRouter } from './intelligence.routes.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { createUnavailableAuthService } from '../services/auth.service.js';
import { logger as defaultLogger } from '../utils/logger.js';

export function createApiRouter({
  authService = createUnavailableAuthService(),
  matchesService,
  simulationService,
  predictionService,
  chatService,
  askService,
  inningsSummaryService,
  externalMatchesService,
  analyticsService,
  notificationsService,
  playersService,
  tournamentsService,
  intelligenceService,
  dbPool,
  logger = defaultLogger,
} = {}) {
  const router = Router();
  const authMiddleware = createAuthMiddleware({ authService, logger });

  router.use('/health', createHealthRouter());
  router.use('/ready', createReadyRouter({ dbPool, logger }));
  router.use('/auth', createAuthRouter({ authService, authMiddleware }));
  router.use(
    '/matches',
    createMatchesRouter({
      matchesService,
      simulationService,
      predictionService,
      chatService,
      askService,
      inningsSummaryService,
      analyticsService,
      authMiddleware,
    }),
  );

  router.use(
    '/external-matches',
    createExternalMatchesRouter({ externalMatchesService, analyticsService }),
  );

  router.use(
    '/notifications',
    createNotificationsRouter({ notificationsService, authMiddleware }),
  );
  router.use('/players', createPlayersRouter({ playersService }));
  router.use('/tournaments', createTournamentsRouter({ tournamentsService }));
  router.use('/intelligence', createIntelligenceRouter({ intelligenceService, authMiddleware }));

  router.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  return router;
}
