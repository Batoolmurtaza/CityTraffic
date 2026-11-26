const crypto = require('crypto');
const { ObjectId } = require('mongodb');

const COOKIE_NAME = 'hti_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function isActive(user) {
  return user.active !== false;
}

function readCookie(req) {
  const cookies = (req.headers.cookie || '').split(';');
  const cookie = cookies.find((item) => item.trim().startsWith(`${COOKIE_NAME}=`));
  return cookie ? cookie.trim().slice(COOKIE_NAME.length + 1) : '';
}

function cookieOptions(maxAge = SESSION_TTL_MS / 1000) {
  const isProduction = process.env.NODE_ENV === 'production';
  return `Path=/; HttpOnly; SameSite=${isProduction ? 'None' : 'Lax'}; Max-Age=${maxAge}${isProduction ? '; Secure' : ''}`;
}

function sessionDigest(sessionId) {
  return crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update(sessionId).digest('hex');
}

function createSessionAuth(User) {
  const sessions = new Map();

  function setSessionCookie(res, sessionId) {
    res.setHeader('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(sessionId)}; ${cookieOptions()}`);
  }

  function clearSessionCookie(res) {
    res.setHeader('Set-Cookie', `${COOKIE_NAME}=; ${cookieOptions(0)}`);
  }

  function issueSession(userId, res) {
    const now = Date.now();
    for (const [digest, session] of sessions) {
      if (session.expiresAt <= now) sessions.delete(digest);
    }
    const sessionId = crypto.randomBytes(32).toString('base64url');
    const digest = sessionDigest(sessionId);
    sessions.set(digest, { userId: String(userId), expiresAt: now + SESSION_TTL_MS });
    setSessionCookie(res, sessionId);
  }

  function destroySession(req, res) {
    const sessionId = readCookie(req);
    if (sessionId) {
      const digest = sessionDigest(sessionId);
      sessions.delete(digest);
    }
    clearSessionCookie(res);
  }

  async function optional(req, res, next) {
    if (req.path === '/auth/login' || req.path === '/auth/logout') return next();
    const sessionId = readCookie(req);
    if (!sessionId) return next();
    const digest = sessionDigest(sessionId);
    const session = sessions.get(digest);
    if (!session || session.expiresAt <= Date.now()) {
      sessions.delete(digest);
      clearSessionCookie(res);
      return next();
    }
    if (!ObjectId.isValid(session.userId)) {
      sessions.delete(digest);
      clearSessionCookie(res);
      return next();
    }
    const user = await User.collection.findOne(
      { _id: new ObjectId(session.userId) },
      { projection: { name: 1, email: 1, active: 1 } },
    );
    if (!user || !isActive(user)) {
      sessions.delete(digest);
      clearSessionCookie(res);
      return next();
    }
    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      active: true,
    };
    return next();
  }

  function requireAuth(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Sign in is required' });
    }
    return next();
  }

  return { optional, requireAuth, issueSession, destroySession };
}

module.exports = { createSessionAuth, isActive };
