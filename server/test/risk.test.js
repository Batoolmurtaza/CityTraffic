const test = require('node:test');
const assert = require('node:assert/strict');
const { WEIGHTS, getRiskLevel, calculateRisk } = require('../services/risk');

test('risk level helper uses the shared boundaries', () => {
  assert.equal(getRiskLevel(75).label, 'Critical');
  assert.equal(getRiskLevel(50).label, 'High');
  assert.equal(getRiskLevel(25).label, 'Medium');
  assert.equal(getRiskLevel(24).label, 'Low');
});

test('risk uses fatal injury and property weights', () => {
  assert.equal(calculateRisk(2, 3, 4, WEIGHTS), 23);
  assert.equal(calculateRisk(1, 1, 1, { wF: 2, wI: 2, wP: 2 }), 6);
});
