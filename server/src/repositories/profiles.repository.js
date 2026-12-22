function mapProfile(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createProfilesRepository(pool) {
  if (!pool) throw new Error('createProfilesRepository requires a database pool');

  return {
    async findById(id) {
      const result = await pool.query(
        'select id, name, email, role, created_at, updated_at from profiles where id = $1',
        [id],
      );
      return mapProfile(result.rows[0]);
    },

    async findByEmail(email) {
      const result = await pool.query(
        'select id, name, email, role, created_at, updated_at from profiles where email = $1',
        [email],
      );
      return mapProfile(result.rows[0]);
    },

    async ensureFanProfile({ id, name, email }) {
      await pool.query(
        `insert into profiles (id, name, email, role)
         values ($1, $2, $3, 'fan')
         on conflict (id) do nothing`,
        [id, name, email],
      );

      const result = await pool.query(
        'select id, name, email, role, created_at, updated_at from profiles where id = $1',
        [id],
      );

      if (!result.rows[0]) {
        throw new Error('Profile could not be created or loaded');
      }

      return mapProfile(result.rows[0]);
    },

    async upsertAdminProfile({ id, name, email }) {
      const result = await pool.query(
        `insert into profiles (id, name, email, role)
         values ($1, $2, $3, 'admin')
         on conflict (id) do update
         set role = 'admin',
             email = excluded.email,
             name = case
               when btrim(profiles.name) = '' then excluded.name
               else profiles.name
             end,
             updated_at = now()
         returning id, name, email, role, created_at, updated_at`,
        [id, name, email],
      );

      return mapProfile(result.rows[0]);
    },
  };
}
