import { api } from './dashboard';

export async function getQueue(params, options = {}) {
  const response = await api.get('/api/queue', { params, signal: options.signal });
  return response.data;
}

export async function getQueueIncident(id, options = {}) {
  const response = await api.get(`/api/queue/${encodeURIComponent(id)}`, {
    signal: options.signal,
  });
  return response.data;
}

export async function transitionQueueIncident(id, values) {
  const response = await api.post(
    `/api/queue/${encodeURIComponent(id)}/transition`,
    values,
  );
  return response.data;
}
