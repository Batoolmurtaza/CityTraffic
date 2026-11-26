const REPORTS = Object.freeze([
  {
    key: 'monthly_summary',
    label: 'Monthly summary',
    description: 'Period KPIs, severity, taluka, hourly patterns, causes and leading hotspots.',
    formats: ['pdf'],
    sections: [
      { key: 'kpis', label: 'Key metrics' },
      { key: 'severity', label: 'Incidents by severity' },
      { key: 'taluka', label: 'Incidents by taluka' },
      { key: 'hour', label: 'Incidents by hour' },
      { key: 'causes', label: 'Top causes' },
      { key: 'hotspots', label: 'Top hotspots' },
    ],
  },
  {
    key: 'hotspot_ranking',
    label: 'Hotspot ranking',
    description: 'The 25 highest-risk roads and junctions with scores, levels and trends.',
    formats: ['pdf', 'csv'],
    sections: [
      { key: 'ranking', label: 'Road and junction ranking' },
      { key: 'methodology', label: 'How the score is calculated' },
    ],
  },
  {
    key: 'response_times',
    label: 'Response times',
    description: 'Dispatch response statistics and breakdowns by taluka, department and time band.',
    formats: ['pdf', 'csv'],
    sections: [
      { key: 'overall', label: 'Overall response statistics' },
      { key: 'taluka', label: 'By taluka' },
      { key: 'department', label: 'By assigned department' },
      { key: 'timeBand', label: 'By time of day' },
    ],
  },
  {
    key: 'cause_casualty_analysis',
    label: 'Cause and casualty analysis',
    description: 'Killed and injured by cause, vehicle type and hour, with incident shares.',
    formats: ['pdf', 'csv'],
    sections: [
      { key: 'shares', label: 'Incident shares' },
      { key: 'causes', label: 'By cause' },
      { key: 'vehicles', label: 'By vehicle type' },
      { key: 'hour', label: 'By hour' },
    ],
  },
  {
    key: 'incident_register',
    label: 'Incident register',
    description: 'A filtered incident register, limited to 50,000 rows.',
    formats: ['csv'],
    sections: [],
  },
]);

const REPORT_BY_KEY = new Map(REPORTS.map((report) => [report.key, report]));

function getReport(key) {
  return REPORT_BY_KEY.get(key);
}

module.exports = { REPORTS, getReport };
