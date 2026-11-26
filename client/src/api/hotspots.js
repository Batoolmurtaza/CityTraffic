import { api } from './dashboard';

function hotspotParams(filters = {}) {
  return {
    from: filters.from || undefined,
    to: filters.to || undefined,
    severity: filters.severity?.length ? filters.severity.join(',') : undefined,
    type: filters.type || undefined,
    areaId: filters.areaId || undefined,
    weather: filters.weather || undefined,
    vehicle: filters.vehicle || undefined,
    hourFrom: filters.hourFrom,
    hourTo: filters.hourTo,
    wF: filters.wF,
    wI: filters.wI,
    wP: filters.wP,
    minIncidents: filters.minIncidents,
  };
}

export function getHotspots(filters, options = {}) {
  return api.get('/api/hotspots', { params: { ...hotspotParams(filters), level: filters.level, q: filters.q || undefined, sort: filters.sort, order: filters.order, page: filters.page, pageSize: filters.pageSize }, signal: options.signal }).then((response) => response.data);
}

export function getHotspotSummary(filters, options = {}) {
  return api.get('/api/hotspots/summary', { params: { ...hotspotParams(filters), level: filters.level }, signal: options.signal }).then((response) => response.data);
}

export function getHotspotGeo(filters, options = {}) {
  return api.get('/api/hotspots/geo', { params: { ...hotspotParams(filters), level: filters.level, limit: 50 }, signal: options.signal }).then((response) => response.data);
}

export function getHotspotDetail(level, id, filters, options = {}) {
  return api.get(`/api/hotspots/${encodeURIComponent(level)}/${encodeURIComponent(id)}/detail`, { params: hotspotParams(filters), signal: options.signal }).then((response) => response.data);
}

export function downloadHotspotCsv(filters) {
  return api.get('/api/hotspots/export.csv', { params: { ...hotspotParams(filters), level: filters.level, sort: filters.sort, order: filters.order }, responseType: 'blob' }).then((response) => {
    const url = window.URL.createObjectURL(response.data);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `hotspots-${filters.to || new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.URL.revokeObjectURL(url);
  });
}
