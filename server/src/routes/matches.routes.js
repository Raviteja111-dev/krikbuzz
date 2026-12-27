import { Router } from 'express';
import { ScoringError } from '../services/scoring/commitDelivery.js';
import { PredictionError } from '../services/predictions.service.js';
import { ChatError, validateChatText, parseChatLimit } from '../services/chat.service.js';
import { AskError } from '../services/ask.service.js';
import { InningsSummaryError } from '../services/inningsSummary.service.js';
import { ModerationUnavailableError } from '../ai/groqModeration.service.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { buildSimulatorShare } from '../services/share.service.js';

function unavailableError(message) {
  const error = new Error(message);
  error.status = 503;
  error.expose = true;
  return error;
}

export const unavailableMatchesService = {
  async listSnapshots() {
    throw unavailableError('Match service is unavailable');
  },
  async listBallsSince() {
    throw unavailableError('Match service is unavailable');
  },
};

export const unavailableSimulationService = {
  async simulateOnce() {
    throw unavailableError('Match simulation is unavailable');
  },
};

export const unavailablePredictionService = {
  async getTargets() {
    throw unavailableError('Prediction service is unavailable');
  },
  async createPrediction() {
    throw unavailableError('Prediction service is unavailable');
  },
  async listMyPredictions() {
    throw unavailableError('Prediction service is unavailable');
  },
  async getLeaderboard() {
    throw unavailableError('Prediction service is unavailable');
  },
};

export function parseSinceQuery(raw) {
  if (raw === undefined) return { ok: true, since: 0 };
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    return { ok: false, error: 'since must be a non-negative integer' };
  }
  const since = Number(raw);
  if (!Number.isSafeInteger(since)) {
    return { ok: false, error: 'since must be a non-negative integer' };
  }
  return { ok: true, since };
}

export const unavailableChatService = {
  async listMessages() {
    throw unavailableError('Chat service is unavailable');
  },
  async createMessage() {
    throw unavailableError('Chat service is unavailable');
  },
};

export const unavailableAskService = {
  async answerQuestion() {
    throw unavailableError('Ask the Match is unavailable');
  },
};

export const unavailableInningsSummaryService = {
  async listSummaries() {
    throw unavailableError('Innings summaries are unavailable');
  },
  async processInningsEnd() {
    throw unavailableError('Innings summaries are unavailable');
  },
};

export const unavailableAnalyticsService = {
  async getSimulatorAnalytics() {
    throw unavailableError('Match analytics are unavailable');
  },
  async getExternalAnalytics() {
    throw unavailableError('Match analytics are unavailable');
  },
};

export function createMatchesRouter({
  matchesService = unavailableMatchesService,
  simulationService = unavailableSimulationService,
  predictionService = unavailablePredictionService,
  chatService = unavailableChatService,
  askService = unavailableAskService,
  inningsSummaryService = unavailableInningsSummaryService,
  analyticsService = unavailableAnalyticsService,
  authMiddleware,
} = {}) {
  const router = Router();
  const chatLimiter = createRateLimiter({
    windowMs: 10_000,
    max: 5,
    message: 'Too many chat messages. Please slow down.',
    keyGenerator: (req) => req.user?.id || req.ip || 'unknown',
  });
  const askLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 20,
    message: 'AI question quota exceeded. Please try again shortly.',
    keyGenerator: (req) => req.user?.id || req.ip || 'unknown',
  });

  router.get('/', async (req, res, next) => {
    try {
      const matches = await matchesService.listSnapshots();
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ matches });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/balls', async (req, res, next) => {
    const parsed = parseSinceQuery(req.query.since);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    try {
      const balls = await matchesService.listBallsSince(req.params.id, parsed.since);
      if (balls === null) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ balls });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/share', async (req, res, next) => {
    try {
      const snapshot =
        typeof matchesService.getSnapshot === 'function'
          ? await matchesService.getSnapshot(req.params.id)
          : null;
      const share = buildSimulatorShare(snapshot);
      if (!share) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(share);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/analytics', async (req, res, next) => {
    try {
      const analytics = await analyticsService.getSimulatorAnalytics(req.params.id);
      if (!analytics) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(analytics);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/chat', async (req, res, next) => {
    try {
      const limit = parseChatLimit(req.query.limit);
      const messages = await chatService.listMessages(req.params.id, { limit });
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ messages });
    } catch (error) {
      if (error instanceof ChatError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  });

  router.post(
    '/:id/chat',
    authMiddleware.authenticate,
    authMiddleware.requireFan,
    (req, res, next) => {
      try {
        req.chatText = validateChatText(req.body);
        next();
      } catch (error) {
        if (error instanceof ChatError) {
          res.status(error.status).json({ error: error.message });
          return;
        }
        next(error);
      }
    },
    chatLimiter,
    async (req, res, next) => {
      try {
        const message = await chatService.createMessage(req.params.id, req.user, {
          text: req.chatText,
        });
        res.status(201).json({ message });
      } catch (error) {
        if (error instanceof ModerationUnavailableError) {
          res.status(503).json({ error: 'Chat moderation is temporarily unavailable' });
          return;
        }
        if (error instanceof ChatError) {
          res.status(error.status).json({ error: error.message });
          return;
        }
        next(error);
      }
    },
  );

  router.post(
    '/:id/ask',
    authMiddleware.authenticate,
    authMiddleware.requireFan,
    askLimiter,
    async (req, res, next) => {
      try {
        const result = await askService.answerQuestion(req.params.id, req.body);
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).json({ answer: result.answer });
      } catch (error) {
        if (error instanceof AskError) {
          res.status(error.status).json({ error: error.message });
          return;
        }
        next(error);
      }
    },
  );

  router.get('/:id/summaries', async (req, res, next) => {
    try {
      const summaries = await inningsSummaryService.listSummaries(req.params.id);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ summaries });
    } catch (error) {
      if (error instanceof InningsSummaryError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  });

  router.get('/:id/leaderboard', async (req, res, next) => {
    try {
      const leaderboard = await predictionService.getLeaderboard(req.params.id);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ leaderboard });
    } catch (error) {
      if (error instanceof PredictionError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  });

  router.get('/:id/predictions/target', async (req, res, next) => {
    try {
      const target = await predictionService.getTargets(req.params.id);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(target);
    } catch (error) {
      if (error instanceof PredictionError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  });

  router.get(
    '/:id/predictions/me',
    authMiddleware.authenticate,
    authMiddleware.requireFan,
    async (req, res, next) => {
      try {
        const predictions = await predictionService.listMyPredictions(
          req.params.id,
          req.user.id,
        );
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).json({ predictions });
      } catch (error) {
        if (error instanceof PredictionError) {
          res.status(error.status).json({ error: error.message });
          return;
        }
        next(error);
      }
    },
  );

  router.post(
    '/:id/predictions',
    authMiddleware.authenticate,
    authMiddleware.requireFan,
    async (req, res, next) => {
      try {
        const prediction = await predictionService.createPrediction(
          req.params.id,
          req.user.id,
          req.body,
        );
        res.status(201).json({ prediction });
      } catch (error) {
        if (error instanceof PredictionError) {
          res.status(error.status).json({ error: error.message });
          return;
        }
        next(error);
      }
    },
  );

  router.post(
    '/:id/simulate',
    authMiddleware.authenticate,
    authMiddleware.requireAdmin,
    async (req, res, next) => {
      const body = req.body;
      if (body !== null && body !== undefined) {
        const hasFields =
          typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length > 0;
        if (hasFields) {
          res.status(400).json({
            error: 'Request body must be empty; outcomes are generated server-side.',
          });
          return;
        }
      }

      try {
        const result = await simulationService.simulateOnce(req.params.id, { source: 'admin' });
        res.status(201).json({ seq: result.seq, ball: result.ball });
      } catch (error) {
        if (error instanceof ScoringError) {
          res.status(error.status).json({ error: error.message });
          return;
        }
        next(error);
      }
    },
  );

  return router;
}
