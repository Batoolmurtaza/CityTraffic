const { ObjectId } = require('mongodb');
const { calculateRisk } = require('../services/risk');
const { DATASETS, TIMEZONE } = require('./datasets');

const PUBLIC_STATUSES = ['approved', 'dispatched', 'resolved'];

function shiftDate(value, days) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function buildMatch(params) {
  const from = params.from.toISOString().slice(0, 10);
  const to = params.to.toISOString().slice(0, 10);
  const match = {
    status: { $in: PUBLIC_STATUSES },
    occurredAt: {
      $gte: new Date(`${from}T00:00:00.000+05:00`),
      $lt: new Date(`${shiftDate(to, 1)}T00:00:00.000+05:00`),
    },
  };
  if (params.severity.length) match.severity = { $in: params.severity };
  if (params.type) match.type = params.type;
  if (params.areaId) match.areaId = new ObjectId(params.areaId);
  return match;
}

function projectColumns(dataset, row) {
  return Object.fromEntries(DATASETS[dataset].columns.map(({ key }) => [key, row[key] ?? '']));
}

function toKarachiIso(value) {
  if (!(value instanceof Date)) return '';
  return `${new Date(value.getTime() + 5 * 60 * 60 * 1000).toISOString().replace(/Z$/, '')}+05:00`;
}

async function getHotspotRows(Incident, params) {
  const rows = await Incident.aggregate(DATASETS.hotspots.pipeline(buildMatch(params)))
    .allowDiskUse(true)
    .exec();
  const withRisk = rows.map((row) => ({
    ...row,
    risk: calculateRisk(row.fatal || 0, row.injury || 0, row.property || 0),
  }));
  const highestRisk = Math.max(0, ...withRisk.map((row) => row.risk));
  return withRisk
    .map((row) => ({
      road: row.road || '',
      taluka: row.taluka || '',
      incidents: row.incidents,
      fatal: row.fatal,
      injury: row.injury,
      riskScore: highestRisk ? Math.round((row.risk / highestRisk) * 100) : 0,
    }))
    .sort((left, right) => right.riskScore - left.riskScore || right.incidents - left.incidents || left.road.localeCompare(right.road));
}

async function countRows(Incident, params) {
  if (params.dataset === 'hotspots') {
    return (await getHotspotRows(Incident, params)).length;
  }
  const [result] = await Incident.aggregate([
    ...DATASETS[params.dataset].pipeline(buildMatch(params)),
    { $count: 'rowCount' },
  ]).allowDiskUse(true).exec();
  return result?.rowCount || 0;
}

async function createRowCursor(Incident, params) {
  if (params.dataset === 'hotspots') {
    const rows = await getHotspotRows(Incident, params);
    let index = 0;
    return {
      next: async () => (index < rows.length ? rows[index++] : null),
      close: async () => {},
    };
  }
  const pipeline = DATASETS[params.dataset].pipeline(buildMatch(params));
  return Incident.aggregate(pipeline)
    .allowDiskUse(true)
    .cursor({ batchSize: 500 });
}

function mapRow(dataset, row) {
  const mapped = dataset === 'incidents'
    ? { ...row, occurredAt: toKarachiIso(row.occurredAt) }
    : row;
  return projectColumns(dataset, mapped);
}

function getDatasetList() {
  return Object.values(DATASETS).map(({ key, label, description, formats, columns }) => ({
    key,
    label,
    description,
    columns: columns.map(({ key: columnKey, label: columnLabel }) => ({
      key: columnKey,
      label: columnLabel,
    })),
    formats,
  }));
}

module.exports = {
  DATASETS,
  TIMEZONE,
  buildMatch,
  countRows,
  createRowCursor,
  getDatasetList,
  mapRow,
};
