const buckets = new Map();

export function createRateLimiter({ windowMs = 60_000, maxRequests = 120 } = {}) {
  return (req, res, next) => {
    const key = req.ip || 'local';
    const now = Date.now();
    const entry = buckets.get(key) || { count: 0, resetAt: now + windowMs };
    if (now > entry.resetAt) {
      entry.count = 0;
      entry.resetAt = now + windowMs;
    }
    entry.count += 1;
    buckets.set(key, entry);

    if (entry.count > maxRequests) {
      res.status(429).json({
        error: { code: 'rate_limited', message: 'Too many requests. Please wait a moment and try again.' },
      });
      return;
    }
    next();
  };
}
