import { Router } from 'express';

export function createHealthRouter() {
  const router = Router();

  router.get('/', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ status: 'ok' });
  });

  return router;
}

export function createReadyRouter({ dbPool = null, logger = null } = {}) {
  const router = Router();

  router.get('/', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!dbPool || typeof dbPool.query !== 'function') {
        throw new Error('Database pool is unavailable');
      }
      await dbPool.query('SELECT 1');
      res.status(200).json({ status: 'ready' });
    } catch (error) {
      logger?.warn?.('Readiness check failed', { message: error?.message });
      res.status(503).json({ status: 'unavailable' });
    }
  });

  return router;
}

export const healthRouter = createHealthRouter();
