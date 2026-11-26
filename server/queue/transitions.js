const TRANSITIONS = {
  pending: {
    approved: {},
    rejected: { requiresNote: true },
  },
  approved: {
    dispatched: { requiresDept: true },
  },
  dispatched: {
    resolved: { allowsDuration: true },
  },
};

module.exports = TRANSITIONS;
