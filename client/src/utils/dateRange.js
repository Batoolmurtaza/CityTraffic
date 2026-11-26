export function shiftDate(value, amount) {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + amount)).toISOString().slice(0, 10);
}

export function dateString(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function formatDateDisplay(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('en-PK', {
    timeZone: 'Asia/Karachi',
    dateStyle: 'medium',
  }).format(new Date(`${value.slice(0, 10)}T00:00:00+05:00`));
}

export function readDateRange(params) {
  return {
    from: params.get('from') || '',
    to: params.get('to') || '',
  };
}

export function readIncidentFilters(params) {
  return {
    ...readDateRange(params),
    severity: (params.get('severity') || '').split(',').filter(Boolean),
    type: params.get('type') || '',
    areaId: params.get('areaId') || '',
    weather: params.get('weather') || '',
    vehicle: params.get('vehicle') || '',
  };
}
