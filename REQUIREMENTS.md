# Krikbuzz Live — Requirements Tracker

Last updated: 2026-12-22 (Phase 2 implemented; live Supabase and deployment verification blocked)
Target deadline: 27 December 2026, 23:59 IST
Feature freeze: 26 December 2026

Status values: `NOT STARTED` · `IN PROGRESS` · `IMPLEMENTED` · `VERIFIED` · `BLOCKED`

A requirement is marked `VERIFIED` only when a test or deployment check has actually run and its evidence is recorded here.

---

## 1. Mandatory competition requirements

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| M1 | Auth and roles — signup, login, Bearer token, fan/admin enforced server-side | IMPLEMENTED | Phase 2: `POST /api/auth/signup` (role forced `fan`), `POST /api/auth/login`, `GET /api/auth/me` convenience route; Bearer verification via Supabase + role read from `profiles` on every request; `authenticate`/`requireFan`/`requireAdmin` middleware; auth UI with validation, errors, persistence and `/api/auth/me` re-verification. Evidence: `auth.service.test.js` (26), `auth.routes.test.js` (14), `database.integration.test.js` (9, PGlite + fake Supabase), `tests/frontend/auth.test.jsx` (10). Live Supabase Auth and public URL verification BLOCKED — no project credentials/hosting token. |
| M2 | Live feed and data model — sequenced balls, replay, correct scorecard | NOT STARTED | Planned for Phase 3. |
| M3 | Realtime — `/ws` fan-out, 50-client delivery under 1 s, reconnect replay with batch handoff | IN PROGRESS | Phase 1 foundation only: `/ws?matchId=&since=` upgrade validation, JSON 400/404 rejection, ping/pong, per-match hub broadcast. Evidence: `tests/websocket/socket.test.js` (11 tests pass). Ball fan-out and replay pend Phase 4. |
| M4 | Predictions and leaderboard — locking, 10/3/0 scoring, no double predictions, voiding | NOT STARTED | Planned for Phase 5. |
| M5 | Fan chat — realtime, 5 messages / 10 s rate limit, AI moderation (422 blocked, 503 outage) | NOT STARTED | Planned for Phase 6. |
| M6 | AI — grounded commentary (Gemini) and Ask the Match, never blocking live feed | NOT STARTED | Planned for Phase 7. |
| M7 | Product quality — mobile-first UI, loading/empty/error states, keyboard and screen-reader basics | IN PROGRESS | Phase 1 home shell: responsive layout, skip link, landmarks, focus rings, live status region, loading/empty/error states. Phase 2 adds login/signup pages with field validation, loading/error states, auth-aware header and admin badge. Evidence: `tests/frontend/app.test.jsx` (4 tests pass), `tests/frontend/auth.test.jsx` (10 tests pass), production build served by Express, 8/8 smoke checks with dummy-format env. Match centre, predictions, chat and Ask UI pending. |
| G1 | Redis Pub/Sub scale-out across 2 instances | NOT STARTED | Planned after G2 and PWA (per override #11). |
| G2 | AI innings summary with 3 highlights on innings end | NOT STARTED | Planned after mandatory verification (per override #11). |
| B1 | Wicket notifications | NOT STARTED | Optional. |
| B2 | PWA with offline scorecard | NOT STARTED | Planned before G1 (per override #11). |
| B3 | Voice Ask the Match | NOT STARTED | Optional. |
| E1 | API contract tests | IN PROGRESS | Health contract, JSON 404 API fallback, `/ws` 426 fallback, JSON body error and security headers covered in `tests/integration/health.test.js` (6) and `tests/integration/static.test.js` (5). Phase 2 adds auth HTTP contracts, error mapping, Bearer parsing, role enforcement and rate limiting in `tests/integration/auth.routes.test.js` (14). Remaining endpoints pending Phases 3–7. |
| E2 | Database transaction tests | IN PROGRESS | `tests/unit/db.test.js` covers `withTransaction` commit/rollback/release and rollback-failure handling. `tests/integration/database.integration.test.js` runs migrations, seed, constraints, repository role safeguards, cascades and PGlite-backed auth role flow. `commitDelivery`, row-lock and advisory-lock transaction tests pending Phase 3. |
| E3 | 50-client WebSocket test (local + public production URL) | NOT STARTED | Blocked on Phase 4 implementation and public deployment. |
| E4 | Deployment verification | BLOCKED | No hosting provider credentials/token/CLI exist in the build environment (checked Railway, Render, Fly, Vercel tokens and CLIs — all missing). App is production-ready locally: `npm run build` + `npm start` with required env, `scripts/smoke.mjs` passes 8/8 against production mode using dummy-format DB/Supabase env (startup, health, auth 401/400 validation, SPA, asset cache, WS ping/pong). Live Supabase/Postgres and public URL pending credentials. |

---

## 2. Authoritative override checklist

| ID | Override requirement | Status | Evidence / notes |
|---|---|---|---|
| O1 | Simulator interval 2500 ms; deadline-based scheduler (no drift), no overlap, post-commit gap monitoring, safe DB recovery, no duplicates, distributed single writer | NOT STARTED | Phase 3. Env validation already defaults `SIMULATOR_INTERVAL_MS=2500` and rejects values above 3000 ms (`tests/unit/env.test.js`). |
| O2 | `GET /api/matches` returns complete snapshot (`game_no`, `current_innings`, `status`, `scorecard`, `recent_balls`, `last_seq`, teams, batter/bowler stats) | NOT STARTED | Phase 3. Frontend init order documented in `docs/API.md`. |
| O3 | Separate AI providers: Groq for moderation (`GROQ_API_KEY`), Gemini for commentary and Ask (`GEMINI_API_KEY`), modules `groqModeration.service.js`, `geminiCommentary.service.js`, `geminiAsk.service.js`, `templateCommentary.service.js` | NOT STARTED | Phase 6/7. Env schema and `.env.example` reserve separate keys and model variables; no AI code yet. |
| O4 | Supabase Postgres connection: session pooler or direct, never transaction pooling; `pg` pool, real transactions, `SELECT ... FOR UPDATE`, advisory locks held on session; region-matched hosting | IMPLEMENTED | Phase 2: `pg.Pool` config with TLS modes and pool timeouts; env and `parseDatabaseUrl` reject port 6543; `withTransaction` releases connections on commit/rollback/failure. Tests: `tests/unit/env.test.js`, `tests/unit/db.test.js`, PGlite migration/transaction integration. Real Supabase endpoint, `SELECT ... FOR UPDATE`/advisory locks and region-matched hosting pending Phase 3 + credentials. |
| O5 | Admin seed script (`ADMIN_EMAIL`, `ADMIN_PASSWORD`), Supabase admin client, idempotent, profile role `admin`, never prints secrets, `npm run seed:admin` | IMPLEMENTED | Phase 2: `npm run seed:admin` → `server/src/scripts/seedAdmin.js`, `adminSeed.service.js` validates config, paginates `listUsers`, creates/recovers auth user, upserts `profiles.role='admin'`, redacts secrets in errors, never returns password. Evidence: `tests/unit/adminSeed.test.js` (12), PGlite integration idempotency/name-preservation test. Real Supabase run BLOCKED — credentials missing. |
| O6 | Admin-only `POST /api/matches/:id/simulate` commits exactly one delivery via shared `commitDelivery(matchId, deliveryInput)` used by simulator too; post-commit publish | NOT STARTED | Phase 3 builds `commitDelivery`; endpoint exposed in Phase 8 (or earlier once admin auth exists). |
| O7 | Every ball stores template commentary immediately; after over completes, batch Gemini commentary validated by seq, stored replacement, separate `commentary` events; fallback retained | NOT STARTED | Phase 7. |
| O8 | Max 20 overs per innings (no over 21); predictions for overs not bowled settled `void` exactly once, visible in history | NOT STARTED | Phase 5. |
| O9 | Remove external real-cricket API integration (no CricketData/CricAPI/Sportmonks/Entity Sport, no `CRICKET_API_KEY` / `CRICKET_API_BASE`) | VERIFIED | No integration exists. `.env.example` and env schema omit `CRICKET_API_*`; `tests/unit/env.test.js` asserts these keys are not part of config. `demo` simulator will be the sole match source. |
| O10 | Phase 4 public production 50-client load test with real measurements (max/avg/P95/P99 latency, missing, duplicates, reconnect success rate) | BLOCKED | Requires Phase 4 implementation plus public deployment credentials. Local tests will not substitute. |
| O11 | Post-Phase-7 priority and feature freeze | POLICY ACTIVE | After mandatory verification: fix mandatory failures first, then G2 → PWA → G1. No major features after 26 Dec 2026. |

---

## 3. Phase 1 verification evidence

| Check | Command | Result |
|---|---|---|
| Unit tests (env config) | `npm test` | `tests/unit/env.test.js` — 7/7 passed |
| Integration tests (health, API fallback, security, SPA/static serving) | `npm test` | `tests/integration/health.test.js` — 6/6 passed; `tests/integration/static.test.js` — 5/5 passed |
| WebSocket foundation tests | `npm test` | `tests/websocket/socket.test.js` — 11/11 passed |
| Frontend shell tests (jsdom) | `npm test` | `tests/frontend/app.test.jsx` — 4/4 passed |
| **Total test suite** | `npm test` | **33/33 tests passed** |
| Production frontend build | `npm run build` | Vite 6.4.6 build succeeded (`client/dist`: HTML 0.74 kB, CSS 16.21 kB, JS 265.24 kB) |
| Production smoke test | `node server/src/server.js` (NODE_ENV=production) + `npm run smoke` | 6/6 checks passed: health, SPA root, SPA fallback, API 404, hashed asset caching, WebSocket ping/pong |
| Dev proxy (`/api` and `/ws`) | Express on :3000 + Vite on :5173 | PASS: `http://localhost:5173/api/health` → `{"status":"ok"}`; `ws://localhost:5173/ws?matchId=demo&since=0` + ping → `{"type":"pong"}` |
| Git commit | `git log --oneline -1` | `2688193 chore: phase 1 foundation with Express API, WebSocket hub and React shell` |
| Initial public deployment | — | BLOCKED: no hosting credentials available in environment |

---

## 4. Phase 2 verification evidence

| Check | Command | Result |
|---|---|---|
| Env/config unit tests (Phase 1 + 6543 rejection, SSL/pool, `assertRuntimeConfig`) | `npm test` | `tests/unit/env.test.js` — 13/13 passed |
| DB pool/transaction/redaction unit tests | `npm test` | `tests/unit/db.test.js` — 10/10 passed |
| Auth service unit tests (signup/login/token verification, role always from profiles) | `npm test` | `tests/unit/auth.service.test.js` — 26/26 passed |
| Admin seed unit tests (validation, pagination, idempotency, race recovery, secret safety) | `npm test` | `tests/unit/adminSeed.test.js` — 12/12 passed |
| Auth HTTP routes, middleware, role enforcement, rate limiter | `npm test` | `tests/integration/auth.routes.test.js` — 14/14 passed |
| PGlite schema/migration/seed/constraints/repository/auth-flow integration | `npm test` | `tests/integration/database.integration.test.js` — 9/9 passed (SQL executed in embedded Postgres; Supabase Auth faked) |
| Frontend auth UI tests | `npm test` | `tests/frontend/auth.test.jsx` — 10/10 passed; existing `app.test.jsx` 4/4 passed |
| **Total test suite** | `npm test` | **120/120 tests passed across 11 files** |
| Production frontend build | `npm run build` | Vite build succeeded (`client/dist`: HTML 0.74 kB, CSS 18.28 kB, JS 276.88 kB) |
| Production smoke test | Dummy-format env + `node server/src/server.js` (NODE_ENV=production) + `npm run smoke` | 8/8 checks passed: health, SPA root, SPA fallback, API 404, `/api/auth/me` 401, `/api/auth/signup` 400 validation, hashed asset caching, WebSocket ping/pong |
| Fail-fast config checks | `node server/src/server.js` / `npm run seed:admin` without credentials | Exits 1 with clear missing-variable lists; no secret values printed |
| Live Supabase migrations, `seed:admin` and auth flows | — | BLOCKED: no `DATABASE_URL`, Supabase keys or `ADMIN_EMAIL`/`ADMIN_PASSWORD` in the environment |
| Public deployment | — | BLOCKED: no hosting credentials |

---

## 5. Open blockers

1. **Public deployment (E4, O10):** no Railway/Render/Fly/Vercel token or CLI is configured in this environment. A provider account/token is required to deploy the build to an always-on public URL. Deployment config (`railway.json`, `.nvmrc`) and verification script (`scripts/smoke.mjs`) are prepared.
2. **Live Phase 2 credentials:** `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` are still not set. Phase 2 is implemented and tested with PGlite + fake Supabase clients; running migrations/seed/admin seeding and auth against the real Supabase project requires these credentials. `GEMINI_API_KEY` and `GROQ_API_KEY` are also unset (Phases 6–7).
3. **Supabase project region** must be checked before choosing the hosting region (`docs/DEPLOYMENT.md`).

---

## 6. Phase status

| Phase | Scope | Status |
|---|---|---|
| Phase 1 | Foundation, Express server, static frontend serving, `/api/health`, WebSocket foundation, Vite/Tailwind client shell, env validation, tests, deployment prep | COMPLETE (deployment blocked) |
| Phase 2 | PostgreSQL schema/migrations, Supabase Auth, roles, admin seed, auth UI | IMPLEMENTED (live Supabase + deployment verification BLOCKED) |
| Phase 3 | Scoring engine, transactional `commitDelivery`, simulator (2500 ms deadline scheduler, single writer), lifecycle, `/api/matches` snapshot, scoreboard UI | NOT STARTED |
| Phase 4 | WebSocket ball fan-out, batch replay/live handoff, reconnect client, production 50-client load test | NOT STARTED |
| Phase 5 | Predictions, locking, settlement, voiding, leaderboard, UI | NOT STARTED |
| Phase 6 | Chat, rate limit, Groq moderation, realtime chat UI | NOT STARTED |
| Phase 7 | Template + Gemini commentary with per-over replacement, Ask the Match, UI | NOT STARTED |
| Phase 8 | Mandatory verification and fixes, then G2 → PWA → G1, final deployment checks, docs, walkthrough | NOT STARTED |
