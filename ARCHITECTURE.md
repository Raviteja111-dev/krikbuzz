# Krikbuzz Live — Architecture

## 1. Introduction

Krikbuzz Live is a single-service real-time cricket application. An Express process serves the React SPA, REST API and native WebSocket endpoints. PostgreSQL stores simulated and external cricket data, authentication profiles and fan features. Optional Redis, CricketData.org, Groq and Gemini integrations provide scale-out and AI/provider capabilities.

This document describes the current source implementation. It does not treat provider connectivity or public hosting as verified unless evidence exists in the repository or current local checks.

## 2. High-level architecture

```mermaid
flowchart LR
  Browser["Browser / React 19 SPA"] -->|"Fetch /api/*"| Express["Express 4 application"]
  Browser -->|"WebSocket /ws"| Express
  Browser -->|"WebSocket /ws/notifications"| Express

  Express --> Routes["REST route layer"]
  Routes --> Services["Service layer"]
  Services --> Repos["Repository layer"]
  Repos --> Pg["PostgreSQL / Supabase"]

  Express --> Hubs["MatchHub and notification sockets"]
  Hubs -->|"optional Pub/Sub"| Redis["Redis Pub/Sub"]

  Services --> Cricket["CricketData.org provider"]
  Services --> Groq["Groq moderation"]
  Services --> Gemini["Gemini commentary / Ask / intelligence"]

  subgraph Optional["Optional integrations"]
    Redis
    Cricket
    Groq
    Gemini
  end
```

PostgreSQL and Supabase Auth are runtime dependencies; Redis and provider APIs are optional. The application can run locally or in a single hosted process.

## 3. Technology and runtime architecture

| Area | Implementation |
|---|---|
| Frontend | React 19, React Router, Vite 6, Tailwind CSS 3, React Three Fiber/Three.js |
| Backend | Node.js 20+, Express 4, Zod, Helmet, `pg`, native `ws` |
| Auth | Supabase Auth token verification plus `profiles.role` |
| Database | PostgreSQL/Supabase, migration runner and explicit transactions |
| Realtime | Native WebSocket hubs, replay batches and optional Redis bridge |
| AI | Groq moderation and Gemini commentary, Ask, summaries and intelligence |
| Testing | Vitest, Supertest, PGlite, Testing Library/jsdom and `ws` |

The root package exposes npm workspaces for `client` and `server`. Server startup loads environment configuration, creates the database pool and services, creates an HTTP server, and attaches WebSocket upgrade handling to the same server.

## 4. Deployment topology

### Production

The intended deployment is one always-on service:

- Express listens on `PORT` (default `3000`) on `0.0.0.0`.
- `client/dist` is served for static assets and SPA routes.
- `/api/*` is JSON.
- `/ws` and `/ws/notifications` are upgraded on the HTTP server.
- `/api/health` is liveness; `/api/ready` verifies PostgreSQL with `SELECT 1`.

```mermaid
flowchart TB
  CDN["HTTPS/WSS host"] --> Host["One Node.js process"]
  Host --> Static["React build in client/dist"]
  Host --> API["Express /api routes"]
  Host --> WS["Native WebSocket server"]
  API --> PG["PostgreSQL"]
  WS --> PG
  Host --> REDIS["Optional Redis"]
  Host --> EXT["Optional external/AI providers"]
```

Development uses Vite on port `5173` and Express on port `3000`. Vite proxies HTTP and WebSocket traffic to Express.

`railway.json` uses Nixpacks, builds with `npm ci --include=dev && npm run build`, starts with `npm start`, and checks `/api/health`. No public URL is claimed or configured in the repository.

Shutdown stops simulator and external synchronization, closes WebSocket clients, closes HTTP listeners, closes the database pool and exits. The server also handles fatal unhandled rejection/uncaught exception paths.

## 5. Frontend architecture

### Entry and routing

`client/src/main.jsx` mounts [App.jsx](./client/src/App.jsx). `App.jsx` owns the authentication provider, browser router and intro shell. Routes include:

- `/` — home/match centre
- `/match/:id` — simulator match detail
- `/external-match/:id` — external match detail
- `/login`, `/signup`
- `/players`, `/players/:name`
- `/tournaments`, `/tournaments/:id`
- `/notifications`
- `/intelligence`

### Components and pages

The home page uses scoreboards, live ball feed, prediction and leaderboard panels, chat, Ask the Match and innings summaries. Match pages add detailed scorecards, 3D views, analytics and sharing. Separate pages implement external matches, player profiles/comparison, tournaments and the notification center.

Major UI areas include:

- [MatchCentreSection.jsx](./client/src/components/home/MatchCentreSection.jsx)
- [MatchPage.jsx](./client/src/pages/MatchPage.jsx)
- [ExternalMatchesSection.jsx](./client/src/components/home/ExternalMatchesSection.jsx)
- [IntelligencePage.jsx](./client/src/pages/IntelligencePage.jsx)
- [NotificationsPage.jsx](./client/src/pages/NotificationsPage.jsx)

### State and API

`AuthContext` persists the session, verifies it against `/api/auth/me`, exposes login/logout state and handles global session expiry. `api.js` is the Fetch wrapper and adds bearer headers where required.

Hooks provide health polling, match snapshots, external data, match WebSockets and notification WebSockets.

### Realtime and offline behavior

The match socket stores the last processed sequence locally, reconnects with backoff and performs REST gap backfill when a sequence gap is observed. Server replay and client dedupe use ascending sequence numbers.

The service worker:

- Uses network-first navigation.
- Uses cache-first `/assets/*`.
- Caches the app shell and hashed assets.
- Never intercepts `/api/*` or `/ws`.
- Falls back to the cached shell when navigation is offline.

Successful match snapshots are stored in local storage separately and displayed with an explicit stale/offline indicator.

### 3D and cinematic UI

The intro and match scene use React Three Fiber with scene boundaries, a static SVG-style fallback and WebGL support detection. The intro is an accessible modal with focus management, Escape/Skip handling and reduced-motion behavior.

## 6. Backend architecture

### Initialization

`server/src/server.js` creates the runtime, Express app, HTTP server and WebSocket server. `createRuntime` builds the PostgreSQL pool, Supabase clients, repositories and feature services.

### Middleware

The app configures Helmet/CSP, request-size limits, request logging, JSON parsing and a final error handler. It enables trust proxy and separates API 404 responses from SPA fallback responses.

### Routes

Route modules are mounted under:

- `/api/auth`
- `/api/matches`
- `/api/external-matches`
- `/api/notifications`
- `/api/players`
- `/api/tournaments`
- `/api/intelligence`

Route modules perform HTTP validation and status mapping. Feature logic is delegated to services.

### Services and repositories

Repositories encapsulate PostgreSQL access for profiles, matches and external matches. Services implement scoring, predictions, chat, commentary, Ask, summaries, external sync, analytics, sharing, notifications, players, tournaments and intelligence. Provider clients are separated by concern.

### Logging and errors

The logger emits structured JSON and redacts secret-like keys. Startup errors list missing configuration names without secret values. The HTTP error handler avoids exposing generic 5xx internals.

## 7. Authentication and authorization

```mermaid
sequenceDiagram
  participant C as Client
  participant A as Auth route
  participant S as Supabase Auth
  participant P as profiles table

  C->>A: POST /auth/signup or /auth/login
  A->>S: Create/sign-in Supabase user
  S-->>A: access token
  A->>P: Read/upsert trusted profile
  A-->>C: token + fan/admin profile

  C->>A: GET/POST protected with Bearer token
  A->>S: Verify token
  S-->>A: authenticated user
  A->>P: Read trusted role
  P-->>A: fan or admin
  A-->>C: allowed response or 401/403
```

Signup does not accept a role and always creates `fan`. `npm run seed:admin` uses the Supabase admin client to create or locate an auth user and upsert `profiles.role = 'admin'`. Protected middleware verifies every token and role; it does not trust role fields in local storage or request metadata.

## 8. Database architecture

### Core tables

Migrations implement:

- `profiles`
- `matches`
- `match_games`
- `innings`
- `balls`
- `predictions`
- `chat_messages`
- `innings_summaries`

The five migrations also add external-match tables, provider quota/provider state tables, match follows, notification preferences/records and intelligence conversations.

```mermaid
erDiagram
  profiles ||--o{ predictions : submits
  profiles ||--o{ chat_messages : writes
  profiles ||--o{ match_follows : follows
  profiles ||--o{ match_notifications : receives
  profiles ||--o{ intelligence_conversations : owns

  matches ||--o{ match_games : has
  match_games ||--o{ innings : contains
  matches ||--o{ balls : sequences
  matches ||--o{ predictions : targets
  matches ||--o{ chat_messages : receives
  matches ||--o{ innings_summaries : summarizes
```

Identifiers and timestamps use UUID/text/timestamptz conventions. Partial and composite indexes support active games, delivery lookup, notification unread state and settlement.

### Migration and seed flow

`npm run db:migrate` applies migrations inside migration transactions and records applied files in `schema_migrations`. `npm run db:seed` idempotently initializes the demo match and initial innings. `seed:admin` is a separate authenticated admin-seeding operation.

PGlite is used for local migration and transaction tests. Plain PostgreSQL test databases require an `auth.users` compatibility table because `profiles.id` references that relation.

## 9. Cricket scoring engine

The only delivery write path is `commitDelivery(matchId, deliveryInput)`. It begins `BEGIN`, locks the match row with `FOR UPDATE`, loads active game/innings, derives game/innings/over/ball, increments `matches.last_seq`, inserts the ball, updates totals and handles over/innings/game lifecycle, then commits.

Rules include:

- Wides and no-balls do not count as legal balls.
- Byes and leg-byes count as legal deliveries.
- Runs in API/WebSocket events equal batter runs plus extras.
- An innings ends at 120 legal balls or 10 wickets.
- A new innings or new game is created only inside the same transaction.

Sequence uniqueness and match-row locking prevent duplicate commits. Automatic and admin-generated deliveries share the same transaction path.

## 10. Match simulator

The simulator uses a deadline-based scheduler with a default 2500 ms interval. It holds a PostgreSQL session-level advisory lock for the demo match, preventing two processes from becoming the distributed writer. Other instances serve API/WebSocket traffic and wait for a leadership opportunity.

On failure, the scheduler applies bounded retry/backoff and reuses the database's current state. Gap monitoring logs warnings when committed timestamps exceed the configured delivery budget.

The simulator's `demo` match is separate from external provider matches.

## 11. Realtime architecture

```mermaid
sequenceDiagram
  participant C as Client
  participant W as WebSocket hub
  participant R as Match repository
  participant D as PostgreSQL

  C->>W: /ws?matchId=&since=
  W->>W: Register socket and buffer live events
  W->>R: Read replay from since
  R->>D: Bounded ordered balls query
  D-->>R: History batches
  R-->>W: Historical ball events
  W-->>C: Ascending replay
  W->>W: Flush live buffer
  W-->>C: New live events
```

Replay validates the match and sequence, buffers live events during history reads, sends replay in batches, sorts buffered events by sequence and deduplicates them. The client reconnects with exponential backoff and can fill gaps through REST.

Implemented event types include `ball`, `commentary`, `chat`, `leaderboard`, `innings_summary`, `notification`, and `external_match`/provider update events used by the WebSocket layer.

WebSockets enforce a 16 KB payload, heartbeat/ping-pong, a connection limit and per-socket send limits. Notification sockets are authenticated from the bearer token in the query string and are registered by user ID.

### Redis

With `REDIS_URL`, an optional Redis bridge publishes events and presence to shared channels and re-broadcasts remote events into local sockets. Origin IDs provide dedupe. Redis outage falls back to local-only delivery; it is not a durable queue or outbox.

## 12. External cricket data

CricketData.org integration is optional and disabled by default. The poller writes external matches, provider state and quota rows independently of simulator scoring.

The provider status, list, detail, scorecard, commentary, analytics and share endpoints use external repository/service logic. The UI has a provider notice and does not blend external matches into the demo match lifecycle.

The CricketData free-plan quota is 100 hits/day in the default configuration. A sync reserves quota for the UTC day and stores provider status. Match ball-by-ball data is shown only when available; it is not invented.

## 13. AI architecture

| Concern | Provider | Fallback |
|---|---|---|
| Chat moderation | Groq | Fail closed with `503` |
| Ball commentary | Gemini | Stored template commentary |
| Ask the Match | Gemini | Server-grounded deterministic text |
| Innings summary | Gemini | Exactly-three-highlight template |
| Cricket intelligence | Gemini | Grounded/refusal behavior |

Commentary is deterministic at delivery commit and off the live write path. Gemini runs after an over completes and is validated per sequence against grounded delivery facts and squad context. Only valid lines replace template text.

Ask the Match whitelist-intent logic obtains facts from PostgreSQL, asks Gemini for concise phrasing, validates numeric grounding and returns deterministic fallback text when provider output is invalid or unavailable.

## 14. Predictions and leaderboard

The prediction service derives eligible targets from server state, not client-computed overs. Submission uses match/innings state and database uniqueness to prevent double prediction. A first delivery on an open over locks the target.

At over completion, `actual_runs` includes extras and settlement uses exact/adjacent/different bucket rules. At innings/game end, pending predictions for never-bowled targets transition to `void`.

The leaderboard calculates fan points from scored predictions and excludes void predictions.

## 15. Chat and notifications

Approved chat messages are persisted and published after moderation. The service validates text, applies a 5-message/10-second per-fan limit and calls Groq before any database insert or broadcast.

Notifications use `match_follows`, `notification_preferences` and `match_notifications`. Follow/unfollow, preferences, notification history and read state are exposed through authenticated REST routes. Notification WebSockets authenticate the bearer token and receive live `notification` events.

The schema recognizes wicket, boundary, innings-end, match-start and result events.

## 16. Players, tournaments, analytics and sharing

Player services derive names and profiles from stored `balls` and match scorecard data, rather than an external player database. The routes support list/search, profile and comparison.

Tournament services derive series/tournament views from stored external match series data and stored completed matches. Their API reports that provider official standings are unavailable on the configured plans.

Analytics and sharing services provide simulator and external match payloads. They are public read endpoints and do not create or mutate match state.

## 17. PWA and offline behavior

The manifest requests standalone portrait display with 192 px/512 px icons. The app registers the service worker only in production.

The worker never caches API or WebSocket responses. Match snapshot local storage is a separate client-side fallback and is marked stale when the browser is offline.

## 18. Security architecture

- Supabase bearer verification and trusted profile-role checks.
- Server-side role middleware for fan/admin operations.
- Parameterized SQL and explicit transaction helpers.
- Zod environment validation and startup fail-fast behavior.
- Helmet/CSP and production HSTS.
- 16 KB JSON and per-route rate limits.
- Groq fail-closed moderation.
- Secret-like log redaction.
- Gemini API keys sent by header, not embedded in URLs.
- Match row locks, sequence constraints and advisory locking.
- WebSocket payload, connection and send limits.

## 19. Testing architecture

Tests are organized under `tests/frontend`, `tests/integration`, `tests/unit`, `tests/websocket` and `tests/load`.

- Vitest runs the root workspaces.
- PGlite provides an embedded PostgreSQL-compatible test database.
- Supertest covers Express routes.
- Testing Library/jsdom covers React behavior.
- `ws` validates replay and socket behavior.
- A production smoke script verifies HTTP and WebSocket contracts.

Current evidence: `npm test` passed 353 tests across 56 files. `npm run build` succeeded. These results are local test/build evidence, not public deployment or live-provider verification.

## 20. Scaling and known limitations

The current design is a single application process with PostgreSQL persistence and optional Redis. Redis enables cross-instance event delivery and presence, but it is not a durable queue.

Potential bottlenecks include:

- In-memory rate limiting per process.
- Match replay and live fan-out within one process.
- PostgreSQL connection count and transaction latency.
- External provider quota and polling.
- Gemini/Groq request latency and quotas.

Not yet verified:

- Public deployment and HTTPS/WSS.
- Public 50-client latency and reconnect measurements.
- Real Supabase signup/login/admin promotion.
- Redis across two deployed service instances.
- Live simulator/advisory lock behavior on a real Postgres instance.
- Real notification browser delivery.
- Manual PWA install/offline and screen-reader acceptance.

## 21. Related documentation

- [API reference](./docs/API.md)
- [Database design](./docs/DATABASE.md)
- [Deployment guide](./docs/DEPLOYMENT.md)
- [Requirements tracker](./REQUIREMENTS.md)
- [Implementation plan](./docs/IMPLEMENTATION_PLAN.md)
- [Production readiness report](./docs/PRODUCTION_READINESS_REPORT.md)
- [Walkthrough](./docs/WALKTHROUGH.md)
