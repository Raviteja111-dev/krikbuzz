# Krikbuzz Live

A real-time cricket match centre built for match day: live scoreboard, ball-by-ball feed, over predictions, leaderboard, fan chat and grounded AI commentary / "Ask the Match". Mobile-first, one public URL, one Express service serving the React SPA, REST API and native WebSocket hub.

> **Current status: Phase 2 implemented (database schema, Supabase auth, roles, admin seed, auth UI).** Live verification against a real Supabase project and the public deployment are blocked pending credentials; all local tests, production build and production-mode smoke checks (dummy-format env) pass. See `REQUIREMENTS.md` for the live requirement tracker and `docs/IMPLEMENTATION_PLAN.md` for the phase plan. Features beyond Phase 2 are planned and not claimed as implemented.

## What is in Phase 1

- **Monorepo foundation:** npm workspaces (`client`, `server`), root scripts, `.gitignore`, `.env.example`, Zod-validated environment.
- **Server:** Express 4 + Helmet/CSP, JSON body limit and safe error handler, structured JSON logger with secret redaction, exact `GET /api/health` → `{ "status": "ok" }`, JSON 404 for unknown `/api/*`, `426` for plain `GET /ws`.
- **Production frontend serving:** Express serves `client/dist` with immutable caching for hashed assets, no-cache HTML, SPA fallback for client routes, and no SPA HTML for API or failed WebSocket upgrades.
- **WebSocket foundation:** native `ws` attached to the same HTTP server at `/ws?matchId=<id>&since=<seq>`; query validation, JSON upgrade rejection, per-match `MatchHub`, heartbeat, ping/pong, graceful close, 16 KB payload cap.
- **Client:** React 19 + Vite 6 + Tailwind CSS 3 + React Router + Lucide. Mobile-first dark sports UI with brand header, hero, honest empty match state (no mock scores), feature grid, live API status card with retry, 404 page, skip link, focus-visible styles, reduced-motion support.
- **Tests and tooling:** Vitest (node + jsdom), Supertest, `ws` integration tests, `scripts/smoke.mjs` production smoke test.

## What is in Phase 2

- **Database schema and migrations:** `database/migrations/001_initial_schema.sql` (plus snapshot `database/schema.sql`) creates `profiles`, `matches`, `match_games`, `innings`, `balls`, `predictions`, `chat_messages` and `innings_summaries` with checks, unique/partial-unique indexes and foreign keys. Idempotent `database/seed.sql` creates the `demo` match, game 1 and innings 1.
- **PostgreSQL connection layer:** `pg.Pool` with SSL modes (`auto|require|verify|disable`), pool/timeout settings, port 6543 rejection in env and code, `withTransaction` (BEGIN/COMMIT/ROLLBACK with guaranteed release) and profiles repository.
- **Supabase Auth:** backend-only admin client (service role) and anon client for password sign-in; `POST /api/auth/signup` (always creates a `fan` profile), `POST /api/auth/login`, and `GET /api/auth/me`; token verification via Supabase with role read from `profiles` on every request.
- **Roles and middleware:** `authenticate`, `requireFan` and `requireAdmin`; unknown roles and missing profiles are rejected; role self-assignment is impossible.
- **Admin seed:** `npm run seed:admin` validates `ADMIN_EMAIL`/`ADMIN_PASSWORD`, finds or creates the Auth user, upserts `profiles.role = 'admin'`, is idempotent and never prints or returns secrets.
- **Auth UI:** login and signup pages with client-side validation, loading/error states, localStorage session persistence re-verified via `/api/auth/me`, auth-aware header with admin badge and logout.
- **Scripts:** `npm run db:migrate`, `npm run db:seed`, `npm run seed:admin`; server fails fast at startup when `DATABASE_URL`/Supabase keys are missing.

## Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Foundation, server, static frontend, health, WebSocket foundation, first deployment | Complete; deployment BLOCKED (credentials) |
| 2 | Supabase Postgres schema/migrations, Supabase Auth, roles, admin seed script, auth UI | Implemented; live Supabase + deployment verification BLOCKED (credentials) |
| 3 | Scoring engine, transactional `commitDelivery`, 2500 ms deadline simulator with single writer, lifecycle, full `/api/matches` snapshot, scoreboard UI | Planned |
| 4 | Ball broadcast, batch replay/live handoff, reconnect client, public 50-client load test | Planned |
| 5 | Predictions, locking, 10/3/0 scoring, voiding, leaderboard | Planned |
| 6 | Fan chat, 5/10 s rate limit, Groq moderation (422/503 fail-closed) | Planned |
| 7 | Template ball commentary + over-end Gemini batch replacement, grounded Ask the Match | Planned |
| 8 | Mandatory verification/fixes, then G2 innings summary → PWA offline scorecard → G1 Redis two-instance scaling; final hardening | Planned |

Authoritative constraints applied from day one: `SIMULATOR_INTERVAL_MS=2500` (max 3 s, validated), no external real-cricket API integration (no `CRICKET_API_*`), Groq reserved for chat moderation and Gemini for commentary/Ask, Supabase session pooler or direct Postgres only (never transaction pooling), max 20 overs per innings with void prediction settlement.

## Tech stack

- **Client:** React, Vite, Tailwind CSS, React Router, Lucide icons, native WebSocket (Phase 4), Fetch API.
- **Server:** Node.js, Express, native `ws`, Zod, Helmet, structured logger.
- **Database/Auth (Phase 2):** Supabase PostgreSQL via `pg` (session pooler or direct), Supabase Auth, embedded PGlite for migration/DB tests.
- **AI (Phases 6–7):** Groq (moderation), Gemini (commentary, Ask phrasing), deterministic template fallback.
- **Testing:** Vitest, Supertest, `ws`, jsdom, Testing Library.
- **Deployment:** single always-on service; `railway.json` prepared (Railway/Nixpacks). No free tier that sleeps.

## Project structure

```text
krikbuzz/
├── client/                 React + Vite + Tailwind SPA
│   ├── public/favicon.svg
│   ├── src/
│   │   ├── components/common/   Layout, Header, Footer, ApiStatusBadge
│   │   ├── components/auth/     AuthField
│   │   ├── components/home/     Hero, MatchCentreSection, FeatureGrid, ServiceStatus
│   │   ├── context/             AuthContext (session persistence + /api/auth/me verification)
│   │   ├── hooks/               useApiHealth
│   │   ├── pages/               HomePage, LoginPage, SignupPage, NotFoundPage
│   │   ├── services/            api.js
│   │   ├── utils/               authValidation.js
│   │   ├── styles/              index.css
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── index.html
│   └── vite.config.js
├── server/                 Express API + WebSocket + static serving
│   └── src/
│       ├── config/              env.js, supabase.js
│       ├── db/                  pool.js, transaction.js, migrate.js, seed.js, execute.js
│       ├── middleware/          auth.js, errorHandler.js, rateLimit.js
│       ├── repositories/        profiles.repository.js
│       ├── services/            auth.service.js, adminSeed.service.js
│       ├── scripts/             migrate.js, seed.js, seedAdmin.js
│       ├── routes/              index.js, health.routes.js, auth.routes.js
│       ├── websocket/           index.js, hub.js
│       ├── utils/               logger.js, redact.js
│       ├── runtime.js           config assertion + pool/Supabase/auth wiring
│       ├── app.js
│       └── server.js
├── database/               migrations/001_initial_schema.sql, schema.sql, seed.sql
├── tests/                  unit, integration, websocket, frontend, load
├── scripts/smoke.mjs       production smoke verification
├── docs/                   ARCHITECTURE, API, DATABASE, DEPLOYMENT, IMPLEMENTATION_PLAN, WALKTHROUGH
├── REQUIREMENTS.md         requirement tracker with evidence
├── railway.json
├── .env.example
└── package.json
```

## Requirements

- Node.js 22 (minimum 20) and npm 10+.
- Tests and build need no credentials (supabase-js is faked and SQL runs in embedded PGlite).
- Running the server outside tests requires `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`; `npm run seed:admin` additionally requires `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

## Quick start

```powershell
npm install
Copy-Item .env.example .env    # fill DATABASE_URL (session pooler/direct, port 5432), Supabase keys

npm run db:migrate             # apply database/migrations (uses DATABASE_URL)
npm run db:seed                # idempotently create the demo match
npm run seed:admin             # create/promote ADMIN_EMAIL as profiles.role = 'admin'

npm run dev                    # Express on :3000 + Vite on :5173 (proxying /api and /ws)
```

Open http://localhost:5173. Production-style local run:

```powershell
npm run build
$env:NODE_ENV = "production"
npm start                      # http://localhost:3000 serves SPA + API + WS (env required)
npm run smoke -- http://localhost:3000
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Runs server (watch mode) and Vite dev server together |
| `npm run dev:server` | Express only on `PORT` (default 3000) |
| `npm run dev:client` | Vite only on 5173 |
| `npm run build` | Builds the React SPA to `client/dist` |
| `npm start` | Starts the production server (serves `client/dist`, `/api`, `/ws`) |
| `npm test` | Runs all Vitest suites |
| `npm run test:watch` | Vitest watch mode |
| `npm run test:coverage` | Vitest with v8 coverage |
| `npm run db:migrate` | Applies pending SQL migrations from `database/migrations` |
| `npm run db:seed` | Idempotently seeds the `demo` match |
| `npm run seed:admin` | Creates/promotes `ADMIN_EMAIL` to `profiles.role = 'admin'` (idempotent, secret-safe) |
| `npm run smoke -- <url>` | Production smoke checks (health, SPA, fallback, auth 401/400, asset cache, WS ping/pong) |

## Environment variables

See `.env.example` for the full annotated list. Phase 2 runtime requires `DATABASE_URL` (Supabase session pooler or direct Postgres, port 5432; port 6543 is rejected), `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`; `DATABASE_SSL` defaults to `auto`. Never commit `.env`; backend secrets (`DATABASE_URL`, Supabase service-role key, `GROQ_API_KEY`, `GEMINI_API_KEY`, `ADMIN_PASSWORD`) never go to the frontend.

Notes:

- `SIMULATOR_INTERVAL_MS` defaults to `2500` and must be between `500` and `3000`.
- `CRICKET_API_KEY` / `CRICKET_API_BASE` are intentionally absent — external cricket APIs are removed for this build.
- AI providers are separated: `GROQ_API_KEY` for moderation; `GEMINI_API_KEY` for commentary and Ask the Match.

## API and WebSocket summary

- `GET /api/health` → `{ "status": "ok" }` — **implemented**.
- `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me` (Bearer) — **implemented** (Phase 2); role always read from `profiles`.
- `/ws?matchId=<id>&since=<seq>` — connection validation, ping/pong, per-match hub — **foundation implemented**; ball fan-out/replay in Phase 4.
- Matches snapshot/history, predictions, leaderboard, chat, Ask, admin simulate — **contracts documented** in `docs/API.md`, implementation in Phases 3–8.

## Testing

```powershell
npm test
```

Current Phase 2 result: **120/120 tests pass** across 11 files — env validation (13), DB pool/transaction (10), auth service (26), admin seed (12), auth HTTP/middleware/rate limit (14), health/API foundation (6), static/SPA serving (5), WebSocket foundation (11), PGlite database/auth integration (9), frontend shell (4), frontend auth (10). Production build succeeds and `scripts/smoke.mjs` passes 8/8 locally against production mode with dummy-format DB/Supabase env; real Supabase verification is blocked on missing credentials.

## Deployment

One service, one URL. `railway.json` and `.nvmrc` are prepared; see `docs/DEPLOYMENT.md` for build/start commands, region selection (must match the Supabase project region), Supabase connection type (session pooler or direct, never transaction pooling), environment variables, and the verification checklist. **No public URL exists yet** — deployment is blocked on hosting credentials in the current environment.

## Known limitations (Phase 2)

- Public deployment not yet performed (no provider credentials).
- Live Supabase project verification is blocked: no `DATABASE_URL`, Supabase keys, or `ADMIN_EMAIL`/`ADMIN_PASSWORD` in this environment. Migrations, seed, auth flows and admin seeding are covered by embedded PGlite + fake Supabase tests only.
- No simulator, ball feed, predictions, chat or AI yet — those are Phases 3–7.
- WebSocket connections currently validate, register and answer ping/pong; they do not yet receive ball events.
- React Router uses `v7_startTransition` and `v7_relativeSplatPath` future flags to prepare for v7.

## Documentation

- `REQUIREMENTS.md` — status, evidence and open blockers
- `docs/IMPLEMENTATION_PLAN.md` — phase plan, gates and override resolutions
- `docs/ARCHITECTURE.md` — current and target architecture, replay, transactions, simulator, AI, scaling
- `docs/API.md` — every REST and WebSocket contract
- `docs/DATABASE.md` — planned schema, constraints, transactions and locking
- `docs/DEPLOYMENT.md` — hosting, regions, connection type, env and verification
- `docs/WALKTHROUGH.md` — answers for reconnect, AI grounding and 100k-fan scaling questions
