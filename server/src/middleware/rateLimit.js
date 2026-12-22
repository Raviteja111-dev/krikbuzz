export function createRateLimiter({
  windowMs = 60_000,
  max = 60,
  message = 'Too many requests. Please try again later.',
  keyGenerator = (req) => req.ip || req.socket?.remoteAddress || 'unknown',
  now = () => Date.now(),
} = {}) {
  const hits = new Map();

  const middleware = (req, res, next) => {
    const current = now();
    const key = keyGenerator(req);
    const entry = hits.get(key);

    if (hits.size > 10_000) {
      for (const [entryKey, value] of hits) {
        if (value.resetAt <= current) hits.delete(entryKey);
      }
    }

    if (!entry || entry.resetAt <= current) {
      hits.set(key, { count: 1, resetAt: current + windowMs });
      next();
      return;
    }

    entry.count += 1;
    if (entry.count > max) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - current) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({ error: message });
      return;
    }

    next();
  };

  middleware.reset = () => hits.clear();
  return middleware;
}
