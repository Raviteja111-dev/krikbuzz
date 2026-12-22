import { Router } from 'express';
import { healthRouter } from './health.routes.js';

export function createApiRouter() {
  const router = Router();

  router.use('/health', healthRouter);

  router.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  return router;
}
