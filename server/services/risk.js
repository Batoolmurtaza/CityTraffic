const WEIGHTS = Object.freeze({ wF: 5, wI: 3, wP: 1 });

const LEVELS = Object.freeze({
  CRITICAL: { label: 'Critical', colour: '#B42318', min: 75 },
  HIGH: { label: 'High', colour: '#C2410C', min: 50 },
  MEDIUM: { label: 'Medium', colour: '#8A6500', min: 25 },
  LOW: { label: 'Low', colour: '#5B6B78', min: 0 },
});

function getRiskLevel(score) {
  if (score >= 75) return LEVELS.CRITICAL;
  if (score >= 50) return LEVELS.HIGH;
  if (score >= 25) return LEVELS.MEDIUM;
  return LEVELS.LOW;
}

function calculateRisk(fatal, injury, property, weights = WEIGHTS) {
  return (fatal * weights.wF) + (injury * weights.wI) + (property * weights.wP);
}

module.exports = { WEIGHTS, LEVELS, getRiskLevel, calculateRisk };
