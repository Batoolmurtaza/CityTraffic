const mongoose = require('mongoose');

const USER_OUTPUT_FIELDS = ['_id', 'name', 'email', 'phone', 'active', 'createdAt', 'lastLoginAt'];

function sanitizeUserOutput(_document, value) {
  return USER_OUTPUT_FIELDS.reduce((output, field) => {
    if (Object.hasOwn(value, field)) output[field] = value[field];
    return output;
  }, {});
}

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  phone: { type: String, default: '' },
  // The users collection's $jsonSchema validator requires role and isActive.
  role: { type: String, enum: ['citizen', 'officer', 'admin'], default: 'citizen' },
  isActive: { type: Boolean, default: true },
  // Legacy flag written by earlier app versions; still honoured when false.
  active: { type: Boolean },
  createdAt: { type: Date, default: Date.now },
  lastLoginAt: { type: Date, default: null },
}, {
  collection: 'users',
  strict: true,
  versionKey: false,
  toObject: { transform: sanitizeUserOutput },
  toJSON: { transform: sanitizeUserOutput },
});

function getUserModel(connection) {
  return connection.models.User
    || connection.model('User', userSchema, 'users');
}

module.exports = getUserModel;
