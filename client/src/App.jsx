import { Component, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute, {
  AuthLoadingScreen,
  NotFoundPage,
  PublicOnlyRoute,
} from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthProvider';
import { useAuth } from './context/useAuth';
const Dashboard = lazy(() => import('./pages/Dashboard'));
const MapPage = lazy(() => import('./pages/MapPage'));
const IncidentDetailPage = lazy(() => import('./pages/IncidentDetailPage'));
const HotspotsPage = lazy(() => import('./pages/HotspotsPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const AlertsPage = lazy(() => import('./pages/AlertsPage'));
const ExportsPage = lazy(() => import('./pages/ExportsPage'));
const QueuePage = lazy(() => import('./pages/QueuePage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));

// Keeps a crash in one page from blanking the whole app.
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Page crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="access-page">
        <section className="auth-card" role="alert">
          <h1>Something went wrong</h1>
          <p>This page hit an unexpected error. Reload to try again.</p>
          <button type="button" className="admin-primary-button" onClick={() => window.location.reload()}>
            Reload page
          </button>
        </section>
      </main>
    );
  }
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ErrorBoundary>
          <AppRoutes />
        </ErrorBoundary>
      </AuthProvider>
    </BrowserRouter>
  );
}

function AppRoutes() {
  const { loading } = useAuth();
  if (loading) return <AuthLoadingScreen />;

  return (
    <Suspense fallback={<AuthLoadingScreen />}>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/map" element={<ProtectedRoute><MapPage /></ProtectedRoute>} />
        <Route path="/incident/:code" element={<ProtectedRoute><IncidentDetailPage /></ProtectedRoute>} />
        <Route path="/hotspots" element={<ProtectedRoute><HotspotsPage /></ProtectedRoute>} />
        <Route path="/reports" element={<ProtectedRoute><ReportsPage /></ProtectedRoute>} />
        <Route path="/report" element={<ProtectedRoute><Navigate to="/reports" replace /></ProtectedRoute>} />
        <Route path="/alerts" element={<ProtectedRoute><AlertsPage /></ProtectedRoute>} />
        <Route path="/exports" element={<ProtectedRoute><ExportsPage /></ProtectedRoute>} />
        <Route path="/queue" element={<ProtectedRoute><QueuePage /></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute><AdminPage /></ProtectedRoute>} />
        <Route path="/login" element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />
        <Route path="/register" element={<PublicOnlyRoute><RegisterPage /></PublicOnlyRoute>} />
        <Route path="*" element={<ProtectedRoute><NotFoundPage /></ProtectedRoute>} />
      </Routes>
    </Suspense>
  );
}

export default App;
