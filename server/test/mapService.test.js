const test = require('node:test');
const assert = require('node:assert/strict');
const { ObjectId } = require('mongodb');
const mapService = require('../services/mapService');
const createMapController = require('../controllers/mapController');

const AREA_ID = '507f1f77bcf86cd799439011';

test('viewport response is public GeoJSON and casts filter values', async () => {
  let match;
  let projection;
  let requestedLimit;
  const document = {
    code: 'INC-1',
    type: 'crash',
    severity: 'fatal',
    status: 'approved',
    location: { type: 'Point', coordinates: [68.36, 25.39] },
    occurredAt: new Date('2026-11-16T12:00:00.000Z'),
    locationName: 'Main Road',
    cause: 'overspeeding',
    vehicles: [{ type: 'motorcycle', count: 1 }],
    casualties: { killed: 1, injured: 0 },
    impact: { delayMin: 12 },
    reportedBy: new ObjectId(),
  };
  const db = {
    collection() {
      return {
        countDocuments: async (filter) => {
          match = filter;
          return 3214;
        },
        find(filter, options) {
          match = filter;
          projection = options.projection;
          return {
            sort() { return this; },
            limit(value) { requestedLimit = value; return this; },
            async toArray() { return [document]; },
          };
        },
      };
    },
  };

  const result = await mapService.getIncidents(db, {
    bbox: '68.1,25.1,68.6,25.7',
    limit: 2000,
    from: '2026-11-01',
    to: '2026-11-16',
    severity: ['fatal'],
    areaId: AREA_ID,
  });

  assert.equal(result.type, 'FeatureCollection');
  assert.equal(result.total, 3214);
  assert.equal(result.returned, 1);
  assert.equal(requestedLimit, 2000);
  assert.ok(match.areaId instanceof ObjectId);
  assert.ok(match.occurredAt.$gte instanceof Date);
  assert.ok(match.occurredAt.$lt instanceof Date);
  assert.deepEqual(match.location.$geoWithin.$geometry.coordinates[0][0], [68.1, 25.1]);
  assert.equal(projection.reportedBy, undefined);
  assert.equal(result.features[0].properties.delayMin, 12);
  assert.equal('reportedBy' in result.features[0].properties, false);
});

test('live results strip history actors and limit to public statuses', async () => {
  let query;
  let projection;
  const db = {
    collection() {
      return {
        find(filter, options) {
          query = filter;
          projection = options.projection;
          return {
            sort() { return this; },
            limit(value) { assert.equal(value, 200); return this; },
            async toArray() {
              return [{
                code: 'INC-2',
                statusHistory: [{ status: 'pending', at: new Date(), by: new ObjectId() }],
              }];
            },
          };
        },
      };
    },
  };
  const result = await mapService.getLive(db, {
    since: '2026-11-16T12:00:00.000Z',
    severity: [],
  });

  assert.deepEqual(query.status.$in, ['approved', 'dispatched', 'resolved']);
  assert.ok(query.updatedAt.$gt instanceof Date);
  assert.equal(projection.reportedBy, undefined);
  assert.deepEqual(result.incidents[0].statusHistory, [{ status: 'pending', at: result.incidents[0].statusHistory[0].at }]);
  assert.ok(result.serverTime instanceof Date);
});

test('summary pipeline applies ObjectId and date filters and computes response minutes', async () => {
  let pipeline;
  const db = {
    collection() {
      return {
        aggregate(value) {
          pipeline = value;
          return { toArray: async () => [] };
        },
      };
    },
  };
  await mapService.getSummary(db, {
    from: '2026-11-01',
    to: '2026-11-16',
    severity: [],
    areaId: AREA_ID,
  });

  assert.ok(pipeline[0].$match.areaId instanceof ObjectId);
  assert.ok(pipeline[0].$match.occurredAt.$gte instanceof Date);
  assert.ok(pipeline[0].$match.occurredAt.$lt instanceof Date);
  assert.ok(pipeline.some((stage) => stage.$addFields?.responseMin?.$cond?.[1]?.$dateDiff));
});

test('nearby queries start with geoNear and strip status-history actors', async () => {
  let pipeline;
  const db = {
    collection() {
      return {
        aggregate(value) {
          pipeline = value;
          return {
            toArray: async () => [{
              code: 'INC-3',
              reportedBy: new ObjectId(),
              statusHistory: [{ status: 'approved', at: new Date(), by: new ObjectId() }],
            }],
          };
        },
      };
    },
  };
  const incidents = await mapService.getNearby(db, {
    lng: 68.36,
    lat: 25.39,
    radius: 500,
    severity: [],
  });

  assert.deepEqual(pipeline[0].$geoNear.near.coordinates, [68.36, 25.39]);
  assert.equal(pipeline[0].$geoNear.maxDistance, 500);
  assert.equal(pipeline[0].$geoNear.spherical, true);
  assert.equal(pipeline[1].$limit, 50);
  assert.equal('reportedBy' in pipeline[2].$project, false);
  assert.equal('by' in incidents[0].statusHistory[0], false);
});

test('incident detail projection excludes reporter and status-history actors', async () => {
  let pipeline;
  const db = {
    collection() {
      return {
        aggregate(value) {
          pipeline = value;
          return { toArray: async () => [] };
        },
      };
    },
  };
  await mapService.getIncident(db, 'INC-4');
  const projection = pipeline.find((stage) => stage.$project)?.$project;
  assert.equal(projection.reportedBy, 0);
  assert.equal(projection['statusHistory.by'], 0);
  assert.ok(pipeline.some((stage) => stage.$lookup?.from === 'roads'));
  assert.ok(pipeline.some((stage) => stage.$lookup?.from === 'areas'));
});

test('invalid map query returns a clear 400 without reaching the database', async () => {
  const controller = createMapController({});
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await controller.getIncidents({ query: { bbox: '1,2,3' } }, response, assert.fail);
  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /bbox/);
});
