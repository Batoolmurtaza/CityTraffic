const { ObjectId } = require('mongodb');
const TRANSITIONS = require('../queue/transitions');
const writeAuditLog = require('./auditLogWriter');

const QUEUE_STATUSES = ['pending', 'approved', 'rejected', 'dispatched', 'resolved'];
const EMPTY_COUNTS = Object.fromEntries(QUEUE_STATUSES.map((status) => [status, 0]));

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildBaseMatch(query) {
  const match = {};
  if (query.severity.length) match.severity = { $in: query.severity };
  if (query.areaId) match.areaId = new ObjectId(query.areaId);
  if (query.q) {
    const search = new RegExp(escapeRegex(query.q), 'i');
    match.$or = [{ code: search }, { locationName: search }];
  }
  return match;
}

async function getQueue(db, query) {
  const direction = query.order === 'asc' ? 1 : -1;
  const sort = query.sort === 'severity'
    ? { severity: direction, occurredAt: -1, _id: -1 }
    : { occurredAt: direction, _id: direction };
  const [result] = await db.collection('incidents').aggregate([
    { $match: buildBaseMatch(query) },
    {
      $facet: {
        items: [
          { $match: { status: query.status } },
          { $lookup: { from: 'areas', localField: 'areaId', foreignField: '_id', as: 'areaDoc' } },
          {
            $set: {
              ageMin: {
                $cond: [
                  { $eq: [{ $type: '$occurredAt' }, 'date'] },
                  { $max: [0, { $dateDiff: { startDate: '$occurredAt', endDate: '$$NOW', unit: 'minute' } }] },
                  0,
                ],
              },
              taluka: { $ifNull: [{ $arrayElemAt: ['$areaDoc.name', 0] }, ''] },
            },
          },
          { $sort: sort },
          { $skip: (query.page - 1) * query.pageSize },
          { $limit: query.pageSize },
          {
            $project: {
              _id: 0,
              id: '$_id',
              code: 1,
              type: 1,
              severity: 1,
              status: 1,
              locationName: 1,
              taluka: 1,
              occurredAt: 1,
              assignedDept: 1,
              ageMin: 1,
            },
          },
        ],
        total: [
          { $match: { status: query.status } },
          { $count: 'value' },
        ],
        counts: [
          { $group: { _id: '$status', value: { $sum: 1 } } },
        ],
      },
    },
  ]).toArray();

  const counts = { ...EMPTY_COUNTS };
  for (const item of result?.counts || []) {
    if (Object.hasOwn(counts, item._id)) counts[item._id] = item.value;
  }
  return {
    items: result?.items || [],
    total: result?.total?.[0]?.value || 0,
    counts,
  };
}

async function getPossibleDuplicates(db, incident) {
  if (!incident.location || incident.location.type !== 'Point' || !(incident.occurredAt instanceof Date)) {
    return [];
  }
  const windowMs = 60 * 60 * 1000;
  return db.collection('incidents').aggregate([
    {
      $geoNear: {
        near: incident.location,
        key: 'location',
        distanceField: 'distanceMeters',
        maxDistance: 300,
        spherical: true,
        query: {
          _id: { $ne: incident._id },
          type: incident.type,
          occurredAt: {
            $gte: new Date(incident.occurredAt.getTime() - windowMs),
            $lte: new Date(incident.occurredAt.getTime() + windowMs),
          },
          status: { $ne: 'rejected' },
        },
      },
    },
    { $limit: 5 },
    {
      $project: {
        _id: 1,
        code: 1,
        type: 1,
        severity: 1,
        status: 1,
        locationName: 1,
        occurredAt: 1,
        distanceMeters: 1,
      },
    },
  ]).toArray();
}

async function getIncidentDetail(db, AuditLog, id) {
  const _id = new ObjectId(id);
  const incident = await db.collection('incidents').aggregate([
    { $match: { _id } },
    {
      $lookup: {
        from: 'users',
        let: { actorIds: { $ifNull: ['$statusHistory.by', []] } },
        pipeline: [
          { $match: { $expr: { $in: ['$_id', '$$actorIds'] } } },
          { $project: { _id: 1, name: 1 } },
        ],
        as: 'statusHistoryUsers',
      },
    },
    {
      $set: {
        statusHistory: {
          $map: {
            input: { $ifNull: ['$statusHistory', []] },
            as: 'entry',
            in: {
              $mergeObjects: [
                '$$entry',
                {
                  by: {
                    $let: {
                      vars: {
                        actor: {
                          $arrayElemAt: [
                            {
                              $filter: {
                                input: '$statusHistoryUsers',
                                as: 'user',
                                cond: { $eq: ['$$user._id', '$$entry.by'] },
                              },
                            },
                            0,
                          ],
                        },
                      },
                      in: {
                        id: { $ifNull: [{ $toString: '$$entry.by' }, null] },
                        name: { $ifNull: ['$$actor.name', 'Unknown user'] },
                      },
                    },
                  },
                },
              ],
            },
          },
        },
      },
    },
    { $unset: 'statusHistoryUsers' },
    { $limit: 1 },
  ]).next();
  if (!incident) return null;
  const [auditLogs, possibleDuplicates, area] = await Promise.all([
    AuditLog.aggregate([
      {
        $match: {
          $or: [
            { entity: 'incident', entityId: _id },
            { targetType: 'incident', targetId: _id },
          ],
        },
      },
      writeAuditLog.NORMALIZE_AUDIT_ENTRY,
      { $sort: { at: -1 } },
      { $limit: 20 },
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
          action: 1,
          entity: 1,
          entityId: 1,
          at: 1,
          meta: { from: '$meta.from', to: '$meta.to' },
          user: {
            id: { $toString: '$userId' },
            name: { $ifNull: ['$actor.name', 'Unknown user'] },
          },
        },
      },
    ]),
    getPossibleDuplicates(db, incident),
    incident.areaId && ObjectId.isValid(incident.areaId)
      ? db.collection('areas').findOne(
        { _id: new ObjectId(incident.areaId) },
        { projection: { name: 1 } },
      )
      : null,
  ]);
  const incidentFields = { ...incident };
  for (const field of ['reportedBy', 'reporter', 'reporterName', 'reporterPhone']) {
    delete incidentFields[field];
  }
  return {
    ...incidentFields,
    taluka: area?.name || '',
    possibleDuplicates,
    auditLogs,
  };
}

function sourceStatusFor(target) {
  return Object.keys(TRANSITIONS).find((status) => Object.hasOwn(TRANSITIONS[status], target));
}

async function transitionIncident(db, AuditLog, id, userId, body) {
  const actorId = new ObjectId(userId);
  const expectedStatus = sourceStatusFor(body.to);
  if (!expectedStatus) {
    const error = new Error('This status transition is not allowed');
    error.status = 400;
    throw error;
  }

  const now = new Date();
  const historyEntry = {
    status: body.to,
    at: now,
    by: actorId,
    ...(body.note ? { note: body.note } : {}),
  };
  const set = { status: body.to };
  if (body.to === 'dispatched') set.assignedDept = body.dept;
  if (body.to === 'resolved' && body.durationMin !== undefined) {
    set['impact.durationMin'] = body.durationMin;
  }

  const result = await db.collection('incidents').findOneAndUpdate(
    { _id: new ObjectId(id), status: expectedStatus },
    { $set: set, $push: { statusHistory: historyEntry } },
    { returnDocument: 'after', includeResultMetadata: true },
  );
  if (!result.value) {
    const error = new Error('Incident already changed');
    error.status = 409;
    throw error;
  }

  await writeAuditLog(AuditLog, {
    userId: actorId,
    action: 'incident.status_transition',
    entity: 'incident',
    entityId: new ObjectId(id),
    meta: {
      from: expectedStatus,
      to: body.to,
      ...(body.dept ? { dept: body.dept } : {}),
      ...(body.note ? { note: body.note } : {}),
      ...(body.durationMin !== undefined ? { durationMin: body.durationMin } : {}),
    },
    at: now,
  });

  return getIncidentDetail(db, AuditLog, id);
}

module.exports = { getQueue, getIncidentDetail, transitionIncident, buildBaseMatch };
