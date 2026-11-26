const bcrypt = require('bcryptjs');
const { isActive } = require('../middleware/sessionAuth');
const writeAuditLog = require('./auditLogWriter');

const BCRYPT_COST = 12;

function publicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    active: true,
  };
}

async function login(User, email, password) {
  const user = await User.collection.findOne(
    { email: email.toLowerCase() },
    { projection: { name: 1, email: 1, passwordHash: 1, active: 1, isActive: 1 } },
  );
  if (!user || !user.passwordHash) {
    return { status: 401, message: 'Invalid email or password' };
  }
  if (!isActive(user)) {
    return { status: 403, message: 'Account is inactive' };
  }
  if (!await bcrypt.compare(password, user.passwordHash)) {
    return { status: 401, message: 'Invalid email or password' };
  }
  const lastLoginAt = new Date();
  await User.collection.updateOne({ _id: user._id }, { $set: { lastLoginAt } });
  return { user: publicUser({ ...user, lastLoginAt }) };
}

async function createUser(User, AuditLog, values) {
  const passwordHash = await bcrypt.hash(values.password, BCRYPT_COST);
  let user;

  try {
    user = await User.create({
      name: values.name,
      email: values.email,
      phone: values.phone || '',
      passwordHash,
      role: 'citizen',
      isActive: true,
    });
  } catch (error) {
    if (error.code === 11000) {
      const duplicateError = new Error('Email already in use');
      duplicateError.status = 409;
      throw duplicateError;
    }
    throw error;
  }

  await writeAuditLog(AuditLog, {
    userId: user._id,
    action: 'user.register',
    entity: 'user',
    entityId: user._id,
    meta: {},
    at: new Date(),
  });

  return publicUser(user.toObject());
}

module.exports = { login, createUser, publicUser };
