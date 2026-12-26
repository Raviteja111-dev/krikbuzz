# Krikbuzz Live

A real-time cricket match centre built for match day: live scoreboard, ball-by-ball feed with commentary, over predictions, leaderboard, moderated fan chat, grounded AI "Ask the Match", AI innings summaries and an installable PWA with an offline scorecard. Mobile-first, one public URL, one Express service serving the React SPA, REST API and native WebSocket hub.

> **Current status (25 Dec 2026): Phases 1–7 plus G2, PWA and G1 are implemented and locally tested — 319/319 tests pass across 51 files, the production build succeeds, and `npm audit` reports 0 vulnerabilities.** Live connectivity was verified against the configured PostgreSQL project (`/api/ready` 200, matches readable), Supabase Auth settings, Groq moderation, Gemini commentary/Ask/innings summary and Redis ping. Public deployment, the public 50-client load test, full Supabase admin login verification and manual browser PWA/screen-reader acceptance remain pending hosting credentials/access. See `REQUIREMENTS.md` for the requirement tracker and `docs/PRODUCTION_READINESS_REPORT.md` for the final report.

## Implemented features

- **Foundation (Phase 1):** npm workspaces (`client`, `server`), Zod-validated env, Express 4 + Helmet/CSP, structured logger with secret redaction, production static serving from `client/dist`, SPA fallback, native `ws` hub at `/ws?matchId=<id>&since=<seq>`, React 19 + Vite 6 + Tailwind CSS client shell.
- **Database and auth (Phase 2):** `database/migrations/001_initial_schema.sql` through `004_opencricket_quota.sql` and idempotent `database/seed.sql`; `pg.Pool` with session-pooler/direct Postgres enforcement (port 6543 rejected); Supabase Auth with role always read from `profiles`; `authenticate`/`requireFan`/`requireAdmin`; secret-safe idempotent `npm run seed:admin`; login/signup UI with persisted, re-verified sessions.
- **Scoring and simulator (Phase 3):** pure scoring rules, transactional `commitDelivery` with `SELECT ... FOR UPDATE`, monotonic `seq`, all delivery types, over/innings/game lifecycle, max 20 overs, deadline-based 2500 ms simulator with session advisory lock and gap monitoring, `/api/matches` snapshot + balls history, admin `POST /api/matches/:id/simulate`.
- **Realtime (Phase 4):** post-commit WebSocket fan-out for `ball`, `commentary`, `chat`, `leaderboard` and `innings_summary`; replay from `since` in bounded batches with live buffering, ascending dedupe and high-water mark; client auto-reconnect with exponential backoff, gap backfill via REST, connection indicator and cleanup.
- **Predictions (Phase 5):** server-resolved over targets, row-locked submission, one prediction per fan per over, `10/3/0` scoring including extras, `void` settlement for unbowled overs, history, leaderboard and live broadcasts; prediction and leaderboard UI.
- **Fan chat (Phase 6):** approved-message history, 5 messages / 10 s per-user quota, Groq moderation that fails closed (422 blocked, 503 outage), no persistence/broadcast of unmoderated text, realtime `chat` events and chat UI.
- **AI commentary and Ask (Phase 7):** deterministic template commentary stored with every ball, off-path Gemini batch upgrade per completed over with exact-seq mapping validation, contextual dismissal/event checks and per-delivery template fallback (one invalid line no longer discards other valid lines in the over); squad-name validation rejects non-participating known squad players while allowing each delivery's batter and bowler; grounded Ask with whitelisted intents, server-computed PostgreSQL facts, per-user quota and numerically validated Gemini phrasing with deterministic fallback (`maxOutputTokens` 256 for concise answers).
- **G2 innings summaries:** deterministic facts/template and Gemini summary with exactly 3 grounded highlights on innings end, idempotent persistence, live `innings_summary` event and summary panel.
- **PWA offline scorecard:** web manifest, 192/512 icons, production service worker caching the app shell and hashed assets (never API/auth/chat responses), local snapshot cache and explicit offline stale-data indicator.
- **G1 Redis Pub/Sub:** optional `REDIS_URL` bridge fan-outs events across WebSocket instances with origin dedupe, remote presence tracking for AI skip logic and local-only fallback when Redis is unavailable.
- **External CricketData integration (optional):** backend-only provider key, durable 100 hits/day UTC quota, hourly sync poller, isolated `external_matches` tables, `/api/external-matches` list/detail/scorecard/commentary/provider-status routes, external match WebSocket updates and a real-data section/detail page that stays separate from the demo simulator.
- **Production hardening:** DB-backed `/api/ready` readiness probe, graceful server shutdown/timeouts, PostgreSQL pool error handler, WebSocket connection/backpressure limits, Gemini API-key header auth with grounded commentary validation, global 401 session-expiry handling, accessible modal intro (`role="dialog"`, `aria-modal="true"`, focus trap, inert background, Escape/Skip, reduced-motion and session restore) and sanitized `.env.example` placeholders.

Authoritative constraints applied: `SIMULATOR_INTERVAL_MS=2500` (max 3000), optional backend-only CricketData external matches (disabled by default, never mixed with simulator scoring), Groq only for moderation, Gemini only for commentary/Ask/summaries, Supabase session pooler or direct Postgres only, max 20 overs with `void` prediction settlement.

## Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Foundation, server, static frontend, health, WebSocket foundation | Complete; deployment BLOCKED (credentials) |
| 2 | Postgres schema/migrations, Supabase Auth, roles, admin seed, auth UI | Implemented; live DB/Auth settings verified; admin login + deployment BLOCKED |
| 3 | Scoring engine, `commitDelivery`, simulator, lifecycle, snapshot, scoreboard UI | Implemented; live simulator BLOCKED |
| 4 | Ball fan-out, replay/live handoff, reconnect client, 50-client test | Implemented locally; public 50-client test BLOCKED |
| 5 | Predictions, locking, 10/3/0 scoring, voiding, leaderboard | Implemented |
| 6 | Fan chat, rate limit, Groq moderation, chat UI | Implemented; real Groq calls BLOCKED |
| 7 | Template + Gemini commentary, grounded Ask, UI | Implemented; live Gemini service smoke verified |
| 8 | G2 summary, PWA offline scorecard, G1 Redis bridge, docs/walkthrough | Implemented locally; live deployment/walkthrough BLOCKED |
| Bonus | Wicket notifications, voice Ask | Not started |

## Tech stack

- **Client:** React 19, Vite 6, Tailwind CSS 3, React Router, Lucide icons, native WebSocket, Fetch API, service worker + web manifest.
- **Server:** Node.js 20+ (tested on 22), Express 4, native `ws`, Zod, Helmet, `pg`, `redis` (optional bridge), Supabase Auth/Admin clients.
- **AI:** Groq (chat moderation only), Gemini (over commentary, Ask phrasing, innings summaries), deterministic template fallbacks.
- **Testing:** Vitest (node + jsdom), Supertest, `ws`, Testing Library, embedded PGlite.
- **Deployment:** single always-on service; `railway.json` prepared.

## Project structure

```text
krikbuzz/
├── client/                 React + Vite + Tailwind SPA
│   ├── public/             favicon.svg, manifest.webmanifest, sw.js, icons/
│   ├── src/
│   │   ├── components/common/   Layout, Header, Footer, ApiStatusBadge
│   │   ├── components/auth/     AuthField
│   │   ├── components/home/     MatchCentreSection, MatchScoreboard, LiveBallFeed,
│   │   │                        PredictionPanel, LeaderboardPanel, ChatPanel, AskPanel,
│   │   │                        InningsSummaryPanel, Hero, FeatureGrid, ServiceStatus
│   │   ├── context/             AuthContext (session persistence + /api/auth/me verification)
│   │   ├── hooks/               useApiHealth, useMatches, useMatchSocket
│   │   ├── pages/               HomePage, LoginPage, SignupPage, NotFoundPage
│   │   ├── services/            api.js
│   │   ├── utils/               authValidation.js, offlineScorecard.js
│   │   ├── styles/              index.css
│   │   ├── App.jsx, main.jsx
│   ├── index.html
│   └── vite.config.js
├── server/                 Express API + WebSocket + static serving
│   └── src/
│       ├── ai/                  groqModeration, templateCommentary, geminiCommentary,
│       │                        geminiAsk, geminiInningsSummary
│       ├── config/              env.js, supabase.js
│       ├── db/                  pool.js, transaction.js, migrate.js, seed.js, execute.js, advisoryLock.js
│       ├── middleware/          auth.js, errorHandler.js, rateLimit.js
│       ├── repositories/        profiles.repository.js, matches.repository.js
│       ├── services/            scoring/{rules,commitDelivery,generator}, simulator,
│       │                        auth, adminSeed, predictions, chat, commentary, ask, inningsSummary
│       ├── scripts/             migrate.js, seed.js, seedAdmin.js
│       ├── routes/              index, health, auth, matches (matches/balls/predictions/chat/ask/summaries/simulate)
│       ├── websocket/           index.js, hub.js, redisBridge.js
│       ├── runtime.js           wiring, Redis bridge, hooks, simulator
│       ├── app.js, server.js
├── database/               migrations/, schema.sql, seed.sql
├── tests/                  unit, integration, websocket, frontend
├── scripts/smoke.mjs       production smoke verification
├── docs/                   ARCHITECTURE, API, DATABASE, DEPLOYMENT, IMPLEMENTATION_PLAN, WALKTHROUGH
├── REQUIREMENTS.md         requirement tracker with evidence
├── railway.json, .env.example, package.json
```

## Requirements

- Node.js 22 (minimum 20) and npm 10+.
- Tests and build need no credentials (Supabase/AI/Redis are faked or bridged locally and SQL runs in embedded PGlite).
- Running outside tests requires `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`; `npm run seed:admin` also needs `ADMIN_EMAIL`/`ADMIN_PASSWORD`.
- Optional: `GROQ_API_KEY` (moderation enabled; missing/outage → chat returns 503), `GEMINI_API_KEY` (commentary/Ask/summary fall back to templates when unavailable; `GEMINI_COMMENTARY_MODEL` and `GEMINI_ASK_MODEL` default to `gemini-3.5-flash-lite`), `REDIS_URL` (G1 multi-instance fan-out; without it delivery is local-only), `CRICKET_API_ENABLED=true` + `CRICKET_API_KEY` (hourly CricketData external match sync with durable daily quota; disabled by default), and secondary `OPENCRICKET_API_KEY` + `OPENCRICKET_API_BASE_URL` (placeholders only; server-side, no credentials in the repo).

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
| `npm run build` | Builds the React SPA (including PWA assets) to `client/dist` |
| `npm start` | Starts the production server (serves `client/dist`, `/api`, `/ws`) |
| `npm test` | Runs all Vitest suites |
| `npm run test:watch` | Vitest watch mode |
| `npm run test:coverage` | Vitest with v8 coverage |
| `npm run db:migrate` | Applies pending SQL migrations |
| `npm run db:seed` | Idempotently seeds the `demo` match |
| `npm run seed:admin` | Creates/promotes `ADMIN_EMAIL` to `profiles.role = 'admin'` |
| `npm run smoke -- <url>` | Production smoke checks (health, SPA, API 404, auth 401/400, hashed assets, PWA assets, WS ping/pong) |

## Environment variables

See `.env.example` for the annotated list. Runtime requires `DATABASE_URL` (session pooler or direct Postgres; port 6543 rejected), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`; `DATABASE_SSL` defaults to `auto`; `DB_POOL_MAX`, idle and connection timeouts are configurable. `SIMULATOR_INTERVAL_MS` defaults to `2500` (allowed 500–3000). AI keys are optional and fail safe: Groq moderation fails closed for chat, Gemini features fall back to stored templates/deterministic answers. `REDIS_URL` enables G1 cross-instance fan-out. Never commit `.env`; backend secrets are never sent to the frontend.

## API and WebSocket summary

- `GET /api/health` → `{ "status": "ok" }`; `GET /api/ready` runs `SELECT 1` and returns 200 `{ "status": "ready" }` or 503 `{ "status": "unavailable" }`.
- Auth: `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me` (Bearer); role read from `profiles`.
- Matches: `GET /api/matches` snapshot; `GET /api/matches/:id/balls?since=<seq>`; admin-only `POST /api/matches/:id/simulate`.
- Predictions: `GET /api/matches/:id/predictions/target`, `GET /api/matches/:id/predictions/me` (Bearer), `POST /api/matches/:id/predictions` (Bearer fan), `GET /api/matches/:id/leaderboard` (public).
- Chat: `GET /api/matches/:id/chat?limit=`, `POST /api/matches/:id/chat` (Bearer fan, 5/10 s, moderation 422/503).
- AI: `POST /api/matches/:id/ask` (Bearer fan, 20/60 s), `GET /api/matches/:id/summaries`.
- External matches: `GET /api/external-matches`, `GET /api/external-matches/provider-status`, `GET /api/external-matches/:id`, `GET /api/external-matches/:id/scorecard`, `GET /api/external-matches/:id/commentary` (all public, `Cache-Control: no-store`).
- WebSocket: `/ws?matchId=<id>&since=<seq>` — replay/handoff, ping/pong, events `ball`, `commentary`, `chat`, `leaderboard`, `innings_summary`; external match subscriptions receive `external_match` events without `seq`.
- Full contracts and error codes: `docs/API.md`.

## Testing

```powershell
npm test
```

Current result: **319/319 tests passed across 51 files** (unit, PGlite integration, WebSocket/Redis bridge, and jsdom frontend suites). Highlights: scoring 25, auth service 26, auth routes 14, simulator 7, advisory lock 5, WebSocket socket 11, replay 3 (includes 50 clients under 1 s locally), predictions integration 3, chat integration 3, Groq moderation 4, AI commentary unit 14 + integration 5 (dismissal context, per-ball fallback, squad-name validation, Gemini config), Ask unit 3 + integration 3, G2 integration 3, Redis bridge 2 (two HTTP/WS instances + Redis-protocol broker), readiness 9, session-expiry 3, intro 3 (modal dialog, focus trap/Escape/Skip, reduced motion), db pool/transaction 11, frontend suites for predictions/chat/Ask/innings summaries/offline scorecard/PWA assets, plus existing auth/app/static/health tests. `npm run build` succeeds without size warnings; `npm audit` reports 0 vulnerabilities.

Live checks verified on 25 Dec 2026: PostgreSQL `SELECT 1`/core tables/demo match, `/api/ready` 200, `/api/matches` 200, production smoke 9/9 with simulator disabled, Supabase Auth settings 200, Groq moderation SAFE, Gemini commentary/Ask/innings summary 200 and Redis PING PONG. Still blocked/pending: valid live admin login/signup, public deployment, public 50-client measurements and manual browser PWA/screen-reader acceptance.

## Deployment

One service, one URL. `railway.json` and `.nvmrc` are prepared; see `docs/DEPLOYMENT.md` for build/start commands, region matching, Supabase connection type (session pooler/direct, never transaction pooling), env vars, optional Redis and verification checklist. **No public URL exists yet** — deployment is blocked on hosting credentials in this environment.

## Known limitations

- Public deployment not performed (no provider credentials).
- Live PostgreSQL connectivity, core tables, demo match, `/api/ready` and read-only `/api/matches` are verified; Supabase Auth settings return 200. Full Supabase admin login returned 401 with the configured admin credentials, so live signup/login and admin seed promotion remain unverified until valid credentials are provided. Local auth/scoring/predictions/chat/AI paths are covered by embedded PGlite + fakes.
- Live smoke calls succeeded for Groq moderation and Gemini commentary/Ask/innings summary on 25 Dec 2026; fail-closed/fallback behavior is covered locally. Full public-route AI exercise still requires deployment.
- G1 is verified against a RESP-compatible broker with two real HTTP/WS instances, not a live Redis server/two deployed instances.
- Manual browser PWA install/offline and screen-reader acceptance remain to be done against the deployed URL.
- Commentary validation: clear dismissal claims are checked contextually (so ordinary uses of bowled/wicket/out/caught and terms like mid-wicket/wicketkeeper are accepted), contradictory claims on wicket deliveries are rejected, and each delivery is validated independently. A rejected line keeps its stored template while valid lines in the same over still upgrade to Gemini and publish; overall malformed/missing-seq mappings still fail safely.
- Squad-name validation uses `matches.team1_squad`/`team2_squad` loaded once per over. It allows the current batter and bowler (full names and short-name tokens), rejects other known squad players, and ignores unknown or stopword-like ordinary tokens. If squad context is unavailable, validation still checks delivery facts and the current batter/bowler only and records `squadContextAvailable: false`.
- Gemini Ask uses `maxOutputTokens: 256` with `x-goog-api-key` header auth (never a URL key) and preserves deterministic fallback when the provider, key or grounding check fails. Gemini 2.5 models use `thinkingBudget: 0`; Gemini 3 models use `thinkingLevel: "minimal"`.
- Migration `004_opencricket_quota.sql` creates the monthly `cricket_api_monthly_quota` table for the secondary OpenCricket provider (`OPENCRICKET_API_KEY`, `OPENCRICKET_API_BASE_URL` placeholders only; see `.env.example`).
- This hardening pass verified local tests, build and audit only; it did not re-run live provider/deployment smoke checks. Public deployment remains unverified until a deployed URL passes real smoke tests.
- `REDIS_URL` fallback is local-only (no durable queue): during a Redis outage, events stay on the instance that produced them and cross-instance presence is unavailable.
- CricketData free plan: `currentMatches` and `match_scorecard` work with the configured key, but `match_bbb` currently returns no data for matches tested; ball-by-ball is shown as unavailable rather than invented.

## Documentation

- `REQUIREMENTS.md` — status, evidence and open blockers
- `docs/IMPLEMENTATION_PLAN.md` — phase plan, gates and override resolutions
- `docs/ARCHITECTURE.md` — architecture, replay, transactions, simulator, AI, scaling, PWA
- `docs/API.md` — every REST and WebSocket contract
- `docs/DATABASE.md` — schema, constraints, transactions and locking
- `docs/DEPLOYMENT.md` — hosting, regions, connection type, env and verification
- `docs/WALKTHROUGH.md` — answers for reconnect, AI grounding and 100k-fan scaling questions
- `docs/PRODUCTION_READINESS_REPORT.md` — final readiness verdict, live evidence and residual blockers
