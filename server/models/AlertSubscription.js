const mongoose = require('mongoose');

const alertSubscriptionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, default: null },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  kind: { type: String, enum: ['area', 'route'], required: true },
  areaId: { type: mongoose.Schema.Types.ObjectId },
  roadIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  minSeverity: {
    type: String,
    enum: ['property', 'injury', 'fatal'],
    default: 'injury',
  },
  severities: {
    type: [{ type: String, enum: ['property', 'injury', 'fatal'] }],
    required: true,
  },
  inApp: { type: Boolean, required: true, default: true },
  enabled: { type: Boolean, default: true },
  lastSeenAt: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now },
}, {
  collection: 'alertSubscriptions',
  versionKey: false,
});

alertSubscriptionSchema.index({ userId: 1, enabled: 1 });

function getAlertSubscriptionModel(connection) {
  return connection.models.AlertSubscription
    || connection.model('AlertSubscription', alertSubscriptionSchema, 'alertSubscriptions');
}

module.exports = getAlertSubscriptionModel;
