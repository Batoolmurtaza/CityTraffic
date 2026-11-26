import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/dashboard';
import { getCurrentUser, safeNextPath } from '../api/auth';
import { AuthContext } from './authContext';

let initialUserRequest;

function loadInitialUser() {
  if (!initialUserRequest) {
    initialUserRequest = getCurrentUser().catch(() => null);
  }
  return initialUserRequest;
}

function isPublicAuthRequest(config) {
  try {
    const url = new URL(config?.url || '', config?.baseURL || window.location.origin);
    return ['/api/auth/login', '/api/auth/register', '/api/auth/me'].includes(url.pathname);
  } catch {
    return false;
  }
}

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    loadInitialUser()
      .then((currentUser) => {
        if (active) setUser(currentUser);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const interceptorId = api.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response?.status === 401 && !isPublicAuthRequest(error.config)) {
          setUser(null);
          const currentPath = safeNextPath(
            `${window.location.pathname}${window.location.search}${window.location.hash}`,
          );
          navigate(`/login?next=${encodeURIComponent(currentPath)}`, { replace: true });
        }
        return Promise.reject(error);
      },
    );
    return () => api.interceptors.response.eject(interceptorId);
  }, [navigate]);

  const value = useMemo(() => ({ user, setUser, loading }), [user, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
