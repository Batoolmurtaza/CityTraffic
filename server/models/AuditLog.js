const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  action: { type: String, required: true },
  entity: { type: String, required: true },
  entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
  meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  at: { type: Date, required: true, default: Date.now },
}, {
  collection: 'auditLogs',
  versionKey: false,
});

auditLogSchema.index({ entity: 1, entityId: 1, at: -1 });
auditLogSchema.index({ at: -1 });

function getAuditLogModel(connection) {
  return connection.models.AuditLog
    || connection.model('AuditLog', auditLogSchema, 'auditLogs');
}

module.exports = getAuditLogModel;
