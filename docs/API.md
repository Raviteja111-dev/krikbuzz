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

### `GET /api/matches` — Planned (Phase 3, complete snapshot per override #2)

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

### `GET /api/matches/:id/balls?since=<seq>` — Planned (Phase 3)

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

### `POST /api/matches/:id/simulate` — Planned (Phase 3/8, admin only)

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

### `POST /api/matches/:id/predictions` — Planned (Phase 5)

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

`GET /api/matches/:id/predictions/me` (planned convenience, optional) may return the authenticated fan's prediction history including `pending`, `scored`, `void` rows.

### `GET /api/matches/:id/leaderboard` — Planned (Phase 5)

Public. No private emails.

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

### `POST /api/matches/:id/chat` — Planned (Phase 6)

Authenticated (fan or admin). Body:

```json
{ "text": "What a fantastic shot!" }
```

Flow: Zod validation (length limit) → per-user rate limit **5 messages per 10 seconds** → Groq moderation → persist → broadcast `chat` event to that match.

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

`GET /api/matches/:id/chat?limit=50` (planned) returns recent approved messages for initial load.

---

## 6. Ask the Match

### `POST /api/matches/:id/ask` — Planned (Phase 7)

Authenticated (per-user AI quota applies). Body:

```json
{ "question": "Who is the top scorer?" }
```

Response `200`:

```json
{ "answer": "Rohan Verma is currently the top scorer with 45 runs." }
```

Grounding contract:

- The backend classifies the question, computes the exact answer from PostgreSQL using deterministic logic, and gives Gemini only those verified facts for phrasing.
- Supported examples: top scorer, wickets fallen, current run rate, runs in the last over, top wicket-taker, overs completed, current score, boundary count.
- Unsupported questions or insufficient data return a refusal such as `"I don't have enough match data to answer that yet."` — never an invented number.
- If Gemini phrasing is unavailable, the server returns the deterministic phrasing of the verified facts (or a safe error if phrasing cannot be produced) without changing any statistic.

Errors: `400` invalid question, `401` unauthenticated, `404` unknown match, `429` AI quota exceeded, `503` AI phrasing unavailable (with refusal/safe-error body).

---

## 7. WebSocket protocol

### Connection — Foundation implemented (Phase 1); ball fan-out/replay planned (Phase 4)

```text
ws(s)://<host>/ws?matchId=<id>&since=<seq>
```

- `matchId` required (`^[A-Za-z0-9_-]{1,64}$`; must exist once the database is wired).
- `since` optional non-negative integer, default `0`.
- Invalid upgrades receive an HTTP JSON error (`400`/`404`) and are closed — never SPA HTML.
- Plain `GET /ws` returns `426` JSON.
- `maxPayload` 16 KB; per-message deflate disabled.

Client → server: `{ "type": "ping" }` → server replies `{ "type": "pong" }` (implemented foundation).

### Ball event — Planned (Phase 4+)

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

### Replay/live handoff — Planned (Phase 4)

1. Server registers the socket for live delivery and buffers new events while replay runs.
2. Server fetches committed balls with `seq > since` in bounded batches ordered by `seq ASC`.
3. Each missed ball is sent as a normal `type: "ball"` message in strictly increasing sequence order (no special wrapper that clients must unwrap).
4. After reaching the high-water mark, buffered live events are flushed in order, skipping any `seq` already sent during replay.
5. Live broadcasting continues without gaps or duplicates.

### Commentary update — Planned (Phase 7)

After an over completes, Gemini batch commentary replaces stored template text per validated `seq`. Each changed ball emits:

```json
{ "type": "commentary", "seq": 101, "text": "Driven beautifully through the covers for four!" }
```

The client updates the commentary attached to `seq` (whether or not the original ball event was already rendered) and never treats it as a new delivery.

### Chat event — Planned (Phase 6)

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

### Leaderboard event — Planned (Phase 5)

Broadcast after prediction settlement when points change (shape finalised in Phase 5, e.g. `{ "type": "leaderboard", "matchId": "...", "leaderboard": [...] }`).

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

## 9. Rate-limit policy (planned)

- Auth endpoints: stricter per-IP/email limits aligned with Supabase.
- Chat: 5 messages per user per 10 seconds.
- Predictions: reasonable per-user limits; duplicate constraint enforced in DB.
- Ask: per-user AI quota.
- Public GETs (`/api/health`, `/api/matches`, `/api/matches/:id/balls`, leaderboard): generous limits that never block 50 test clients sharing one IP.
- WebSocket upgrades: dedicated validation, not the Express API rate limiter, and no restrictive per-IP connection cap that would block 50 clients behind one IP.
