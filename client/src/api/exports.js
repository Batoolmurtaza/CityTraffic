import { api } from './dashboard';

function exportParams(params) {
  return {
    dataset: params.dataset,
    format: params.format,
    from: params.from,
    to: params.to,
    areaId: params.areaId || undefined,
    severity: params.severity?.length ? params.severity.join(',') : undefined,
    type: params.type || undefined,
  };
}

export async function getExportDatasets(options = {}) {
  const response = await api.get('/api/exports/datasets', { signal: options.signal });
  return response.data;
}

export async function getExportCount(params, options = {}) {
  const response = await api.get('/api/exports/count', {
    params: exportParams(params),
    signal: options.signal,
  });
  return response.data;
}

export async function downloadExport(params, options = {}) {
  return api.get('/api/exports/download', {
    params: exportParams(params),
    responseType: 'blob',
    signal: options.signal,
  });
}

export async function getExportHistory(page, pageSize = 10, options = {}) {
  const response = await api.get('/api/exports/history', {
    params: { page, pageSize },
    signal: options.signal,
  });
  return response.data;
}

export async function deleteExportHistory(id) {
  await api.delete(`/api/exports/history/${encodeURIComponent(id)}`);
}
