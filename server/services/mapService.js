const { getFilters, responseTimeStages } = require('./dashboardService');

const PUBLIC_STATUSES = ['approved', 'dispatched', 'resolved'];
const PUBLIC_PROJECTION = {
  _id: 1,
  code: 1,
  type: 1,
  severity: 1,
  status: 1,
  location: 1,
  locationName: 1,
  occurredAt: 1,
  cause: 1,
  vehicles: 1,
  casualties: 1,
  impact: 1,
  weather: 1,
  assignedDept: 1,
  statusHistory: 1,
  createdAt: 1,
  updatedAt: 1,
  roadId: 1,
  areaId: 1,
};

function filterDate(value, endExclusive = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(value);
  const date = new Date(`${value}T00:00:00.000+05:00`);
  if (endExclusive) date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

function toMatch(query) {
  const match = getFilters(query);
  if (!match.status) match.status = { $in: PUBLIC_STATUSES };
  if (query.from || query.to) {
    const occurredAt = {};
    if (query.from) occurredAt.$gte = filterDate(query.from);
    if (query.to) {
      const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(query.to);
      occurredAt[dateOnly ? '$lt' : '$lte'] = filterDate(query.to, dateOnly);
    }
    match.occurredAt = occurredAt;
  }
  return match;
}

function publicStatusMatch(query) {
  return { ...toMatch(query), status: { $in: PUBLIC_STATUSES } };
}

function removeHistoryActors(incident) {
  if (!incident.statusHistory) return incident;
  return {
    ...incident,
    statusHistory: incident.statusHistory.map(({ by, ...entry }) => entry),
  };
}

function toFeature(incident) {
  const { location, ...properties } = incident;
  return {
    type: 'Feature',
    geometry: location,
    properties: {
      code: properties.code,
      type: properties.type,
      severity: properties.severity,
      status: properties.status,
      occurredAt: properties.occurredAt,
      locationName: properties.locationName,
      cause: properties.cause,
      vehicles: properties.vehicles,
      casualties: properties.casualties,
      delayMin: properties.impact?.delayMin ?? null,
    },
  };
}

async function getIncidents(db, query) {
  const match = publicStatusMatch(query);
  const [west, south, east, north] = query.bbox.split(',').map(Number);
  match.location = {
    $geoWithin: {
      $geometry: {
        type: 'Polygon',
        coordinates: [[
          [west, south], [east, south], [east, north], [west, north], [west, south],
        ]],
      },
    },
  };
  const collection = db.collection('incidents');
  const [total, incidents] = await Promise.all([
    collection.countDocuments(match),
    collection.find(match, { projection: PUBLIC_PROJECTION })
      .sort({ occurredAt: -1 })
      .limit(query.limit)
      .toArray(),
  ]);
  return {
    type: 'FeatureCollection',
    features: incidents.map(toFeature),
    total,
    returned: incidents.length,
  };
}

async function getHeatmap(db, query) {
  const incidents = await db.collection('incidents').find(
    publicStatusMatch(query),
    { projection: { _id: 0, location: 1, severity: 1 } },
  ).sort({ occurredAt: -1 }).limit(10000).toArray();

  return incidents
    .filter((incident) => incident.location?.type === 'Point')
    .map((incident) => [
      incident.location.coordinates[1],
      incident.location.coordinates[0],
      incident.severity === 'fatal' ? 5 : incident.severity === 'injury' ? 3 : 1,
    ]);
}

async function getLive(db, query) {
  const match = {
    ...publicStatusMatch(query),
    updatedAt: { $gt: new Date(query.since) },
  };
  const incidents = await db.collection('incidents')
    .find(match, { projection: PUBLIC_PROJECTION })
    .sort({ updatedAt: -1 })
    .limit(200)
    .toArray();
  return { incidents: incidents.map(removeHistoryActors), serverTime: new Date() };
}

async function getHotspots(db, query) {
  const severityWeight = {
    $switch: {
      branches: [
        { case: { $eq: ['$severity', 'fatal'] }, then: 5 },
        { case: { $eq: ['$severity', 'injury'] }, then: 3 },
      ],
      default: 1,
    },
  };
  return db.collection('incidents').aggregate([
    { $match: { ...publicStatusMatch(query), roadId: { $type: 'objectId' } } },
    {
      $group: {
        _id: '$roadId',
        incidents: { $sum: 1 },
        fatal: { $sum: { $cond: [{ $eq: ['$severity', 'fatal'] }, 1, 0] } },
        injury: { $sum: { $cond: [{ $eq: ['$severity', 'injury'] }, 1, 0] } },
        risk: { $sum: severityWeight },
      },
    },
    { $setWindowFields: { output: { maxRisk: { $max: '$risk' } } } },
    {
      $set: {
        score: { $round: [{ $multiply: [{ $divide: ['$risk', '$maxRisk'] }, 100] }, 0] },
      },
    },
    {
      $lookup: {
        from: 'roads',
        localField: '_id',
        foreignField: '_id',
        as: 'road',
      },
    },
    { $unwind: '$road' },
    {
      $project: {
        _id: 0,
        roadId: '$_id',
        label: { $ifNull: ['$road.label', '$road.name'] },
        score: 1,
        incidents: 1,
        fatal: 1,
        injury: 1,
        lat: {
          $arrayElemAt: [
            {
              $cond: [
                { $eq: ['$road.geometry.type', 'Point'] },
                '$road.geometry.coordinates',
                { $arrayElemAt: ['$road.geometry.coordinates', 0] },
              ],
            },
            1,
          ],
        },
        lng: {
          $arrayElemAt: [
            {
              $cond: [
                { $eq: ['$road.geometry.type', 'Point'] },
                '$road.geometry.coordinates',
                { $arrayElemAt: ['$road.geometry.coordinates', 0] },
              ],
            },
            0,
          ],
        },
      },
    },
    { $sort: { score: -1, incidents: -1 } },
    { $limit: query.limit },
  ]).toArray();
}

async function getSummary(db, query) {
  const [summary] = await db.collection('incidents').aggregate([
    { $match: publicStatusMatch(query) },
    ...responseTimeStages(),
    {
      $group: {
        _id: null,
        incidents: { $sum: 1 },
        killed: { $sum: { $ifNull: ['$casualties.killed', 0] } },
        injured: { $sum: { $ifNull: ['$casualties.injured', 0] } },
        avgResponseMin: { $avg: '$responseMin' },
      },
    },
    { $project: { _id: 0, incidents: 1, killed: 1, injured: 1, avgResponseMin: { $ifNull: ['$avgResponseMin', 0] } } },
  ]).toArray();
  return summary || { incidents: 0, killed: 0, injured: 0, avgResponseMin: 0 };
}

async function getNearby(db, query) {
  const { lng, lat, radius } = query;
  const incidents = await db.collection('incidents').aggregate([
    {
      $geoNear: {
        near: { type: 'Point', coordinates: [lng, lat] },
        distanceField: 'distM',
        maxDistance: radius,
        spherical: true,
        query: publicStatusMatch(query),
      },
    },
    { $limit: 50 },
    { $project: { ...PUBLIC_PROJECTION, distM: 1 } },
  ]).toArray();
  return incidents.map(removeHistoryActors);
}

async function getIncident(db, code) {
  const [incident] = await db.collection('incidents').aggregate([
    { $match: { code, status: { $in: PUBLIC_STATUSES } } },
    { $limit: 1 },
    {
      $lookup: {
        from: 'roads',
        localField: 'roadId',
        foreignField: '_id',
        pipeline: [{ $project: { _id: 0, label: 1, name: 1 } }],
        as: 'road',
      },
    },
    {
      $lookup: {
        from: 'areas',
        let: { id: '$areaId' },
        pipeline: [
          { $match: { $expr: { $eq: ['$_id', '$$id'] }, level: 'taluka' } },
          { $project: { _id: 0, name: 1 } },
        ],
        as: 'taluka',
      },
    },
    {
      $project: {
        reportedBy: 0,
        'statusHistory.by': 0,
      },
    },
    {
      $set: {
        roadLabel: { $ifNull: [{ $first: '$road.label' }, { $first: '$road.name' }] },
        talukaName: { $first: '$taluka.name' },
      },
    },
    { $unset: ['road', 'taluka'] },
  ]).toArray();

  return incident ? removeHistoryActors(incident) : null;
}

module.exports = {
  getIncidents,
  getHeatmap,
  getLive,
  getHotspots,
  getSummary,
  getNearby,
  getIncident,
};
