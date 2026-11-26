import { api } from './dashboard';

export async function getAlertSubscriptions() {
  const response = await api.get('/api/alerts/subscriptions');
  return response.data;
}

export async function createAlertSubscription(values) {
  const response = await api.post('/api/alerts/subscriptions', values);
  return response.data;
}

export async function updateAlertSubscription(id, values) {
  const response = await api.patch(`/api/alerts/subscriptions/${encodeURIComponent(id)}`, values);
  return response.data;
}

export async function deleteAlertSubscription(id) {
  await api.delete(`/api/alerts/subscriptions/${encodeURIComponent(id)}`);
}

export async function getAlertNotifications(limit = 30) {
  const response = await api.get('/api/alerts/notifications', { params: { limit } });
  return response.data;
}

export async function markAllAlertsSeen() {
  const response = await api.post('/api/alerts/seen');
  return response.data;
}
