const TIMEZONE = 'Asia/Karachi';

const SEVERITIES = ['fatal', 'injury', 'property'];
const INCIDENT_TYPES = ['crash', 'breakdown', 'closure', 'waterlogging', 'stray_animal'];

const DATASETS = {
  incidents: {
    key: 'incidents',
    label: 'Incidents',
    description: 'Public incidents with location, casualty and impact fields.',
    formats: ['csv', 'json'],
    columns: [
      { key: 'code', label: 'Code', type: 'text' },
      { key: 'occurredAt', label: 'Occurred at (Asia/Karachi)', type: 'text' },
      { key: 'type', label: 'Type', type: 'text' },
      { key: 'severity', label: 'Severity', type: 'text' },
      { key: 'status', label: 'Status', type: 'text' },
      { key: 'locationName', label: 'Location', type: 'text' },
      { key: 'taluka', label: 'Taluka', type: 'text' },
      { key: 'road', label: 'Road', type: 'text' },
      { key: 'cause', label: 'Cause', type: 'text' },
      { key: 'vehicles', label: 'Vehicles', type: 'text' },
      { key: 'killed', label: 'Killed', type: 'number' },
      { key: 'injured', label: 'Injured', type: 'number' },
      { key: 'delayMin', label: 'Delay (min)', type: 'number' },
      { key: 'lanesBlocked', label: 'Lanes blocked', type: 'number' },
      { key: 'congestionKm', label: 'Congestion (km)', type: 'number' },
      { key: 'durationMin', label: 'Duration (min)', type: 'number' },
      { key: 'weather', label: 'Weather', type: 'text' },
    ],
    pipeline(match) {
      return [
        { $match: match },
        { $lookup: { from: 'areas', localField: 'areaId', foreignField: '_id', as: 'areaDoc' } },
        { $lookup: { from: 'roads', localField: 'roadId', foreignField: '_id', as: 'roadDoc' } },
        {
          $project: {
            _id: 0,
            code: { $ifNull: ['$code', ''] },
            occurredAt: 1,
            type: { $ifNull: ['$type', ''] },
            severity: { $ifNull: ['$severity', ''] },
            status: 1,
            locationName: { $ifNull: ['$locationName', ''] },
            taluka: { $ifNull: [{ $arrayElemAt: ['$areaDoc.name', 0] }, ''] },
            road: { $ifNull: [{ $arrayElemAt: ['$roadDoc.name', 0] }, ''] },
            cause: { $ifNull: ['$cause', ''] },
            vehicles: {
              $reduce: {
                input: { $ifNull: ['$vehicles', []] },
                initialValue: '',
                in: {
                  $concat: [
                    '$$value',
                    { $cond: [{ $eq: ['$$value', ''] }, '', '; '] },
                    { $ifNull: ['$$this.type', ''] },
                    ' x',
                    { $toString: { $ifNull: ['$$this.count', 0] } },
                  ],
                },
              },
            },
            killed: { $ifNull: ['$casualties.killed', 0] },
            injured: { $ifNull: ['$casualties.injured', 0] },
            delayMin: { $ifNull: ['$impact.delayMin', 0] },
            lanesBlocked: { $ifNull: ['$impact.lanesBlocked', 0] },
            congestionKm: { $ifNull: ['$impact.congestionKm', 0] },
            durationMin: { $ifNull: ['$impact.durationMin', 0] },
            weather: { $ifNull: ['$weather.condition', ''] },
          },
        },
        { $sort: { occurredAt: 1, code: 1 } },
      ];
    },
  },
  hotspots: {
    key: 'hotspots',
    label: 'Hotspots',
    description: 'Road-level incident counts and normalized risk scores.',
    formats: ['csv', 'json'],
    columns: [
      { key: 'road', label: 'Road', type: 'text' },
      { key: 'taluka', label: 'Taluka', type: 'text' },
      { key: 'incidents', label: 'Incidents', type: 'number' },
      { key: 'fatal', label: 'Fatal', type: 'number' },
      { key: 'injury', label: 'Injury', type: 'number' },
      { key: 'riskScore', label: 'Risk score', type: 'number' },
    ],
    pipeline(match) {
      return [
        { $match: { ...match, roadId: { $type: 'objectId' } } },
        { $lookup: { from: 'roads', localField: 'roadId', foreignField: '_id', as: 'roadDoc' } },
        { $unwind: '$roadDoc' },
        { $lookup: { from: 'areas', localField: 'areaId', foreignField: '_id', as: 'areaDoc' } },
        {
          $group: {
            _id: '$roadId',
            road: { $first: '$roadDoc.name' },
            taluka: { $first: { $ifNull: [{ $arrayElemAt: ['$areaDoc.name', 0] }, ''] } },
            incidents: { $sum: 1 },
            fatal: { $sum: { $cond: [{ $eq: ['$severity', 'fatal'] }, 1, 0] } },
            injury: { $sum: { $cond: [{ $eq: ['$severity', 'injury'] }, 1, 0] } },
            property: { $sum: { $cond: [{ $eq: ['$severity', 'property'] }, 1, 0] } },
          },
        },
        { $sort: { incidents: -1, road: 1 } },
      ];
    },
  },
  hourly: {
    key: 'hourly',
    label: 'Hourly',
    description: 'Incident counts by local hour and weekday.',
    formats: ['csv', 'json'],
    columns: [
      { key: 'hour', label: 'Hour (Asia/Karachi)', type: 'number' },
      { key: 'weekday', label: 'Weekday', type: 'text' },
      { key: 'incidents', label: 'Incidents', type: 'number' },
      { key: 'fatal', label: 'Fatal', type: 'number' },
      { key: 'injury', label: 'Injury', type: 'number' },
    ],
    pipeline(match) {
      return [
        { $match: match },
        {
          $group: {
            _id: {
              hour: { $hour: { date: '$occurredAt', timezone: TIMEZONE } },
              weekday: { $dayOfWeek: { date: '$occurredAt', timezone: TIMEZONE } },
            },
            incidents: { $sum: 1 },
            fatal: { $sum: { $cond: [{ $eq: ['$severity', 'fatal'] }, 1, 0] } },
            injury: { $sum: { $cond: [{ $eq: ['$severity', 'injury'] }, 1, 0] } },
          },
        },
        {
          $project: {
            _id: 0,
            hour: '$_id.hour',
            weekday: {
              $arrayElemAt: [
                { $literal: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] },
                { $subtract: ['$_id.weekday', 1] },
              ],
            },
            incidents: 1,
            fatal: 1,
            injury: 1,
            sortWeekday: '$_id.weekday',
          },
        },
        { $sort: { sortWeekday: 1, hour: 1 } },
        { $project: { sortWeekday: 0 } },
      ];
    },
  },
};

module.exports = { DATASETS, SEVERITIES, INCIDENT_TYPES, TIMEZONE };
