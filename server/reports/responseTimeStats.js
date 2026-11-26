function cleanValues(values) {
  return values
    .filter((value) => typeof value === 'number' || (typeof value === 'string' && value.trim() !== ''))
    .map(Number)
    .filter((value) => Number.isFinite(value) && value >= 0)
    .sort((a, b) => a - b);
}

function average(values) {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;
}

function median(values) {
  if (!values.length) return 0;
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
}

function percentile(values, fraction) {
  if (!values.length) return 0;
  const index = Math.max(0, Math.ceil(fraction * values.length) - 1);
  return values[index];
}

function summarizeResponseTimes(values, targetMinutes = 15) {
  const sorted = cleanValues(values);
  const withinTarget = sorted.filter((value) => value <= targetMinutes).length;
  return {
    count: sorted.length,
    average: average(sorted),
    median: median(sorted),
    p90: percentile(sorted, 0.9),
    withinTargetPercent: sorted.length ? (withinTarget / sorted.length) * 100 : 0,
    targetMinutes,
  };
}

module.exports = { summarizeResponseTimes };
