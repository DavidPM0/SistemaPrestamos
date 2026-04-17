const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 15 * 60 * 1000;

const attemptsStore = new Map();

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.connection?.remoteAddress || 'unknown-ip';
}

function getKey(req) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : 'unknown-email';
  const ip = getClientIp(req);
  return `${ip}:${email}`;
}

function getFreshEntry(key, now) {
  const current = attemptsStore.get(key) || {
    attempts: 0,
    windowStartedAt: now,
    blockedUntil: 0,
  };

  if (now - current.windowStartedAt > WINDOW_MS) {
    current.attempts = 0;
    current.windowStartedAt = now;
  }

  return current;
}

function cleanupExpiredEntries(now) {
  for (const [key, value] of attemptsStore.entries()) {
    if (value.blockedUntil > now) continue;
    if (now - value.windowStartedAt <= WINDOW_MS) continue;
    attemptsStore.delete(key);
  }
}

function getRetryAfterSeconds(entry, now) {
  return Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000));
}

function loginRateLimit(req, res, next) {
  const now = Date.now();
  cleanupExpiredEntries(now);

  const key = getKey(req);
  const entry = getFreshEntry(key, now);

  if (entry.blockedUntil > now) {
    const retryAfterSeconds = getRetryAfterSeconds(entry, now);
    res.setHeader('Retry-After', String(retryAfterSeconds));
    return res.status(429).json({
      message: `Demasiados intentos fallidos. Intenta nuevamente en ${Math.ceil(retryAfterSeconds / 60)} minuto(s).`,
      retryAfterSeconds,
    });
  }

  req.loginRateLimitKey = key;
  next();
}

function registerFailedLogin(key) {
  if (!key) return;

  const now = Date.now();
  const entry = getFreshEntry(key, now);
  entry.attempts += 1;

  if (entry.attempts >= MAX_ATTEMPTS) {
    entry.blockedUntil = now + BLOCK_MS;
    entry.attempts = 0;
    entry.windowStartedAt = now;
  }

  attemptsStore.set(key, entry);
}

function clearLoginFailures(key) {
  if (!key) return;
  attemptsStore.delete(key);
}

module.exports = {
  loginRateLimit,
  registerFailedLogin,
  clearLoginFailures,
};
