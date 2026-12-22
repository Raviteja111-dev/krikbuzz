# Krikbuzz Live — Implementation Plan

Last updated: 2026-12-22 (Phase 2 implemented; live Supabase and deployment verification blocked)
Deadline: 27 December 2026, 23:59 IST · Feature freeze: 26 December 2026

Only one phase is executed at a time. A phase is complete only when its tests pass, the build works, the deployed URL is verified (when deployment credentials are available), and `REQUIREMENTS.md` is updated with evidence. No optional feature starts while a mandatory requirement is failing.

## Conflict resolution (overrides win)

| Original master prompt | Authoritative override | Resolution |
|---|---|---|
| Simulator interval 3000 ms | 2500 ms, max gap 3 s, deadline scheduler, single writer | Env defaults to 2500 ms and rejects > 3000 ms; scheduler and advisory lock in Phase 3. |
| Optional real cricket API (Phase 8) | Remove all external cricket API integration | Not implemented; no `CRICKET_API_*` env; `demo` simulator is the only source. |
| Gemini preferred for all AI | Groq for moderation; Gemini for commentary + Ask | Separate service modules and keys; moderation never uses Gemini. |
| Redis optional G1 before G2/PWA | Post-Phase-7 order: G2 → PWA → G1 | Follow override order after mandatory verification. |
| 50-client local test | Public production URL test required for M3 | M3 cannot be VERIFIED until the public 50-client test passes; local results are reported separately. |
| Simple ball commentary | Template stored with ball + over-end batch Gemini replacement with `commentary` events | Implemented in Phase 7 exactly as specified. |
| General prediction rules | Max 20 overs; unpredicted-target overs settled `void` | Implemented in Phase 5. |
| Supabase generic DB | Session pooler or direct Postgres, never transaction pooling | Documented in `docs/DEPLOYMENT.md`, implemented in Phase 2. |

## Phase status

### Phase 1 — Foundation, server, static frontend, health, first deployment — COMPLETE (deployment BLOCKED)

Delivered:

- npm workspaces monorepo (`client`, `server`), root scripts, `.gitignore`, `.env.example`, validated env config.
- Express app with Helmet/CSP, JSON limits, request logging, error handler, exact `GET /api/health`, JSON 404 for unknown `/api`, `/ws` non-upgrade 426, production static serving + SPA fallback with immutable asset caching.
- WebSocket foundation on the same HTTP server: `/ws?matchId=&since=` validation, JSON upgrade rejection, per-match hub, heartbeat, ping/pong, graceful close.
- React 19 + Vite 6 + Tailwind 3 + React Router + Lucide mobile-first home page with brand, hero, honest empty match state, feature grid, live API status/retry, 404 page, skip link, focus styles, reduced-motion support.
- Vitest setup (node + jsdom), Supertest, `ws` integration tests, `scripts/smoke.mjs` production smoke script.
- Docs: `README.md`, `REQUIREMENTS.md`, `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/API.md`, `docs/DATABASE.md`, `docs/DEPLOYMENT.md`, `docs/WALKTHROUGH.md`.

Verification:

- `npm test`: 33/33 tests pass (env 7, health/API 6, static/SPA 5, WebSocket 11, frontend 4).
- `npm run build`: Vite production build succeeds.
- Production smoke (`NODE_ENV=production node server/src/server.js` + `npm run smoke`): 6/6 checks pass.
- Public deployment: BLOCKED — no hosting token/CLI in the environment. `railway.json`, `.nvmrc` and `docs/DEPLOYMENT.md` are prepared; `scripts/smoke.mjs` is ready to verify the public URL.

### Phase 2 — Database, Supabase auth, roles, admin seed — IMPLEMENTED (live Supabase + deployment verification BLOCKED)

Scope:

1. PostgreSQL schema and versioned migrations in `database/migrations` (`profiles`, `matches`, `match_games`, `innings`, `balls`, `predictions`, `chat_messages`, `innings_summaries`), indexes and constraints. Seed `demo` match.
2. `pg.Pool` with Supabase session pooler or direct Postgres over SSL (never transaction pooling); transaction helper with `BEGIN`/`COMMIT`/`ROLLBACK` and connection release.
3. Supabase clients: backend-only service-role admin client (`autoRefreshToken:false`, `persistSession:false`) and anonymous client for password sign-in. No service-role key in frontend.
4. `POST /api/auth/signup`, `POST /api/auth/login` with exact response contracts, Zod validation, duplicate/weak password/invalid credential handling, profile creation with role `fan` only.
5. `authenticate`, `requireFan`, `requireAdmin` middleware; token verified via Supabase; role read from `profiles` table.
6. `npm run seed:admin` using Supabase admin client, idempotent, validates `ADMIN_EMAIL`/`ADMIN_PASSWORD`, assigns trusted `admin` role, never prints secrets.
7. Auth UI (signup/login forms, validation, loading/error states, session persistence) and route gating.
8. Tests: auth contracts, role enforcement (seeded admin allowed on admin route; fan 403; no role self-assignment), seed idempotency, DB connectivity.
9. Deploy and verify public URL.

Delivered:

- `database/migrations/001_initial_schema.sql`, `database/schema.sql`, idempotent `database/seed.sql` (`demo` match, game 1, innings 1, 11-player squads).
- `server/src/db/{pool,transaction,migrate,seed,execute}.js`; port 6543 rejected in env and code; SSL modes `auto|require|verify|disable`; `withTransaction` guarantees rollback and release.
- `server/src/config/supabase.js`, `server/src/repositories/profiles.repository.js`, `server/src/services/auth.service.js`, `server/src/services/adminSeed.service.js`.
- `server/src/middleware/{auth,rateLimit}.js`, `server/src/routes/auth.routes.js`, `server/src/runtime.js`; `GET /api/auth/me` convenience endpoint; server fails fast on missing runtime env and closes the pool on shutdown.
- Scripts: `npm run db:migrate`, `npm run db:seed`, `npm run seed:admin`.
- Frontend: `AuthContext` with localStorage persistence verified via `/api/auth/me`, login/signup pages with validation/loading/error states, auth-aware header with admin badge/logout, `/login` and `/signup` routes.
- Tests added: env (Phase 2 cases), DB pool/transaction, auth service, admin seed, auth HTTP/middleware/rate limiter, PGlite database/auth integration, frontend auth UI.

Verification:

- `npm test`: **120/120 tests pass across 11 files** (env 13, DB unit 10, auth service 26, admin seed 12, auth HTTP 14, health 6, static 5, WebSocket 11, PGlite integration 9, frontend shell 4, frontend auth 10).
- `npm run build`: Vite production build succeeds (`client/dist`: HTML 0.74 kB, CSS 18.28 kB, JS 276.88 kB).
- Production smoke with dummy-format DB/Supabase env (`NODE_ENV=production` + `server/src/server.js` + `npm run smoke`): **8/8 checks pass** (health, SPA root, SPA fallback, API 404, `/api/auth/me` 401, `/api/auth/signup` 400 validation, hashed asset caching, WebSocket ping/pong). This verifies routing/startup, not live Supabase.
- Fail-fast startup without credentials exits 1 with missing-variable names; `npm run seed:admin` without credentials exits 1 clearly.
- Exit gate: M1 **IMPLEMENTED**, not fully VERIFIED — live Supabase Auth/Postgres migration, seed, admin seeding and public deployment smoke are BLOCKED (no credentials/hosting token).

Blockers: real Supabase project credentials (`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), `ADMIN_EMAIL`/`ADMIN_PASSWORD`, and hosting credentials are required for end-to-end verification and deployment. Check Supabase region and select matching hosting region.

### Phase 3 — Scoring engine, simulator, lifecycle, scoreboard — NOT STARTED

Scope:

1. Pure scoring module + unit tests for every delivery type (dot, 1, 2, 3, 4, 6, wide, no-ball, bye, leg-bye, wicket, run out), legal balls, overs notation, run rate, extras, batter/bowler stats.
2. `commitDelivery(matchId, deliveryInput)` transactional engine (row lock, seq allocation, insert, score update, over completion, prediction settlement hook, innings/game transitions, void hook, `last_seq`, commit, post-commit event publication). Shared by simulator and admin simulate.
3. Simulator for `demo`: 2500 ms deadline-based scheduling, non-overlap, advisory-lock single writer, rollback-safe retries, committed-timestamp gap monitoring, weighted outcomes, 2 innings × 20 overs, automatic new games, forever loop, restart recovery without seq reset.
4. `GET /api/matches` complete snapshot per override #2; `GET /api/matches/:id/balls?since=<seq>`.
5. Admin seed/admin simulate endpoint wiring where auth is available; admin simulate commits exactly one ball via `commitDelivery`.
6. Match centre scoreboard UI (teams, score, overs, run rate, batters, bowlers, recent balls, innings/game, status) with loading/empty/error states.
7. Tests: scoring units, transaction rollback/no-advance, concurrent writes, sequence persistence, lifecycle transitions, simulator cadence and duplicate prevention.
8. Deploy and verify simulator running on public URL.

Exit gate: M2 VERIFIED; admin simulation access test passes for admin and fails for fan.

### Phase 4 — WebSocket fan-out, replay, client live feed — NOT STARTED

Scope:

1. Hub broadcasts committed ball events post-commit with exact JSON contract (`type:"ball"`, increasing `seq`, match/innings/over/ball/player/runs/extras/wicket/commentary).
2. Reconnect replay with live buffering, bounded batch history reads, ascending order, deduped flush, high-water mark; `since=0` works.
3. Chat/commentary/leaderboard event plumbing reserved.
4. React client: initial snapshot via `GET /api/matches`, render, load recent balls, read `last_seq`, connect `/ws?matchId=demo&since=last_seq`; auto reconnect with exponential backoff, persisted last seq, gap detection + REST backfill, connection indicator, cleanup.
5. WebSocket tests: public connect, replay from since, no gaps/dupes, replay/live handoff, 50 clients under 1 s locally.
6. **Deploy and run the 50-client test against the public production URL** (required by override #10): 50 simultaneous clients, all balls, latency max/avg/P95/P99, missing/duplicates, reconnect with nonzero seq and `since=0`, reconnect during live balls, batch replay, simultaneous reconnect. Record real measurements in `REQUIREMENTS.md` / deployment doc.

Exit gate: M3 VERIFIED only after public test passes; diagnose/fix/redeploy/repeat if it fails.

### Phase 5 — Predictions and leaderboard — NOT STARTED

Scope:

- Prediction target resolution server-side (next over + innings 2 over 1 exception while innings 1 active), lock at first delivery, one per fan per over, reject invalid past/current/future/over-21, transaction + unique constraint.
- Settlement after over completion: 10/3/0, extras included, idempotent, leaderboard update + broadcast.
- Void settlement when innings/game ends before target over is bowled; void visible in history; never 0/3/10; exactly once.
- Prediction UI (target, buckets, lock, history, result/points) and leaderboard UI.
- Tests for all acceptance cases including concurrent duplicate requests and void paths.

Exit gate: M4 VERIFIED.

### Phase 6 — Fan chat and AI moderation — NOT STARTED

Scope:

- `POST /api/matches/:id/chat` (auth, validation, 5 messages / 10 s per user), previous messages load, realtime `chat` event per match.
- `groqModeration.service.js` using `GROQ_API_KEY` only; blocked → 422; provider unavailable/timeout/malformed → 503; never persist/broadcast unmoderated; fail closed.
- Chat UI with safe rendering, timestamps, loading/empty/error states, moderation feedback.
- Tests: approval, 422 blocked, 503 unavailable, rate limit (5 allowed, 6th rejected), no persistence/broadcast of blocked messages, realtime delivery.

Exit gate: M5 VERIFIED.

### Phase 7 — AI commentary and Ask the Match — NOT STARTED

Scope:

- `templateCommentary.service.js`: deterministic commentary for every delivery, stored in ball row at commit and included in ball event (no AI wait).
- `geminiCommentary.service.js`: one batch call per completed over, strict seq validation, replacement stored, separate `{type:"commentary", seq, text}` events; fallback retained on failure; skip AI when no subscribers; bounded retry; no duplicate/conflicting updates.
- `geminiAsk.service.js` + grounded Ask pipeline: intent whitelist → server-calculated facts from PostgreSQL → Gemini phrasing (or safe fallback/refusal) → never invents stats; per-user quota.
- UI: commentary updates in feed, Ask the Match with suggestions, loading/error/refusal states.
- Tests: grounding, unknown refusal, AI failure/fallback, seq mapping validation, no blocking of live feed.

Exit gate: M6 VERIFIED; M7 verified across all screens; full mandatory regression pass.

### Phase 8 — Verification, optional features, final hardening — NOT STARTED

Order (override #11):

1. **Final mandatory testing first:** M1–M7, DB transaction correctness, public API contracts, production WebSocket behavior, public 50-client results. Fix mandatory failures before any bonus.
2. **G2 — AI innings summary:** innings-end job generates summary + 3 highlights from stored data, persisted and displayed.
3. **PWA:** manifest, service worker, offline scorecard cache, stale-data indicator.
4. **G1 — Redis Pub/Sub** across 2 instances with single simulator writer; only if verified by an actual two-instance test.
5. Bonus if time permits after all mandatory work: wicket push notifications, voice Ask.
6. Final docs (`README`, architecture/API/DB/deployment/walkthrough), security pass, graceful restart/DB recovery check, final deployment verification, `REQUIREMENTS.md` evidence.

Feature freeze 26 December 2026: after that only fixes, security, stability, deployment checks, docs and walkthrough prep.
