// The auditLogs collection has a $jsonSchema validator (and ~15k existing
// entries) using actorId / targetType / targetId and a fixed set of action
// verbs. The app records richer event names (e.g. "incident.status_transition")
// with userId / entity / entityId. Each entry is stored with both shapes so the
// validator accepts it and both old and new entries read back the same way.

const STATUS_ACTIONS = {
  approved: 'approve',
  rejected: 'reject',
  dispatched: 'dispatch',
  resolved: 'resolve',
};

function storedAction(entry) {
  if (entry.action === 'user.register') return 'create';
  if (entry.action === 'incident.status_transition') return STATUS_ACTIONS[entry.meta?.to] || 'edit';
  return 'edit';
}

function toStoredEntry(entry) {
  return {
    ...entry,
    event: entry.action,
    action: storedAction(entry),
    actorId: entry.userId,
    targetType: entry.entity,
    targetId: entry.entityId,
  };
}

// Aggregation stage that maps either stored shape onto the app's field names.
const NORMALIZE_AUDIT_ENTRY = {
  $set: {
    userId: { $ifNull: ['$userId', '$actorId'] },
    entity: { $ifNull: ['$entity', '$targetType'] },
    entityId: { $ifNull: ['$entityId', '$targetId'] },
    action: { $ifNull: ['$event', '$action'] },
  },
};

async function writeAuditLog(AuditLog, entry, options = {}) {
  const [created] = await AuditLog.create([toStoredEntry(entry)], options);
  return created;
}

module.exports = writeAuditLog;
module.exports.toStoredEntry = toStoredEntry;
module.exports.NORMALIZE_AUDIT_ENTRY = NORMALIZE_AUDIT_ENTRY;
