import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import Header from './header';
import { safeNextPath } from '../api/auth';
import { useAuth } from '../context/useAuth';
import { ACCESS_TEXT } from '../constants/dashboard';

export function AuthLoadingScreen() {
  return (
    <main className="auth-loading" aria-live="polite">
      <span className="auth-loading-spinner" aria-hidden="true" />
      <span>{ACCESS_TEXT.loading}</span>
    </main>
  );
}

export function NotFoundPage() {
  return (
    <>
      <Header />
      <main className="access-page">
        <section className="auth-card" aria-labelledby="not-found-title">
          <p className="eyebrow">{ACCESS_TEXT.status404}</p>
          <h1 id="not-found-title">{ACCESS_TEXT.notFoundTitle}</h1>
          <p>{ACCESS_TEXT.notFoundMessage}</p>
          <Link className="admin-primary-button" to="/dashboard">{ACCESS_TEXT.dashboardLink}</Link>
        </section>
      </main>
    </>
  );
}

function getNextPath(location) {
  return `${location.pathname}${location.search}${location.hash}`;
}

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <AuthLoadingScreen />;
  if (!user) {
    const next = safeNextPath(getNextPath(location));
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  return children;
}

export function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth();
  const [wasAuthenticatedOnLoad] = useState(Boolean(user));
  if (loading) return <AuthLoadingScreen />;
  return wasAuthenticatedOnLoad ? <Navigate to="/dashboard" replace /> : children;
}
