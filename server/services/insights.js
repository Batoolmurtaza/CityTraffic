const CAUSE_TITLES = {
  no_helmet: 'Helmet enforcement and awareness',
  overspeeding: 'Speed limit signage, speed breakers or enforcement',
  waterlogging: 'Drainage clearing before monsoon',
  stray_animals: 'Stray animal control',
  signal_violation: 'Signal timing and enforcement',
  wrong_side: 'Median barriers and enforcement',
  overloading: 'Weigh checks for trucks',
};

function getSuggestions(summary, byCause = [], byHour = []) {
  const suggestions = [];
  const causeMap = new Map(byCause.map((item) => [item.cause, item.count]));
  for (const [cause, title] of Object.entries(CAUSE_TITLES)) {
    const count = causeMap.get(cause) || 0;
    if (count > 0) {
      suggestions.push({
        title,
        reason: `${count} incident${count === 1 ? '' : 's'} recorded with this cause`,
        priority: count >= 3 ? 'High' : 'Medium',
      });
    }
  }

  const peakCount = byHour.slice(17, 21).reduce((sum, hour) => sum + (hour.risk || hour.count || 0), 0);
  const totalRiskCount = byHour.reduce((sum, hour) => sum + (hour.risk || hour.count || 0), 0);
  if (peakCount > 0 && totalRiskCount > 0 && peakCount / totalRiskCount >= 0.25) {
    suggestions.push({
      title: 'Deploy patrols in the evening peak',
      reason: `${peakCount} of ${totalRiskCount} hourly risk units occur from 17:00-20:59`,
      priority: 'High',
    });
  }

  if (summary.incidents > 0) {
    const severe = summary.fatal + summary.injury;
    if (severe / summary.incidents > 0.30) {
      suggestions.push({
        title: 'Priority review',
        reason: `${severe} of ${summary.incidents} incidents (${Math.round(severe / summary.incidents * 100)}%) are fatal or injury severity`,
        priority: 'High',
      });
    }
  }
  return suggestions;
}

module.exports = { getSuggestions };
