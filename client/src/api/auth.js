import { api } from './dashboard';

export async function login(values) {
  const response = await api.post('/api/auth/login', values);
  return response.data.user;
}

export async function register(values) {
  const response = await api.post('/api/auth/register', values);
  return response.data.user;
}

export async function getCurrentUser() {
  const response = await api.get('/api/auth/me');
  return response.data.user;
}

export function safeNextPath(value) {
  if (
    typeof value !== 'string'
    || !value.startsWith('/')
    || value.startsWith('//')
    || value.includes('\\')
  ) {
    return '/dashboard';
  }
  try {
    const destination = new URL(value, window.location.origin);
    if (destination.origin !== window.location.origin) return '/dashboard';
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return '/dashboard';
  }
}

export async function logout() {
  await api.post('/api/auth/logout');
}
