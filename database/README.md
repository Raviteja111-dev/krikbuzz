# Database

Phase 2 creates the PostgreSQL schema and demo seed:

- `migrations/001_initial_schema.sql` — versioned schema (`profiles`, `matches`, `match_games`, `innings`, `balls`, `predictions`, `chat_messages`, `innings_summaries`), checks, indexes and foreign keys. `profiles.id` references `auth.users(id)`; plain Postgres test databases need an `auth.users` stub first (PGlite tests create one).
- `schema.sql` — snapshot copy of the current schema for reference.
- `seed.sql` — idempotent `demo` match seed (11-player squads, initial game and innings; never resets live state).

Commands (require `DATABASE_URL` using the Supabase session pooler or direct Postgres, never port 6543):

```powershell
npm run db:migrate
npm run db:seed
npm run seed:admin   # additionally requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL, ADMIN_PASSWORD
```

See `docs/DATABASE.md` for the full schema contract and transaction rules.
