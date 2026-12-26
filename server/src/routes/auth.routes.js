import { Router } from 'express';
import { AuthError } from '../services/auth.service.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const TEN_MINUTES_MS = 10 * 60 * 1000;

export function createAuthRouter({ authService, authMiddleware }) {
  const router = Router();

  const signupLimiter = createRateLimiter({
    windowMs: TEN_MINUTES_MS,
    max: 200,
    message: 'Too many signup attempts. Please try again later.',
  });
  const loginLimiter = createRateLimiter({
    windowMs: TEN_MINUTES_MS,
    max: 200,
    message: 'Too many login attempts. Please try again later.',
  });

  const handle = (action) => async (req, res, next) => {
    try {
      const result = await action(req.body);
      res.status(result.status).json(result.body);
    } catch (error) {
      if (error instanceof AuthError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  };

  router.post(
    '/signup',
    signupLimiter,
    handle(async (body) => ({
      status: 201,
      body: await authService.signup(body ?? {}),
    })),
  );

  router.post(
    '/login',
    loginLimiter,
    handle(async (body) => ({
      status: 200,
      body: await authService.login(body ?? {}),
    })),
  );

  router.get('/me', authMiddleware.authenticate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ user: req.user });
  });

  return router;
}
