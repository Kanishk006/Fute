import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth.js';
import Button from '../components/ui/Button.jsx';
import Field from '../components/ui/Field.jsx';
import Icon from '../components/ui/Icon.jsx';
import { RoleBadge } from '../components/ui/Badge.jsx';
import { Alert } from '../components/ui/States.jsx';

// Seeded demo accounts (the password is DEMO_PASSWORD from server/.env).
const DEMO_ACCOUNTS = [
  { email: 'designer@alpha.demo', org: 'Alpha', role: 'designer' },
  { email: 'reviewer@alpha.demo', org: 'Alpha', role: 'reviewer' },
  { email: 'marketing@alpha.demo', org: 'Alpha', role: 'marketing' },
  { email: 'admin@alpha.demo', org: 'Alpha', role: 'admin' },
  { email: 'reviewer@beta.demo', org: 'Beta', role: 'reviewer' },
  { email: 'admin@beta.demo', org: 'Beta', role: 'admin' },
];

const HIGHLIGHTS = [
  { icon: 'file', text: 'Every revision of a project brief kept as an immutable version' },
  { icon: 'compare', text: 'Exact field-level comparison, with AI-assessed impact' },
  { icon: 'shield', text: 'Every change reviewed, with evidence and a full audit trail' },
];

export default function LoginPage() {
  const { login, status, notice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (status === 'authenticated') {
    return <Navigate to={redirectTo} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const next = {};
    if (!email.trim()) next.email = 'Enter your email address.';
    if (!password) next.password = 'Enter your password.';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;

    setSubmitting(true);
    try {
      await login(email, password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const detail = err.details?.[0];
      if (detail?.field === 'email') setErrors({ email: detail.message });
      else setFormError(detail?.message || err.message);
      setSubmitting(false);
    }
  }

  return (
    <div className="auth">
      <section className="auth__intro" aria-label="About Project Change Desk">
        <h1 className="auth__headline">Controlled change management for project briefs.</h1>
        <p className="auth__lede">Upload revisions, see exactly what changed, and route every change through review before teams act on it.</p>
        <ul className="auth__highlights">
          {HIGHLIGHTS.map((h) => (
            <li key={h.text}>
              <span className="auth__highlight-icon">
                <Icon name={h.icon} />
              </span>
              {h.text}
            </li>
          ))}
        </ul>
      </section>

      <section className="auth__card panel" aria-labelledby="login-title">
        <div className="panel__body stack stack--lg">
          <div>
            <h2 id="login-title" className="auth__title">
              Sign in
            </h2>
            <p className="text-muted">Use one of the demo accounts below.</p>
          </div>

          {notice && !formError && <Alert tone="info">{notice}</Alert>}
          {formError && (
            <Alert tone="danger" role="alert">
              {formError}
            </Alert>
          )}

          <form className="stack" onSubmit={handleSubmit} noValidate>
            <Field label="Email" error={errors.email} required>
              <input
                className="input"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
              />
            </Field>
            <Field label="Password" error={errors.password} required>
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
              />
            </Field>
            <Button type="submit" variant="primary" block loading={submitting} loadingText="Signing in…">
              Sign in
            </Button>
          </form>

          <div className="demo-accounts">
            <p className="text-sm text-strong">Demo accounts</p>
            <p className="text-xs text-muted">
              Select an account to fill in the email. The password is the <code>DEMO_PASSWORD</code> value in <code>server/.env</code>.
            </p>
            <ul className="demo-accounts__list">
              {DEMO_ACCOUNTS.map((a) => (
                <li key={a.email}>
                  <button
                    type="button"
                    className="demo-account"
                    aria-pressed={email === a.email}
                    onClick={() => {
                      setEmail(a.email);
                      setErrors({});
                    }}
                  >
                    <span className="demo-account__email">{a.email}</span>
                    <span className="demo-account__meta">
                      <span className="text-xs text-muted">{a.org}</span>
                      <RoleBadge role={a.role} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
