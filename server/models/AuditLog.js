const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  action: { type: String, required: true },
  entity: { type: String, required: true },
  entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
  meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  // Fields required by the collection's validator (see services/auditLogWriter.js).
  event: { type: String },
  actorId: { type: mongoose.Schema.Types.ObjectId, required: true },
  targetType: { type: String, enum: ['incident', 'user', 'area', 'road'], required: true },
  targetId: { type: mongoose.Schema.Types.ObjectId, required: true },
  at: { type: Date, required: true, default: Date.now },
}, {
  collection: 'auditLogs',
  versionKey: false,
});

auditLogSchema.index({ entity: 1, entityId: 1, at: -1 });
auditLogSchema.index({ targetType: 1, targetId: 1, at: -1 });
auditLogSchema.index({ at: -1 });

function getAuditLogModel(connection) {
  return connection.models.AuditLog
    || connection.model('AuditLog', auditLogSchema, 'auditLogs');
}

module.exports = getAuditLogModel;
