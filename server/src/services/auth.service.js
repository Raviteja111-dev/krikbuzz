import { z } from 'zod';
import { logger as defaultLogger } from '../utils/logger.js';

export class AuthError extends Error {
  constructor(message, { status = 400, code } = {}) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
    this.code = code;
  }
}

const stringWithMessage = (field, requiredMessage, invalidMessage) =>
  z.string({
    error: (issue) => (issue.input === undefined ? requiredMessage : invalidMessage),
  });

const emailField = stringWithMessage('email', 'Email is required', 'Email must be a string')
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(254, 'Email is too long')
  .email('Enter a valid email address');

export const signupSchema = z.object({
  name: stringWithMessage('name', 'Name is required', 'Name must be a string')
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(60, 'Name must be at most 60 characters'),
  email: emailField,
  password: stringWithMessage('password', 'Password is required', 'Password must be a string')
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters'),
});

export const loginSchema = z.object({
  email: emailField,
  password: stringWithMessage('password', 'Password is required', 'Password must be a string')
    .min(1, 'Password is required')
    .max(72, 'Password must be at most 72 characters'),
});

function parseInput(schema, input) {
  const candidate =
    input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const result = schema.safeParse(candidate);

  if (!result.success) {
    const issue = result.error.issues[0];
    throw new AuthError(issue?.message || 'Invalid request body', {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  }

  return result.data;
}

export function sanitizeDisplayName(rawName, email = '') {
  let name =
    typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ') : '';

  if (name.length < 2 && typeof email === 'string' && email.includes('@')) {
    const local = email.split('@')[0].replace(/[._-]+/g, ' ').trim();
    if (local.length >= 2) name = local;
  }

  if (name.length < 2) name = 'Cricket Fan';
  return name.slice(0, 60).trim();
}

export function toPublicUser(profile) {
  return {
    id: profile.id,
    name: profile.name,
    email: profile.email,
    role: profile.role,
  };
}

function isRateLimited(error) {
  return (
    error?.status === 429 ||
    error?.code === 'over_request_rate_limit' ||
    /rate limit/i.test(error?.message || '')
  );
}

function isUnavailable(error) {
  const status = error?.status;
  return (
    error?.name === 'AuthRetryableFetchError' ||
    status === 0 ||
    (Number.isInteger(status) && status >= 500) ||
    /fetch failed|network|econn|enotfound|etimedout|socket hang up|timeout/i.test(
      error?.message || '',
    )
  );
}

function mapAdminCreateError(error) {
  if (isRateLimited(error)) {
    return new AuthError('Too many signup attempts. Please try again later.', {
      status: 429,
      code: 'RATE_LIMITED',
    });
  }

  if (isUnavailable(error)) {
    return new AuthError(
      'Authentication service is unavailable. Please try again shortly.',
      { status: 503, code: 'AUTH_UNAVAILABLE' },
    );
  }

  const code = error?.code;
  const message = (error?.message || '').toLowerCase();

  if (
    code === 'email_exists' ||
    code === 'user_already_exists' ||
    /already (been )?registered|already exists/.test(message)
  ) {
    return new AuthError('An account with this email already exists.', {
      status: 409,
      code: 'EMAIL_EXISTS',
    });
  }

  if (
    code === 'weak_password' ||
    /password.*(weak|short|characters)/.test(message)
  ) {
    return new AuthError('Password is too weak. Use at least 8 characters.', {
      status: 400,
      code: 'WEAK_PASSWORD',
    });
  }

  if (
    /invalid.*email|email.*invalid|unable to validate email/.test(message) ||
    error?.status === 400 ||
    error?.status === 422
  ) {
    return new AuthError('Enter a valid email address.', {
      status: 400,
      code: 'INVALID_EMAIL',
    });
  }

  return new AuthError(
    'Authentication service is unavailable. Please try again shortly.',
    { status: 503, code: 'AUTH_UNAVAILABLE' },
  );
}

function mapSignInError(error) {
  if (isRateLimited(error)) {
    return new AuthError('Too many login attempts. Please try again later.', {
      status: 429,
      code: 'RATE_LIMITED',
    });
  }

  if (isUnavailable(error)) {
    return new AuthError(
      'Authentication service is unavailable. Please try again shortly.',
      { status: 503, code: 'AUTH_UNAVAILABLE' },
    );
  }

  if (error?.code === 'email_not_confirmed') {
    return new AuthError('Email address is not confirmed.', {
      status: 403,
      code: 'EMAIL_NOT_CONFIRMED',
    });
  }

  return new AuthError('Invalid email or password.', {
    status: 401,
    code: 'INVALID_CREDENTIALS',
  });
}

function mapGetUserError(error) {
  if (isRateLimited(error)) {
    return new AuthError('Too many authentication requests. Please try again later.', {
      status: 429,
      code: 'RATE_LIMITED',
    });
  }

  if (isUnavailable(error)) {
    return new AuthError(
      'Authentication service is unavailable. Please try again shortly.',
      { status: 503, code: 'AUTH_UNAVAILABLE' },
    );
  }

  return new AuthError('Invalid or expired token.', {
    status: 401,
    code: 'INVALID_TOKEN',
  });
}

async function callProvider(fn, fallbackMessage) {
  try {
    return await fn();
  } catch (error) {
    const mapped = error instanceof AuthError ? error : null;
    if (mapped) throw mapped;
    throw new AuthError(fallbackMessage, {
      status: 503,
      code: 'AUTH_UNAVAILABLE',
    });
  }
}

export function createAuthService({
  profilesRepo,
  adminClient,
  authClient,
  logger = defaultLogger,
} = {}) {
  if (!profilesRepo || !adminClient || !authClient) {
    throw new Error(
      'createAuthService requires profilesRepo, adminClient and authClient',
    );
  }

  return {
    async signup(input) {
      const { name, email, password } = parseInput(signupSchema, input);

      const created = await callProvider(
        () =>
          adminClient.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { name },
          }),
        'Authentication service is unavailable. Please try again shortly.',
      );

      if (created?.error) throw mapAdminCreateError(created.error);

      const authUser = created?.data?.user;
      if (!authUser?.id) {
        throw new AuthError(
          'Authentication service returned an unexpected response.',
          { status: 503, code: 'AUTH_UNAVAILABLE' },
        );
      }

      let profile;
      try {
        profile = await profilesRepo.ensureFanProfile({
          id: authUser.id,
          name,
          email,
        });
      } catch (error) {
        logger.error('Failed to create fan profile during signup', {
          error,
          userId: authUser.id,
        });

        let cleanupSucceeded = false;
        try {
          const cleanup = await adminClient.auth.admin.deleteUser(authUser.id);
          cleanupSucceeded = !cleanup?.error;
        } catch {
          cleanupSucceeded = false;
        }

        if (error?.code === '23505') {
          throw new AuthError('An account with this email already exists.', {
            status: 409,
            code: 'EMAIL_EXISTS',
          });
        }

        throw new AuthError(
          cleanupSucceeded
            ? 'We could not finish creating your account. Please try signing up again.'
            : 'Your account was created, but your fan profile could not be saved. Please contact support.',
          { status: 500, code: 'PROFILE_FAILED' },
        );
      }

      const signedIn = await callProvider(
        () => authClient.auth.signInWithPassword({ email, password }),
        'Your account was created, but automatic sign-in failed. Please log in.',
      );

      const token = signedIn?.data?.session?.access_token;
      if (signedIn?.error || !token) {
        throw new AuthError(
          'Your account was created, but automatic sign-in failed. Please log in.',
          { status: 503, code: 'AUTO_SIGNIN_FAILED' },
        );
      }

      return { token, user: toPublicUser(profile) };
    },

    async login(input) {
      const { email, password } = parseInput(loginSchema, input);

      const signedIn = await callProvider(
        () => authClient.auth.signInWithPassword({ email, password }),
        'Authentication service is unavailable. Please try again shortly.',
      );

      if (signedIn?.error) throw mapSignInError(signedIn.error);

      const token = signedIn?.data?.session?.access_token;
      const authUser = signedIn?.data?.user;
      if (!token || !authUser?.id) {
        throw new AuthError(
          'Authentication service is unavailable. Please try again shortly.',
          { status: 503, code: 'AUTH_UNAVAILABLE' },
        );
      }

      let profile;
      try {
        profile = await profilesRepo.findById(authUser.id);

        if (!profile) {
          profile = await profilesRepo.ensureFanProfile({
            id: authUser.id,
            name: sanitizeDisplayName(
              authUser.user_metadata?.name,
              authUser.email || email,
            ),
            email: (authUser.email || email).toLowerCase(),
          });
          logger.warn('Created missing fan profile during login', {
            userId: authUser.id,
          });
        }
      } catch (error) {
        logger.error('Failed to load profile during login', {
          error,
          userId: authUser.id,
        });
        throw new AuthError(
          'Authentication service is temporarily unavailable. Please try again shortly.',
          { status: 503, code: 'PROFILE_UNAVAILABLE' },
        );
      }

      return { token, user: toPublicUser(profile) };
    },

    async getUserFromToken(token) {
      if (typeof token !== 'string' || token.trim() === '') {
        throw new AuthError('Invalid or expired token.', {
          status: 401,
          code: 'INVALID_TOKEN',
        });
      }

      const result = await callProvider(
        () => adminClient.auth.getUser(token),
        'Authentication service is unavailable. Please try again shortly.',
      );

      if (result?.error) throw mapGetUserError(result.error);

      const authUser = result?.data?.user;
      if (!authUser?.id) {
        throw new AuthError('Invalid or expired token.', {
          status: 401,
          code: 'INVALID_TOKEN',
        });
      }

      let profile;
      try {
        profile = await profilesRepo.findById(authUser.id);
      } catch (error) {
        logger.error('Failed to load profile during token verification', {
          error,
          userId: authUser.id,
        });
        throw new AuthError(
          'Authentication service is temporarily unavailable. Please try again shortly.',
          { status: 503, code: 'PROFILE_UNAVAILABLE' },
        );
      }

      if (!profile) {
        throw new AuthError(
          'Your account profile is not available. Please contact support.',
          { status: 403, code: 'PROFILE_MISSING' },
        );
      }

      return toPublicUser(profile);
    },
  };
}

export function createUnavailableAuthService() {
  const unavailable = async () => {
    throw new AuthError(
      'Authentication service is not configured on the server.',
      { status: 503, code: 'AUTH_UNAVAILABLE' },
    );
  };

  return {
    signup: unavailable,
    login: unavailable,
    getUserFromToken: unavailable,
  };
}
