const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(value) {
  const email = String(value ?? '').trim();
  if (!email) return 'Email is required.';
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return 'Enter a valid email address.';
  }
  return null;
}

export function validateName(value) {
  const name = String(value ?? '').trim();
  if (!name) return 'Name is required.';
  if (name.length < 2) return 'Name must be at least 2 characters.';
  if (name.length > 60) return 'Name must be at most 60 characters.';
  return null;
}

export function validateLogin({ email, password }) {
  return {
    email: validateEmail(email),
    password: password ? null : 'Password is required.',
  };
}

export function validateSignup({ name, email, password }) {
  let passwordError = null;
  if (!password) passwordError = 'Password is required.';
  else if (password.length < 8) passwordError = 'Password must be at least 8 characters.';
  else if (password.length > 72) passwordError = 'Password must be at most 72 characters.';

  return {
    name: validateName(name),
    email: validateEmail(email),
    password: passwordError,
  };
}

export function hasErrors(errors) {
  return Object.values(errors).some(Boolean);
}
