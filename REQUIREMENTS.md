# Krikbuzz Live — Requirements Tracker

Last updated: 2026-12-25 (Phases 1–7, G2, PWA offline scorecard, G1 Redis bridge, production hardening and commentary false-rejection/per-ball fallback fixes implemented; 319/319 tests pass; live DB/readiness, Groq/Gemini/Redis connectivity verified; live auth login and public deployment still blocked)
Target deadline: 27 December 2026, 23:59 IST
Feature freeze: 26 December 2026

Status values: `NOT STARTED` · `IN PROGRESS` · `IMPLEMENTED` · `VERIFIED` · `BLOCKED`

A requirement is marked `VERIFIED` only when a test or deployment check has actually run and its evidence is recorded here.

---

## 1. Mandatory competition requirements

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| M1 | Auth and roles — signup, login, Bearer token, fan/admin enforced server-side | IMPLEMENTED | `POST /api/auth/signup` (role forced `fan`), `POST /api/auth/login`, `GET /api/auth/me`; Bearer verification via Supabase + role read from `profiles` on every request; `authenticate`/`requireFan`/`requireAdmin`; auth UI with validation, errors, persistence and `/api/auth/me` re-verification. Evidence: `auth.service.test.js` (26), `auth.routes.test.js` (14), `database.integration.test.js` (9, PGlite + fake Supabase), `tests/frontend/auth.test.jsx` (10), `sessionExpiry.test.jsx` (3). Live PostgreSQL/Auth settings verified (200) on 25 Dec 2026; configured admin login returned 401, so live login/signup/admin seed and public URL verification remain BLOCKED until valid credentials/hosting exist. |
| M2 | Live feed and data model — sequenced balls, replay, correct scorecard | IMPLEMENTED | Scoring rules, transactional `commitDelivery` with `FOR UPDATE`, monotonic `seq`, scorecard/overs/run rate, all delivery types, over-end prediction settlement, innings/game transitions, post-commit publish, snapshot and balls repository, `GET /api/matches`, `GET /api/matches/:id/balls?since=`, admin `POST /api/matches/:id/simulate`, and scoreboard UI. Evidence: `scoring.test.js` (25), `scoring.integration.test.js` (10, PGlite), `matchCentre.test.jsx` (4), full suite 319/319. Real Supabase simulator cadence and public URL verification BLOCKED — no credentials/hosting token. |
| M3 | Realtime — `/ws` fan-out, 50-client delivery under 1 s, reconnect replay with batch handoff | IN PROGRESS | WebSocket upgrade validates match, replay from `since` with bounded batches, live buffering during replay, ascending dedupe, reconnect backoff, REST gap backfill, connection state, and post-commit fan-out for ball/commentary/chat/leaderboard/innings-summary events. Local evidence: `socket.test.js` (11), `replay.test.js` (3, including 50 clients under 1 s locally), `liveFeed.test.jsx` (2). Public production 50-client test is BLOCKED on deployment/credentials; local results are not a substitute. |
| M4 | Predictions and leaderboard — locking, 10/3/0 scoring, no double predictions, voiding | IMPLEMENTED | `predictions.service.js`: server-side target resolution (next over, plus innings-2 over 1 while innings 1 is live), match-row `FOR UPDATE`, lock at first delivery, unique fan/innings/over, `10/3/0` scoring (same bucket 10, adjacent/6–10 runs 3, 0–5 vs 11+ 0), void when unbowled, history, leaderboard excluding `void`, hook broadcast. Routes `GET /:id/predictions/target`, `GET /:id/predictions/me`, `POST /:id/predictions`, `GET /:id/leaderboard`; `PredictionPanel`/`LeaderboardPanel`. Evidence: `predictions.integration.test.js` (3), `tests/frontend/predictions.test.jsx` (3). |
| M5 | Fan chat — realtime, 5 messages / 10 s rate limit, AI moderation (422 blocked, 503 outage) | IMPLEMENTED | `groqModeration.service.js` strict safe/unsafe parsing, timeout, fail-closed 503; `chat.service.js` validates text (max 500), checks match, moderates before persistence, stores approved messages and publishes `chat` events; routes `GET/POST /:id/chat` with validation before rate limiter, 422 blocked, 503 unavailable; `ChatPanel`. Evidence: `groqModeration.test.js` (4), `chat.integration.test.js` (3), `tests/frontend/chat.test.jsx` (3). Live Groq moderation returned SAFE on 25 Dec 2026; full public chat route exercise pending deployment. |
| M6 | AI — grounded commentary (Gemini) and Ask the Match, never blocking live feed | IMPLEMENTED | Template commentary stored at commit in `templateCommentary.service.js` (re-exported by `rules.js`); `geminiCommentary.service.js` validates seq-keyed over commentary; `commentary.service.js` runs off the live path after over completion, skips with no subscribers, retries boundedly, replaces only template rows, publishes `{type:'commentary', seq, text}`; `geminiAsk.service.js` + `ask.service.js` whitelist intents, compute 8 grounded facts from PostgreSQL, refuse unsupported/missing data, numerically validate Gemini phrasing and fall back deterministically. Evidence: `aiCommentary.test.js` (14, including API-key header, Gemini 2.5/3 thinking config, contextual dismissal detection, wicket contradictions, squad-name validation and Ask `maxOutputTokens: 256`), `askFacts.test.js` (3), `aiCommentary.integration.test.js` (5, including per-ball template fallback), `ask.integration.test.js` (3, quota 20/60 s per user), `tests/frontend/ask.test.jsx` (3). Live Gemini commentary, Ask and innings-summary service smoke calls returned 200 on 25 Dec 2026. |
| M7 | Product quality — mobile-first UI, loading/empty/error states, keyboard and screen-reader basics | IMPLEMENTED | Responsive dark mobile-first UI with skip link, landmarks, focus rings, status roles, labelled tables/lists/panels, loading/empty/error/stale states across auth, scoreboard, predictions, leaderboard, chat, Ask, innings summaries and offline scorecard. Evidence: `app.test.jsx` (4), `auth.test.jsx` (10), `introVideo.test.jsx` (3, modal dialog/aria-modal, focus trap/Escape/Skip/session, contained GIF), `sessionExpiry.test.jsx` (3, global 401 redirect/403 separation), `matchCentre.test.jsx` (4), `predictions.test.jsx` (3), `chat.test.jsx` (3), `ask.test.jsx` (3), `inningsSummary.test.jsx` (3), `offlineScorecard.test.jsx` (3), `liveFeed.test.jsx` (2); production build passes. Real-browser screen-reader/offline manual acceptance pending deployment. |
| G1 | Redis Pub/Sub scale-out across 2 instances | IMPLEMENTED | `websocket/redisBridge.js` publishes local + Redis events with origin dedupe, bridges remote events into each local `MatchHub`, tracks remote subscriber presence for AI skip logic, and falls back to local-only delivery when Redis is unavailable; `REDIS_URL` optional. Evidence: `tests/websocket/redisBridge.test.js` (2: two HTTP/WS instances exchange ball/chat/leaderboard events without duplicates and sync presence via a RESP broker; unavailable Redis keeps local delivery). Real Redis server deployment/verification BLOCKED (no Redis server in environment). |
| G2 | AI innings summary with 3 highlights on innings end | IMPLEMENTED | `geminiInningsSummary.service.js` builds deterministic innings facts/template and validates exactly 3 highlights + numeric grounding; `inningsSummary.service.js` runs on `onInningsEnd`, is idempotent per match/game/innings, retries Gemini then falls back to template, persists `innings_summaries`, publishes `{type:'innings_summary', ...}`, and serves `GET /api/matches/:id/summaries`; `InningsSummaryPanel` merges history + live events. Evidence: `inningsSummary.integration.test.js` (3, PGlite), `tests/frontend/inningsSummary.test.jsx` (3). Live Gemini innings-summary service returned 200 with 3 highlights on 25 Dec 2026; full public route exercise pending deployment. |
| B1 | Wicket notifications | NOT STARTED | Optional; not implemented. |
| B2 | PWA with offline scorecard | IMPLEMENTED | `manifest.webmanifest`, 192/512 PNG icons, `sw.js` app-shell cache (network-first navigations, cache-first hashed assets, never intercepts `/api` or `/ws`), production-only service-worker registration; `useMatches` persists successful `/api/matches` snapshots in safe localStorage and renders the last saved scorecard with an explicit offline stale indicator when offline. Evidence: `tests/unit/pwaAssets.test.js` (3), `tests/frontend/offlineScorecard.test.jsx` (3). Manual browser offline/install acceptance pending public deployment. |
| B3 | Voice Ask the Match | NOT STARTED | Optional; not implemented. |
| E1 | API contract tests | IMPLEMENTED | Health/readiness/API fallback/security (`health.test.js` 9, including `/api/ready` healthy/missing-pool/failure), static/SPA (`static.test.js` 5), auth routes (`auth.routes.test.js` 14), matches/simulate (`scoring.integration.test.js` 10), predictions (`predictions.integration.test.js` 3), chat (`chat.integration.test.js` 3), commentary (`aiCommentary.integration.test.js` 5), Ask (`ask.integration.test.js` 3), innings summaries (`inningsSummary.integration.test.js` 3). Full suite 319/319 across 51 files. |
| E2 | Database transaction tests | IN PROGRESS | `db.test.js` covers transaction commit/rollback/release; `database.integration.test.js` covers migrations, seed, constraints, repository role safeguards, cascades and auth role flow; `scoring.integration.test.js` covers atomic commits, rollback, serialised concurrent commits, settlement/voiding, transitions and simulator restart; `predictions.integration.test.js` covers locking and concurrent duplicate requests. Runs in PGlite; real Supabase Postgres row-lock/advisory-lock behaviour BLOCKED on credentials. |
| E3 | 50-client WebSocket test (local + public production URL) | IN PROGRESS | Local: `tests/websocket/replay.test.js` — 50 clients receive every live ball under 1 s in-process. Public production URL measurements (max/avg/P95/P99 latency, missing, duplicates, reconnect success) BLOCKED on deployment. |
| E4 | Deployment verification | BLOCKED | No hosting provider credentials/token/CLI in environment. Local production build succeeds without warning and PWA assets are emitted. `scripts/smoke.mjs` passes 9/9 against the configured PostgreSQL project with simulator/external sync disabled, plus `/api/ready` 200 and `/api/matches` 200. Live DB/Auth settings/AI/Redis connectivity passed; public simulator cadence, public URL, public 50-client load and manual browser checks pending hosting/valid admin credentials. |

---

## 2. Authoritative override checklist

| ID | Override requirement | Status | Evidence / notes |
|---|---|---|---|
| O1 | Simulator interval 2500 ms; deadline-based scheduler (no drift), no overlap, post-commit gap monitoring, safe DB recovery, no duplicates, distributed single writer | IMPLEMENTED | `services/simulator.js` deadline scheduler with single-flight, retry backoff, lock ping/reacquire and committed-timestamp gap warning (3 s budget); `db/advisoryLock.js` session-level `pg_try_advisory_lock`; weighted squad generator. Evidence: `simulator.test.js` (7), `advisoryLock.test.js` (5), `scoring.integration.test.js` (10, real simulator loop against PGlite with restart continuity). Real Postgres advisory lock/live cadence BLOCKED on credentials. |
| O2 | `GET /api/matches` returns complete snapshot (`game_no`, `current_innings`, `status`, `scorecard`, `recent_balls`, `last_seq`, teams, batter/bowler stats) | IMPLEMENTED | Snapshot returns game/innings/status/teams/scorecard/batters/bowlers/recent_balls/last_seq/updated_at; UI renders scoreboard, recent balls and player tables with loading/empty/error/stale states. Evidence: `scoring.integration.test.js` (10), `matchCentre.test.jsx` (4). |
| O3 | Separate AI providers: Groq for moderation (`GROQ_API_KEY`), Gemini for commentary and Ask (`GEMINI_API_KEY`), modules `groqModeration.service.js`, `geminiCommentary.service.js`, `geminiAsk.service.js`, `templateCommentary.service.js` | IMPLEMENTED | Separate modules plus `geminiInningsSummary.service.js`; keys/model vars separated in env and `.env.example`; moderation fails closed; commentary/Ask/summary fall back deterministically. Evidence: `groqModeration.test.js` (4), `aiCommentary.test.js` (14, including `x-goog-api-key` header, model-specific thinking config, contextual dismissal detection, squad-name validation and Ask `maxOutputTokens: 256`), `askFacts.test.js` (3), integration suites. Live Groq moderation returned SAFE and Gemini commentary/Ask/innings summary returned 200 on 25 Dec 2026. |
| O4 | Supabase Postgres connection: session pooler or direct, never transaction pooling; `pg` pool, real transactions, `SELECT ... FOR UPDATE`, advisory locks held on session; region-matched hosting | IMPLEMENTED | `pg.Pool` TLS modes/timeouts; env and `parseDatabaseUrl` reject port 6543; `withTransaction` releases on all paths; `commitDelivery` locks match row `FOR UPDATE`; session advisory-lock adapter. PGlite serialises `pool.connect`. Real Supabase endpoint/row locks/advisory locks and region-matched hosting BLOCKED on credentials. |
| O5 | Admin seed script (`ADMIN_EMAIL`, `ADMIN_PASSWORD`), Supabase admin client, idempotent, profile role `admin`, never prints secrets, `npm run seed:admin` | IMPLEMENTED | `seedAdmin.js` + `adminSeed.service.js` validates config, paginates `listUsers`, creates/recovers auth user, upserts `profiles.role='admin'`, redacts secrets, never returns password. Evidence: `adminSeed.test.js` (12), PGlite integration idempotency test. Real Supabase run BLOCKED — credentials missing. |
| O6 | Admin-only `POST /api/matches/:id/simulate` commits exactly one delivery via shared `commitDelivery(matchId, deliveryInput)` used by simulator too; post-commit publish | IMPLEMENTED | Route requires Bearer admin, rejects non-empty bodies with 400, calls `simulationService.simulateOnce` → shared `commitDelivery` → post-commit publish hook; admin/fan/unknown cases tested in `scoring.integration.test.js` (10). Real Supabase-auth verification BLOCKED; PGlite + fake auth passes. |
| O7 | Every ball stores template commentary immediately; after over completes, batch Gemini commentary validated per delivery by seq, stored replacement, separate `commentary` events; fallback retained per line | IMPLEMENTED | Every ball stores deterministic template commentary in its row and ball event; `commentary.service.js` upgrades completed overs off the live path, validates exact seq-keyed mapping structure, validates each line independently (contextual dismissal claims, wicket contradictions, grounded numbers, non-participating squad names), replaces only validated `template` rows, leaves rejected/missing lines on template, publishes `{type:'commentary', seq, text}` only for updated lines, retries malformed/provider failures boundedly, records squad-context availability and skips without subscribers. Evidence: `aiCommentary.test.js` (14), `aiCommentary.integration.test.js` (5). Live Gemini commentary service call returned 200 on 25 Dec 2026 (Gemini 3 thinkingLevel config fix verified). |
| O8 | Max 20 overs per innings (no over 21); predictions for overs not bowled settled `void` exactly once, visible in history | IMPLEMENTED | 120-legal-ball cap rejects over 21; over-end settlement 10/3/0; innings/game-end voiding exactly once inside `commitDelivery`; target resolver rejects over 21; void rows shown in history and excluded from leaderboard. Evidence: `scoring.integration.test.js` (10), `predictions.integration.test.js` (3), `scoring.test.js` (25). |
| O9 | External real-cricket API integration (superseded on 2026-12-23/24 by project owner request; formerly removal) | IMPLEMENTED | Optional backend-only CricketData.org integration: `cricketDataProvider.js`, `externalMatches.service.js`, `externalSyncPoller.js`, `cricketApiQuota.js`, isolated `external_matches`/`cricket_api_quota`/`cricket_provider_state` tables (migration 003), `/api/external-matches` routes, external match WebSocket subscriptions and frontend panels. Disabled by default (`CRICKET_API_ENABLED=false`), server-only key, hourly poll capped by a durable 100 hits/day UTC quota. Evidence: `cricketDataProvider.test.js`, `externalSyncPoller.test.js`, `externalMatches.integration.test.js`, `externalMatches.test.jsx`, `socket.test.js` external subscriptions. Live key verified 2026-12-24: `currentMatches` and `match_scorecard` succeed; `match_bbb` unavailable on free plan and reported honestly. `demo` simulator remains separate. |
| O10 | Phase 4 public production 50-client load test with real measurements (max/avg/P95/P99 latency, missing, duplicates, reconnect success rate) | BLOCKED | Requires public deployment credentials. Local 50-client test is recorded separately and not substituted. |
| O11 | Post-Phase-7 priority and feature freeze | POLICY ACTIVE | Implemented after mandatory code: G2 → PWA → G1. No major features after 26 Dec 2026. |

---

## 3. Phase 1 verification evidence

| Check | Command | Result |
|---|---|---|
| Unit tests (env config) | `npm test` | Covered by `tests/unit/env.test.js` (15 current) |
| Integration tests (health, readiness, API fallback, security, SPA/static serving) | `npm test` | `health.test.js` 9/9; `static.test.js` 5/5 |
| WebSocket foundation tests | `npm test` | `socket.test.js` 11/11 |
| Frontend shell tests | `npm test` | `app.test.jsx` 4/4 |
| Production frontend build / initial smoke / dev proxy | historical | Recorded in git history and Phase 1 commit `2688193` |
| Initial public deployment | — | BLOCKED: no hosting credentials available in environment |

---

## 4. Phase 2 verification evidence

| Check | Command | Result |
|---|---|---|
| Env/config tests (6543 rejection, SSL/pool, `assertRuntimeConfig`) | `npm test` | `env.test.js` 15/15 |
| DB pool/transaction/redaction tests | `npm test` | `db.test.js` 11/11 (includes duplicate pool `error`-handler guard) |
| Auth service / admin seed unit tests | `npm test` | `auth.service.test.js` 26/26; `adminSeed.test.js` 12/12 |
| Auth HTTP routes and role enforcement | `npm test` | `auth.routes.test.js` 14/14 |
| PGlite schema/migrations/seed/repository/auth flow | `npm test` | `database.integration.test.js` 9/9 |
| Frontend auth UI | `npm test` | `auth.test.jsx` 10/10 |
| Fail-fast config checks | `node server/src/server.js` / `npm run seed:admin` without credentials | Exits 1 with clear missing-variable lists; no secret values printed |
| Live PostgreSQL connectivity/core tables/readiness | 25 Dec live probe | `SELECT 1` OK; 6 core tables present; demo match present; `/api/ready` 200 |
| Live Supabase Auth settings | 25 Dec live probe | `/auth/v1/settings` 200 |
| Live Supabase migrations, `seed:admin`, auth login | 25 Dec live probe | Configured admin login returned 401; full auth/signup/admin-seed verification BLOCKED on valid credentials |
| Public deployment | — | BLOCKED: no hosting credentials |

---

## 5. Phase 3 verification evidence

| Check | Command | Result |
|---|---|---|
| Scoring rules unit tests | `npm test` | `scoring.test.js` 25/25 |
| Simulator / advisory lock unit tests | `npm test` | `simulator.test.js` 7/7; `advisoryLock.test.js` 5/5 (fake pg pool) |
| Scoring engine, lifecycle, simulator loop, routes in PGlite | `npm test` | `scoring.integration.test.js` 10/10 (all delivery types, post-commit event, settlement/void, 10 wickets, 120-ball cap, chase target, rollback, concurrent commits, generator restart, real simulator loop, snapshot/balls/admin-only simulate) |
| Frontend scoreboard/live polling tests | `npm test` | `matchCentre.test.jsx` 4/4 |
| Live simulator cadence / real PostgreSQL row locks | — | BLOCKED: needs real Supabase Postgres and public deployment |

---

## 6. Phases 4–7 verification evidence

| Check | Command | Result |
|---|---|---|
| WebSocket replay/live handoff, buffering, 50-client local fan-out and client reconnect | `npm test` | `tests/websocket/replay.test.js` 3/3; `socket.test.js` 11/11; `tests/frontend/liveFeed.test.jsx` 2/2 |
| Predictions, locking, duplicate prevention, 10/3/0 settlement, voiding, leaderboard, broadcast and UI | `npm test` | `predictions.integration.test.js` 3/3; `tests/frontend/predictions.test.jsx` 3/3 |
| Chat validation, 5/10 s quota, Groq fail-closed moderation, persistence/broadcast and UI | `npm test` | `groqModeration.test.js` 4/4; `chat.integration.test.js` 3/3; `tests/frontend/chat.test.jsx` 3/3 |
| Template/Gemini over commentary, per-line fallback, idempotency, grounded Ask, quota and UI | `npm test` | `aiCommentary.test.js` 14/14; `askFacts.test.js` 3/3; `aiCommentary.integration.test.js` 5/5; `ask.integration.test.js` 3/3; `tests/frontend/ask.test.jsx` 3/3 |
| Real AI provider calls, public 50-client latency, live simulator | — | BLOCKED: missing `GEMINI_API_KEY`, `GROQ_API_KEY`, `DATABASE_URL`, hosting credentials |

---

## 7. Phase 8 (G2 → PWA → G1) and full-suite evidence

| Check | Command | Result |
|---|---|---|
| G2 innings summary: facts/template, exactly 3 highlights, numeric grounding, idempotency, fallback, publish and list route | `npm test` | `tests/integration/inningsSummary.integration.test.js` 3/3 (PGlite); `tests/frontend/inningsSummary.test.jsx` 3/3 |
| PWA manifest, icons, service worker scope and offline cache behavior | `npm test` | `tests/unit/pwaAssets.test.js` 3/3; `tests/frontend/offlineScorecard.test.jsx` 3/3 |
| G1 Redis Pub/Sub two-instance fan-out, dedupe, presence and local fallback | `npm test` | `tests/websocket/redisBridge.test.js` 2/2 (two real HTTP/WS instances + Redis-protocol broker; unavailable Redis fallback). Real Redis server deployment BLOCKED — no server/credentials. |
| Production hardening: `/api/ready`, session expiry, modal intro, pool error guard, per-ball fallback, WebSocket limits, Gemini header/grounding/thinking config | `npm test` | `health.test.js` 9/9; `sessionExpiry.test.jsx` 3/3; `introVideo.test.jsx` 3/3; `db.test.js` 11/11; `aiCommentary.test.js` 14/14; `aiCommentary.integration.test.js` 5/5; hardened websocket suites pass |
| **Full test suite** | `npm test` | **319/319 tests passed across 51 files** (25 Dec 2026) |
| Production frontend build | `npm run build` | Vite build succeeded without size warnings; manifest, service worker and 192/512 icons emitted |
| Production dependency audit | `npm audit` | **0 vulnerabilities total** after Vitest 5.1.2, coverage 5.1.2 and jsdom 29.1.1 upgrades |
| Live PostgreSQL/readiness | temporary production server + real `.env` | `SELECT 1` OK; core tables 6; demo match present; `/api/ready` 200 `{"status":"ready"}`; `/api/matches` 200 with 4 matches |
| Live provider connectivity | scripts | Supabase Auth settings 200; Groq models 200 + moderation SAFE; Gemini models 200 + commentary/Ask/innings-summary 200; Redis PING PONG |
| Live auth login | production server + configured admin credentials | **401** — configured `ADMIN_EMAIL`/`ADMIN_PASSWORD` did not authenticate; live signup/login/admin-seed verification remains blocked until valid credentials exist |
| Production smoke (configured DB, simulator/external sync disabled) | `npm run smoke -- http://localhost:3998` | **9/9 checks passed** (health, SPA root/fallback, API 404, auth 401/400, hashed JS asset, PWA manifest/SW/icon, WS ping/pong); `/api/ready` 200; `/api/matches` 200 with 4 matches |
| Production smoke (dummy env) | earlier local attempt | 8/9 — WebSocket match validation needs a reachable DB; superseded by configured-DB smoke |
| Live providers | 25 Dec probes | Supabase Auth settings 200; Groq moderation SAFE; Gemini commentary/Ask/innings summary 200; Redis PING PONG |

---

## 8. Open blockers

1. **Public deployment (E4, O10, M3):** no Railway/Render/Fly/Vercel token or CLI configured. Deployment config (`railway.json`, `.nvmrc`) and `scripts/smoke.mjs` are prepared.
2. **Live credentials:** `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY`, `GROQ_API_KEY` and `REDIS_URL` are not set. Local verification uses PGlite, fake Supabase/AI clients and a Redis-protocol broker.
3. **Supabase project region / hosting region** must be checked before deployment (`docs/DEPLOYMENT.md`).
4. **Manual browser acceptance** for PWA install/offline mode and screen-reader pass must be run against the deployed URL.

---

## 9. Phase status

| Phase | Scope | Status |
|---|---|---|
| Phase 1 | Foundation, Express server, static serving, health, WebSocket foundation, Vite/Tailwind shell, env validation | COMPLETE (deployment blocked) |
| Phase 2 | PostgreSQL schema/migrations, Supabase Auth, roles, admin seed, auth UI | IMPLEMENTED (live DB/Auth settings verified; admin login + deployment BLOCKED) |
| Phase 3 | Scoring engine, transactional `commitDelivery`, simulator, lifecycle, `/api/matches`, scoreboard UI | IMPLEMENTED (live simulator/public deployment BLOCKED) |
| Phase 4 | WebSocket ball fan-out, batch replay/live handoff, reconnect client, local 50-client test, public load test | IMPLEMENTED locally; public 50-client test BLOCKED |
| Phase 5 | Predictions, locking, settlement, voiding, leaderboard, UI | IMPLEMENTED |
| Phase 6 | Chat, rate limit, Groq moderation, realtime chat UI | IMPLEMENTED (real Groq calls BLOCKED) |
| Phase 7 | Template + Gemini commentary, grounded Ask, UI | IMPLEMENTED (live Gemini service smoke verified; public route pending deployment) |
| Phase 8 | G2 innings summary, PWA offline scorecard, G1 Redis bridge, docs; final live deployment/walkthrough | IMPLEMENTED locally; live verification BLOCKED |
