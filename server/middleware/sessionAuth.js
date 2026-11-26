const crypto = require('crypto');
const { ObjectId } = require('mongodb');

const COOKIE_NAME = 'hti_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function isActive(user) {
  return user.isActive !== false && user.active !== false;
}

function readCookie(req) {
  const cookies = (req.headers.cookie || '').split(';');
  const cookie = cookies.find((item) => item.trim().startsWith(`${COOKIE_NAME}=`));
  return cookie ? cookie.trim().slice(COOKIE_NAME.length + 1) : '';
}

function cookieOptions(maxAge = SESSION_TTL_MS / 1000) {
  const isProduction = process.env.NODE_ENV === 'production';
  // Cross-site cookies are only needed when the client and API are on different
  // origins. On Vercel they share one origin, so the stricter Lax policy works.
  const sameSite = isProduction && !process.env.VERCEL ? 'None' : 'Lax';
  return `Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${maxAge}${isProduction ? '; Secure' : ''}`;
}

function sessionDigest(sessionId) {
  return crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update(sessionId).digest('hex');
}

function createSessionAuth(User, Sessions) {
  // Sessions live in MongoDB so they survive across serverless instances.
  // A TTL index on expiresAt (see ensureIndexes) removes expired documents.
  async function ensureIndexes() {
    await Sessions.createIndex({ digest: 1 }, { unique: true });
    await Sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  }

  function setSessionCookie(res, sessionId) {
    res.setHeader('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(sessionId)}; ${cookieOptions()}`);
  }

  function clearSessionCookie(res) {
    res.setHeader('Set-Cookie', `${COOKIE_NAME}=; ${cookieOptions(0)}`);
  }

  async function issueSession(userId, res) {
    const sessionId = crypto.randomBytes(32).toString('base64url');
    const digest = sessionDigest(sessionId);
    await Sessions.insertOne({
      digest,
      userId: String(userId),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });
    setSessionCookie(res, sessionId);
  }

  async function destroySession(req, res) {
    const sessionId = readCookie(req);
    if (sessionId) {
      await Sessions.deleteOne({ digest: sessionDigest(sessionId) });
    }
    clearSessionCookie(res);
  }

  async function optional(req, res, next) {
    if (req.path === '/auth/login' || req.path === '/auth/logout') return next();
    const sessionId = readCookie(req);
    if (!sessionId) return next();
    const digest = sessionDigest(sessionId);
    const session = await Sessions.findOne({ digest });
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      if (session) await Sessions.deleteOne({ digest });
      clearSessionCookie(res);
      return next();
    }
    if (!ObjectId.isValid(session.userId)) {
      await Sessions.deleteOne({ digest });
      clearSessionCookie(res);
      return next();
    }
    const user = await User.collection.findOne(
      { _id: new ObjectId(session.userId) },
      { projection: { name: 1, email: 1, active: 1, isActive: 1 } },
    );
    if (!user || !isActive(user)) {
      await Sessions.deleteOne({ digest });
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

  return { ensureIndexes, optional, requireAuth, issueSession, destroySession };
}

module.exports = { createSessionAuth, isActive };
