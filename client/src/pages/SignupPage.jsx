import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import AuthField from '../components/auth/AuthField.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { hasErrors, validateSignup } from '../utils/authValidation.js';

export default function SignupPage() {
  const { signup, status } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'verifying') {
    return (
      <section className="container-page py-20">
        <p className="text-sm text-slate-400" role="status">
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
    const nextErrors = validateSignup(values);
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) return;

    setFormError(null);
    setSubmitting(true);
    try {
      await signup({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
      });
      navigate('/', { replace: true });
    } catch (error) {
      setFormError(error?.message || 'Unable to create your account. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="container-page py-14 sm:py-20">
      <div className="mx-auto max-w-md">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-pitch-400">
          Join the crowd
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Create your fan account
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-400">
          Every public signup gets a fan account. Admin access is assigned only by the
          site operator.
        </p>

        <form
          noValidate
          onSubmit={handleSubmit}
          className="card mt-6 space-y-5 p-6 sm:p-8"
          aria-label="Sign up"
        >
          {formError ? (
            <p
              role="alert"
              className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200"
            >
              {formError}
            </p>
          ) : null}

          <AuthField
            id="name"
            label="Display name"
            value={values.name}
            onChange={updateField('name')}
            error={errors.name}
            autoComplete="name"
            placeholder="Cricket Fan"
          />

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
            autoComplete="new-password"
            placeholder="At least 8 characters"
          />

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-pitch-500 px-4 py-2.5 text-sm font-semibold text-night-950 shadow-lg shadow-pitch-500/20 transition hover:bg-pitch-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Creating account…' : 'Sign up'}
          </button>

          <p className="text-center text-sm text-slate-400">
            Already have an account?{' '}
            <Link
              to="/login"
              className="font-semibold text-pitch-300 underline-offset-4 transition hover:text-pitch-200 hover:underline"
            >
              Log in
            </Link>
          </p>
        </form>
      </div>
    </section>
  );
}
