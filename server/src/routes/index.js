import { Router } from 'express';
import { createHealthRouter, createReadyRouter } from './health.routes.js';
import { createAuthRouter } from './auth.routes.js';
import { createMatchesRouter } from './matches.routes.js';
import { createExternalMatchesRouter } from './externalMatches.routes.js';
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
      authMiddleware,
    }),
  );

  router.use(
    '/external-matches',
    createExternalMatchesRouter({ externalMatchesService }),
  );

  router.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  return router;
}
