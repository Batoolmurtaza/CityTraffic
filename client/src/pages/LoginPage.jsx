import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Header from '../components/header';
import { login, safeNextPath } from '../api/auth';
import { useAuth } from '../context/useAuth';
import { AUTH_TEXT, TEXT } from '../constants/dashboard';

function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { setUser } = useAuth();
  const [values, setValues] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const next = safeNextPath(searchParams.get('next'));
  const registerUrl = searchParams.has('next')
    ? `/register?next=${encodeURIComponent(next)}`
    : '/register';

  async function submit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await login(values);
      setUser(user);
      navigate(next, { replace: true });
    } catch (requestError) {
      setError(requestError.response?.status === 403 ? AUTH_TEXT.inactive : AUTH_TEXT.loginError);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Header />
      <main className="auth-page">
        <section className="auth-card" aria-labelledby="login-title">
          <p className="eyebrow">{TEXT.cityName}</p>
          <h1 id="login-title">{AUTH_TEXT.title}</h1>
          <form className="auth-form" onSubmit={submit}>
            <label className="admin-field">
              <span>{AUTH_TEXT.email}</span>
              <input
                type="email"
                autoComplete="username"
                required
                value={values.email}
                onChange={(event) => setValues((current) => ({ ...current, email: event.target.value }))}
              />
            </label>
            <label className="admin-field">
              <span>{AUTH_TEXT.password}</span>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={values.password}
                onChange={(event) => setValues((current) => ({ ...current, password: event.target.value }))}
              />
            </label>
            {location.state?.notice && (
              <p className="admin-notice" aria-live="polite">{location.state.notice}</p>
            )}
            {error && <p className="admin-error" aria-live="assertive">{error}</p>}
            <button type="submit" className="admin-primary-button" disabled={loading}>
              {loading ? AUTH_TEXT.signingIn : AUTH_TEXT.signIn}
            </button>
            <p className="auth-account-link">
              {AUTH_TEXT.noAccount}
            </p>
            <Link className="admin-secondary-button auth-create-account" to={registerUrl}>
              {AUTH_TEXT.createAccount}
            </Link>
          </form>
        </section>
      </main>
    </>
  );
}

export default LoginPage;
