import { Router } from 'express';
import { IntelligenceError } from '../services/intelligence.service.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

function unavailableError(message) {
  const error = new Error(message);
  error.status = 503;
  error.expose = true;
  return error;
}

export const unavailableIntelligenceService = {
  async answerQuestion() {
    throw unavailableError('Cricket intelligence is unavailable');
  },
  async listConversations() {
    throw unavailableError('Cricket intelligence is unavailable');
  },
  async getConversation() {
    throw unavailableError('Cricket intelligence is unavailable');
  },
};

export function createIntelligenceRouter({
  intelligenceService = unavailableIntelligenceService,
  authMiddleware,
} = {}) {
  const router = Router();
  const limiter = createRateLimiter({
    windowMs: 60_000,
    max: 30,
    message: 'AI question quota exceeded. Please try again shortly.',
    keyGenerator: (req) => req.user?.id || req.ip || 'unknown',
  });

  function handleError(error, res, next) {
    if (error instanceof IntelligenceError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    next(error);
  }

  router.use(authMiddleware.authenticate, authMiddleware.requireFan);

  const askHandler = async (req, res, next) => {
    try {
      const result = await intelligenceService.answerQuestion({
        userId: req.user.id,
        body: req.body,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(result);
    } catch (error) {
      handleError(error, res, next);
    }
  };

  router.post('/ask', limiter, askHandler);
  router.post('/chat', limiter, askHandler);

  router.get('/conversations', async (req, res, next) => {
    try {
      const limit = Number(req.query.limit);
      const conversations = await intelligenceService.listConversations(req.user.id, {
        limit: Number.isFinite(limit) && limit > 0 ? limit : 20,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ conversations });
    } catch (error) {
      handleError(error, res, next);
    }
  });

  router.get('/conversations/:id', async (req, res, next) => {
    try {
      const conversation = await intelligenceService.getConversation(req.user.id, req.params.id);
      if (!conversation) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ conversation });
    } catch (error) {
      handleError(error, res, next);
    }
  });

  return router;
}
