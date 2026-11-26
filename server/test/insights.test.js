const test = require('node:test');
const assert = require('node:assert/strict');
const { getSuggestions } = require('../services/insights');

test('insight rules include actual cause counts and evening peak concentration', () => {
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, risk: hour >= 17 && hour <= 20 ? 10 : 1 }));
  const insights = getSuggestions(
    { incidents: 20, fatal: 7, injury: 1 },
    [{ cause: 'no_helmet', count: 5 }, { cause: 'overspeeding', count: 4 }],
    hours,
  );
  assert.ok(insights.some((item) => item.title === 'Helmet enforcement and awareness' && item.reason.includes('5')));
  assert.ok(insights.some((item) => item.title === 'Deploy patrols in the evening peak'));
  assert.ok(insights.some((item) => item.title === 'Priority review'));
});
