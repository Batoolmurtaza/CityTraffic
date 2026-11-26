const test = require('node:test');
const assert = require('node:assert/strict');
const createHotspotsController = require('../controllers/hotspotsController');
const hotspotsService = require('../services/hotspotsService');

function response() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('summary, geo, and CSV query schemas reject invalid input with 400', async () => {
  const controller = createHotspotsController({});
  const cases = [
    [controller.getSummary, { from: 'not-a-date' }],
    [controller.getGeo, { limit: '201' }],
    [controller.getCsv, { from: 'not-a-date' }],
  ];

  for (const [handler, query] of cases) {
    const res = response();
    await handler({ query }, res, assert.fail);
    assert.equal(res.statusCode, 400);
    assert.ok(res.body.error);
  }
});

test('detail rejects non-ObjectId ids for ObjectId-backed levels', async () => {
  const controller = createHotspotsController({});
  const res = response();

  await controller.getDetail({
    params: { level: 'segment', id: 'not-an-object-id' },
    query: {},
  }, res, assert.fail);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /ObjectId/);
});

test('all hotspot endpoints coerce numeric query-string filters', async () => {
  const methods = ['getList', 'getSummary', 'getGeo', 'getDetail', 'streamCsv'];
  const originals = Object.fromEntries(methods.map((name) => [name, hotspotsService[name]]));
  let received;
  for (const name of methods) {
    hotspotsService[name] = async (_db, query) => {
      received = query;
      return query;
    };
  }
  hotspotsService.getDetail = async (_db, _level, _id, query) => {
    received = query;
    return query;
  };

  try {
    const controller = createHotspotsController({});
    const filters = {
      from: '2026-10-18',
      to: '2026-11-16',
      hourFrom: '17',
      hourTo: '20',
      wF: '5',
      wI: '3',
      wP: '1',
      minIncidents: '3',
      level: 'segment',
    };
    const cases = [
      [controller.getList, { ...filters, page: '2', pageSize: '10' }, {}, { page: 2, pageSize: 10 }],
      [controller.getSummary, filters],
      [controller.getGeo, { ...filters, limit: '50' }, {}, { limit: 50 }],
      [controller.getDetail, filters, { level: 'segment', id: '507f1f77bcf86cd799439011' }],
      [controller.getCsv, filters],
    ];

    for (const [handler, query, params = {}, expected = {}] of cases) {
      await handler({ query, params }, response(), assert.fail);
      for (const name of ['hourFrom', 'hourTo', 'wF', 'wI', 'wP', 'minIncidents']) {
        assert.equal(typeof received[name], 'number', `${name} should be coerced`);
      }
      for (const [name, value] of Object.entries(expected)) {
        assert.equal(received[name], value, `${name} should be coerced`);
      }
    }

    assert.equal(received.from, '2026-10-18');
    assert.equal(received.to, '2026-11-16');
  } finally {
    for (const name of methods) hotspotsService[name] = originals[name];
  }
});

test('hour filtering requires both bounds and supports overnight ranges', () => {
  assert.equal(hotspotsService.hourMatch({ hourFrom: 22 }), null);
  assert.equal(hotspotsService.hourMatch({ hourTo: 5 }), null);

  const overnight = hotspotsService.hourMatch({ hourFrom: 22, hourTo: 5 });
  assert.ok(overnight.$or);
  assert.equal(overnight.$or[0].$gte[0].$hour.timezone, 'Asia/Karachi');
});
