async function writeAuditLog(AuditLog, entry, options = {}) {
  const [created] = await AuditLog.create([entry], options);
  return created;
}

module.exports = writeAuditLog;
