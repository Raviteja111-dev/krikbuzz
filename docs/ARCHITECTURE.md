# Krikbuzz Live — Architecture

Last updated: 2026-12-25 (Phases 1–7, G2, PWA, G1 bridge and production hardening implemented locally)

> **Implementation status:** 319/319 local tests pass across 51 files; production build succeeds without size warnings; `npm audit` reports 0 vulnerabilities. Live PostgreSQL/readiness, Supabase Auth settings, Groq, Gemini and Redis connectivity were verified on 25 Dec 2026 (configured admin login returned 401). Public deployment, public 50-client load test, live admin login and manual browser acceptance remain blocked/pending. Phase labels below describe the code that shipped.

This document separates what is **implemented now** from what is **designed for later phases**. Nothing below is claimed as working until the requirement tracker records test evidence.

## 1. System overview

```text
                         ┌─────────────────────────────────────────────┐
                         │            Single public URL                │
                         │  https://<host>/  /api/*  /ws               │
                         └──────────────────────┬──────────────────────┘
                                                │
                ┌───────────────────────────────┼───────────────────────────────┐
                │                               │                               │
        ┌───────▼────────┐              ┌───────▼────────┐              ┌───────▼────────┐
        │ React SPA      │              │ REST API       │              │ WebSocket hub  │
        │ Vite + Tailwind│              │ Express + Zod  │              │ native ws      │
        │ served from    │              │ /api/*         │              │ /ws?matchId&   │
        │ client/dist    │              │                │              │ since=<seq>    │
        └───────┬────────┘              └───────┬────────┘              └───────┬────────┘
                │ fetch /api/*                  │                               │
                └───────────────────────────────┤                               │
                                                │                               │
                        ┌───────────────────────┼───────────────────────────────┘
                        │                       │
                ┌───────▼────────┐      ┌───────▼────────┐      ┌──────────────────────┐
                │ PostgreSQL     │      │ Simulator      │      │ AI providers         │
                │ (Supabase, pg) │◄─────┤ single writer  │      │ Groq: moderation     │
                │ transactions   │      │ (advisory lock)│      │ Gemini: commentary,  │
                │ row locks      │      └────────────────┘      │ Ask the Match        │
                └────────────────┘                              └──────────────────────┘
                                                │
                                        ┌───────▼────────┐
                                        │ Redis Pub/Sub  │  (G1, optional scale-out)
                                        └────────────────┘
```

Phase 1 implements the single-service skeleton: Express serves the built React SPA, `/api/health`, and the `/ws` WebSocket foundation from the same HTTP server. Phase 2 adds the PostgreSQL schema/migrations, `pg` pool and transaction helper, Supabase Auth signup/login/token verification, DB-backed fan/admin roles, admin seed script and auth UI. The simulator, scoring engine, predictions, chat and AI modules are designed below and arrive in Phases 3–8.

## 2. Runtime topology

- **Production:** one Node.js service. `server/src/server.js` creates an `http.Server` from the Express app, attaches the native `ws` server with `noServer: true` on the same server via the `upgrade` event, and listens on `PORT`.
- **Express** serves:
  - `/api/*` JSON routes (unknown API routes return JSON 404, never SPA HTML).
  - `/ws` returns `426 Upgrade Required` JSON for non-upgrade requests; actual WebSocket connections are handled on the HTTP `upgrade` event.
  - Static files from `client/dist` with immutable caching for `/assets/*` and `no-cache` for `index.html`.
  - SPA fallback for `GET` requests that are not `/api*` or `/ws`. Hashed assets and fallback are only served when `client/dist/index.html` exists.
- **Development:** Vite on port 5173 proxies `/api` and `/ws` (WebSocket proxy enabled) to Express on port 3000, so the frontend always uses relative same-origin URLs. No localhost URL is hardcoded in production code.
- **Graceful shutdown:** on `SIGINT`/`SIGTERM` (and fatal unhandled rejection/uncaught exception paths) the server closes WebSocket clients (code 1001), stops accepting connections, stops simulator/external sync, closes Redis when configured, ends the `pg` pool and exits. Shutdown is guarded against duplicate invocation, and the pool registers a safe `error` handler that logs only message/code.

### Current server module map

```text
server/src/
  app.js                     createApp({config, logger, staticDir, authService}) — security headers, JSON parsing, request logging, API router, static/SPA, error handling
  server.js                  process entrypoint, runtime creation, HTTP + WS wiring, graceful shutdown (closes DB pool)
  runtime.js                 asserts required runtime env; builds pool, Supabase clients, profiles repo, auth service
  config/env.js              Zod-validated environment (defaults, coercion, hard failures, port 6543 rejection)
  config/supabase.js         backend-only admin (service role) and anon Supabase clients
  db/pool.js                 pg.Pool config, SSL modes, pool/timeouts
  db/transaction.js          withTransaction(): BEGIN/COMMIT/ROLLBACK + guaranteed release
  db/migrate.js              schema_migrations runner for database/migrations/*.sql
  db/seed.js                 idempotent demo seed runner
  db/execute.js              multi-statement SQL helper (pg and PGlite-compatible)
  repositories/profiles.repository.js  profiles CRUD, fan ensure, admin upsert
  services/auth.service.js   signup/login/getUserFromToken, role always read from profiles
  services/adminSeed.service.js  idempotent admin seeding via Supabase admin client
  middleware/auth.js         authenticate, requireFan, requireAdmin
  middleware/rateLimit.js    in-memory per-IP auth rate limiters
  middleware/errorHandler.js JSON parse/size errors, safe 4xx messages, generic 5xx
  scripts/                   migrate.js, seed.js, seedAdmin.js CLIs
  routes/index.js            mounts /api/health, /api/ready, /api/auth, JSON 404 for unknown /api routes
  routes/health.routes.js    GET /api/health -> { status: "ok" }; GET /api/ready -> DB SELECT 1
  routes/auth.routes.js      POST /api/auth/signup, POST /api/auth/login, GET /api/auth/me
  websocket/index.js         /ws upgrade validation, connection lifecycle, heartbeat, ping/pong, close
  websocket/hub.js           MatchHub: per-match client registry + broadcast()
  utils/logger.js            structured JSON logger with secret-key redaction
  utils/redact.js            secret-value redaction for CLI error output
```

### Current client module map

```text
client/src/
  main.jsx                   React root
  App.jsx                    BrowserRouter + AuthProvider + routes (home, login, signup, not-found)
  context/AuthContext.jsx    session persistence (localStorage) + /api/auth/me re-verification
  components/common/         Layout, Header (auth-aware), Footer, ApiStatusBadge
  components/auth/           AuthField
  components/home/           Hero, MatchCentreSection (honest empty state), FeatureGrid, ServiceStatus
  hooks/useApiHealth.js      fetch /api/health with loading/online/offline state + retry + 30 s poll
  pages/                     HomePage, LoginPage, SignupPage, NotFoundPage
  services/api.js            apiRequest(), ApiError, getHealth()
  utils/authValidation.js    client-side email/name/password validation
  styles/index.css           Tailwind layers, focus-visible ring, reduced-motion handling, skip link
```

## 3. WebSocket hub and replay design

### Implemented in Phase 1

- Upgrade requests are parsed with `parseSocketQuery`:
  - path must be exactly `/ws`;
  - `matchId` required, `^[A-Za-z0-9_-]{1,64}$`;
  - `since` optional, must be a non-negative safe integer (defaults to `0`).
- Invalid upgrades are rejected with a JSON HTTP response (400/404) and the socket is closed. They never receive SPA HTML.
- Valid connections are registered in `MatchHub` under `matchId` with `{ ws, matchId, since, isAlive }`.
- `MatchHub.broadcast(matchId, payload)` serialises JSON once and sends to all OPEN sockets for that match; `MatchHub.count()` exposes connection counts for tests.
- Heartbeat ping/pong detects dead sockets (30 s interval). `maxPayload` is 16 KB; per-message deflate is disabled.
- A client JSON `{ "type": "ping" }` receives `{ "type": "pong" }`. No ball events are emitted yet — there is no simulator in Phase 1.

### Implemented in Phase 4: subscribe, buffer, replay, flush

The replay/live handoff must not lose the race between "read history" and "start receiving live events":

1. Validate `matchId` (must exist) and parse `since` (default 0).
2. Register the socket in the match's live set immediately. While the connection is in `replaying` state, all committed live events for that match are pushed into a per-connection buffer instead of being sent.
3. Read the committed high-water mark (`matches.last_seq`).
4. Fetch stored balls with `seq > since` in bounded batches (for example 500 rows ordered by `seq ASC`, keyset pagination using `seq > lastSentSeq`). Each missed ball is sent as a normal `{ "type": "ball", ... }` message in strictly increasing order, so clients and evaluators see the same ball contract for replay and live events. Batches bound server memory; ordering bounds correctness.
5. Continue fetching until the replay reaches the high-water mark observed at step 3.
6. Switch to live state: flush buffered events sorted by `seq`, skipping any `seq <= lastSentSeq` (already sent in replay), then send live events directly. Every send updates `lastSentSeq`.
7. New live events arriving during the flush are appended to the live path; because Node is single-threaded, the flush is a synchronous loop over the buffer snapshot and cannot interleave with new events mid-loop.
8. Duplicate protection exists at three levels: unique `(match_id, seq)` in PostgreSQL, `seq <= lastSentSeq` checks on replay/flush, and client-side `seq <= lastProcessedSeq` ignore.

The client persists `lastSeq` (localStorage, keyed by match), passes it as `since` on reconnect, ignores duplicates, detects gaps (`seq > lastSeq + 1`), fetches `GET /api/matches/:id/balls?since=lastSeq` to fill gaps, and reconnects with exponential backoff plus jitter.

### Broadcast path after commit

`commitDelivery` publishes only after `COMMIT` succeeds. In the single-instance case it calls `hub.broadcast(matchId, ballEvent)` directly. For G1, publishing moves to Redis Pub/Sub: the writer publishes to a match channel; every instance subscribes and broadcasts to its local sockets. The writer remains single via a PostgreSQL advisory lock.

## 4. Scoring engine and transactional delivery

Implemented in Phase 3 in `server/src/services/scoring` and `server/src/repositories`.

`commitDelivery(matchId, deliveryInput, { source })` is the **only** write path for a delivery. Both the automatic simulator and the admin `POST /api/matches/:id/simulate` endpoint call it — there is no separate scoring implementation for manual simulation.

Transaction outline (single PostgreSQL transaction on one pooled connection):

1. `BEGIN`.
2. `SELECT ... FROM matches WHERE id = $1 FOR UPDATE` — serialises writers for this match and prevents sequence races.
3. Load current `match_games` and `innings` rows; validate the delivery against current state (game active, innings active, legal ball limits).
4. Allocate `seq = matches.last_seq + 1` (or rely on the locked counter) and insert into `balls`; unique `(match_id, seq)` is the final safety net.
5. Update innings totals: runs (batter runs + extras), wickets, legal balls (`wides` and `no-balls` do not count; byes/leg-byes do), status.
6. If the over completed (legal ball count multiple of 6):
   - settle predictions for that `(match_id, game_no, innings, over)` exactly once using a status guard (`pending -> scored`) and compute actual over runs including extras;
   - create the over-completion job payload for asynchronous Gemini commentary replacement (after commit).
7. If the innings ended (120 legal balls or 10 wickets):
   - mark innings completed; if innings 1, create innings 2 with swapped teams; if innings 2, complete the game, increment `game_no`, create the next game and its innings 1;
   - mark any remaining `pending` predictions for the ended innings (and other never-to-be-bowled targets) as `void`, exactly once.
8. Update `matches.last_seq`, `current_status`, timestamps.
9. `COMMIT`.
10. After commit only: broadcast `{ type: "ball", seq, ... }` and enqueue async jobs (prediction leaderboard updates, over-end commentary batch, innings summary). On any error: `ROLLBACK`; `last_seq` is unchanged; nothing is broadcast.

Sequences never reset: they live on `matches.last_seq` and `balls.seq`; the next value after a restart is recovered from PostgreSQL.

### Cricket rules encoded

- Legal ball: every delivery except wides and no-balls.
- Overs notation: `floor(legal_balls / 6) + (legal_balls % 6) / 10` (integer legal-ball count is the source of truth; e.g. 10 balls -> `1.4`, 119 -> `19.5`).
- Run rate: `runs * 6 / legal_balls`, `0` when `legal_balls = 0`.
- Maximum 20 overs (120 legal balls) per innings; there is no over 21.
- Batter runs, extras and total runs are stored explicitly per delivery; scorecard totals are derived from stored deliveries and updated atomically in the same transaction.

## 5. Simulator design

Implemented in Phase 3. Requirements from the authoritative override: at least one committed delivery every 2500 ms (max gap 3 s), deadline-based scheduling, no overlap, resilient to DB errors, no duplicates, distributed single writer.

- **Deadline scheduler, not `setInterval`:** keep `nextDeadline`. Sleep until `nextDeadline`, generate and commit a delivery, then set `nextDeadline = Math.max(nextDeadline + interval, Date.now())` (or schedule relative to the previous scheduled deadline to avoid drift). A single-flight guard prevents overlapping runs.
- **Single writer across instances:** a dedicated pooled connection acquires `pg_try_advisory_lock(lockKey)` for `demo` and holds it for the process lifetime. Only the lock holder runs the simulator. If the connection drops, the lock is released; the instance retries acquisition and re-reads state from PostgreSQL. The admin simulate endpoint does not need the simulator lock — it uses the `matches` row lock inside `commitDelivery` — so manual and automatic balls serialise safely on the row lock.
- **Recovery:** any failure to commit rolls back, logs the interruption, and retries with bounded backoff. Because rollback leaves `last_seq` untouched and delivery generation reads fresh innings state at commit time, retries cannot create duplicate sequence numbers. The simulator never pretends a ball was committed if the DB write failed.
- **Gap monitoring:** every committed delivery has `created_at`; the simulator (and a lightweight monitor) compares consecutive committed timestamps and logs a warning when the gap exceeds the 3 s budget, including rollout/DB-down periods. Under normal operation, because scheduling is based on the next deadline rather than callback time, drift does not accumulate.
- **Game lifecycle:** weighted distribution for runs/extras/wickets; realistic squads; innings 1 → innings 2 → new game with `game_no + 1`; forever loop. AI never decides outcomes.

## 6. AI architecture

Implemented in Phases 6–7 plus G2. Strict provider separation:

| Concern | Provider | Env |
|---|---|---|
| Fan chat moderation | Groq | `GROQ_API_KEY`, `GROQ_MODERATION_MODEL` |
| Ball commentary | Gemini | `GEMINI_API_KEY`, `GEMINI_COMMENTARY_MODEL` |
| Ask the Match phrasing | Gemini | `GEMINI_API_KEY`, `GEMINI_ASK_MODEL` |
| Deterministic commentary fallback | Local templates | — |

Modules:

```text
server/src/ai/
  groqModeration.service.js    moderateChatText(text) -> { allowed } | throws ModerationUnavailableError
  geminiCommentary.service.js  generateOverCommentary(deliveries) / generateOverCommentaryDetailed(deliveries) -> validated per-seq commentary and rejection detail
  geminiAsk.service.js         phraseAnswer(question, facts) -> one short sentence (maxOutputTokens 256, header API key)
  templateCommentary.service.js deterministic one-line commentary per delivery
```

### Moderation (fail closed)

`POST /api/matches/:id/chat`: validate text → apply 5 messages / 10 s per-user rate limit → call Groq moderation. If blocked, return HTTP 422 and do not insert or broadcast. If Groq times out, errors, rate-limits or returns malformed output, return HTTP 503 and do not insert or broadcast. Approved messages are persisted first, then broadcast as `{ type: "chat", message: {...} }` only to that match.

### Commentary (never blocks the feed)

1. On commit, deterministic template commentary is generated and stored in the **same ball row** and included in the ball event immediately. No Gemini call is on the live path.
2. `commitDelivery` returns an over-completed signal after commit.
3. An async job collects the deliveries of the completed over and makes **one** Gemini batch request with the exact `seq` list.
4. Mapping structure is validated first: exact requested `seq` coverage, no unknown `seq`, string values. Each delivery line is then validated independently against its own delivery: grounded numbers, no invented four/six, contextual dismissal claims on non-wicket deliveries, contradictory "not out"/"no wicket"/"survives" claims on wicket deliveries, and no non-participating known squad player names.
5. Only validated lines replace template text in `balls.commentary` and set `commentary_source = 'gemini'`; rejected lines keep the stored template and `commentary_source = 'template'`. Valid lines in the same over are still saved and published.
6. For each changed ball, publish a separate `{ type: "commentary", seq, text }` event (not a new ball event). The client updates the feed row matching `seq`. Invalid lines are never persisted or published.
7. Malformed overall mappings, provider failures and timeouts fail safely with bounded retries and leave templates; future overs/balls are unaffected. If no sockets are watching the match, the Gemini request is skipped and template commentary stays. Squad context is loaded from `matches.team1_squad`/`team2_squad` once per over; when unavailable, validation continues against delivery facts and the current batter/bowler only and records `squadContextAvailable: false`.

### Ask the Match (grounded, refuses unknowns)

1. Authenticate and validate the question (length limit).
2. Classify intent into a whitelist of supported stats (top scorer, wickets, current run rate, current score, runs in last over, top wicket-taker, overs completed, boundary count, etc.).
3. Compute exact facts from PostgreSQL using parameterised queries and deterministic scoring helpers (no LLM arithmetic).
4. If the intent is unsupported or data is insufficient (for example before any ball), return a refusal: "I don't have enough match data to answer that yet."
5. Otherwise, ask Gemini only to phrase an answer from the supplied fact object, with a strict prompt and a deterministic server-side answer template as fallback. If Gemini fails, return the deterministic phrasing (or a safe error if AI phrasing is required by policy) without changing any number.
6. AI output is never allowed to introduce a statistic not present in the fact object; Phase 7 tests verify grounded numbers and refusals.

## 7. Predictions architecture

Implemented in Phase 5.

- Target is determined server-side from the current `game_no`, innings and next over. Allowed: next over of the active innings, plus the exception **innings 2, over 1 while innings 1 is active**. Never over 21, never a started/completed over, never an arbitrary future over.
- A prediction is inserted in a transaction only if the target over has not started (no delivery for that target over) and no prediction exists for `(user_id, match_id, game_no, innings, over)`; the unique constraint is the final guard against concurrent duplicates.
- Settlement occurs inside the over-completion transaction with an idempotent status transition (`pending -> scored`) and actual over runs including extras. Exact bucket = 10, adjacent bucket = 3, otherwise 0; `0-5` and `11+` are not adjacent.
- Voiding: if the innings/game ends before an eligible target over is bowled, all still-`pending` predictions for that game/innings are moved to `void` (0 points, not counted as incorrect, visible in history) exactly once in the lifecycle transaction. Predictions for a future innings that never starts are also voided.
- Leaderboard aggregates scored predictions (points, correct count, prediction count) and broadcasts updates after settlement.

## 8. Security

Implemented in Phase 1:

- Helmet with explicit CSP (`default-src 'self'`, scripts/styles/connect from self, `object-src 'none'`, HSTS only in production).
- `x-powered-by` disabled; JSON body limit 16 KB; malformed/oversized JSON returns safe 400/413 JSON.
- WebSocket `maxPayload` 16 KB, query validation, binary/invalid frames ignored or closed, invalid upgrades rejected with JSON status.
- Structured logger redacts keys that look like passwords, secrets, tokens, API keys or connection strings; stack traces only logged in development.
- Environment validated at startup with Zod; secrets are never returned to the client and `.env` is gitignored.

Implemented in Phase 2:

- Backend-only Supabase admin/anon clients; service-role key never referenced by the frontend.
- Supabase token verification on every protected request, then role lookup from `profiles` (never from body, query, localStorage or Supabase metadata); missing profiles get 403, absent/invalid tokens 401, unknown roles 403.
- Public signup always creates role `fan`; the Zod schema strips unknown fields so a submitted `role` is ignored. Admin role is assigned only by the backend seed script.
- Zod validation on all auth bodies, parameterised SQL only, generic client errors on unexpected 5xx, in-memory per-IP limits on signup/login, and secret-safe logging/CLI output.
- Auth UI stores the session in localStorage and re-verifies it via `/api/auth/me`, clearing invalid/forbidden sessions.

Implemented: chat (5/10 s per user), Ask (20/60 s per user) and auth limits, validation before chat throttling, fail-closed moderation, our own CSP/Helmet headers, and no AI keys in the frontend bundle. Public GETs and WebSocket upgrades avoid restrictive shared-IP limits so 50 load-test clients can connect.

## 9. Deployment and scale-out

- Production is one always-on service with a single public URL; free tiers that sleep are not acceptable because the simulator must run continuously.
- Hosting region is chosen after checking the Supabase project region; the DB uses a Supabase session pooler or direct Postgres connection (never transaction pooling) so transaction/session-level advisory locks are valid. See `docs/DEPLOYMENT.md`.
- **G1 scale-out:** run two or more stateless app instances behind the platform's load balancer. Each holds WebSocket clients and subscribes to Redis Pub/Sub channels per match; the single simulator writer (advisory lock) publishes committed events to Redis, and every instance fans out to its local sockets. Replay stays database-backed, so any instance can serve it.
- **What breaks first at 100,000 fans:** single-process WebSocket connection memory and per-event fan-out CPU/bandwidth, then database connection pressure/replay reads, then notification/AI job latency, then Redis/network throughput. Mitigations: horizontally scaled stateless WS instances, Redis Pub/Sub (or a broker like NATS/Kafka for higher throughput), per-match channels, bounded replay batches with backpressure, DB pooling/read replicas/caching for snapshots, one simulator writer per match, separate AI worker queue and quotas. These capacities are not claimed as tested — only the 50-client public test required by the competition will be measured and recorded.

## 10. External cricket API (CricketData.org)

Optional, backend-only integration (re-enabled per the project owner's request, superseding the earlier removal override). Disabled by default with `CRICKET_API_ENABLED=false`; enable with `CRICKET_API_ENABLED=true` and a server-only `CRICKET_API_KEY`. The provider (`services/cricketDataProvider.js`) never exposes the key to clients or logs and maps failures to sanitized codes (`QUOTA_EXCEEDED`, `UNAUTHORIZED`, `FEATURE_UNAVAILABLE`, `TIMEOUT`, `NETWORK`, `INVALID_RESPONSE`, `UNAVAILABLE`).

- Durable UTC-daily quota in `cricket_api_quota` (`CRICKET_API_DAILY_LIMIT`, default 100) is reserved atomically before every provider request; once exhausted, no further provider calls are made until the next UTC day and cached rows stay readable with an explicit stale/quota state.
- `services/externalMatches.service.js` syncs `currentMatches`, bounded scorecards (`maxScorecardsPerSync=2`) and ball-by-ball (`maxCommentaryPerSync=1`), normalizes payloads and stores them only in isolated `external_matches` / `cricket_provider_state` tables. External matches never enter simulator scoring, predictions, chat, Ask, or seed data.
- `services/externalSyncPoller.js` runs one sync on startup and then once per hour (`CRICKET_API_POLL_INTERVAL_MS`, default 3,600,000 ms). Provider broadcasts go only to WebSocket clients subscribed to the external match's internal id as `{type:'external_match', data_source:'external', ...}` events without a simulator `seq`.
- Secondary provider OpenCricket uses server-only `OPENCRICKET_API_KEY` and `OPENCRICKET_API_BASE_URL` placeholders (never credentials in docs) and migration `004_opencricket_quota.sql`, which adds the monthly `cricket_api_monthly_quota` quota table.
- Public read routes live under `/api/external-matches` (list, detail, scorecard, commentary, provider-status) with `Cache-Control: no-store`. When commentary is unavailable for a match or plan, the API reports `available:false` with an honest reason instead of fabricating deliveries.
