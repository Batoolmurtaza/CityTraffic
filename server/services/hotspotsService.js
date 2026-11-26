const { ObjectId } = require('mongodb');
const { WEIGHTS, getRiskLevel, calculateRisk } = require('./risk');
const { getSuggestions } = require('./insights');

const TIMEZONE = 'Asia/Karachi';
const PUBLIC_STATUSES = ['approved', 'dispatched', 'resolved'];
const DAY_MS = 24 * 60 * 60 * 1000;
const cache = new Map();

function cacheGet(key) { const item = cache.get(key); if (item && Date.now() - item.at < 60000) return item.value; cache.delete(key); return null; }
function cacheSet(key, value) { cache.set(key, { at: Date.now(), value }); }
function shiftDate(value, days) {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
function dateToKarachiDate(date) { return new Date(date.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10); }
function karachiMidnight(value) { return new Date(`${value}T00:00:00.000+05:00`); }

async function resolveRange(incidents, query) {
  const latest = await incidents.find(
    { status: { $in: PUBLIC_STATUSES }, occurredAt: { $type: 'date' } },
    { projection: { _id: 0, occurredAt: 1 } },
  ).sort({ occurredAt: -1 }).limit(1).next();
  const max = latest ? dateToKarachiDate(latest.occurredAt) : dateToKarachiDate(new Date());
  let to = query.to || max;
  if (query.from && to < query.from) to = query.from;
  const from = query.from || shiftDate(to, -29);
  const count = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  return {
    from, to,
    fromDate: karachiMidnight(from),
    toExclusive: karachiMidnight(shiftDate(to, 1)),
    prevFromDate: karachiMidnight(shiftDate(from, -count)),
    prevToExclusive: karachiMidnight(from),
  };
}

function hourMatch(query) {
  if (query.hourFrom == null || query.hourTo == null) return null;
  const start = query.hourFrom;
  const end = query.hourTo;
  const hour = { $hour: { date: '$occurredAt', timezone: TIMEZONE } };
  return start <= end
    ? { $and: [{ $gte: [hour, start] }, { $lte: [hour, end] }] }
    : { $or: [{ $gte: [hour, start] }, { $lte: [hour, end] }] };
}

function filtersMatch(query) {
  const match = { status: { $in: PUBLIC_STATUSES }, occurredAt: { $type: 'date' } };
  if (query.severity?.length) match.severity = { $in: query.severity };
  if (query.type) match.type = query.type;
  if (query.areaId) match.areaId = new ObjectId(query.areaId);
  if (query.weather) match['weather.condition'] = query.weather;
  if (query.vehicle) match['vehicles.type'] = query.vehicle;
  return match;
}

function grouping(level) {
  if (level === 'segment') return {
    key: '$roadId', label: '$road.label', levelLabel: '"Segment"', roadLookup: true,
  };
  if (level === 'corridor') return { key: '$road.name', label: '$road.name', levelLabel: '"Corridor"', roadLookup: true };
  if (level === 'junction') return {
    key: '$roadId', label: '$road.label', levelLabel: '"Junction"', roadLookup: true, junctionOnly: true,
  };
  if (level === 'locality') return { key: '$localityId', label: '$area.name', levelLabel: '"Locality"', areaLookup: true };
  return { key: '$zoneId', label: '$area.name', levelLabel: '"Zone"', areaLookup: true };
}

function roadCoordinate(position) {
  return {
    $arrayElemAt: [
      {
        $cond: [
          { $eq: ['$road.geometry.type', 'Point'] },
          '$road.geometry.coordinates',
          { $arrayElemAt: ['$road.geometry.coordinates', 0] },
        ],
      },
      position,
    ],
  };
}

async function aggregateList(db, query, limitOverride) {
  const incidents = db.collection('incidents');
  const range = await resolveRange(incidents, query);
  const base = filtersMatch(query);
  const weights = {
    wF: query.wF ?? WEIGHTS.wF,
    wI: query.wI ?? WEIGHTS.wI,
    wP: query.wP ?? WEIGHTS.wP,
  };
  const hour = hourMatch(query);
  const periodMatch = {
    ...base,
    occurredAt: { $gte: range.prevFromDate, $lt: range.toExclusive },
  };
  const config = grouping(query.level || 'segment');
  const pipeline = [{ $match: periodMatch }];
  if (hour) pipeline.push({ $match: { $expr: hour } });
  if (query.q?.trim()) {
    const escaped = query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Label search is applied after key lookup/grouping where possible.
  }

  if (config.roadLookup) {
    pipeline.push({ $lookup: { from: 'roads', localField: 'roadId', foreignField: '_id', as: 'road' } });
    pipeline.push({ $unwind: '$road' });
    if (config.junctionOnly) pipeline.push({ $match: { 'road.type': 'junction' } });
    else pipeline.push({ $match: { 'road.type': { $ne: 'junction' } } });
    pipeline.push({
      $lookup: { from: 'areas', localField: 'road.areaId', foreignField: '_id', as: 'areaDoc' },
    });
    pipeline.push({ $unwind: { path: '$areaDoc', preserveNullAndEmptyArrays: true } });
  } else if (config.areaLookup) {
    pipeline.push({
      $lookup: { from: 'areas', localField: config.key === '$localityId' ? 'localityId' : 'zoneId', foreignField: '_id', as: 'areaDoc' },
    });
    pipeline.push({ $unwind: { path: '$areaDoc', preserveNullAndEmptyArrays: true } });
  }

  pipeline.push({
    $group: {
      _id: { key: config.key, period: { $cond: [{ $gte: ['$occurredAt', range.fromDate] }, 'current', 'previous'] } },
      label: { $first: config.label },
      area: { $first: { $ifNull: ['$areaDoc.name', '$area'] } },
      locality: { $first: { $ifNull: ['$areaDoc.name', '$locationName'] } },
      incidents: { $sum: 1 },
      fatal: { $sum: { $cond: [{ $eq: ['$severity', 'fatal'] }, 1, 0] } },
      injury: { $sum: { $cond: [{ $eq: ['$severity', 'injury'] }, 1, 0] } },
      property: { $sum: { $cond: [{ $eq: ['$severity', 'property'] }, 1, 0] } },
      killed: { $sum: { $ifNull: ['$casualties.killed', 0] } },
      injured: { $sum: { $ifNull: ['$casualties.injured', 0] } },
      lng: { $first: roadCoordinate(0) },
      lat: { $first: roadCoordinate(1) },
    },
  });
  pipeline.push({
    $group: {
      _id: '$_id.key',
      label: { $first: '$label' },
      area: { $first: '$area' },
      locality: { $first: '$locality' },
      lat: { $first: '$lat' },
      lng: { $first: '$lng' },
      current: { $first: { $cond: [{ $eq: ['$_id.period', 'current'] }, '$$ROOT', null] } },
      previous: { $first: { $cond: [{ $eq: ['$_id.period', 'previous'] }, '$$ROOT', null] } },
    },
  });
  pipeline.push({
    $set: {
      currentIncidents: { $ifNull: ['$current.incidents', 0] },
      prevIncidents: { $ifNull: ['$previous.incidents', 0] },
      fatal: { $ifNull: ['$current.fatal', 0] },
      injury: { $ifNull: ['$current.injury', 0] },
      property: { $ifNull: ['$current.property', 0] },
      killed: { $ifNull: ['$current.killed', 0] },
      injured: { $ifNull: ['$current.injured', 0] },
      risk: {
        $add: [
          { $multiply: [{ $ifNull: ['$current.fatal', 0] }, weights.wF] },
          { $multiply: [{ $ifNull: ['$current.injury', 0] }, weights.wI] },
          { $multiply: [{ $ifNull: ['$current.property', 0] }, weights.wP] },
        ],
      },
      prevRisk: {
        $add: [
          { $multiply: [{ $ifNull: ['$previous.fatal', 0] }, weights.wF] },
          { $multiply: [{ $ifNull: ['$previous.injury', 0] }, weights.wI] },
          { $multiply: [{ $ifNull: ['$previous.property', 0] }, weights.wP] },
        ],
      },
    },
  });
  pipeline.push({ $match: { currentIncidents: { $gte: query.minIncidents ?? 3 } } });
  pipeline.push({
    $setWindowFields: { output: { maxRisk: { $max: '$risk', window: { documents: ['unbounded', 'unbounded'] } } } },
  });
  pipeline.push({
    $set: {
      score: { $cond: [{ $eq: ['$maxRisk', 0] }, 0, { $round: [{ $multiply: [{ $divide: ['$risk', '$maxRisk'] }, 100] }] }] },
    },
  });
  pipeline.push({
    $set: {
      trendPct: {
        $cond: [
          { $eq: ['$prevRisk', 0] }, null,
          { $round: [{ $multiply: [{ $divide: [{ $subtract: ['$risk', '$prevRisk'] }, '$prevRisk'] }, 100] }] },
        ],
      },
    },
  });
  pipeline.push({
    $project: {
      _id: 0, id: { $toString: '$_id' }, label: 1, area: 1, locality: 1,
      level: { $literal: query.level || 'segment' },
      incidents: '$currentIncidents', fatal: 1, injury: 1, property: 1, killed: 1, injured: 1,
      risk: 1, prevRisk: 1, trendPct: 1, score: 1, lat: 1, lng: 1,
    },
  });
  pipeline.push({ $set: { level_label: { $literal: '' } } });
  if (query.q?.trim()) {
    const escaped = query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    pipeline.push({ $match: { label: { $regex: escaped, $options: 'i' } } });
  }

  const sortField = { score: 'score', incidents: 'incidents', fatal: 'fatal', trend: 'trendPct' }[query.sort || 'score'];
  pipeline.push({ $sort: { [sortField]: query.order === 'asc' ? 1 : -1, label: 1 } });
  pipeline.push({ $facet: {
    items: [{ $skip: ((query.page || 1) - 1) * (query.pageSize || 10) }, { $limit: limitOverride || query.pageSize || 10 }],
    total: [{ $count: 'count' }],
    maxRisk: [{ $sort: { risk: -1 } }, { $limit: 1 }, { $project: { _id: 0, risk: 1 } }],
  } });
  const [result] = await incidents.aggregate(pipeline).toArray();
  let items = result?.items || [];
  items = items.map((item) => {
    const level = getRiskLevel(item.score);
    return { ...item, level_label: level.label, levelColour: level.colour };
  });
  const maxRisk = result?.maxRisk?.[0]?.risk || items.reduce((max, item) => Math.max(max, item.risk), 0);
  return {
    items,
    total: result?.total?.[0]?.count || 0,
    page: query.page || 1,
    pageSize: limitOverride || query.pageSize || 10,
    maxRisk,
    range: { from: range.from, to: range.to, prevFrom: shiftDate(range.from, -Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / DAY_MS) - 1), prevTo: shiftDate(range.from, -1) },
  };
}

async function getList(db, query) {
  const key = `list:${JSON.stringify(query)}`;
  const cached = cacheGet(key); if (cached) return cached;
  const result = await aggregateList(db, query);
  cacheSet(key, result);
  return result;
}

async function getSummary(db, query) {
  const key = `summary:${JSON.stringify(query)}`;
  const cached = cacheGet(key); if (cached) return cached;
  const result = await aggregateList(db, { ...query, level: 'segment', sort: 'score', order: 'desc', page: 1, pageSize: 5000 });
  const highestRisk = [...result.items].sort((a, b) => b.score - a.score)[0] || null;
  const mostFatalities = [...result.items].sort((a, b) => b.killed - a.killed || b.injury - a.injury)[0] || null;
  const fastest = result.items.filter((item) => item.prevRisk >= 5).sort((a, b) => (b.trendPct ?? -Infinity) - (a.trendPct ?? -Infinity))[0] || null;
  const output = {
    highestRisk: highestRisk ? { label: highestRisk.label, value: highestRisk.score, id: highestRisk.id } : null,
    mostFatalities: mostFatalities ? { label: mostFatalities.label, value: mostFatalities.killed, id: mostFatalities.id } : null,
    fastestRising: fastest ? { label: fastest.label, value: fastest.trendPct, id: fastest.id } : null,
  };
  cacheSet(key, output);
  return output;
}

async function getGeo(db, query) {
  const key = `geo:${JSON.stringify(query)}`;
  const cached = cacheGet(key); if (cached) return cached;
  const result = await aggregateList(db, { ...query, sort: 'score', order: 'desc', page: 1, pageSize: query.limit || 50 });
  const items = result.items.slice(0, query.limit || 50).map(({ id, label, score, lat, lng }) => ({ id, label, score, lat, lng }));
  cacheSet(key, items);
  return items;
}

async function getDetail(db, level, id, query) {
  const result = await aggregateList(db, { ...query, level, sort: 'score', order: 'desc', page: 1, pageSize: 5000 });
  const summary = result.items.find((item) => item.id === id);
  if (!summary) return { summary: null, byHour: [], byWeekday: [], byCause: [], byVehicle: [], weekly: [], recent: [], insights: [] };

  const incidents = db.collection('incidents');
  const range = await resolveRange(incidents, query);
  const base = filtersMatch(query);
  const match = { ...base, occurredAt: { $gte: range.fromDate, $lt: range.toExclusive } };
  const hour = hourMatch(query); if (hour) Object.assign(match, { $expr: hour });
  let keyMatch = {};
  if (level === 'segment' || level === 'junction') keyMatch.roadId = new ObjectId(id);
  if (level === 'corridor') {
    keyMatch.roadId = { $in: await db.collection('roads').distinct('_id', { name: id }) };
  }
  if (level === 'locality') keyMatch.localityId = new ObjectId(id);
  if (level === 'zone') keyMatch.zoneId = new ObjectId(id);
  Object.assign(match, keyMatch);

  const [hourRows, weekdayRows, causeRows, vehicleRows, weeklyRows, recent] = await Promise.all([
    incidents.aggregate([
      { $match: match },
      { $group: { _id: { $hour: { date: '$occurredAt', timezone: TIMEZONE } }, fatal: { $sum: { $cond: [{ $eq: ['$severity', 'fatal'] }, 1, 0] } }, injury: { $sum: { $cond: [{ $eq: ['$severity', 'injury'] }, 1, 0] } }, property: { $sum: { $cond: [{ $eq: ['$severity', 'property'] }, 1, 0] } } } },
    ]).toArray(),
    incidents.aggregate([{ $match: match }, { $group: { _id: { $dayOfWeek: { date: '$occurredAt', timezone: TIMEZONE } }, count: { $sum: 1 } } }]).toArray(),
    incidents.aggregate([{ $match: { ...match, cause: { $type: 'string' } } }, { $group: { _id: '$cause', count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }]).toArray(),
    incidents.aggregate([{ $match: match }, { $unwind: '$vehicles' }, { $group: { _id: '$vehicles.type', count: { $sum: '$vehicles.count' } } }, { $sort: { count: -1, _id: 1 } }]).toArray(),
    incidents.aggregate([{ $match: match }, { $group: { _id: { $dateTrunc: { date: '$occurredAt', unit: 'week', timezone: TIMEZONE } }, incidents: { $sum: 1 }, fatal: { $sum: { $cond: [{ $eq: ['$severity', 'fatal'] }, 1, 0] } }, injury: { $sum: { $cond: [{ $eq: ['$severity', 'injury'] }, 1, 0] } }, property: { $sum: { $cond: [{ $eq: ['$severity', 'property'] }, 1, 0] } } } }, { $sort: { _id: 1 } }, { $limit: 12 }]).toArray(),
    incidents.find(match, { projection: { _id: 0, code: 1, type: 1, severity: 1, occurredAt: 1, locationName: 1 } }).sort({ occurredAt: -1 }).limit(10).toArray(),
  ]);
  const weights = { wF: query.wF ?? WEIGHTS.wF, wI: query.wI ?? WEIGHTS.wI, wP: query.wP ?? WEIGHTS.wP };
  const hourMap = new Map(hourRows.map((row) => [row._id, calculateRisk(row.fatal, row.injury, row.property, weights)]));
  const byHour = Array.from({ length: 24 }, (_, hourIndex) => ({ hour: hourIndex, risk: hourMap.get(hourIndex) || 0 }));
  const weekdayMap = new Map(weekdayRows.map((row) => [(row._id + 5) % 7, row.count]));
  const byWeekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, index) => ({ day, count: weekdayMap.get(index) || 0 }));
  const byCause = causeRows.map((row) => ({ cause: row._id, count: row.count }));
  const byVehicle = vehicleRows.map((row) => ({ type: row._id, count: row.count }));
  const weekly = weeklyRows.map((row) => ({
    weekStart: row._id,
    risk: calculateRisk(row.fatal, row.injury, row.property, weights),
    incidents: row.incidents,
  }));
  return {
    summary,
    byHour,
    byWeekday,
    byCause,
    byVehicle,
    weekly,
    recent,
    insights: getSuggestions(summary, byCause, byHour),
  };
}

function escapeCsv(value) {
  if (value == null) return '';
  const text = String(value).replace(/^\s*[=+\-@]/, (match) => `'${match}`);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function streamCsv(db, query, res) {
  const result = await aggregateList(db, { ...query, page: 1, pageSize: 5000 });
  const date = result.range.to || new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="hotspots-${date}.csv"`);
  res.write('\uFEFF');
  const headers = ['id', 'label', 'area', 'locality', 'level', 'incidents', 'fatal', 'injury', 'property', 'killed', 'injured', 'risk', 'score', 'level_label', 'prevRisk', 'trendPct', 'lat', 'lng'];
  res.write(headers.join(',') + '\r\n');
  for (const item of result.items) res.write(headers.map((header) => escapeCsv(item[header])).join(',') + '\r\n');
  res.end();
}

module.exports = {
  getList,
  getSummary,
  getGeo,
  getDetail,
  streamCsv,
  escapeCsv,
  resolveRange,
  hourMatch,
  calculateRisk,
};
