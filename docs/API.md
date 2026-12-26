# Krikbuzz Live — API Reference

Base URL: same origin as the web app (public URL in production, Vite proxy in development). All request and response bodies are JSON. Authentication uses `Authorization: Bearer <supabase_access_token>`.

Status legend: **Implemented** (Phase 1, tested) · **Planned** (contract fixed; implementation phase noted).

---

## 1. Health

### `GET /api/health` — Implemented

Public. Returns the exact health contract:

```http
GET /api/health
```

```json
{ "status": "ok" }
```

- `200`, `Content-Type: application/json`, `Cache-Control: no-store`.
- Dependency details, if added later for diagnostics, will not change this response shape.

### `GET /api/ready` — Implemented

Public readiness probe. Runs `SELECT 1` against the configured PostgreSQL pool:

```json
{ "status": "ready" }
```

- `200` with `Cache-Control: no-store` when the database responds.
- `503` with `{ "status": "unavailable" }` when the pool is absent or the query fails. No internal error details are returned.

---

## 2. Authentication

### `POST /api/auth/signup` — Implemented (Phase 2)

Public. Creates a Supabase Auth user (email pre-confirmed for this competition build), a `profiles` row with role `fan`, signs in, and returns an access token.

Request:

```json
{ "email": "fan@example.com", "password": "securepassword", "name": "Cricket Fan" }
```

Response `201`:

```json
{
  "token": "ACCESS_TOKEN",
  "user": { "id": "uuid", "name": "Cricket Fan", "email": "fan@example.com", "role": "fan" }
}
```

Validation/errors:

- `400` — missing/invalid email, weak password, missing name (`{ "error": "..." }`). Name: 2–60 characters after trimming; password: 8–72 characters; email is trimmed and lowercased.
- `409` — email already registered.
- `429` — Supabase auth rate limit.
- `500` — partial failure creating profile after auth user creation; reported clearly, safe recovery, never silently duplicates accounts.
- The request never accepts a `role`; role is always `fan`. Admin is assigned only by `npm run seed:admin`.

### `POST /api/auth/login` — Implemented (Phase 2)

Public.

Request:

```json
{ "email": "fan@example.com", "password": "securepassword" }
```

Response `200`:

```json
{
  "token": "ACCESS_TOKEN",
  "user": { "id": "uuid", "name": "Cricket Fan", "email": "fan@example.com", "role": "fan" }
}
```

Errors: `400` validation, `401` invalid credentials, `403` unconfirmed email, `429` rate limit, `503` auth provider unavailable.

### `GET /api/auth/me` — Implemented (Phase 2, convenience)

Requires `Authorization: Bearer <token>`. Re-verifies the token with Supabase and returns the trusted profile from `profiles`. Used by the frontend to validate a persisted session on load.

Response `200`:

```json
{
  "user": { "id": "uuid", "name": "Cricket Fan", "email": "fan@example.com", "role": "fan" }
}
```

Errors: `401` missing/invalid/expired token, `403` auth user has no trusted profile, `503` auth provider or database unavailable.

### Token verification — Implemented (Phase 2)

Protected routes require `Authorization: Bearer <token>`. The backend verifies the token with Supabase Auth, then reads `role` from the trusted `profiles` table. Roles in request bodies, query strings, local storage or user metadata are ignored.

- `401` — missing, invalid or expired token.
- `403` — authenticated but role not permitted.

---

## 3. Matches

### `GET /api/matches` — Implemented (Phase 3)

Public. Returns all matches including `demo` with a complete initial snapshot so the client never needs `since=0` after the first load.

```json
{
  "matches": [
    {
      "id": "demo",
      "name": "Krikbuzz Demo Match",
      "team1": "Mumbai Strikers",
      "team2": "Chennai Chargers",
      "game_no": 1,
      "current_game_no": 1,
      "current_innings": 1,
      "status": "live",
      "batting_team": "Mumbai Strikers",
      "bowling_team": "Chennai Chargers",
      "scorecard": {
        "runs": 104,
        "wickets": 2,
        "legal_balls": 64,
        "overs": "10.4",
        "run_rate": 9.75,
        "batters": [],
        "bowlers": []
      },
      "batters": [],
      "bowlers": [],
      "recent_balls": [],
      "last_seq": 101,
      "updated_at": "2026-12-22T13:00:00.000Z"
    }
  ]
}
```

Required fields: match metadata, current game number, current innings, current scorecard snapshot (runs, wickets, legal_balls, overs in cricket notation, run_rate), batting/bowling team, batter and bowler statistics where available, recent balls, `last_seq`, status.

Frontend initialization order: `GET /api/matches` → render scorecard snapshot → load recent balls → read `last_seq` → connect `/ws?matchId=demo&since=<last_seq>` → process subsequent events. `since=0` remains valid for clients with no saved snapshot/sequence.

### `GET /api/matches/:id/balls?since=<seq>` — Implemented (Phase 3)

Public. Returns every committed delivery with `seq > since`, ordered by increasing `seq` (default `since=0`).

```json
{
  "balls": [
    {
      "seq": 101,
      "match_id": "demo",
      "game_no": 1,
      "innings": 1,
      "over": 16,
      "ball": 5,
      "batter": "Rohan Verma",
      "bowler": "Karthik Iyer",
      "batter_runs": 4,
      "extra_type": null,
      "extra_runs": 0,
      "runs": 4,
      "total_runs": 4,
      "is_wicket": false,
      "wicket_type": null,
      "commentary": "A well-timed shot races away for four.",
      "created_at": "2026-12-22T13:00:02.500Z"
    }
  ]
}
```

- `400` if `since` is not a non-negative integer; `404` for unknown match.
- Large histories are served safely; the WebSocket replay fetches in bounded server-side batches and never omits a delivery. If a limit/pagination parameter is added, clients continue fetching until they reach the high-water mark.

### `POST /api/matches/:id/simulate` — Implemented (Phase 3, admin only)

Requires `Authorization: Bearer <admin token>`. Generates and commits **exactly one** delivery through the same `commitDelivery(matchId, deliveryInput)` transaction used by the automatic simulator, then publishes after commit.

Request body: empty or optional validated hints (no scores/wickets accepted; outcomes are generated server-side).

Response `201`:

```json
{
  "seq": 102,
  "ball": { "type": "ball", "seq": 102, "matchId": "demo", "runs": 1, "wicket": false, "commentary": "..." }
}
```

- `401` missing/invalid token, `403` fan or non-admin, `404` unknown match, `409`/`422` if no active innings can accept a delivery.
- An admin request can never create two balls; concurrent requests serialise on the match row lock (`SELECT ... FOR UPDATE`).

---

## 4. Predictions and leaderboard

### `POST /api/matches/:id/predictions` — Implemented (Phase 5)

Requires fan or admin token. Body:

```json
{ "innings": 1, "over": 5, "bucket": "6-10" }
```

- `bucket` must be one of `"0-5"`, `"6-10"`, `"11+"`.
- Server determines `game_no`, current innings, and the only allowed target over(s): the next over of the active innings, plus **innings 2, over 1 while innings 1 is active**. It never trusts frontend-computed targets.
- Over 21 or any over outside the eligible targets is rejected (there is no over 21; max 20 overs per innings).
- Locks when the first delivery of the target over is committed; predictions for started or completed overs are rejected.
- One prediction per fan per match/game/innings/over (unique constraint); duplicates rejected without overwriting.

Response `201`:

```json
{
  "prediction": {
    "id": "uuid",
    "match_id": "demo",
    "game_no": 1,
    "innings": 1,
    "over": 5,
    "bucket": "6-10",
    "status": "pending",
    "points": null,
    "actual_runs": null,
    "created_at": "..."
  }
}
```

Errors: `400` invalid input, `401` unauthenticated, `404` unknown match, `409` duplicate prediction, `422` target over not open/locked/invalid.

Settlement (after the over completes, inside the scoring transaction): actual over runs include extras. Exact bucket = 10 points, adjacent bucket = 3 points, otherwise 0. Adjacency order is `0-5` — `6-10` — `11+`; `0-5` and `11+` are not adjacent. No double settlement.

Voiding: if the innings/game ends before an eligible target over is bowled (e.g. all out in over 17 while over 18 was predicted), the prediction becomes `void` exactly once: 0 points, not counted as incorrect, visible in prediction history, never left pending.

`GET /api/matches/:id/predictions/me` — Implemented (Phase 5). Bearer fan; returns `{ "predictions": [...] }` with the authenticated fan's history (`pending`, `scored`, `void`) ordered by game desc, innings asc, over asc.

`GET /api/matches/:id/predictions/target` — Implemented (Phase 5). Public; returns `{ "game_no": 1, "current_innings": 1, "targets": [{ "innings": 1, "over": 6 }, { "innings": 2, "over": 1 }] }`. `targets` is empty when no game is in progress or no legal over can still be bowled.

### `GET /api/matches/:id/leaderboard` — Implemented (Phase 5)

Public. No private emails. Cached with `Cache-Control: no-store`.

```json
{
  "leaderboard": [
    {
      "rank": 1,
      "user_id": "uuid",
      "name": "Cricket Fan",
      "points": 43,
      "correct_predictions": 4,
      "prediction_count": 6
    }
  ]
}
```

Void predictions are excluded from points and incorrect counts; `prediction_count` counts settled (scored) predictions (documented in Phase 5 tests).

---

## 5. Fan chat

### `POST /api/matches/:id/chat` — Implemented (Phase 6)

Authenticated fan (or admin through fan check). Body:

```json
{ "text": "What a fantastic shot!" }
```

Flow: auth → body validation (1–500 characters after trim) → per-user rate limit **5 messages per 10 seconds** → Groq moderation → persist → broadcast `chat` event to that match. Invalid bodies are rejected before consuming rate-limit quota.

Response `201`:

```json
{
  "message": {
    "id": "uuid",
    "user_id": "uuid",
    "user": "Cricket Fan",
    "text": "What a fantastic shot!",
    "created_at": "2026-12-22T13:01:00.000Z"
  }
}
```

Errors:

- `400` — empty/invalid/too-long text.
- `401` — unauthenticated.
- `422` — `{ "error": "Message rejected by moderation" }`; blocked content is never persisted or broadcast.
- `429` — rate limit exceeded (6th message inside the 10 s window).
- `503` — moderation provider unavailable (timeout, rate limit, invalid output, malformed response). Fail closed: never persisted, never broadcast, never silently approved.

`GET /api/matches/:id/chat?limit=50` — Implemented (Phase 6). Public. Returns `{ "messages": [...] }` with recent approved messages (limit 1–100, default 50), oldest-to-newest for initial load. `Cache-Control: no-store`.

---

## 6. Ask the Match

### `POST /api/matches/:id/ask` — Implemented (Phase 7)

Authenticated fan; per-user AI quota **20 questions per 60 seconds**. Body:

```json
{ "question": "Who is the top scorer?" }
```

Response `200`:

```json
{ "answer": "Rohan Verma is currently the top scorer with 45 runs." }
```

Grounding contract:

- The backend classifies the question, computes the exact answer from PostgreSQL using deterministic logic, and gives Gemini only those verified facts for phrasing. Gemini requests keep the API key in the `x-goog-api-key` header (never URL query), use `maxOutputTokens: 256`, and validate answer numbers against the verified facts.
- Supported examples: top scorer, wickets fallen, current run rate, runs in the last over, top wicket-taker, overs completed, current score, boundary count.
- Unsupported questions or insufficient data return a refusal such as `"I don't have enough match data to answer that yet."` — never an invented number.
- If Gemini phrasing is unavailable, the server returns the deterministic phrasing of the verified facts (or a safe error if phrasing cannot be produced) without changing any statistic.

- Deterministic facts are computed first; Gemini is only asked to phrase those facts. If Gemini is unavailable, invalid or mentions any number absent from the facts, the deterministic phrasing is returned with HTTP 200. Refusals are also returned with HTTP 200 `{ "answer": "I don't have enough match data to answer that yet." }`.

Errors: `400` invalid/too-long (>300) question, `401` unauthenticated, `404` unknown match, `429` AI quota exceeded. Ask never returns 503 for AI phrasing failure because deterministic fallback is always available.

### `GET /api/matches/:id/summaries` — Implemented (Phase 8 / G2)

Public. Returns `{ "summaries": [...] }` ordered by game then innings, each with `game_no`, `innings`, `summary`, `highlights` (exactly 3 strings), `generation_source` (`gemini` or `template`) and `created_at`. `404` for unknown match; `Cache-Control: no-store`. Summaries are generated off the live path when an innings ends, persisted once per match/game/innings and broadcast as `innings_summary` events.

---

## 7. WebSocket protocol

### Connection — Implemented (Phases 1 and 4)

```text
ws(s)://<host>/ws?matchId=<id>&since=<seq>
```

- `matchId` required (`^[A-Za-z0-9_-]{1,64}$`; must exist once the database is wired).
- `since` optional non-negative integer, default `0`.
- Invalid upgrades receive an HTTP JSON error (`400`/`404`) and are closed — never SPA HTML.
- Plain `GET /ws` returns `426` JSON.
- `maxPayload` 16 KB; per-message deflate disabled.

Client → server: `{ "type": "ping" }` → server replies `{ "type": "pong" }` (implemented foundation).

### Ball event — Implemented (Phases 3–4)

Every committed delivery is sent to every connected client watching the match as one JSON message with `"type": "ball"` and a strictly increasing integer `seq` (monotonic per match across overs, innings, games and restarts):

```json
{
  "type": "ball",
  "seq": 101,
  "matchId": "demo",
  "game_no": 1,
  "innings": 1,
  "over": 16,
  "ball": 5,
  "batter": "Rohan Verma",
  "bowler": "Karthik Iyer",
  "runs": 4,
  "batter_runs": 4,
  "extras": 0,
  "total_runs": 4,
  "wicket": false,
  "wicket_type": null,
  "commentary": "A well-timed shot races away for four.",
  "created_at": "2026-12-22T13:00:02.500Z"
}
```

`commentary` is always populated at commit time from the deterministic template. AI replacement arrives later as a separate `commentary` event; ball events are never rebroadcast to change commentary.

### Replay/live handoff — Implemented (Phase 4)

1. Server registers the socket for live delivery and buffers new events while replay runs.
2. Server fetches committed balls with `seq > since` in bounded batches ordered by `seq ASC`.
3. Each missed ball is sent as a normal `type: "ball"` message in strictly increasing sequence order (no special wrapper that clients must unwrap).
4. After reaching the high-water mark, buffered live events are flushed in order, skipping any `seq` already sent during replay.
5. Live broadcasting continues without gaps or duplicates.

### Commentary update — Implemented (Phase 7)

After an over completes, Gemini batch commentary replaces stored template text only for individually validated lines (exact requested `seq` mapping; contextual dismissal claims; grounded numbers; no non-participating known squad names). Valid lines in the same over still update even when other lines are rejected and keep their template. Each changed ball emits:

```json
{ "type": "commentary", "seq": 101, "text": "Driven beautifully through the covers for four!" }
```

The client updates the commentary attached to `seq` (whether or not the original ball event was already rendered) and never treats it as a new delivery.

### Chat event — Implemented (Phase 6)

Broadcast only after moderation approval and successful persistence:

```json
{
  "type": "chat",
  "message": {
    "id": "uuid",
    "user": "Cricket Fan",
    "text": "Great shot!",
    "created_at": "2026-12-22T13:01:00.000Z"
  }
}
```

### Leaderboard event — Implemented (Phase 5)

Broadcast after prediction settlement when pending predictions were settled: `{ "type": "leaderboard", "matchId": "demo", "leaderboard": [...] }` with the same shape as `GET /:id/leaderboard`.

### Innings summary event — Implemented (Phase 8 / G2)

Broadcast once when an innings summary is stored:

```json
{
  "type": "innings_summary",
  "matchId": "demo",
  "game_no": 1,
  "innings": 1,
  "summary": "Mumbai Strikers finished on 120/6 after 20 overs at 6.00 runs per over.",
  "highlights": ["...", "...", "..."],
  "generation_source": "gemini"
}
```

Clients upsert by `game_no` + `innings` so live events replace fetched history without duplicates.

### G1 Redis bridge events

With `REDIS_URL` set, each instance broadcasts locally and publishes `{ "origin": "<instanceId>", "matchId": "...", "payload": <event> }` on `krikbuzz:events`; subscribers ignore their own origin and broadcast remote payloads to local sockets. Presence messages on `krikbuzz:presence` carry `{ "origin", "matchId", "count" }` to keep `hub.count` accurate across instances. If Redis is unavailable, delivery degrades to local-only without failing the live feed.

---

## 8. Error format and status codes

All API errors return JSON `{ "error": "..." }`:

| Status | Meaning |
|---|---|
| 400 | Validation error / malformed JSON |
| 401 | Missing, invalid or expired token |
| 403 | Authenticated but forbidden (role check) |
| 404 | Unknown match or route (JSON, never SPA HTML) |
| 409 | Duplicate account / prediction / state conflict |
| 413 | Payload too large (JSON body > 16 KB) |
| 422 | Semantic rejection (locked/invalid prediction target, moderation block) |
| 429 | Rate limit or AI quota exceeded |
| 503 | Upstream unavailable (auth provider, moderation, AI); fail closed |
| 500 | Generic server error — no stack traces or secrets in response |

---

## 9. Rate-limit policy (implemented)

- Auth endpoints: stricter per-IP/email limits aligned with Supabase.
- Chat: 5 messages per authenticated user per 10 seconds (body validation runs before the limiter).
- Predictions: duplicate fan/target enforced by DB unique constraint; no restrictive general limiter blocking 50 load-test clients behind one IP.
- Ask: 20 questions per authenticated user per 60 seconds.
- Public GETs (`/api/health`, `/api/matches`, `/api/matches/:id/balls`, leaderboard, chat history, summaries): generous limits that never block 50 test clients sharing one IP.
- WebSocket upgrades: dedicated validation, not the Express API rate limiter, and no restrictive per-IP connection cap that would block 50 clients behind one IP.

## 10. PWA and offline behavior

- `GET /manifest.webmanifest`, `GET /sw.js`, `GET /icons/icon-192.png`, `GET /icons/icon-512.png` are served from the built SPA as non-immutable (`no-cache`) assets.
- Service worker: network-first for navigations (falls back to cached `/index.html`), cache-first for `/assets/*` and app-shell files; it never intercepts `/api/*` or `/ws` so auth/chat/API responses are never cached by the worker.
- Offline scorecard: after a successful `GET /api/matches`, the client stores the public snapshot in localStorage (`krikbuzz.offline.matches.v1`). When `navigator.onLine === false` and refresh fails, the last snapshot is rendered with an explicit offline stale-data indicator; an empty successful response clears the cache. Online server errors are still shown as errors rather than masked by cached data.

## 11. Real cricket data (CricketData.org)

Optional, backend-only integration. Disabled by default; enable with `CRICKET_API_ENABLED=true` and `CRICKET_API_KEY=...`. The key is never returned to clients or written to logs. A durable UTC-daily quota (`CRICKET_API_DAILY_LIMIT`, default 100) is reserved before every provider request; polling defaults to once per hour (`CRICKET_API_POLL_INTERVAL_MS`). External matches are isolated in dedicated tables and never enter simulator scoring, predictions, chat, or seed data.

All routes are public, return JSON, and set `Cache-Control: no-store`:

| Route | Purpose |
|---|---|
| `GET /api/external-matches/provider-status` | Provider readiness, status (`disabled`, `not_configured`, `pending`, `ok`, `stale`, `unavailable`, `quota_exhausted`) and durable quota usage. |
| `GET /api/external-matches` | Cached external matches plus `provider`, `stale`, and `fetched_at`. Disabled/unconfigured providers return an empty list. |
| `GET /api/external-matches/:id` | External match snapshot plus provider status; `404` when unknown. |
| `GET /api/external-matches/:id/scorecard` | Normalized innings, batting and bowling rows, or `available: false`. |
| `GET /api/external-matches/:id/commentary` | Normalized `match_bbb` deliveries when the plan permits it, otherwise `available: false` with a reason (`not_synced`, `provider_error`, `not_available`). |

WebSocket clients may subscribe to an external match's internal `id`. Provider updates broadcast only when normalized data changes:

```json
{
  "type": "external_match",
  "data_source": "external",
  "provider": "cricketdata",
  "matchId": "internal-uuid",
  "provider_match_id": "provider-id",
  "status": "live",
  "score": [],
  "last_updated": "2026-12-23T09:30:00.000Z"
}
```

External events have no simulator `seq`. Ball-by-ball commentary depends on the configured CricketData plan; when unavailable it is never fabricated. Verified against the live free-plan key on 2026-12-24: `currentMatches` and `match_scorecard` return `status:"success"`, while `match_bbb` returns `status:"failure"` (`ERR: Not able to get BBB for match ...`), which is surfaced as commentary `available:false` / `status:"unavailable"`.
