const requests = new Map();
const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS = 10;

function exportDownloadRateLimit(req, res, next) {
  const now = Date.now();
  for (const [userId, entry] of requests) {
    if (entry.resetAt <= now) requests.delete(userId);
  }

  const userId = req.user.id;
  let entry = requests.get(userId);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    requests.set(userId, entry);
  }
  if (entry.count >= MAX_REQUESTS) {
    return res.status(429).json({
      error: 'Too Many Requests',
      message: 'Export download limit reached. Try again in a minute.',
    });
  }
  entry.count += 1;
  return next();
}

module.exports = exportDownloadRateLimit;
