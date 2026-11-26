const { ObjectId } = require('mongodb');
const dashboardService = require('../services/dashboardService');
const hotspotsService = require('../services/hotspotsService');
const { WEIGHTS, getRiskLevel } = require('../services/risk');
const { summarizeResponseTimes } = require('./responseTimeStats');
const { getReport } = require('./registry');

const TIMEZONE = 'Asia/Karachi';
const PUBLIC_STATUSES = ['approved', 'dispatched', 'resolved'];
const MAX_REGISTER_ROWS = 50000;

function shiftDate(value, days) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function karachiMidnight(value) {
  return new Date(`${value}T00:00:00.000+05:00`);
}

function getRange(params) {
  const from = params.from.toISOString().slice(0, 10);
  const to = params.to.toISOString().slice(0, 10);
  return {
    from,
    to,
    fromDate: karachiMidnight(from),
    toExclusive: karachiMidnight(shiftDate(to, 1)),
  };
}

function getMatch(params, range = getRange(params)) {
  const match = {
    status: { $in: PUBLIC_STATUSES },
    occurredAt: { $gte: range.fromDate, $lt: range.toExclusive },
  };
  if (params.severity?.length) match.severity = { $in: params.severity };
  if (params.areaId) match.areaId = new ObjectId(params.areaId);
  return match;
}

function table(title, columns, rows) {
  return { title, columns: columns.map(([key, label]) => ({ key, label })), rows };
}

function getSelectedSections(params, sections) {
  if (params.sections === undefined) return sections;
  const selected = new Set(params.sections);
  return sections.filter((section) => selected.has(section.key));
}

function percentChange(current, previous) {
  if (!previous) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function makeBaseData(params, areaName) {
  const report = getReport(params.type);
  return {
    type: params.type,
    format: params.format,
    title: params.title || report.label,
    preparedFor: params.preparedFor || '',
    notes: params.notes || '',
    from: params.from.toISOString().slice(0, 10),
    to: params.to.toISOString().slice(0, 10),
    areaName,
    severity: params.severity,
    rowCount: 0,
    sections: [],
    csvColumns: [],
    csvRows: [],
  };
}

async function getAreaName(db, areaId) {
  if (!areaId) return '';
  const area = await db.collection('areas').findOne(
    { _id: new ObjectId(areaId) },
    { projection: { name: 1 } },
  );
  return area?.name || '';
}

async function getMonthlySummary(db, params, data) {
  const range = getRange(params);
  const match = getMatch(params, range);
  const bySeverityPromise = db.collection('incidents').aggregate([
    { $match: match },
    { $group: { _id: { $ifNull: ['$severity', 'Unknown'] }, incidents: { $sum: 1 } } },
    { $sort: { incidents: -1, _id: 1 } },
  ]).toArray();
  const byTalukaPromise = db.collection('incidents').aggregate([
    { $match: match },
    { $lookup: { from: 'areas', localField: 'areaId', foreignField: '_id', as: 'area' } },
    { $set: { taluka: { $ifNull: [{ $first: '$area.name' }, 'Unknown'] } } },
    { $group: { _id: '$taluka', incidents: { $sum: 1 } } },
    { $sort: { incidents: -1, _id: 1 } },
  ]).toArray();
  const [dashboard, severityRows, talukaRows, segments, junctions] = await Promise.all([
    dashboardService.getDashboard(db, {
      from: range.from,
      to: range.to,
      severity: params.severity,
      areaId: params.areaId,
    }),
    bySeverityPromise,
    byTalukaPromise,
    hotspotsService.getList(db, {
      from: range.from,
      to: range.to,
      severity: params.severity,
      areaId: params.areaId,
      level: 'segment',
      minIncidents: 3,
      wF: WEIGHTS.wF,
      wI: WEIGHTS.wI,
      wP: WEIGHTS.wP,
      sort: 'score',
      order: 'desc',
      page: 1,
      pageSize: 25,
    }),
    hotspotsService.getList(db, {
      from: range.from,
      to: range.to,
      severity: params.severity,
      areaId: params.areaId,
      level: 'junction',
      minIncidents: 3,
      wF: WEIGHTS.wF,
      wI: WEIGHTS.wI,
      wP: WEIGHTS.wP,
      sort: 'score',
      order: 'desc',
      page: 1,
      pageSize: 25,
    }),
  ]);
  const rankedHotspots = [...segments.items, ...junctions.items]
    .sort((left, right) => right.score - left.score || right.incidents - left.incidents)
    .slice(0, 10)
    .map((item) => ({
      location: item.label,
      incidents: item.incidents,
      score: item.score,
      level: item.level_label,
      trend: item.trendPct === null ? '—' : `${item.trendPct > 0 ? '+' : ''}${item.trendPct}%`,
    }));
  const current = dashboard.kpis.current;
  const previous = dashboard.kpis.previous;
  const kpis = [
    { key: 'incidents', label: 'Incidents', value: current.incidents, change: percentChange(current.incidents, previous.incidents) },
    { key: 'fatalities', label: 'Fatalities', value: current.killed, change: percentChange(current.killed, previous.killed) },
    { key: 'injuries', label: 'Injuries', value: current.injured, change: percentChange(current.injured, previous.injured) },
    { key: 'response', label: 'Average response time (min)', value: Number(current.avgResponseMin.toFixed(1)), change: percentChange(current.avgResponseMin, previous.avgResponseMin) },
    { key: 'delay', label: 'Average delay (min)', value: Number(current.avgDelayMin.toFixed(1)), change: percentChange(current.avgDelayMin, previous.avgDelayMin) },
  ];
  const all = [
    {
      key: 'kpis',
      title: 'Key metrics',
      tables: [table('Key metrics', [['metric', 'Metric'], ['value', 'Current'], ['change', 'Change vs previous period']], kpis.map((item) => ({
        metric: item.label,
        value: item.value,
        change: item.change === null
          ? 'n/a'
          : `${item.change > 0 ? '+' : ''}${item.change.toFixed(1)}%`,
      })))],
    },
    {
      key: 'severity',
      title: 'Incidents by severity',
      tables: [table('Incidents by severity', [['severity', 'Severity'], ['incidents', 'Incidents']], severityRows.map((row) => ({
        severity: row._id,
        incidents: row.incidents,
      })))],
    },
    {
      key: 'taluka',
      title: 'Incidents by taluka',
      tables: [table('Incidents by taluka', [['taluka', 'Taluka'], ['incidents', 'Incidents']], talukaRows.map((row) => ({
        taluka: row._id,
        incidents: row.incidents,
      })))],
    },
    {
      key: 'hour',
      title: 'Incidents by hour (Asia/Karachi)',
      chart: { data: dashboard.byHour.map((item) => ({ label: `${String(item.hour).padStart(2, '0')}:00`, value: item.count })) },
    },
    {
      key: 'causes',
      title: 'Top causes',
      tables: [table('Top causes', [['cause', 'Cause'], ['incidents', 'Incidents']], dashboard.byCause.slice(0, 5).map((item) => ({
        cause: item.cause,
        incidents: item.count,
      })))],
    },
    {
      key: 'hotspots',
      title: 'Top hotspots',
      tables: [table('Top hotspots', [
        ['location', 'Road / junction'],
        ['incidents', 'Incidents'],
        ['score', 'Score'],
        ['level', 'Risk level'],
        ['trend', 'Trend'],
      ], rankedHotspots)],
    },
  ];
  data.sections = getSelectedSections(params, all);
  data.kpis = data.sections.some((section) => section.key === 'kpis') ? kpis : [];
  data.charts = [{ key: 'hour', title: 'Incidents by hour', data: dashboard.byHour }];
  data.tables = data.sections.flatMap((section) => section.tables || []);
  data.rowCount = current.incidents;
  data.incidentCount = current.incidents;
}

async function getHotspotRanking(db, params, data) {
  const range = getRange(params);
  const query = {
    from: range.from,
    to: range.to,
    severity: params.severity,
    areaId: params.areaId,
    minIncidents: 3,
    wF: WEIGHTS.wF,
    wI: WEIGHTS.wI,
    wP: WEIGHTS.wP,
    sort: 'score',
    order: 'desc',
    page: 1,
    pageSize: 25,
  };
  const [segments, junctions] = await Promise.all([
    hotspotsService.getList(db, { ...query, level: 'segment' }),
    hotspotsService.getList(db, { ...query, level: 'junction' }),
  ]);
  const rows = [...segments.items, ...junctions.items]
    .sort((left, right) => right.score - left.score || right.incidents - left.incidents)
    .slice(0, 25)
    .map((item) => ({
      kind: item.level === 'junction' ? 'Junction' : 'Road',
      location: item.label,
      incidents: item.incidents,
      fatal: item.fatal,
      injury: item.injury,
      score: item.score,
      riskLevel: item.level_label,
      trend: item.trendPct === null ? '—' : `${item.trendPct > 0 ? '+' : ''}${item.trendPct}%`,
    }));
  const rankingTable = table('Top 25 roads and junctions', [
    ['kind', 'Location type'],
    ['location', 'Road / junction'],
    ['incidents', 'Incidents'],
    ['fatal', 'Fatal'],
    ['injury', 'Injury'],
    ['score', 'Risk score'],
    ['riskLevel', 'Risk level'],
    ['trend', 'Trend'],
  ], rows);
  const sections = [
    { key: 'ranking', title: 'Road and junction ranking', tables: [rankingTable] },
    {
      key: 'methodology',
      title: 'How the score is calculated',
      text: 'Risk points = fatal incidents × 5 + injury incidents × 3 + property incidents × 1. The displayed 0–100 score is normalized against the highest-risk eligible location for the selected period, using the shared hotspot risk module.',
    },
  ];
  data.sections = getSelectedSections(params, sections);
  data.rowCount = rows.length;
  data.incidentCount = await db.collection('incidents').countDocuments(getMatch(params));
  data.csvColumns = rankingTable.columns;
  data.csvRows = params.sections === undefined || params.sections.includes('ranking') ? rows : [];
  if (params.format === 'csv') data.rowCount = data.csvRows.length;
  data.tables = data.sections.flatMap((section) => section.tables || []);
}

function responsePipeline(match) {
  return [
    { $match: match },
    {
      $set: {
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
    { $match: { 'pendingEntry.at': { $type: 'date' }, 'dispatchedEntry.at': { $type: 'date' } } },
    {
      $set: {
        responseMin: {
          $dateDiff: { startDate: '$pendingEntry.at', endDate: '$dispatchedEntry.at', unit: 'minute' },
        },
        hour: { $hour: { date: '$occurredAt', timezone: TIMEZONE } },
      },
    },
    { $match: { responseMin: { $gte: 0 } } },
    { $lookup: { from: 'areas', localField: 'areaId', foreignField: '_id', as: 'area' } },
    {
      $project: {
        _id: 0,
        responseMin: 1,
        taluka: { $ifNull: [{ $first: '$area.name' }, 'Unknown'] },
        department: { $ifNull: ['$assignedDept', 'Unassigned'] },
        hour: 1,
      },
    },
  ];
}

function summarizeGroups(rows, field, targetMinutes) {
  const groups = new Map();
  for (const row of rows) {
    const key = row[field] || 'Unknown';
    const values = groups.get(key) || [];
    values.push(row.responseMin);
    groups.set(key, values);
  }
  return [...groups.entries()].map(([key, values]) => ({
    key,
    ...summarizeResponseTimes(values, targetMinutes),
  })).sort((left, right) => left.key.localeCompare(right.key));
}

function formatResponseStats(stats) {
  return {
    ...stats,
    average: Number(stats.average.toFixed(1)),
    median: Number(stats.median.toFixed(1)),
    p90: Number(stats.p90.toFixed(1)),
    withinTargetPercent: Number(stats.withinTargetPercent.toFixed(1)),
  };
}

async function getResponseTimes(db, params, data) {
  const range = getRange(params);
  const match = getMatch(params, range);
  const rows = await db.collection('incidents').aggregate(responsePipeline(match)).toArray();
  const target = params.targetMinutes || 15;
  const overall = summarizeResponseTimes(rows.map((row) => row.responseMin), target);
  const overallFormatted = formatResponseStats(overall);
  const talukaRows = summarizeGroups(rows, 'taluka', target).map(formatResponseStats);
  const departmentRows = summarizeGroups(rows, 'department', target).map(formatResponseStats);
  const bands = rows.map((row) => ({
    ...row,
    timeBand: row.hour >= 6 && row.hour <= 11 ? 'Morning (06-11)'
      : row.hour >= 12 && row.hour <= 16 ? 'Afternoon (12-16)'
        : row.hour >= 17 && row.hour <= 20 ? 'Evening (17-20)' : 'Night (21-05)',
  }));
  const timeBandRows = summarizeGroups(bands, 'timeBand', target).map(formatResponseStats);
  const statsTable = (title, items) => table(title, [
    ['key', 'Group'],
    ['count', 'Dispatched incidents'],
    ['average', 'Average (min)'],
    ['median', 'Median (min)'],
    ['p90', '90th percentile (min)'],
    ['withinTargetPercent', `Within ${target} min (%)`],
  ], items);
  const overallTable = statsTable('Overall', [{ key: 'All', ...overallFormatted }]);
  const all = [
    {
      key: 'overall',
      title: 'Overall response statistics',
      kpis: [
        { key: 'average', label: 'Average (min)', value: overallFormatted.average.toFixed(1) },
        { key: 'median', label: 'Median (min)', value: overallFormatted.median.toFixed(1) },
        { key: 'p90', label: '90th percentile (min)', value: overallFormatted.p90.toFixed(1) },
        { key: 'withinTargetPercent', label: `Within ${target} min`, value: `${overallFormatted.withinTargetPercent.toFixed(1)}%` },
      ],
      tables: [overallTable],
    },
    { key: 'taluka', title: 'By taluka', tables: [statsTable('By taluka', talukaRows)] },
    { key: 'department', title: 'By assigned department', tables: [statsTable('By department', departmentRows)] },
    { key: 'timeBand', title: 'By time of day', tables: [statsTable('By time band', timeBandRows)] },
  ];
  data.sections = getSelectedSections(params, all);
  data.kpis = data.sections.some((section) => section.key === 'overall') ? all[0].kpis : [];
  data.tables = data.sections.flatMap((section) => section.tables || []);
  data.rowCount = overall.count;
  data.incidentCount = await db.collection('incidents').countDocuments(match);
  data.csvColumns = [
    { key: 'dimension', label: 'Breakdown' },
    ...overallTable.columns.slice(1),
  ];
  const selected = new Set(params.sections || all.map((section) => section.key));
  data.csvRows = [
    ...(selected.has('overall') ? [{ dimension: 'Overall', ...overallFormatted }] : []),
    ...(selected.has('taluka') ? talukaRows.map((row) => ({ dimension: `Taluka: ${row.key}`, ...row })) : []),
    ...(selected.has('department') ? departmentRows.map((row) => ({ dimension: `Department: ${row.key}`, ...row })) : []),
    ...(selected.has('timeBand') ? timeBandRows.map((row) => ({ dimension: `Time: ${row.key}`, ...row })) : []),
  ];
  if (params.format === 'csv') data.rowCount = data.csvRows.length;
}

async function getCauseCasualty(db, params, data) {
  const match = getMatch(params);
  const incidents = db.collection('incidents');
  const [byCause, byVehicle, byHour, [totals]] = await Promise.all([
    incidents.aggregate([
      { $match: match },
      { $group: {
        _id: { $ifNull: ['$cause', 'Unknown'] },
        incidents: { $sum: 1 },
        killed: { $sum: { $ifNull: ['$casualties.killed', 0] } },
        injured: { $sum: { $ifNull: ['$casualties.injured', 0] } },
      } },
      { $sort: { incidents: -1, _id: 1 } },
    ]).toArray(),
    incidents.aggregate([
      { $match: match },
      {
        $set: {
          vehicleTypes: {
            $setUnion: [{
              $map: {
                input: { $ifNull: ['$vehicles', []] },
                as: 'vehicle',
                in: '$$vehicle.type',
              },
            }, []],
          },
        },
      },
      { $unwind: '$vehicleTypes' },
      { $group: {
        _id: '$vehicleTypes',
        incidents: { $sum: 1 },
        killed: { $sum: { $ifNull: ['$casualties.killed', 0] } },
        injured: { $sum: { $ifNull: ['$casualties.injured', 0] } },
      } },
      { $sort: { incidents: -1, _id: 1 } },
    ]).toArray(),
    incidents.aggregate([
      { $match: match },
      { $group: {
        _id: { $hour: { date: '$occurredAt', timezone: TIMEZONE } },
        incidents: { $sum: 1 },
        killed: { $sum: { $ifNull: ['$casualties.killed', 0] } },
        injured: { $sum: { $ifNull: ['$casualties.injured', 0] } },
      } },
      { $sort: { _id: 1 } },
    ]).toArray(),
    incidents.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          incidents: { $sum: 1 },
          noHelmet: { $sum: { $cond: [{ $eq: ['$cause', 'no_helmet'] }, 1, 0] } },
          motorcycle: {
            $sum: {
              $cond: [{
                $in: [
                  'motorcycle',
                  {
                    $map: {
                      input: { $ifNull: ['$vehicles', []] },
                      as: 'vehicle',
                      in: '$$vehicle.type',
                    },
                  },
                ],
              }, 1, 0],
            },
          },
        },
      },
    ]).toArray(),
  ]);
  const incidentCount = totals?.incidents || 0;
  const shares = [
    { key: 'motorcycleShare', label: 'Motorcycle-involved incidents', value: `${incidentCount ? ((totals.motorcycle / incidentCount) * 100).toFixed(1) : '0.0'}%` },
    { key: 'noHelmetShare', label: 'Incidents with cause no_helmet', value: `${incidentCount ? ((totals.noHelmet / incidentCount) * 100).toFixed(1) : '0.0'}%` },
  ];
  const makeRows = (rows, key) => rows.map((row) => ({
    category: key === 'hour' ? `${String(row._id).padStart(2, '0')}:00` : row._id,
    incidents: row.incidents,
    killed: row.killed,
    injured: row.injured,
  }));
  const groupTable = (title, rows) => table(title, [
    ['category', 'Category'],
    ['incidents', 'Incidents'],
    ['killed', 'Killed'],
    ['injured', 'Injured'],
  ], rows);
  const all = [
    {
      key: 'shares',
      title: 'Incident shares',
      tables: [table('Incident shares', [['metric', 'Metric'], ['share', 'Share']], shares.map((item) => ({
        metric: item.label,
        share: item.value,
      })))],
    },
    { key: 'causes', title: 'Killed and injured by cause', tables: [groupTable('By cause', makeRows(byCause, 'cause'))] },
    { key: 'vehicles', title: 'Killed and injured by vehicle type', tables: [groupTable('By vehicle type', makeRows(byVehicle, 'vehicle'))] },
    { key: 'hour', title: 'Killed and injured by hour (Asia/Karachi)', tables: [groupTable('By hour', makeRows(byHour, 'hour'))] },
  ];
  data.sections = getSelectedSections(params, all);
  data.kpis = data.sections.some((section) => section.key === 'shares') ? shares : [];
  data.tables = data.sections.flatMap((section) => section.tables || []);
  data.rowCount = incidentCount;
  data.incidentCount = incidentCount;
  data.csvColumns = [
    { key: 'dimension', label: 'Breakdown' },
    { key: 'category', label: 'Category' },
    { key: 'incidents', label: 'Incidents' },
    { key: 'killed', label: 'Killed' },
    { key: 'injured', label: 'Injured' },
    { key: 'share', label: 'Share' },
  ];
  const selected = new Set(params.sections || all.map((section) => section.key));
  data.csvRows = [
    ...(incidentCount && selected.has('shares') ? [
      { dimension: 'Share', category: 'Motorcycle-involved incidents', incidents: '', killed: '', injured: '', share: shares[0].value },
      { dimension: 'Share', category: 'Incidents with cause no_helmet', incidents: '', killed: '', injured: '', share: shares[1].value },
    ] : []),
    ...(selected.has('causes') ? makeRows(byCause, 'cause').map((row) => ({ dimension: 'Cause', ...row })) : []),
    ...(selected.has('vehicles') ? makeRows(byVehicle, 'vehicle').map((row) => ({ dimension: 'Vehicle', ...row })) : []),
    ...(selected.has('hour') ? makeRows(byHour, 'hour').map((row) => ({ dimension: 'Hour', ...row })) : []),
  ];
  if (params.format === 'csv') data.rowCount = data.csvRows.length;
}

function localIsoWithOffset(value) {
  if (!(value instanceof Date)) return '';
  return `${new Date(value.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, -1)}+05:00`;
}

function mapRegisterRow(row) {
  return {
    code: row.code || '',
    occurredAt: localIsoWithOffset(row.occurredAt),
    type: row.type || '',
    severity: row.severity || '',
    status: row.status || '',
    locationName: row.locationName || '',
    taluka: row.taluka || '',
    locality: row.locality || '',
    cause: row.cause || '',
    vehicles: (row.vehicles || []).map((vehicle) => `${vehicle.type || 'unknown'} x${vehicle.count ?? 1}`).join('; '),
    killed: row.casualties?.killed || 0,
    injured: row.casualties?.injured || 0,
    delayMin: row.impact?.delayMin ?? '',
    lanesBlocked: row.impact?.lanesBlocked ?? '',
    durationMin: row.impact?.durationMin ?? '',
    weather: row.weather?.condition || '',
  };
}

const REGISTER_COLUMNS = [
  ['code', 'Code'],
  ['occurredAt', 'Occurred at (Asia/Karachi)'],
  ['type', 'Type'],
  ['severity', 'Severity'],
  ['status', 'Status'],
  ['locationName', 'Location'],
  ['taluka', 'Taluka'],
  ['locality', 'Locality'],
  ['cause', 'Cause'],
  ['vehicles', 'Vehicles'],
  ['killed', 'Killed'],
  ['injured', 'Injured'],
  ['delayMin', 'Delay (min)'],
  ['lanesBlocked', 'Lanes blocked'],
  ['durationMin', 'Duration (min)'],
  ['weather', 'Weather'],
].map(([key, label]) => ({ key, label }));

async function getIncidentRegisterPreview(db, params, data) {
  const match = getMatch(params);
  const total = await db.collection('incidents').countDocuments(match);
  const rows = await db.collection('incidents').aggregate([
    { $match: match },
    { $sort: { occurredAt: -1, _id: 1 } },
    { $limit: 10 },
    { $lookup: { from: 'areas', localField: 'areaId', foreignField: '_id', as: 'talukaArea' } },
    { $lookup: { from: 'areas', localField: 'localityId', foreignField: '_id', as: 'localityArea' } },
    {
      $project: {
        _id: 0,
        code: 1,
        occurredAt: 1,
        type: 1,
        severity: 1,
        status: 1,
        locationName: 1,
        cause: 1,
        vehicles: 1,
        casualties: 1,
        impact: 1,
        weather: 1,
        taluka: { $ifNull: [{ $first: '$talukaArea.name' }, ''] },
        locality: { $ifNull: [{ $first: '$localityArea.name' }, ''] },
      },
    },
  ]).toArray();
  data.csvColumns = REGISTER_COLUMNS;
  data.csvRows = rows.map(mapRegisterRow);
  data.previewRows = data.csvRows;
  data.rowCount = Math.min(total, MAX_REGISTER_ROWS);
  data.incidentCount = total;
  data.truncated = total > MAX_REGISTER_ROWS;
  data.sections = [];
}

async function getReportData(db, params) {
  const areaName = await getAreaName(db, params.areaId);
  const data = makeBaseData(params, areaName);
  if (params.type === 'monthly_summary') await getMonthlySummary(db, params, data);
  if (params.type === 'hotspot_ranking') await getHotspotRanking(db, params, data);
  if (params.type === 'response_times') await getResponseTimes(db, params, data);
  if (params.type === 'cause_casualty_analysis') await getCauseCasualty(db, params, data);
  if (params.type === 'incident_register') await getIncidentRegisterPreview(db, params, data);
  return data;
}

function createRegisterCursor(db, params) {
  const match = getMatch(params);
  return db.collection('incidents').aggregate([
    { $match: match },
    { $sort: { occurredAt: -1, _id: 1 } },
    { $limit: MAX_REGISTER_ROWS },
    { $lookup: { from: 'areas', localField: 'areaId', foreignField: '_id', as: 'talukaArea' } },
    { $lookup: { from: 'areas', localField: 'localityId', foreignField: '_id', as: 'localityArea' } },
    {
      $project: {
        _id: 0,
        code: 1,
        occurredAt: 1,
        type: 1,
        severity: 1,
        status: 1,
        locationName: 1,
        cause: 1,
        vehicles: 1,
        casualties: 1,
        impact: 1,
        weather: 1,
        taluka: { $ifNull: [{ $first: '$talukaArea.name' }, ''] },
        locality: { $ifNull: [{ $first: '$localityArea.name' }, ''] },
      },
    },
  ], { allowDiskUse: true, batchSize: 500 });
}

module.exports = {
  getReportData,
  createRegisterCursor,
  getMatch,
  getRange,
  mapRegisterRow,
  REGISTER_COLUMNS,
  MAX_REGISTER_ROWS,
};
