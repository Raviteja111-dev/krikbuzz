import { AuthError } from '../services/auth.service.js';
import { logger as defaultLogger } from '../utils/logger.js';

const BEARER_PATTERN = /^Bearer\s+(\S+)$/i;

export function createAuthMiddleware({
  authService,
  logger = defaultLogger,
} = {}) {
  if (!authService) {
    throw new Error('createAuthMiddleware requires an authService');
  }

  const authenticate = async (req, res, next) => {
    const header = req.headers?.authorization;
    const match = typeof header === 'string' ? header.match(BEARER_PATTERN) : null;

    if (!match) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    try {
      const user = await authService.getUserFromToken(match[1]);
      if (!user || typeof user.role !== 'string') {
        res.status(401).json({ error: 'Invalid or expired token.' });
        return;
      }
      req.user = user;
      next();
    } catch (error) {
      if (error instanceof AuthError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      logger.error('Authentication middleware failed', { error });
      res
        .status(503)
        .json({ error: 'Authentication service is temporarily unavailable.' });
    }
  };

  const requireFan = (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (req.user.role !== 'fan' && req.user.role !== 'admin') {
      res.status(403).json({ error: 'Insufficient permissions' });
      return;
    }
    next();
  };

  const requireAdmin = (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (req.user.role !== 'admin') {
      res.status(403).json({ error: 'Admin access required' });
      return;
    }
    next();
  };

  return { authenticate, requireFan, requireAdmin };
}
