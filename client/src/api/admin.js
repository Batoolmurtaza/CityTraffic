import { api } from './dashboard';

export async function getAdminAreas() {
  const response = await api.get('/api/admin/areas');
  return response.data;
}

export async function startOsmImport(id) {
  const response = await api.post(`/api/admin/areas/${encodeURIComponent(id)}/osm-import`);
  return response.data;
}

export async function getAdminAudit(params) {
  const response = await api.get('/api/admin/audit', { params });
  return response.data;
}
