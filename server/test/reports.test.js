const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeResponseTimes } = require('../reports/responseTimeStats');
const { escapeCsvCell, csvLine } = require('../reports/csv');
const { reportRequestSchema } = require('../reports/validation');

test('response-time statistics handle even samples and an inclusive target', () => {
  assert.deepEqual(summarizeResponseTimes([1, 2, 3, 4], 2), {
    count: 4,
    average: 2.5,
    median: 2.5,
    p90: 4,
    withinTargetPercent: 50,
    targetMinutes: 2,
  });
});

test('response-time statistics discard invalid values and handle empty samples', () => {
  assert.deepEqual(summarizeResponseTimes([null, -1, Infinity, '3']), {
    count: 1,
    average: 3,
    median: 3,
    p90: 3,
    withinTargetPercent: 100,
    targetMinutes: 15,
  });
  assert.deepEqual(summarizeResponseTimes([]), {
    count: 0,
    average: 0,
    median: 0,
    p90: 0,
    withinTargetPercent: 0,
    targetMinutes: 15,
  });
});

test('CSV escaping quotes delimiters and neutralizes formula-leading cells', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell(' @SUM(A1)'), "' @SUM(A1)");
  assert.equal(escapeCsvCell('a,"b"\nc'), '"a,""b""\nc"');
  assert.equal(csvLine(['value', '=1+1']), "value,'=1+1\r\n");
});

test('report request validation coerces dates and numbers and rejects unsupported formats', () => {
  const parsed = reportRequestSchema.safeParse({
    type: 'response_times',
    from: '2026-10-18',
    to: '2026-11-16',
    format: 'csv',
    severity: 'fatal,injury',
    targetMinutes: '20',
  });
  assert.equal(parsed.success, true);
  assert.ok(parsed.data.from instanceof Date);
  assert.equal(parsed.data.targetMinutes, 20);
  assert.deepEqual(parsed.data.severity, ['fatal', 'injury']);

  const unsupported = reportRequestSchema.safeParse({
    type: 'monthly_summary',
    from: '2026-10-18',
    to: '2026-11-16',
    format: 'csv',
  });
  assert.equal(unsupported.success, false);

  const invalidDate = reportRequestSchema.safeParse({
    type: 'monthly_summary',
    from: null,
    to: '2026-11-16',
    format: 'pdf',
  });
  assert.equal(invalidDate.success, false);
});
