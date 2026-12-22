# Krikbuzz Live — Requirements Tracker

Last updated: 2026-12-22 (Phase 1 complete)
Target deadline: 27 December 2026, 23:59 IST
Feature freeze: 26 December 2026

Status values: `NOT STARTED` · `IN PROGRESS` · `IMPLEMENTED` · `VERIFIED` · `BLOCKED`

A requirement is marked `VERIFIED` only when a test or deployment check has actually run and its evidence is recorded here.

---

## 1. Mandatory competition requirements

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| M1 | Auth and roles — signup, login, Bearer token, fan/admin enforced server-side | NOT STARTED | Planned for Phase 2. |
| M2 | Live feed and data model — sequenced balls, replay, correct scorecard | NOT STARTED | Planned for Phase 3. |
| M3 | Realtime — `/ws` fan-out, 50-client delivery under 1 s, reconnect replay with batch handoff | IN PROGRESS | Phase 1 foundation only: `/ws?matchId=&since=` upgrade validation, JSON 400/404 rejection, ping/pong, per-match hub broadcast. Evidence: `tests/websocket/socket.test.js` (11 tests pass). Ball fan-out and replay pend Phase 4. |
| M4 | Predictions and leaderboard — locking, 10/3/0 scoring, no double predictions, voiding | NOT STARTED | Planned for Phase 5. |
| M5 | Fan chat — realtime, 5 messages / 10 s rate limit, AI moderation (422 blocked, 503 outage) | NOT STARTED | Planned for Phase 6. |
| M6 | AI — grounded commentary (Gemini) and Ask the Match, never blocking live feed | NOT STARTED | Planned for Phase 7. |
| M7 | Product quality — mobile-first UI, loading/empty/error states, keyboard and screen-reader basics | IN PROGRESS | Phase 1 home shell: responsive layout, skip link, landmarks, focus rings, live status region, loading/empty/error states. Evidence: `tests/frontend/app.test.jsx` (4 tests pass), production build served by Express, 6/6 smoke checks. Match centre, predictions, chat and Ask UI pending. |
| G1 | Redis Pub/Sub scale-out across 2 instances | NOT STARTED | Planned after G2 and PWA (per override #11). |
| G2 | AI innings summary with 3 highlights on innings end | NOT STARTED | Planned after mandatory verification (per override #11). |
| B1 | Wicket notifications | NOT STARTED | Optional. |
| B2 | PWA with offline scorecard | NOT STARTED | Planned before G1 (per override #11). |
| B3 | Voice Ask the Match | NOT STARTED | Optional. |
| E1 | API contract tests | IN PROGRESS | Health contract, JSON 404 API fallback, `/ws` 426 fallback, JSON body error, security headers covered in `tests/integration/health.test.js` (6 tests) and `tests/integration/static.test.js` (5 tests). Remaining endpoints pending. |
| E2 | Database transaction tests | NOT STARTED | Needs Phase 2 database; tests planned with Phase 3 scoring engine. |
| E3 | 50-client WebSocket test (local + public production URL) | NOT STARTED | Blocked on Phase 4 implementation and public deployment. |
| E4 | Deployment verification | BLOCKED | No hosting provider credentials/token/CLI exist in the build environment (checked Railway, Render, Fly, Vercel tokens and CLIs — all missing). App is production-ready locally: `npm run build` + `npm start`, `scripts/smoke.mjs` passes 6/6 against production mode. Public URL pending credentials. |

---

## 2. Authoritative override checklist

| ID | Override requirement | Status | Evidence / notes |
|---|---|---|---|
| O1 | Simulator interval 2500 ms; deadline-based scheduler (no drift), no overlap, post-commit gap monitoring, safe DB recovery, no duplicates, distributed single writer | NOT STARTED | Phase 3. Env validation already defaults `SIMULATOR_INTERVAL_MS=2500` and rejects values above 3000 ms (`tests/unit/env.test.js`). |
| O2 | `GET /api/matches` returns complete snapshot (`game_no`, `current_innings`, `status`, `scorecard`, `recent_balls`, `last_seq`, teams, batter/bowler stats) | NOT STARTED | Phase 3. Frontend init order documented in `docs/API.md`. |
| O3 | Separate AI providers: Groq for moderation (`GROQ_API_KEY`), Gemini for commentary and Ask (`GEMINI_API_KEY`), modules `groqModeration.service.js`, `geminiCommentary.service.js`, `geminiAsk.service.js`, `templateCommentary.service.js` | NOT STARTED | Phase 6/7. Env schema and `.env.example` reserve separate keys and model variables; no AI code yet. |
| O4 | Supabase Postgres connection: session pooler or direct, never transaction pooling; `pg` pool, real transactions, `SELECT ... FOR UPDATE`, advisory locks held on session; region-matched hosting | NOT STARTED | Phase 2. Policy recorded in `docs/DEPLOYMENT.md`. |
| O5 | Admin seed script (`ADMIN_EMAIL`, `ADMIN_PASSWORD`), Supabase admin client, idempotent, profile role `admin`, never prints secrets, `npm run seed:admin` | NOT STARTED | Phase 2. |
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

## 4. Open blockers

1. **Public deployment (E4, O10):** no Railway/Render/Fly/Vercel token or CLI is configured in this environment. A provider account/token is required to deploy the Phase 1 build to an always-on public URL. Deployment config (`railway.json`, `.nvmrc`) and verification script (`scripts/smoke.mjs`) are prepared.
2. **Phase 2 credentials:** `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` are not set. Phase 2 can be implemented with mocks/unit tests but end-to-end Supabase verification needs real project credentials.
3. **Supabase project region** must be checked before choosing the hosting region (`docs/DEPLOYMENT.md`).

---

## 5. Phase status

| Phase | Scope | Status |
|---|---|---|
| Phase 1 | Foundation, Express server, static frontend serving, `/api/health`, WebSocket foundation, Vite/Tailwind client shell, env validation, tests, deployment prep | COMPLETE (deployment blocked) |
| Phase 2 | PostgreSQL schema/migrations, Supabase Auth, roles, admin seed, auth UI | NOT STARTED |
| Phase 3 | Scoring engine, transactional `commitDelivery`, simulator (2500 ms deadline scheduler, single writer), lifecycle, `/api/matches` snapshot, scoreboard UI | NOT STARTED |
| Phase 4 | WebSocket ball fan-out, batch replay/live handoff, reconnect client, production 50-client load test | NOT STARTED |
| Phase 5 | Predictions, locking, settlement, voiding, leaderboard, UI | NOT STARTED |
| Phase 6 | Chat, rate limit, Groq moderation, realtime chat UI | NOT STARTED |
| Phase 7 | Template + Gemini commentary with per-over replacement, Ask the Match, UI | NOT STARTED |
| Phase 8 | Mandatory verification and fixes, then G2 → PWA → G1, final deployment checks, docs, walkthrough | NOT STARTED |
