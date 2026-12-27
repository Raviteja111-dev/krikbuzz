import { Router } from 'express';
import { NotificationsError } from '../services/notifications.service.js';

function unavailableError(message) {
  const error = new Error(message);
  error.status = 503;
  error.expose = true;
  return error;
}

export const unavailableNotificationsService = {
  async listFollows() {
    throw unavailableError('Notifications are unavailable');
  },
  async getFollowState() {
    throw unavailableError('Notifications are unavailable');
  },
  async followMatch() {
    throw unavailableError('Notifications are unavailable');
  },
  async unfollowMatch() {
    throw unavailableError('Notifications are unavailable');
  },
  async toggleFollow() {
    throw unavailableError('Notifications are unavailable');
  },
  async getPreferences() {
    throw unavailableError('Notifications are unavailable');
  },
  async updatePreferences() {
    throw unavailableError('Notifications are unavailable');
  },
  async listNotifications() {
    throw unavailableError('Notifications are unavailable');
  },
  async markRead() {
    throw unavailableError('Notifications are unavailable');
  },
  async markAllRead() {
    throw unavailableError('Notifications are unavailable');
  },
};

export function createNotificationsRouter({
  notificationsService = unavailableNotificationsService,
  authMiddleware,
} = {}) {
  const router = Router();

  function handleError(error, res, next) {
    if (error instanceof NotificationsError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    next(error);
  }

  router.use(authMiddleware.authenticate, authMiddleware.requireFan);

  router.get('/preferences', async (req, res, next) => {
    try {
      const preferences = await notificationsService.getPreferences(req.user.id);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ preferences });
    } catch (error) {
      handleError(error, res, next);
    }
  });

  router.put('/preferences', async (req, res, next) => {
    try {
      const preferences = await notificationsService.updatePreferences(req.user.id, req.body);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ preferences });
    } catch (error) {
      handleError(error, res, next);
    }
  });

  router.patch('/preferences', async (req, res, next) => {
    try {
      const preferences = await notificationsService.updatePreferences(req.user.id, req.body);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ preferences });
    } catch (error) {
      handleError(error, res, next);
    }
  });

  router.get('/follows', async (req, res, next) => {
    try {
      const follows = await notificationsService.listFollows(req.user.id);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ follows });
    } catch (error) {
      handleError(error, res, next);
    }
  });

  router.get('/follows/:matchId', async (req, res, next) => {
    try {
      const result = await notificationsService.getFollowState(req.user.id, req.params.matchId);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(result);
    } catch (error) {
      handleError(error, res, next);
    }
  });

  router.post('/follows', async (req, res, next) => {
    try {
      const result = await notificationsService.followMatch(req.user.id, req.body);
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res, next);
    }
  });

  router.post('/follows/toggle', async (req, res, next) => {
    try {
      const result = await notificationsService.toggleFollow(req.user.id, req.body);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(result);
    } catch (error) {
      handleError(error, res, next);
    }
  });

  router.delete('/follows/:matchId', async (req, res, next) => {
    try {
      const result = await notificationsService.unfollowMatch(req.user.id, req.params.matchId, {
        source: req.query.source ?? null,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(result);
    } catch (error) {
      handleError(error, res, next);
    }
  });

  router.post('/read-all', async (req, res, next) => {
    try {
      const result = await notificationsService.markAllRead(req.user.id);
      res.status(200).json(result);
    } catch (error) {
      handleError(error, res, next);
    }
  });

  router.post('/:id/read', async (req, res, next) => {
    try {
      const result = await notificationsService.markRead(req.user.id, req.params.id);
      res.status(200).json(result);
    } catch (error) {
      handleError(error, res, next);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      const limit = Number(req.query.limit);
      const result = await notificationsService.listNotifications(req.user.id, {
        limit: Number.isFinite(limit) && limit > 0 ? limit : 50,
        unreadOnly: req.query.unread === '1' || req.query.unread === 'true',
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(result);
    } catch (error) {
      handleError(error, res, next);
    }
  });

  return router;
}
