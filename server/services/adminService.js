const { ObjectId } = require('mongodb');
const writeAuditLog = require('./auditLogWriter');

const { NORMALIZE_AUDIT_ENTRY } = writeAuditLog;

const SAFE_AUDIT_META_FIELDS = new Set([
  'from',
  'to',
  'dept',
  'note',
  'durationMin',
  'roadCount',
  'error',
  'active',
]);

async function getAreas(db) {
  return db.collection('areas').aggregate([
    { $match: { level: 'taluka' } },
    {
      $lookup: {
        from: 'incidents',
        let: { areaId: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$areaId', '$$areaId'] } } },
          { $count: 'value' },
        ],
        as: 'incidentCounts',
      },
    },
    {
      $lookup: {
        from: 'roads',
        let: { areaId: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$areaId', '$$areaId'] } } },
          { $count: 'value' },
        ],
        as: 'roadCounts',
      },
    },
    {
      $set: {
        incidentCount: { $ifNull: [{ $arrayElemAt: ['$incidentCounts.value', 0] }, 0] },
        roadCount: { $ifNull: [{ $arrayElemAt: ['$roadCounts.value', 0] }, 0] },
        osmImport: { $ifNull: ['$osmImport', { status: 'idle' }] },
      },
    },
    {
      $project: {
        _id: 0,
        id: '$_id',
        name: 1,
        incidentCount: 1,
        roadCount: 1,
        osmImport: 1,
      },
    },
    { $sort: { name: 1 } },
  ]).toArray();
}

function sanitizeMeta(value) {
  if (!value || typeof value !== 'object' || value instanceof Date || value._bsontype === 'ObjectId') return value;
  if (Array.isArray(value)) return value.map(sanitizeMeta);
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => SAFE_AUDIT_META_FIELDS.has(key))
      .map(([key, item]) => [key, sanitizeMeta(item)]),
  );
}

async function getAuditLogs(db, query) {
  // Entries exist in two shapes (see auditLogWriter), so match either one.
  const conditions = [];
  if (query.userId) {
    const userId = new ObjectId(query.userId);
    conditions.push({ $or: [{ userId }, { actorId: userId }] });
  }
  if (query.action) conditions.push({ $or: [{ event: query.action }, { action: query.action }] });
  const match = conditions.length ? { $and: conditions } : {};
  if (query.from || query.to) {
    match.at = {
      ...(query.from ? { $gte: query.from } : {}),
      ...(query.to ? { $lte: query.to } : {}),
    };
  }
  const [result] = await db.collection('auditLogs').aggregate([
    { $match: match },
    NORMALIZE_AUDIT_ENTRY,
    {
      $facet: {
        items: [
          { $sort: { at: -1, _id: -1 } },
          { $skip: (query.page - 1) * query.pageSize },
          { $limit: query.pageSize },
          {
            $lookup: {
              from: 'users',
              let: { actorId: '$userId' },
              pipeline: [
                { $match: { $expr: { $eq: ['$_id', '$$actorId'] } } },
                { $project: { _id: 1, name: 1 } },
              ],
              as: 'actor',
            },
          },
          { $set: { actor: { $arrayElemAt: ['$actor', 0] } } },
          {
            $project: {
              _id: 1,
              user: {
                id: { $toString: '$userId' },
                name: { $ifNull: ['$actor.name', 'Unknown user'] },
              },
              action: 1,
              entity: 1,
              entityId: 1,
              meta: 1,
              at: 1,
            },
          },
        ],
        total: [{ $count: 'value' }],
      },
    },
  ]).toArray();
  return {
    items: (result?.items || []).map((item) => ({ ...item, meta: sanitizeMeta(item.meta || {}) })),
    total: result?.total?.[0]?.value || 0,
  };
}

async function startOsmImport(db, AuditLog, userId, id, importFunction) {
  if (!importFunction) {
    return { status: 501, message: 'Run the import script from the terminal' };
  }
  const _id = new ObjectId(id);
  const area = await db.collection('areas').findOne({ _id });
  if (!area) return { status: 404, message: 'Area was not found' };
  const now = new Date();
  const started = await db.collection('areas').findOneAndUpdate(
    {
      _id,
      $or: [
        { 'osmImport.status': { $ne: 'running' } },
        { osmImport: { $exists: false } },
      ],
    },
    { $set: { osmImport: { status: 'running', startedAt: now, finishedAt: null, roadCount: 0, error: null } } },
    { returnDocument: 'after', includeResultMetadata: true },
  );
  if (!started.value) return { status: 409, message: 'An import is already running for this area' };

  await writeAuditLog(AuditLog, {
    userId: new ObjectId(userId),
    action: 'osm.import_start',
    entity: 'area',
    entityId: _id,
    meta: {},
    at: now,
  });

  Promise.resolve()
    .then(() => importFunction(started.value))
    .then(async (result) => {
      const roadCount = Number.isInteger(result) ? result : Number(result?.roadCount) || 0;
      const finishedAt = new Date();
      await db.collection('areas').updateOne(
        { _id },
        { $set: { 'osmImport.status': 'done', 'osmImport.finishedAt': finishedAt, 'osmImport.roadCount': roadCount, 'osmImport.error': null } },
      );
      await writeAuditLog(AuditLog, {
        userId: new ObjectId(userId),
        action: 'osm.import_done',
        entity: 'area',
        entityId: _id,
        meta: { roadCount },
        at: finishedAt,
      });
    })
    .catch(async (error) => {
      const finishedAt = new Date();
      const message = error.message || 'OSM import failed';
      await db.collection('areas').updateOne(
        { _id },
        { $set: { 'osmImport.status': 'failed', 'osmImport.finishedAt': finishedAt, 'osmImport.error': message } },
      );
      await writeAuditLog(AuditLog, {
        userId: new ObjectId(userId),
        action: 'osm.import_fail',
        entity: 'area',
        entityId: _id,
        meta: { error: message },
        at: finishedAt,
      });
    })
    .catch((error) => console.error('Background OSM import finalization failed:', error));

  return { status: 202, data: { id: _id, osmImport: started.value.osmImport } };
}

module.exports = { getAreas, getAuditLogs, startOsmImport };
