import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import AuthField from '../components/auth/AuthField.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { hasErrors, validateLogin } from '../utils/authValidation.js';

export default function LoginPage() {
  const { login, status, notice, clearNotice } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'verifying') {
    return (
      <section className="container-page py-20">
        <p className="text-sm text-slate-500" role="status">
          Checking your session…
        </p>
      </section>
    );
  }

  if (status === 'authenticated') {
    return <Navigate to="/" replace />;
  }

  const updateField = (field) => (value) => {
    setValues((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: null }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validateLogin(values);
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) return;

    setFormError(null);
    clearNotice();
    setSubmitting(true);
    try {
      await login({ email: values.email.trim(), password: values.password });
      navigate('/', { replace: true });
    } catch (error) {
      setFormError(error?.message || 'Unable to sign in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="container-page py-14 sm:py-20">
      <div className="mx-auto grid max-w-4xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-card lg:grid-cols-[0.9fr_1.1fr]">
        <div className="relative hidden flex-col justify-between overflow-hidden bg-night-950 p-8 text-white lg:flex">
          <div className="absolute inset-0 bg-pitch-grid opacity-40" aria-hidden="true" />
          <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-pitch-500/20 blur-3xl" aria-hidden="true" />
          <div className="relative">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-pitch-300">
              Krikbuzz Live
            </p>
            <h2 className="mt-4 font-display text-4xl font-bold uppercase leading-[0.95] tracking-wide">
              Every ball.
              <br />
              Every roar.
            </h2>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-300">
              Follow live scores, call the next over and talk cricket with fans in real time.
            </p>
          </div>
          <div className="relative flex items-center gap-2 text-xs text-slate-400">
            <span className="live-dot" aria-hidden="true" />
            Live match centre
          </div>
        </div>

        <div className="p-6 sm:p-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-pitch-600">
            Fan account
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold uppercase tracking-wide text-slate-900 sm:text-5xl">
            Welcome back
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-500">
            Log in to follow the match, call the next over and join the fan chat.
          </p>

          {notice ? (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800"
            >
              {notice}
            </p>
          ) : null}

          <form
            noValidate
            onSubmit={handleSubmit}
            className="mt-6 space-y-5"
            aria-label="Log in"
          >
            {formError ? (
              <p
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
              >
                {formError}
              </p>
            ) : null}

            <AuthField
              id="email"
              label="Email"
              type="email"
              value={values.email}
              onChange={updateField('email')}
              error={errors.email}
              autoComplete="email"
              placeholder="fan@example.com"
            />

            <AuthField
              id="password"
              label="Password"
              type="password"
              value={values.password}
              onChange={updateField('password')}
              error={errors.password}
              autoComplete="current-password"
              placeholder="Your password"
            />

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full py-2.5"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Signing in…' : 'Log in'}
            </button>

            <p className="text-center text-sm text-slate-500">
              New to Krikbuzz?{' '}
              <Link
                to="/signup"
                className="font-semibold text-pitch-700 underline-offset-4 transition hover:text-pitch-600 hover:underline"
              >
                Create a fan account
              </Link>
            </p>
          </form>
        </div>
      </div>
    </section>
  );
}
