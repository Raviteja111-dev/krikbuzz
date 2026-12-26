import { z } from 'zod';
import { logger as defaultLogger } from '../utils/logger.js';

export class AdminSeedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AdminSeedError';
  }
}

export const adminSeedSchema = z.object({
  email: z
    .string({
      error: (issue) =>
        issue.input === undefined ? 'ADMIN_EMAIL is required' : 'ADMIN_EMAIL must be a string',
    })
    .trim()
    .toLowerCase()
    .min(1, 'ADMIN_EMAIL is required')
    .max(254, 'ADMIN_EMAIL is too long')
    .email('ADMIN_EMAIL must be a valid email address'),
  password: z
    .string({
      error: (issue) =>
        issue.input === undefined
          ? 'ADMIN_PASSWORD is required'
          : 'ADMIN_PASSWORD must be a string',
    })
    .min(6, 'ADMIN_PASSWORD must be at least 6 characters')
    .max(72, 'ADMIN_PASSWORD must be at most 72 characters'),
  name: z
    .string({
      error: () => 'ADMIN_NAME must be a string',
    })
    .trim()
    .min(2, 'ADMIN_NAME must be at least 2 characters')
    .max(60, 'ADMIN_NAME must be at most 60 characters')
    .optional(),
});

export function parseAdminSeedConfig(input = {}) {
  const candidate =
    input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const result = adminSeedSchema.safeParse(candidate);

  if (!result.success) {
    const issue = result.error.issues[0];
    throw new AdminSeedError(
      issue?.message || 'Invalid admin seed configuration',
    );
  }

  return {
    email: result.data.email,
    password: result.data.password,
    name: result.data.name || 'Krikbuzz Admin',
  };
}

export async function findAuthUserByEmail(adminClient, email) {
  const perPage = 1000;
  const maxPages = 100;

  for (let page = 1; page <= maxPages; page += 1) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage,
    });

    if (error) {
      throw new AdminSeedError(
        `Could not list Supabase Auth users: ${error.message || 'unknown error'}`,
      );
    }

    const users = data?.users ?? [];
    const match = users.find(
      (user) =>
        typeof user?.email === 'string' &&
        user.email.toLowerCase() === email,
    );
    if (match) return match;

    if (users.length < perPage) return null;
  }

  throw new AdminSeedError(
    'Admin email lookup exceeded the pagination safety limit',
  );
}

export async function seedAdmin({
  adminClient,
  profilesRepo,
  adminEmail,
  adminPassword,
  adminName,
  logger = defaultLogger,
} = {}) {
  if (!adminClient || !profilesRepo) {
    throw new AdminSeedError(
      'seedAdmin requires an adminClient and profilesRepo',
    );
  }

  const parsed = parseAdminSeedConfig({
    email: adminEmail,
    password: adminPassword,
    name: adminName,
  });

  let user = await findAuthUserByEmail(adminClient, parsed.email);
  let created = false;

  if (!user) {
    const { data, error } = await adminClient.auth.admin.createUser({
      email: parsed.email,
      password: parsed.password,
      email_confirm: true,
      user_metadata: { name: parsed.name },
    });

    if (error) {
      const code = error.code;
      const message = (error.message || '').toLowerCase();
      const alreadyExists =
        code === 'email_exists' ||
        code === 'user_already_exists' ||
        /already (been )?registered|already exists/.test(message);

      if (alreadyExists) {
        user = await findAuthUserByEmail(adminClient, parsed.email);
      }

      if (!user) {
        throw new AdminSeedError(
          `Could not create the admin auth user: ${error.message || 'unknown error'}`,
        );
      }
    } else {
      user = data?.user;
      if (!user?.id) {
        throw new AdminSeedError(
          'Supabase Auth did not return the created admin user',
        );
      }
      created = true;
    }
  }

  let profile;
  try {
    profile = await profilesRepo.upsertAdminProfile({
      id: user.id,
      name: parsed.name,
      email: parsed.email,
    });
  } catch (error) {
    throw new AdminSeedError(
      `Could not save the admin profile: ${error?.message || 'unknown error'}`,
    );
  }

  if (!profile || profile.role !== 'admin') {
    throw new AdminSeedError('Admin profile was not assigned the admin role');
  }

  logger.info('Admin account seeded', {
    userId: user.id,
    email: parsed.email,
    role: 'admin',
    created,
  });

  return {
    id: user.id,
    email: parsed.email,
    role: 'admin',
    created,
  };
}
