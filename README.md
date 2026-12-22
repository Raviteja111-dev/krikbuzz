# Krikbuzz Live

A real-time cricket match centre built for match day: live scoreboard, ball-by-ball feed, over predictions, leaderboard, fan chat and grounded AI commentary / "Ask the Match". Mobile-first, one public URL, one Express service serving the React SPA, REST API and native WebSocket hub.

> **Current status: Phase 1 complete (foundation).** The public deployment is blocked pending hosting credentials; the production build and smoke checks pass locally. See `REQUIREMENTS.md` for the live requirement tracker and `docs/IMPLEMENTATION_PLAN.md` for the phase plan. Features beyond Phase 1 are planned and not claimed as implemented.

## What is in Phase 1

- **Monorepo foundation:** npm workspaces (`client`, `server`), root scripts, `.gitignore`, `.env.example`, Zod-validated environment.
- **Server:** Express 4 + Helmet/CSP, JSON body limit and safe error handler, structured JSON logger with secret redaction, exact `GET /api/health` → `{ "status": "ok" }`, JSON 404 for unknown `/api/*`, `426` for plain `GET /ws`.
- **Production frontend serving:** Express serves `client/dist` with immutable caching for hashed assets, no-cache HTML, SPA fallback for client routes, and no SPA HTML for API or failed WebSocket upgrades.
- **WebSocket foundation:** native `ws` attached to the same HTTP server at `/ws?matchId=<id>&since=<seq>`; query validation, JSON upgrade rejection, per-match `MatchHub`, heartbeat, ping/pong, graceful close, 16 KB payload cap.
- **Client:** React 19 + Vite 6 + Tailwind CSS 3 + React Router + Lucide. Mobile-first dark sports UI with brand header, hero, honest empty match state (no mock scores), feature grid, live API status card with retry, 404 page, skip link, focus-visible styles, reduced-motion support.
- **Tests and tooling:** Vitest (node + jsdom), Supertest, `ws` integration tests, `scripts/smoke.mjs` production smoke test.

## Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Foundation, server, static frontend, health, WebSocket foundation, first deployment | Complete; deployment BLOCKED (credentials) |
| 2 | Supabase Postgres schema/migrations, Supabase Auth, roles, admin seed script, auth UI | Planned |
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
- **Database/Auth (Phase 2+):** Supabase PostgreSQL via `pg` (session pooler or direct), Supabase Auth.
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
│   │   ├── components/home/     Hero, MatchCentreSection, FeatureGrid, ServiceStatus
│   │   ├── hooks/               useApiHealth
│   │   ├── pages/               HomePage, NotFoundPage
│   │   ├── services/            api.js
│   │   ├── styles/              index.css
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── index.html
│   └── vite.config.js
├── server/                 Express API + WebSocket + static serving
│   └── src/
│       ├── config/env.js
│       ├── middleware/errorHandler.js
│       ├── routes/              index.js, health.routes.js
│       ├── websocket/           index.js, hub.js
│       ├── utils/logger.js
│       ├── app.js
│       └── server.js
├── database/               migrations (Phase 2+)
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
- No database or AI keys are needed for the Phase 1 home page, health endpoint, tests or build.

## Quick start

```powershell
npm install
Copy-Item .env.example .env    # optional for Phase 1; fill values as phases land
npm run dev                    # Express on :3000 + Vite on :5173 (proxying /api and /ws)
```

Open http://localhost:5173. Production-style local run:

```powershell
npm run build
$env:NODE_ENV = "production"
npm start                      # http://localhost:3000 serves SPA + API + WS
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
| `npm run smoke -- <url>` | Production smoke checks (health, SPA, fallback, asset cache, WS ping/pong) |

## Environment variables

See `.env.example` for the full annotated list. Phase 1 uses `NODE_ENV`, `PORT`, `CLIENT_ORIGIN` (optional) and validates placeholders for later phases. Never commit `.env`; backend secrets (`DATABASE_URL`, Supabase service-role key, `GROQ_API_KEY`, `GEMINI_API_KEY`, `ADMIN_PASSWORD`) never go to the frontend.

Notes:

- `SIMULATOR_INTERVAL_MS` defaults to `2500` and must be between `500` and `3000`.
- `CRICKET_API_KEY` / `CRICKET_API_BASE` are intentionally absent — external cricket APIs are removed for this build.
- AI providers are separated: `GROQ_API_KEY` for moderation; `GEMINI_API_KEY` for commentary and Ask the Match.

## API and WebSocket summary

- `GET /api/health` → `{ "status": "ok" }` — **implemented**.
- `/ws?matchId=<id>&since=<seq>` — connection validation, ping/pong, per-match hub — **foundation implemented**; ball fan-out/replay in Phase 4.
- Auth, matches snapshot/history, predictions, leaderboard, chat, Ask, admin simulate — **contracts documented** in `docs/API.md`, implementation in Phases 2–8.

## Testing

```powershell
npm test
```

Current Phase 1 result: **33/33 tests pass** across 5 files — env validation (7), health/API foundation (6), static/SPA serving (5), WebSocket foundation (11), frontend shell (4). Production build succeeds and `scripts/smoke.mjs` passes 6/6 locally.

## Deployment

One service, one URL. `railway.json` and `.nvmrc` are prepared; see `docs/DEPLOYMENT.md` for build/start commands, region selection (must match the Supabase project region), Supabase connection type (session pooler or direct, never transaction pooling), environment variables, and the verification checklist. **No public URL exists yet** — deployment is blocked on hosting credentials in the current environment.

## Known limitations (Phase 1)

- Public deployment not yet performed (no provider credentials).
- No database, auth, simulator, predictions, chat or AI yet — those are Phases 2–7.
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
