import { Router } from 'express';
import { buildExternalShare } from '../services/share.service.js';

function unavailableError(message) {
  const error = new Error(message);
  error.status = 503;
  error.expose = true;
  return error;
}

export const unavailableExternalMatchesService = {
  async listForApi() {
    throw unavailableError('External match service is unavailable');
  },
  async getMatch() {
    throw unavailableError('External match service is unavailable');
  },
  async getScorecard() {
    throw unavailableError('External match service is unavailable');
  },
  async getCommentary() {
    throw unavailableError('External match service is unavailable');
  },
  async getProviderStatus() {
    throw unavailableError('External match service is unavailable');
  },
};

export const unavailableExternalAnalyticsService = {
  async getExternalAnalytics() {
    throw unavailableError('Match analytics are unavailable');
  },
};

export function createExternalMatchesRouter({
  externalMatchesService = unavailableExternalMatchesService,
  analyticsService = unavailableExternalAnalyticsService,
} = {}) {
  const router = Router();

  router.get('/provider-status', async (req, res, next) => {
    try {
      const provider = await externalMatchesService.getProviderStatus();
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ provider });
    } catch (error) {
      next(error);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      const result = await externalMatchesService.listForApi();
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/scorecard', async (req, res, next) => {
    try {
      const result = await externalMatchesService.getScorecard(req.params.id);
      if (!result) {
        res.status(404).json({ error: 'External match not found' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/share', async (req, res, next) => {
    try {
      const match = await externalMatchesService.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'External match not found' });
        return;
      }
      const share = buildExternalShare(match);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(share);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/analytics', async (req, res, next) => {
    try {
      const analytics = await analyticsService.getExternalAnalytics(req.params.id);
      if (!analytics) {
        res.status(404).json({ error: 'External match not found' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(analytics);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/commentary', async (req, res, next) => {
    try {
      const result = await externalMatchesService.getCommentary(req.params.id);
      if (!result) {
        res.status(404).json({ error: 'External match not found' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const match = await externalMatchesService.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'External match not found' });
        return;
      }
      const provider = await externalMatchesService.getProviderStatus();
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ match, provider });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
