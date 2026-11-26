import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Header from '../components/header';
import { register, safeNextPath } from '../api/auth';
import { useAuth } from '../context/useAuth';
import { AUTH_TEXT, REGISTER_TEXT, TEXT } from '../constants/dashboard';

const initialValues = {
  name: '',
  email: '',
  phone: '',
  password: '',
  confirmPassword: '',
};
const fields = Object.keys(initialValues);

function validate(values) {
  const errors = {};
  const name = values.name.trim();
  const email = values.email.trim();
  const phone = values.phone.trim();

  if (name.length < 2 || name.length > 60) errors.name = REGISTER_TEXT.nameInvalid;
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = REGISTER_TEXT.emailInvalid;
  }
  if (phone && !/^(?:03\d{9}|\+923\d{9})$/.test(phone)) {
    errors.phone = REGISTER_TEXT.phoneInvalid;
  }
  if (values.password.length < 8 || values.password.length > 72) {
    errors.password = REGISTER_TEXT.passwordLength;
  } else if (!/[A-Za-z]/.test(values.password)) {
    errors.password = REGISTER_TEXT.passwordLetter;
  } else if (!/\d/.test(values.password)) {
    errors.password = REGISTER_TEXT.passwordNumber;
  }
  if (!values.confirmPassword) errors.confirmPassword = REGISTER_TEXT.confirmRequired;
  else if (values.confirmPassword !== values.password) errors.confirmPassword = REGISTER_TEXT.confirmMismatch;
  return errors;
}

function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { setUser } = useAuth();
  const [values, setValues] = useState(initialValues);
  const [touched, setTouched] = useState({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [serverFieldErrors, setServerFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const next = safeNextPath(searchParams.get('next'));
  const loginUrl = searchParams.has('next')
    ? `/login?next=${encodeURIComponent(next)}`
    : '/login';

  const validationErrors = validate(values);
  function getFieldError(field) {
    return serverFieldErrors[field]
      || ((touched[field] || submitAttempted) ? validationErrors[field] : '');
  }

  function updateField(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setServerFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setServerError('');
  }

  function blurField(field) {
    setTouched((current) => ({ ...current, [field]: true }));
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitAttempted(true);
    setTouched(Object.fromEntries(fields.map((field) => [field, true])));
    setServerFieldErrors({});
    setServerError('');
    if (Object.keys(validationErrors).length) return;

    setLoading(true);
    try {
      const user = await register({
        name: values.name.trim(),
        email: values.email.trim().toLowerCase(),
        phone: values.phone.trim(),
        password: values.password,
      });
      setUser(user);
      navigate(next, { replace: true });
    } catch (error) {
      const response = error.response;
      if (response?.status === 409) {
        setServerFieldErrors({ email: REGISTER_TEXT.emailInUse });
        setTouched((current) => ({ ...current, email: true }));
      } else {
        const fieldsFromServer = response?.data?.fields;
        if (fieldsFromServer && typeof fieldsFromServer === 'object') {
          setServerFieldErrors(fieldsFromServer);
        }
        setServerError(response?.data?.message || REGISTER_TEXT.submitError);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Header />
      <main className="auth-page register-page">
        <div className="register-layout">
          <section className="auth-card register-form-card" aria-labelledby="register-title">
            <p className="eyebrow">{TEXT.cityName}</p>
            <h1 id="register-title">{REGISTER_TEXT.title}</h1>
            <p className="register-subtitle">{REGISTER_TEXT.subtitle}</p>
            <form className="auth-form register-form" onSubmit={submit} noValidate>
                {serverError && (
                  <p className="admin-error" aria-live="assertive">{serverError}</p>
                )}
                <div className="register-field">
                  <label className="admin-field" htmlFor="register-name">
                    <span>{REGISTER_TEXT.name}</span>
                    <input
                      id="register-name"
                      type="text"
                      autoComplete="name"
                      maxLength={60}
                      required
                      value={values.name}
                      aria-invalid={Boolean(getFieldError('name'))}
                      aria-describedby={getFieldError('name') ? 'register-name-error' : undefined}
                      onChange={(event) => updateField('name', event.target.value)}
                      onBlur={() => blurField('name')}
                    />
                  </label>
                  {getFieldError('name') && <small id="register-name-error" className="auth-field-error">{getFieldError('name')}</small>}
                </div>

                <div className="register-field">
                  <label className="admin-field" htmlFor="register-email">
                    <span>{REGISTER_TEXT.email}</span>
                    <input
                      id="register-email"
                      type="email"
                      autoComplete="email"
                      maxLength={120}
                      required
                      value={values.email}
                      aria-invalid={Boolean(getFieldError('email'))}
                      aria-describedby={getFieldError('email') ? 'register-email-error' : undefined}
                      onChange={(event) => updateField('email', event.target.value)}
                      onBlur={() => blurField('email')}
                    />
                  </label>
                  {getFieldError('email') && <small id="register-email-error" className="auth-field-error">{getFieldError('email')}</small>}
                </div>

                <div className="register-field">
                  <label className="admin-field" htmlFor="register-phone">
                    <span>{REGISTER_TEXT.phone}</span>
                    <input
                      id="register-phone"
                      type="tel"
                      autoComplete="tel"
                      maxLength={13}
                      placeholder={REGISTER_TEXT.phonePlaceholder}
                      value={values.phone}
                      aria-invalid={Boolean(getFieldError('phone'))}
                      aria-describedby={getFieldError('phone') ? 'register-phone-error' : undefined}
                      onChange={(event) => updateField('phone', event.target.value)}
                      onBlur={() => blurField('phone')}
                    />
                  </label>
                  {getFieldError('phone') && <small id="register-phone-error" className="auth-field-error">{getFieldError('phone')}</small>}
                </div>

                <div className="register-field">
                  <label className="admin-field" htmlFor="register-password">
                    <span>{REGISTER_TEXT.password}</span>
                  </label>
                  <div className="auth-password-control">
                    <input
                      id="register-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      maxLength={72}
                      required
                      value={values.password}
                      aria-invalid={Boolean(getFieldError('password'))}
                      aria-describedby={getFieldError('password') ? 'register-password-error' : 'register-password-hint'}
                      onChange={(event) => updateField('password', event.target.value)}
                      onBlur={() => blurField('password')}
                    />
                    <button
                      type="button"
                      className="auth-password-toggle"
                      aria-label={showPassword ? REGISTER_TEXT.hidePassword : REGISTER_TEXT.showPassword}
                      onClick={() => setShowPassword((current) => !current)}
                    >
                      {showPassword ? REGISTER_TEXT.hidePassword : REGISTER_TEXT.showPassword}
                    </button>
                  </div>
                  <small id="register-password-hint" className="auth-password-hint">{REGISTER_TEXT.passwordHint}</small>
                  {getFieldError('password') && <small id="register-password-error" className="auth-field-error">{getFieldError('password')}</small>}
                </div>

                <div className="register-field">
                  <label className="admin-field" htmlFor="register-confirm-password">
                    <span>{REGISTER_TEXT.confirmPassword}</span>
                    <input
                      id="register-confirm-password"
                      type="password"
                      autoComplete="new-password"
                      maxLength={72}
                      required
                      value={values.confirmPassword}
                      aria-invalid={Boolean(getFieldError('confirmPassword'))}
                      aria-describedby={getFieldError('confirmPassword') ? 'register-confirm-password-error' : undefined}
                      onChange={(event) => updateField('confirmPassword', event.target.value)}
                      onBlur={() => blurField('confirmPassword')}
                    />
                  </label>
                  {getFieldError('confirmPassword') && <small id="register-confirm-password-error" className="auth-field-error">{getFieldError('confirmPassword')}</small>}
                </div>

                <button
                  type="submit"
                  className="admin-primary-button"
                  disabled={loading || Object.keys(validationErrors).length > 0}
                >
                  {loading ? REGISTER_TEXT.submitting : REGISTER_TEXT.submit}
                </button>
                <p className="auth-account-link">
                  {AUTH_TEXT.alreadyAccount}
                </p>
                <Link className="admin-secondary-button auth-create-account" to={loginUrl}>
                  {AUTH_TEXT.logIn}
                </Link>
            </form>
          </section>
        </div>
      </main>
    </>
  );
}

export default RegisterPage;
