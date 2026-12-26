# Krikbuzz Live — Deployment

Last updated: 2026-12-25 (local hardening complete; deployment still blocked on credentials)

## 1. Current deployment status

**BLOCKED — no public URL yet.**

Local status (25 Dec 2026): `npm run build` succeeds without size warnings; 319/319 tests pass across 51 files; `npm audit` reports 0 vulnerabilities (zod 4.6.7 and react-router-dom 7.18.8 have no reported advisories in this install); the production server passes all 9/9 smoke checks against the configured PostgreSQL project with simulator/external sync disabled (`/api/ready` 200, `/api/matches` 200). Live provider connectivity passed for Supabase Auth settings, Groq, Gemini and Redis. The configured admin login returned 401, so live signup/login/admin-seed and public deployment verification remain blocked until valid credentials/hosting exist. Configure the platform readiness probe to `/api/ready` (DB-aware) while retaining `/api/health` as the liveness endpoint.

The build environment has no hosting provider credentials or CLI:

- Checked environment variables: `RAILWAY_TOKEN`, `RAILWAY_API_TOKEN`, `VERCEL_TOKEN`, `RENDER_API_KEY`, `FLY_API_TOKEN` — all **missing**.
- Checked CLIs: `railway`, `vercel`, `flyctl`, `render`, `gh`, `docker`, `psql` — none installed.
- The npm registry and outbound HTTPS are reachable.

The application itself is production-ready locally:

- `npm run build` builds the React SPA into `client/dist`.
- `npm start` (or `NODE_ENV=production node server/src/server.js`) serves frontend, REST API and WebSocket from one port.
- `npm run smoke -- <BASE_URL>` covers health, SPA root/fallback, API JSON 404, auth 401/400, immutable hashed asset, PWA manifest/service worker/icons and WebSocket ping/pong (9 checks; dummy-env local run passes 9/9, live-DB replay/simulator still require credentials).

To unblock deployment, provide an always-on hosting account/token (recommended: Railway) with permission to create a service and set environment variables. No free tier that sleeps or suspends the process is acceptable because the simulator must run continuously.

## 2. Target architecture (single public URL)

```text
https://<domain>/              React SPA served by Express from client/dist
https://<domain>/api/health    REST API
wss://<domain>/ws?matchId=demo&since=0   WebSocket on the same HTTP server
```

- **One service**, one public URL. Do not deploy the React frontend separately to Vercel or another static host.
- HTTPS/WSS terminated by the platform; Express serves `client/dist` and SPA fallback for `GET` routes, JSON 404 for unknown `/api/*`, JSON 426 for non-upgrade `/ws`, and rejects invalid WebSocket upgrades with JSON (never SPA HTML).
- `trust proxy` is enabled in Express so secure headers and client IPs work behind the platform proxy. `Content-Security-Policy` allows same-origin scripts/styles/connections; HSTS is enabled only in production.

Prepared config:

- `railway.json` — Nixpacks builder, build command `npm ci --include=dev && npm run build`, start command `npm start`, health check `/api/health`, restart on failure.
- `.nvmrc` — Node 22.
- `scripts/smoke.mjs` — URL-agnostic production verification.

Equivalent settings for any always-on Node host:

| Setting | Value |
|---|---|
| Runtime | Node.js 22 (>= 20) |
| Install | `npm ci` (dev dependencies included at build time) |
| Build | `npm run build` |
| Start | `npm start` |
| Liveness path | `/api/health` |
| Readiness path | `/api/ready` (runs `SELECT 1`; 503 when DB unavailable) |
| WebSocket | Enabled/passthrough on same service (no separate WS service) |
| Port | Platform `PORT` env var (defaults to 3000) |

Do not set `NODE_ENV=production` in a way that removes client devDependencies before `vite build`; either set it only at runtime or use `npm ci --include=dev && npm run build`.

## 3. Database connection and region matching (authoritative override #4)

- Database: Supabase PostgreSQL, accessed with `pg` (`node-postgres`) `Pool`.
- **Connection type: Supabase session pooler or direct PostgreSQL connection. Do not use transaction pooling (port 6543).** The engine needs real transactions, `SELECT ... FOR UPDATE` row locks and session-level advisory locks for the simulator single-writer.
- SSL is enabled according to the selected Supabase endpoint. Keep `DATABASE_URL` only on the backend.
- Deploy the application in a hosting region geographically close to the **actual Supabase project region**. Check the Supabase dashboard → Project Settings → General → Region before selecting the host region.

| Item | Selected value | Status |
|---|---|---|
| Supabase project region | TBD | Project not created yet |
| Application hosting region | TBD | Choose closest to Supabase region (e.g. Mumbai/Singapore projects → an Asia region if the provider offers it) |
| DB connection type | Session pooler or direct Postgres (never transaction pooling) | Enforced in env schema and pool code (port 6543 rejected); real endpoint TBD |
| Public URL | TBD | Blocked on hosting credentials |

Both the Supabase project itself and the hosting account are still unprovisioned in this environment; update this table with the actual project region, connection endpoint and public URL once credentials exist (Phase 2 implementation is complete and verified locally with embedded PGlite + fake Supabase).

## 4. Environment variables

Copy `.env.example` and configure per environment. Never commit `.env`; never expose backend secrets to the frontend bundle.

| Variable | Required from | Notes |
|---|---|---|
| `NODE_ENV` | Phase 1 | `production` on the host |
| `PORT` | Phase 1 | Usually injected by the host |
| `CLIENT_ORIGIN` | Optional | Same-origin in production; kept for explicit origin configuration if needed |
| `DATABASE_URL` | Phase 2 runtime | Supabase session pooler or direct Postgres connection string (SSL) |
| `DATABASE_SSL` | Phase 2 runtime | `auto` (default: TLS for remote hosts, off for localhost), `require`, `verify` or `disable` |
| `DATABASE_SSL_CA` | Optional | PEM CA certificate; when set, TLS uses strict verification |
| `DB_POOL_MAX`, `DB_IDLE_TIMEOUT_MS`, `DB_CONNECTION_TIMEOUT_MS` | Phase 2 runtime | Pool sizing/timeouts; defaults `10`, `30000`, `10000` |
| `SUPABASE_URL` | Phase 2 runtime | Supabase project URL |
| `SUPABASE_ANON_KEY` | Phase 2 runtime | Backend sign-in client; publishable/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Phase 2 runtime | Backend admin client only (user creation/verification, seed script); never sent to browser |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Phase 2 seed script | Used only by `npm run seed:admin`; never printed |
| `GROQ_API_KEY`, `GROQ_MODERATION_MODEL` | Phase 6 (optional key) | Chat moderation only; missing/outage fails closed with 503 |
| `GEMINI_API_KEY`, `GEMINI_COMMENTARY_MODEL`, `GEMINI_ASK_MODEL` | Phase 7/G2 (optional key) | Ball commentary, Ask phrasing and innings summaries only; fallback to templates when unavailable |
| `SIMULATOR_ENABLED=true` | Phase 3 | Demo simulator toggle |
| `SIMULATOR_INTERVAL_MS=2500` | Phase 3 | Validated range 500–3000 ms; default 2500 ms |
| `AI_COMMENTARY_ENABLED`, `AI_MODERATION_ENABLED` | Phase 6/7 | Feature toggles |
| `REDIS_URL` | G1 (optional) | Enables Redis Pub/Sub bridge (`krikbuzz:events` / `krikbuzz:presence`) for multi-instance fan-out; without it delivery is local-only. Redis unavailable ⇒ graceful local fallback |
| `CRICKET_API_ENABLED` | External CricketData (optional) | Default `false`; set `true` to run the hourly CricketData sync poller |
| `CRICKET_API_KEY` | External CricketData (optional) | Server-only CricketData.org key; never sent to clients or logged. Required when enabled |
| `CRICKET_API_BASE_URL` | External CricketData (optional) | Defaults to `https://api.cricapi.com/v1` |
| `CRICKET_API_POLL_INTERVAL_MS`, `CRICKET_API_DAILY_LIMIT` | External CricketData (optional) | Defaults `3600000` ms (hourly) and `100` hits/day; quota is reserved durably per UTC day |
| `OPENCRICKET_API_KEY` | Secondary OpenCricket provider (optional) | Server-only placeholder (`your-opencricket-api-key` in `.env.example`); never sent to clients or logged |
| `OPENCRICKET_API_BASE_URL` | Secondary OpenCricket provider (optional) | Defaults to `https://opencricketapi.com/v1`; migration `004_opencricket_quota.sql` adds the monthly quota table |

`CRICKET_API_BASE` is the legacy name and is ignored; use `CRICKET_API_BASE_URL`. With conservative defaults a sync consumes at most 4 hits (list + 2 scorecards + 1 commentary), so 24 hourly syncs stay within the free 100 hits/day limit.

Secrets are validated at startup with Zod; invalid configuration fails fast with a clear message that never includes secret values. The server also refuses to start without `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`, listing only the missing variable names. The structured logger redacts keys matching password/secret/token/API-key/connection names, and seed/migration scripts redact secret values from error output.

## 5. Deploy procedure (once credentials exist)

1. Create/select an always-on service (Railway recommended). Link/authenticate using a token available in the environment.
2. Set environment variables from section 4. Check Supabase project region and pick the closest host region.
3. Run `npm run db:migrate`, `npm run db:seed` and `npm run seed:admin` against the production database.
4. Deploy: build `client/dist` and start the server with `npm start`.
5. Verify with `node scripts/smoke.mjs https://<public-url>` and record results below.
6. Run feature checks for completed phases (health, DB, simulator cadence, WebSocket, auth, 50-client load test in Phase 4).
7. Verify restart behavior: sequence numbers continue, simulator resumes, DB reconnects.
8. Update `REQUIREMENTS.md` and this document with the public URL and evidence.

### Phase 1 deployment verification log

| Check | Result |
|---|---|
| Build | PASS locally — Vite 6.4.6, 2026-12-22 |
| Local production smoke (6 checks) | PASS — health, SPA root, SPA fallback, API 404, asset cache, WS ping/pong |
| Public homepage | NOT RUN — blocked on credentials |
| Public `/api/health` | NOT RUN — blocked |
| Public WebSocket | NOT RUN — blocked |
| Simulator alive on public URL | N/A — Phase 3 |
| 50-client public load test | NOT RUN — Phase 4 |

### Phase 2 deployment verification log

| Check | Result |
|---|---|
| Local production build | PASS — Vite 6.4.6, 2026-12-22 |
| Local production smoke with dummy-format DB/Supabase env (8 checks) | PASS — startup with required env keys, health, SPA root, SPA fallback, API 404, `/api/auth/me` 401, `/api/auth/signup` 400 validation, asset cache, WS ping/pong |
| Fail-fast startup without required env | PASS — exits 1 listing missing variable names without values |
| Supabase session/direct connection + migrations on real project | NOT RUN — blocked on credentials |
| `npm run db:seed` and `npm run seed:admin` on real project | NOT RUN — blocked on credentials |
| Public signup/login with real Supabase Auth | NOT RUN — blocked on credentials |
| Public deployment | NOT RUN — blocked |

### Local Phase 8 verification log

| Check | Result |
|---|---|
| Full test suite | PASS locally — 319/319 across 51 files (PGlite, fake AI, two-instance Redis-protocol bridge, jsdom) after 25 Dec hardening |
| Production build | PASS locally — Vite build succeeds without size warnings; PWA manifest/SW/icons emitted |
| Production dependency audit | PASS — `npm audit` reports 0 vulnerabilities total |
| Live PostgreSQL/WebSocket smoke | PASS — 9/9 production smoke checks, `/api/ready` 200, `/api/matches` 200 with simulator/external sync disabled |
| Live AI/Redis connectivity | PASS — Groq moderation SAFE; Gemini commentary/Ask/innings summary 200; Redis PING PONG; Supabase Auth settings 200 |
| Live admin login | FAIL — configured `ADMIN_EMAIL`/`ADMIN_PASSWORD` returned 401; re-verify with valid credentials |
| Readiness contract | PASS — `/api/ready` tests cover missing pool, healthy `SELECT 1` and query failure |
| Local smoke with dummy-format DB/Supabase env | SUPERSEDED — earlier 8-check run; 25 Dec 9-check smoke fails WS match validation without a reachable DB; configured-DB smoke passed 9/9 |
| Local smoke with configured DB (simulator/external sync disabled) | PASS — 9/9 checks (see above); simulator cadence/replay/auth against live data still need verification |
| Real Redis Pub/Sub across two deployed instances | NOT RUN — live Redis PING succeeded; two-instance fan-out/presence/fallback tested against a RESP-protocol broker |
| Public PWA install/offline, public AI routes, public 50-client test | NOT RUN — live AI service calls passed; public URL-dependent acceptance pending deployment |

## 6. Production verification checklist (all phases)

- [ ] Public homepage returns the built React SPA (200, `text/html`).
- [ ] `/api/health` returns `{ "status": "ok" }`.
- [ ] `/api/ready` returns 200 `{ "status": "ready" }` while PostgreSQL is reachable and 503 `{ "status": "unavailable" }` when it is not.
- [ ] Unknown `/api/*` returns JSON 404, not HTML.
- [ ] Hashed assets use immutable cache headers; `index.html` is `no-cache`.
- [ ] HTTPS and WSS work on the same host.
- [ ] WebSocket upgrade succeeds for `/ws?matchId=demo&since=<seq>`; invalid upgrades get JSON errors.
- [ ] Process stays alive and simulator commits at least one ball every 2.5 s (Phase 3).
- [ ] DB SSL + session/direct connection works; transactions/row locks/advisory lock behave (Phase 2 code + local tests done; real Supabase connection pending, advisory lock tested with Phase 3).
- [ ] Signup/login work against real Supabase Auth; `/api/auth/me` returns role from `profiles`; admin seed account can access admin routes and fan accounts receive 403 (local PGlite/fake tests done; real Supabase pending).
- [ ] Sequence numbers persist across a backend restart (Phase 3).
- [ ] No backend secrets appear in the client bundle or responses (check built JS).
- [ ] SPA deep-link refresh works for client routes.
- [ ] Graceful shutdown and restart recover cleanly.
- [ ] Public 50-client load test results recorded (Phase 4, authoritative override #10).
- [ ] Real Redis Pub/Sub across two deployed instances verified (single simulator writer, cross-instance fan-out); local two-instance RESP-broker test passes.
- [ ] PWA manifest/service worker installed; offline scorecard + stale indicator verified in a browser; no API/auth responses cached by the worker.
- [ ] Real Groq moderation and Gemini commentary/Ask/summary calls verified with keys (fallback behavior tested locally).
- [ ] Chat, Ask, predictions, leaderboard and innings-summary endpoints exercised on the public URL.
