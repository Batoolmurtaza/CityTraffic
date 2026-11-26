const WINDOW_MS = 60 * 60 * 1000;
const LIMIT = 5;

function createRegistrationRateLimit() {
  const buckets = new Map();
  let lastCleanup = 0;

  return (req, res, next) => {
    const now = Date.now();
    if (now - lastCleanup >= 60 * 1000) {
      for (const [ip, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(ip);
      }
      lastCleanup = now;
    }

    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    let bucket = buckets.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + WINDOW_MS };
      buckets.set(ip, bucket);
    }
    if (bucket.count >= LIMIT) {
      res.set('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      return res.status(429).json({
        error: 'Too Many Requests',
        message: 'Too many registration attempts. Please try again later.',
      });
    }
    bucket.count += 1;
    return next();
  };
}

module.exports = createRegistrationRateLimit;
