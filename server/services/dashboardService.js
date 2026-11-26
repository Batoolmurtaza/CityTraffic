const { ObjectId } = require('mongodb');

const TIMEZONE = 'Asia/Karachi';
const PUBLIC_STATUSES = ['approved', 'dispatched', 'resolved'];
const DAY_MS = 24 * 60 * 60 * 1000;

function dateToKarachiDate(date) {
  return new Date(date.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function shiftDate(value, days) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function karachiMidnight(value) {
  return new Date(`${value}T00:00:00.000+05:00`);
}

function getFilters(query) {
  const match = { status: { $in: PUBLIC_STATUSES } };
  if (query.severity.length) match.severity = { $in: query.severity };
  if (query.type) match.type = query.type;
  if (query.areaId) match.areaId = new ObjectId(query.areaId);
  if (query.weather) match['weather.condition'] = query.weather;
  if (query.vehicle) match['vehicles.type'] = query.vehicle;
  return match;
}

async function getDefaultEndDate(incidents) {
  const latest = await incidents.find(
    { status: { $in: PUBLIC_STATUSES }, occurredAt: { $type: 'date' } },
    { projection: { _id: 0, occurredAt: 1 } },
  ).sort({ occurredAt: -1 }).limit(1).next();

  return latest ? dateToKarachiDate(latest.occurredAt) : dateToKarachiDate(new Date());
}

async function resolveRange(incidents, query) {
  let to = query.to;
  if (!to) {
    to = await getDefaultEndDate(incidents);
    if (query.from && to < query.from) to = query.from;
  }

  const from = query.from || shiftDate(to, -29);
  const dayCount = Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
  ) + 1;
  const prevFrom = shiftDate(from, -dayCount);
  const prevTo = shiftDate(from, -1);

  return {
    from,
    to,
    fromDate: karachiMidnight(from),
    toExclusive: karachiMidnight(shiftDate(to, 1)),
    prevFrom,
    prevTo,
    prevFromDate: karachiMidnight(prevFrom),
    prevToExclusive: karachiMidnight(from),
  };
}

function emptyKpi() {
  return {
    incidents: 0,
    killed: 0,
    injured: 0,
    avgDelayMin: 0,
    avgResponseMin: 0,
  };
}

function responseTimeStages() {
  return [
    {
      $addFields: {
        pendingEntry: {
          $first: {
            $filter: {
              input: { $ifNull: ['$statusHistory', []] },
              as: 'entry',
              cond: { $eq: ['$$entry.status', 'pending'] },
            },
          },
        },
        dispatchedEntry: {
          $first: {
            $filter: {
              input: { $ifNull: ['$statusHistory', []] },
              as: 'entry',
              cond: { $eq: ['$$entry.status', 'dispatched'] },
            },
          },
        },
      },
    },
    {
      $addFields: {
        responseMin: {
          $cond: [
            {
              $and: [
                { $ne: [{ $ifNull: ['$pendingEntry.at', null] }, null] },
                { $ne: [{ $ifNull: ['$dispatchedEntry.at', null] }, null] },
              ],
            },
            {
              $dateDiff: {
                startDate: '$pendingEntry.at',
                endDate: '$dispatchedEntry.at',
                unit: 'minute',
              },
            },
            null,
          ],
        },
      },
    },
  ];
}

async function getKpis(incidents, filters, range) {
  const rows = await incidents.aggregate([
    {
      $match: {
        ...filters,
        occurredAt: { $gte: range.prevFromDate, $lt: range.toExclusive },
      },
    },
    ...responseTimeStages(),
    {
      $group: {
        _id: {
          $cond: [
            { $gte: ['$occurredAt', range.fromDate] },
            'current',
            'previous',
          ],
        },
        incidents: { $sum: 1 },
        killed: { $sum: { $ifNull: ['$casualties.killed', 0] } },
        injured: { $sum: { $ifNull: ['$casualties.injured', 0] } },
        avgDelayMin: { $avg: '$impact.delayMin' },
        avgResponseMin: { $avg: '$responseMin' },
      },
    },
  ]).toArray();

  const result = { current: emptyKpi(), previous: emptyKpi() };
  for (const row of rows) {
    result[row._id] = {
      incidents: row.incidents,
      killed: row.killed,
      injured: row.injured,
      avgDelayMin: row.avgDelayMin || 0,
      avgResponseMin: row.avgResponseMin || 0,
    };
  }
  return result;
}

async function getCharts(incidents, filters, range) {
  const [result] = await incidents.aggregate([
    {
      $match: {
        ...filters,
        occurredAt: { $gte: range.fromDate, $lt: range.toExclusive },
      },
    },
    {
      $facet: {
        byHour: [
          {
            $group: {
              _id: { $hour: { date: '$occurredAt', timezone: TIMEZONE } },
              count: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ],
        byWeekday: [
          {
            $group: {
              _id: { $dayOfWeek: { date: '$occurredAt', timezone: TIMEZONE } },
              count: { $sum: 1 },
            },
          },
        ],
        byCause: [
          { $match: { cause: { $type: 'string' } } },
          { $group: { _id: '$cause', count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } },
        ],
      },
    },
  ]).toArray();

  const hours = new Map((result?.byHour || []).map((row) => [row._id, row.count]));
  const weekdays = new Map(
    (result?.byWeekday || []).map((row) => [(row._id + 5) % 7, row.count]),
  );

  return {
    byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, count: hours.get(hour) || 0 })),
    byWeekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, index) => ({
      day,
      count: weekdays.get(index) || 0,
    })),
    byCause: (result?.byCause || []).map((row) => ({ cause: row._id, count: row.count })),
  };
}

async function getMonthly(incidents, filters) {
  return incidents.aggregate([
    { $match: { ...filters, occurredAt: { $type: 'date' } } },
    {
      $group: {
        _id: { $dateTrunc: { date: '$occurredAt', unit: 'month', timezone: TIMEZONE } },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        month: { $dateToString: { date: '$_id', format: '%Y-%m', timezone: TIMEZONE } },
        count: 1,
      },
    },
  ]).toArray();
}

async function getDashboard(db, query) {
  const incidents = db.collection('incidents');
  const [range, filters] = await Promise.all([
    resolveRange(incidents, query),
    Promise.resolve(getFilters(query)),
  ]);
  const [kpis, charts, monthly] = await Promise.all([
    getKpis(incidents, filters, range),
    getCharts(incidents, filters, range),
    getMonthly(incidents, filters),
  ]);

  return {
    range: {
      from: range.from,
      to: range.to,
      prevFrom: range.prevFrom,
      prevTo: range.prevTo,
    },
    kpis,
    ...charts,
    monthly,
  };
}

async function getAreas(db, level, withGeometry = false) {
  return db.collection('areas')
    .find({ level }, { projection: withGeometry ? { name: 1, boundary: 1 } : { name: 1 } })
    .sort({ name: 1 })
    .toArray();
}

async function getRoads(db, areaId) {
  const query = areaId ? { areaId } : {};
  return db.collection('roads')
    .find(query, { projection: { name: 1, label: 1, areaId: 1 } })
    .sort({ name: 1, label: 1 })
    .toArray();
}

async function getDateRange(db) {
  const [range] = await db.collection('incidents').aggregate([
    { $match: { status: { $in: PUBLIC_STATUSES }, occurredAt: { $type: 'date' } } },
    {
      $group: {
        _id: null,
        min: { $min: '$occurredAt' },
        max: { $max: '$occurredAt' },
      },
    },
  ]).toArray();

  return {
    min: range ? dateToKarachiDate(range.min) : null,
    max: range ? dateToKarachiDate(range.max) : null,
  };
}

module.exports = {
  getDashboard,
  getAreas,
  getRoads,
  getDateRange,
  getFilters,
  responseTimeStages,
};
