import { api } from './dashboard';

export async function getReportTypes(options = {}) {
  const response = await api.get('/api/reports/types', { signal: options.signal });
  return response.data;
}

export async function getReportPreview(params, options = {}) {
  const response = await api.post('/api/reports/preview', params, { signal: options.signal });
  return response.data;
}

export async function generateReport(params, options = {}) {
  return api.post('/api/reports/generate', params, {
    responseType: 'blob',
    signal: options.signal,
  });
}

export async function getReportHistory(page, pageSize = 10, options = {}) {
  const response = await api.get('/api/reports/history', {
    params: { page, pageSize },
    signal: options.signal,
  });
  return response.data;
}

export async function downloadReportHistory(id, options = {}) {
  return api.get(`/api/reports/history/${encodeURIComponent(id)}/download`, {
    responseType: 'blob',
    signal: options.signal,
  });
}

export async function deleteReportHistory(id) {
  await api.delete(`/api/reports/history/${encodeURIComponent(id)}`);
}
