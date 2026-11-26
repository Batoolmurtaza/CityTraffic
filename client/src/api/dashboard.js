import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  withCredentials: true,
});

export async function getDashboard(filters, options = {}) {
  const params = {
    from: filters.from || undefined,
    to: filters.to || undefined,
    severity: filters.severity.length ? filters.severity.join(',') : undefined,
    type: filters.type || undefined,
    areaId: filters.areaId || undefined,
    weather: filters.weather || undefined,
    vehicle: filters.vehicle || undefined,
  };
  const response = await api.get('/api/dashboard', { params, signal: options.signal });
  return response.data;
}

export async function getAreas(options = {}) {
  const response = await api.get('/api/areas', {
    params: { level: 'taluka', withGeometry: options.withGeometry || undefined },
    signal: options.signal,
  });
  return response.data;
}

export async function getRoads(options = {}) {
  const response = await api.get('/api/roads', {
    params: { areaId: options.areaId || undefined },
    signal: options.signal,
  });
  return response.data;
}

export async function getDateRange() {
  const response = await api.get('/api/meta/date-range');
  return response.data;
}

function mapParams(filters = {}) {
  return {
    from: filters.from || undefined,
    to: filters.to || undefined,
    severity: filters.severity?.length ? filters.severity.join(',') : undefined,
    type: filters.type || undefined,
    areaId: filters.areaId || undefined,
    weather: filters.weather || undefined,
    vehicle: filters.vehicle || undefined,
  };
}

export async function getMapIncidents(filters, bbox, options = {}) {
  const response = await api.get('/api/map/incidents', {
    params: { ...mapParams(filters), bbox, limit: 2000 },
    signal: options.signal,
  });
  return response.data;
}

export async function getMapHeatmap(filters, options = {}) {
  const response = await api.get('/api/map/heatmap', {
    params: mapParams(filters),
    signal: options.signal,
  });
  return response.data;
}

export async function getMapLive(filters, since, options = {}) {
  const response = await api.get('/api/map/live', {
    params: { ...mapParams(filters), since },
    signal: options.signal,
  });
  return response.data;
}

export async function getMapHotspots(filters, options = {}) {
  const response = await api.get('/api/map/hotspots', {
    params: { ...mapParams(filters), limit: 5 },
    signal: options.signal,
  });
  return response.data;
}

export async function getMapSummary(filters, options = {}) {
  const response = await api.get('/api/map/summary', {
    params: mapParams(filters),
    signal: options.signal,
  });
  return response.data;
}

export async function getNearbyIncidents(filters, location, radius, options = {}) {
  const response = await api.get('/api/map/nearby', {
    params: {
      ...mapParams(filters),
      lng: location.lng,
      lat: location.lat,
      radius,
    },
    signal: options.signal,
  });
  return response.data;
}

export async function getIncidentDetail(code, options = {}) {
  const response = await api.get(`/api/incidents/${encodeURIComponent(code)}`, {
    signal: options.signal,
  });
  return response.data;
}
