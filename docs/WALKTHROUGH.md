# Krikbuzz Live — Walkthrough Notes

Last updated: 2026-12-22 (Phase 1). Sections marked **Planned** describe the committed design; final implementation details and measurements will be filled in as Phases 2–8 are verified.

## Q1. How does a reconnecting fan receive missed balls?

**Short answer:** every delivery has a permanent, monotonically increasing per-match `seq`. The client stores the last sequence it processed and reconnects with `since=<lastSeq>`. The server registers the socket for live events first, buffers anything live while it reads committed history from PostgreSQL in bounded batches, sends every missed ball in ascending order as normal `type: "ball"` messages, then flushes the buffer skipping any `seq` already sent — so there are no gaps or duplicates at the replay/live handoff.

**Detail:**

1. Ball writes go through `commitDelivery`, which locks the match row (`SELECT ... FOR UPDATE`), allocates `seq = last_seq + 1`, inserts the ball, updates the score/innings/game, updates `matches.last_seq`, commits, and only then broadcasts. `seq` never resets across overs, innings, games or restarts.
2. Client persists `lastSeq` per match (localStorage). On reconnect it opens `/ws?matchId=demo&since=<lastSeq>`.
3. Server validates `matchId`/`since` and immediately adds the socket to the match hub in a buffering state.
4. Server reads committed balls with `seq > since` in bounded keyset batches (`WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC LIMIT $3`), sending each ball as a `{type:"ball", seq, ...}` message. Memory stays bounded no matter how large the history is, and no ball is skipped.
5. Once replay reaches the high-water mark observed before replay, the socket switches to live: buffered events are sorted by `seq` and flushed, skipping `seq <= lastSentSeq`. New live events then flow directly. Duplicate protection exists in the DB (`UNIQUE(match_id, seq)`), on the server (`seq <= lastSentSeq`) and on the client (ignore `seq <= lastProcessedSeq`).
6. The client also detects gaps (`incoming seq > lastSeq + 1`) and fills them via `GET /api/matches/:id/balls?since=<lastSeq>`. Reconnects use exponential backoff.
7. `since=0` always works for a cold client. After an initial `GET /api/matches` snapshot the client uses `last_seq` from that snapshot instead of unnecessarily replaying from 0.

**Status:** Phase 1 implements `/ws` upgrade validation, a per-match hub, heartbeat and ping/pong (11 WebSocket tests). Buffering/replay/broadcast and the client reconnect logic are Phase 4; the public-URL 50-client reconnect test must pass before M3 is marked VERIFIED.

## Q2. How do you stop the AI from inventing statistics?

**Short answer:** the database and deterministic server code are the only source of numbers. AI is used for language, never for arithmetic or truth. Ask the Match computes exact facts from PostgreSQL first, gives Gemini only those facts for phrasing, validates output, and refuses questions the data cannot answer. Ball commentary receives only validated delivery data and cannot modify any numeric field.

**Detail:**

- **Scoring is deterministic:** the simulator generates outcomes; `commitDelivery` computes runs, wickets, legal balls, overs, run rate and prediction points in PostgreSQL transactions. No LLM touches scoring or match results.
- **Ask the Match pipeline:** authenticate → validate question → classify into a whitelist of supported intents (top scorer, wickets, current run rate, runs in last over, top wicket-taker, overs completed, current score, boundaries, etc.) → query PostgreSQL with parameterised SQL and compute the exact answer with deterministic helpers → if unsupported or data is insufficient, return "I don't have enough match data to answer that yet." → otherwise ask Gemini only to phrase the verified fact object into one short sentence.
- **Guardrails on phrasing:** strict prompt with the fact object and no room to add statistics; server-side deterministic phrasing as fallback if Gemini fails or output validation fails; any number in the AI answer is checked against the fact object or rejected in tests. Phase 7 tests include grounded questions and unknown-question refusals.
- **Commentary:** every ball immediately stores deterministic template commentary generated from the delivery fields (runs, extra, wicket). After an over completes, one Gemini batch request receives only that over's delivery data and must return text mapped to exact `seq` values. The response is validated (every requested seq at most once, no unknown seq, non-empty text); only the `commentary` text is updated, never runs/wickets/extras/overs/seq. Each change is published as a separate `{type:"commentary", seq, text}` event and the ball event is not rebroadcast. On any Gemini failure, timeout, 429 or malformed JSON, the stored template stays and future deliveries are unaffected; bounded retries prevent duplicate/conflicting updates.
- **Moderation** uses Groq, not Gemini, and is fail-closed: blocked → 422; provider unavailable → 503; unmoderated content is never stored or broadcast.

**Status:** provider separation, env variables and templates are designed; implementation is Phase 6 (moderation) and Phase 7 (commentary/Ask).

## Q3. What breaks first at 100,000 fans?

**Honest answer:** we have not tested 100,000 fans and will not claim we have. The competition requires a measured 50-client public test (Phase 4); that is the only capacity result we will state as verified. At 100,000 concurrent fans, the first bottlenecks would be:

1. **WebSocket connections per process:** each socket costs memory (buffers, client object, TLS handled by the proxy) and file descriptors. A single Node process cannot hold 100k sockets comfortably; this breaks first.
2. **Broadcast fan-out CPU and egress bandwidth:** serialising once helps, but writing one ball event (~300–500 bytes) to 100k sockets every 2.5 s is ~12–20 MB/s of egress plus syscall/CPU pressure on one process. Slow consumers can cause backpressure; we would need bounded per-socket buffers and disconnect/drop policies.
3. **Database connection pressure:** one simulator writer is fine, but 100k initial loads/replays hitting `GET /api/matches` and ball history can exhaust the pool and saturate Postgres reads.
4. **Redis Pub/Sub throughput and fan-out amplification:** with many app instances, every instance receives every match event; at very high subscriber counts, a single Redis channel and process-per-message handling need measurement and likely sharding by match or a stronger broker.
5. **AI quotas and background jobs:** Gemini commentary batches, Ask the Match and innings summaries are queued off the live path; provider rate limits will throttle them before the live feed, which is why the live feed never waits on AI.
6. **Reconnect storms:** a network blip can cause 100k clients to reconnect at once, creating simultaneous auth/query bursts; exponential backoff with jitter and bounded replay batches are essential.

**Scaling strategy:** horizontally scale stateless Node instances behind a load balancer (terminating TLS/WebSocket at the proxy); use Redis Pub/Sub (or a broker such as NATS/Kafka for higher throughput) to fan out committed events across instances; keep exactly one simulator writer per match via a PostgreSQL advisory lock (or a separate writer service) and publish after commit; scale Postgres vertically/add read replicas and cache match snapshots and recent balls; serve replay from indexed `(match_id, seq)` keyset queries in bounded batches; add per-connection backpressure and load-shedding policies; move AI calls to separate workers with quotas and fallbacks; load-test at each tier and measure actual limits instead of extrapolating from 50 clients. G1 (two instances with Redis Pub/Sub) is only claimed if the two-instance test is actually run and passes.

## Additional likely questions (quick notes)

- **How do predictions lock and void?** Target over is resolved server-side (next over of the active innings, plus innings 2 over 1 while innings 1 is active). A prediction is accepted only while no delivery exists for that target over; the first delivery commits the lock. Duplicates are stopped by `UNIQUE(user_id, match_id, game_no, innings, over)`. Settlement runs inside the over-completion transaction with `pending → scored` guard: 10 exact, 3 adjacent (`0-5`/`6-10`/`11+`; `0-5` and `11+` not adjacent), 0 otherwise. If the innings/game ends before the target over is bowled, pending predictions for unbowlable overs transition `pending → void` exactly once (0 points, not incorrect, visible in history).
- **How is the simulator kept at one ball per 2.5 s without drift, across instances?** Deadline-based chained scheduling (`nextDeadline`, not `setInterval`), a single-flight guard, a session-level PostgreSQL advisory lock held by one writer connection, rollback-safe retries that re-read state and never advance `last_seq` on failure, and committed-timestamp gap monitoring that logs any gap beyond the 3 s budget. No in-memory sequence counters; restarts recover `last_seq` from PostgreSQL.
- **Why two AI providers?** Groq handles moderation (classification style task, fail-closed); Gemini handles commentary and grounded question phrasing. Separate modules and env keys let quotas/outages be isolated, and Gemini is never used for moderation per the authoritative override.
- **Why session pooler/direct Postgres?** Transaction pooling can move a session between server connections, breaking session-level advisory locks and some transaction assumptions. We need `BEGIN`/`COMMIT`/`ROLLBACK`, `SELECT ... FOR UPDATE`, and an advisory lock valid on the holding session.
