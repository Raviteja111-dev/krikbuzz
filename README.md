# Krikbuzz Live

A real-time cricket match centre built for match day: live scoreboard, ball-by-ball feed with commentary, over predictions, leaderboard, moderated fan chat, grounded AI "Ask the Match", AI innings summaries and an installable PWA with an offline scorecard. Mobile-first, one public URL, one Express service serving the React SPA, REST API and native WebSocket hub.

> **Current status (22 Dec 2026): Phases 1–7 plus G2, PWA and G1 are implemented and locally tested — 225/225 tests pass across 33 files and the production build succeeds.** Live verification against real Supabase, Groq, Gemini and Redis, the public 50-client load test, and public deployment remain blocked pending credentials/hosting. See `REQUIREMENTS.md` for the requirement tracker and `docs/IMPLEMENTATION_PLAN.md` for the phase plan.

## Implemented features

- **Foundation (Phase 1):** npm workspaces (`client`, `server`), Zod-validated env, Express 4 + Helmet/CSP, structured logger with secret redaction, production static serving from `client/dist`, SPA fallback, native `ws` hub at `/ws?matchId=<id>&since=<seq>`, React 19 + Vite 6 + Tailwind CSS client shell.
- **Database and auth (Phase 2):** `database/migrations/001_initial_schema.sql` and idempotent `database/seed.sql`; `pg.Pool` with session-pooler/direct Postgres enforcement (port 6543 rejected); Supabase Auth with role always read from `profiles`; `authenticate`/`requireFan`/`requireAdmin`; secret-safe idempotent `npm run seed:admin`; login/signup UI with persisted, re-verified sessions.
- **Scoring and simulator (Phase 3):** pure scoring rules, transactional `commitDelivery` with `SELECT ... FOR UPDATE`, monotonic `seq`, all delivery types, over/innings/game lifecycle, max 20 overs, deadline-based 2500 ms simulator with session advisory lock and gap monitoring, `/api/matches` snapshot + balls history, admin `POST /api/matches/:id/simulate`.
- **Realtime (Phase 4):** post-commit WebSocket fan-out for `ball`, `commentary`, `chat`, `leaderboard` and `innings_summary`; replay from `since` in bounded batches with live buffering, ascending dedupe and high-water mark; client auto-reconnect with exponential backoff, gap backfill via REST, connection indicator and cleanup.
- **Predictions (Phase 5):** server-resolved over targets, row-locked submission, one prediction per fan per over, `10/3/0` scoring including extras, `void` settlement for unbowled overs, history, leaderboard and live broadcasts; prediction and leaderboard UI.
- **Fan chat (Phase 6):** approved-message history, 5 messages / 10 s per-user quota, Groq moderation that fails closed (422 blocked, 503 outage), no persistence/broadcast of unmoderated text, realtime `chat` events and chat UI.
- **AI commentary and Ask (Phase 7):** deterministic template commentary stored with every ball, off-path Gemini batch upgrade per completed over with strict seq validation and template fallback; grounded Ask with whitelisted intents, server-computed PostgreSQL facts, per-user quota and numerically validated Gemini phrasing with deterministic fallback.
- **G2 innings summaries:** deterministic facts/template and Gemini summary with exactly 3 grounded highlights on innings end, idempotent persistence, live `innings_summary` event and summary panel.
- **PWA offline scorecard:** web manifest, 192/512 icons, production service worker caching the app shell and hashed assets (never API/auth/chat responses), local snapshot cache and explicit offline stale-data indicator.
- **G1 Redis Pub/Sub:** optional `REDIS_URL` bridge fan-outs events across WebSocket instances with origin dedupe, remote presence tracking for AI skip logic and local-only fallback when Redis is unavailable.

Authoritative constraints applied: `SIMULATOR_INTERVAL_MS=2500` (max 3000), no external cricket API, Groq only for moderation, Gemini only for commentary/Ask/summaries, Supabase session pooler or direct Postgres only, max 20 overs with `void` prediction settlement.

## Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Foundation, server, static frontend, health, WebSocket foundation | Complete; deployment BLOCKED (credentials) |
| 2 | Postgres schema/migrations, Supabase Auth, roles, admin seed, auth UI | Implemented; live Supabase + deployment BLOCKED |
| 3 | Scoring engine, `commitDelivery`, simulator, lifecycle, snapshot, scoreboard UI | Implemented; live simulator BLOCKED |
| 4 | Ball fan-out, replay/live handoff, reconnect client, 50-client test | Implemented locally; public 50-client test BLOCKED |
| 5 | Predictions, locking, 10/3/0 scoring, voiding, leaderboard | Implemented |
| 6 | Fan chat, rate limit, Groq moderation, chat UI | Implemented; real Groq calls BLOCKED |
| 7 | Template + Gemini commentary, grounded Ask, UI | Implemented; real Gemini calls BLOCKED |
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
- Optional: `GROQ_API_KEY` (moderation enabled; missing/outage → chat returns 503), `GEMINI_API_KEY` (commentary/Ask/summary fall back to templates when unavailable), `REDIS_URL` (G1 multi-instance fan-out; without it delivery is local-only).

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

- `GET /api/health` → `{ "status": "ok" }`.
- Auth: `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me` (Bearer); role read from `profiles`.
- Matches: `GET /api/matches` snapshot; `GET /api/matches/:id/balls?since=<seq>`; admin-only `POST /api/matches/:id/simulate`.
- Predictions: `GET /api/matches/:id/predictions/target`, `GET /api/matches/:id/predictions/me` (Bearer), `POST /api/matches/:id/predictions` (Bearer fan), `GET /api/matches/:id/leaderboard` (public).
- Chat: `GET /api/matches/:id/chat?limit=`, `POST /api/matches/:id/chat` (Bearer fan, 5/10 s, moderation 422/503).
- AI: `POST /api/matches/:id/ask` (Bearer fan, 20/60 s), `GET /api/matches/:id/summaries`.
- WebSocket: `/ws?matchId=<id>&since=<seq>` — replay/handoff, ping/pong, events `ball`, `commentary`, `chat`, `leaderboard`, `innings_summary`.
- Full contracts and error codes: `docs/API.md`.

## Testing

```powershell
npm test
```

Current result: **225/225 tests passed across 33 files** (unit, PGlite integration, WebSocket/Redis bridge, and jsdom frontend suites). Highlights: scoring 25, auth service 26, auth routes 14, simulator 7, advisory lock 5, WebSocket socket 11, replay 3 (includes 50 clients under 1 s locally), predictions integration 3, chat integration 3, Groq moderation 4, AI commentary unit 6 + integration 4, Ask unit 3 + integration 3, G2 integration 3, Redis bridge 2 (two HTTP/WS instances + Redis-protocol broker), frontend suites for predictions/chat/Ask/innings summaries/offline scorecard/PWA assets, plus existing auth/app/static/health tests. `npm run build` succeeds with Vite 6.4.6 (HTML 1.08 kB, CSS 22.28 kB, JS 311.96 kB, manifest/SW/icons emitted).

Live checks still blocked: real Supabase Postgres/Auth, real Groq/Gemini calls, real Redis server and public 50-client measurements.

## Deployment

One service, one URL. `railway.json` and `.nvmrc` are prepared; see `docs/DEPLOYMENT.md` for build/start commands, region matching, Supabase connection type (session pooler/direct, never transaction pooling), env vars, optional Redis and verification checklist. **No public URL exists yet** — deployment is blocked on hosting credentials in this environment.

## Known limitations

- Public deployment not performed (no provider credentials).
- Live Supabase project verification is blocked: no `DATABASE_URL`, Supabase keys or admin credentials. Migrations, seed, auth, scoring, predictions, chat and AI fallbacks are covered by embedded PGlite + fakes only.
- Real Groq/Gemini integration calls are unverified without API keys; fail-closed/fallback behavior is tested.
- G1 is verified against a RESP-compatible broker with two real HTTP/WS instances, not a live Redis server/two deployed instances.
- Manual browser PWA install/offline and screen-reader acceptance remain to be done against the deployed URL.
- `REDIS_URL` fallback is local-only (no durable queue): during a Redis outage, events stay on the instance that produced them and cross-instance presence is unavailable.

## Documentation

- `REQUIREMENTS.md` — status, evidence and open blockers
- `docs/IMPLEMENTATION_PLAN.md` — phase plan, gates and override resolutions
- `docs/ARCHITECTURE.md` — architecture, replay, transactions, simulator, AI, scaling, PWA
- `docs/API.md` — every REST and WebSocket contract
- `docs/DATABASE.md` — schema, constraints, transactions and locking
- `docs/DEPLOYMENT.md` — hosting, regions, connection type, env and verification
- `docs/WALKTHROUGH.md` — answers for reconnect, AI grounding and 100k-fan scaling questions
