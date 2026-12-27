# Architecture

## Workspace and request flow

One pnpm workspace builds a private library and two apps with one lockfile. The library emits JavaScript for runtime validation and declaration files for TypeScript. Both apps depend on it through `workspace:*`.

```text
shared/src/index.ts  →  healthSchema + HealthResponse
                           ↓                  ↓
                 React validates JSON    Express types response
                 GET /api/health  ────→  createApp() → {"status":"ok"}

backend/src/db/schema.ts → Drizzle Kit → reviewed SQL → PostgreSQL
backend/scripts/check-db.ts → Drizzle ORM → pg pool → namespace lookup
```

- Vite reads the frontend configuration. Development requests use the local proxy unless an explicit public API origin is set. The `/ws` proxy forwards the upgrade to the Node HTTP server.
- Express reads backend settings, registers health and optionally serves the production UI. The full build emits `frontend/dist`, `backend/dist` and `shared/dist`. The Render blueprint builds all three so a single public origin can serve the page, API and sockets. Vercel builds frontend and shared only.
- Health is independent of providers. Readiness checks all six tables without fetching any user data. One PostgreSQL connection is reserved for the simulator. HTTP requests, replay and background work share the other four. SIGTERM stops the timer and socket hub, drains HTTP requests, then closes both pools. A 15-second deadline limits shutdown. See [setup](SETUP.md).

The first hosted migration created `krikbuzz` on Supabase. Drizzle Kit writes migration history in the separate `drizzle` schema. The migration runner and the database check both use verified TLS and the Supabase CA for shared pooler hosts.

## M1 authentication and authorization

```text
React form → shared Zod contract → Express route → auth service → user repository
                                                      ↓                 ↓
                                        Argon2id and signed JWT    krikbuzz.users

Bearer token → signature, issuer, audience and expiry checks → user lookup → role check
```

- **Signup** accepts only name, email and password. PostgreSQL generates a UUID and timestamp, defaults the role to fan and enforces uniqueness on lowercase email. A concurrent insert conflict maps to HTTP 409. Only the encoded Argon2id hash is stored. The public user contains id, name, email and role.
- **Login** verifies the stored hash. Unknown accounts also perform password work. Both failures return the same 401. The service signs a one-hour HS256 token with a subject ID, issuer, audience and timestamps. A role change takes effect at the next protected request because the role comes from the database.
- **Access control** checks bearer credentials before permissions. Invalid or expired credentials return 401. A signed-in fan on the simulation route receives 403. An admin can trigger one stored delivery. A concurrent write returns 409. Only a trusted database operator may grant admin rights.
- **Browser** keeps the token in session storage and checks it through `GET /api/auth/me` after a reload. Sign-out clears the tab's token. A copied token remains valid until expiry. Same-origin JavaScript can read session storage, so avoid injecting HTML from users or AI. There is no refresh flow. HTTP 401 and a member socket closed with code 4001 return the tab to guest mode. Network, malformed response and service errors offer Retry or Sign out and hide unverified account details.
- **Abuse controls** share an in-memory limit of 30 failed submissions per IP over ten minutes across signup and login. Successful requests are discounted. Restarts reset this counter. Render assumes one trusted proxy hop. Verify the client IP behavior before public evaluation. Browser cross-origin access is restricted to the configured origin. API authorization is enforced separately.

## Selected design for the contest

The diagram describes the implemented application and intended hosting. The [component map](docs/bmad/architecture.md#3-component-design) connects each contest requirement to its implementation. See the [deployment checks](BUILD_PLAN.md) and [trade-offs](ENGINEERING.md).

```mermaid
flowchart LR
  Browser -->|page and assets| UI[React static files on Render]
  Browser <-->|HTTP /api and WebSocket /ws| API[Render Express and socket hub]
  Sim[Demo simulator] -->|commit delivery| DB[(Supabase PostgreSQL)]
  DB -->|committed events and replay| API
  API <-->|users, predictions, chat| DB
  API -->|cache misses and completed innings| Worker[Async tasks in Node]
  Worker <--> LLM[Gemini]
  Worker -->|validated text| DB
  API <-->|moderation and question intent| LLM
```

The diagram shows logical destinations. The submitted hostname must expose the page, API and WebSocket together. One Render service runs Express, the `ws` hub, the simulator and an asynchronous worker. A PostgreSQL transaction lock serializes simulator ticks and predictions. A new process resumes from the latest committed delivery. Keep one active instance. An overlap can still disrupt socket fan-out because there is no cross-process event bus.

### Data model

The [Drizzle schema](backend/src/db/schema.ts) defines six tables in the `krikbuzz` PostgreSQL schema. One match ID represents a continuous stream. The cycle identifies a game within it. The latest delivery supplies the current match state.

| Table | Primary key | Purpose |
|---|---|---|
| `users` | `id` (UUID) | Name, case-insensitive unique email, Argon2id password hash, role and creation time |
| `deliveries` | `match_id, seq` | Ordered outcomes, game and innings, batters, over, score, wickets, legal balls, target and time |
| `predictions` | `match_id, cycle, innings, over, user_id` | One bucket per fan per over. Points stay null until settlement. |
| `messages` | `id` | Approved chat text, author, match and time. An index on match and ID supports recent history. |
| `commentary` | `outcome` | One validated line per outcome shared across games |
| `summaries` | `match_id, cycle, innings` | An empty array marks pending work. A completed summary contains three highlights. |

Both `predictions.user_id` and `messages.user_id` reference `users.id`. Standings come from summing settled points by user. Replay reads deliveries in sequence order, including extras that do not advance the legal ball count.

### Trade-offs

| Choice | Benefit | Limitation |
|---|---|---|
| One Render process for the UI, API, simulator and sockets | One public origin and a single broadcast path | Simulation pauses during downtime. Multiple writers would need coordination and a shared event bus. |
| Commit each delivery before broadcasting | A reconnecting viewer can replay the same stored score | Database latency affects delivery time. A dedicated writer connection reduces contention. |
| Cache validated commentary by outcome | Repeated outcomes need fewer Gemini calls | Wording repeats. New outcomes can appear before their commentary. |
| Keep chat rate limits in memory | Fast checks without a separate service | Counters reset on restart and would need shared storage across instances. |

### Responsibilities and game data

The simulator targets 2.5 seconds between tick starts. A monotonic clock measures the full write. The timer waits only for the remainder of the interval, with a 100 ms minimum to avoid a tight loop. The next tick starts after the previous write finishes. Slow writes or a restart can still delay delivery.

The single simulator keeps the last committed row and current over total in memory. At startup or after a failed write it reads the latest over from PostgreSQL, including any extras. Both automatic and manual deliveries go through the same one-at-a-time writer. A stale sequence conflicts with the primary key. A failed write discards the checkpoint and publishes nothing.

PostgreSQL takes the exclusive match advisory lock inside the insert. This saves a separate network trip for the lock. Prediction transactions use the shared version of the same lock. Fans can submit concurrently and the writer still waits for open predictions. A normal closing ball and the points update run as one statement using a data-modifying common table expression.

If an innings ends before over 20, a fan could still be saving a pick for the next over. If the opening ball of an over ends the chase, a pick for that same over might also be in progress. In these cases a second statement in the same transaction reads picks after the insert has acquired the lock. This gives scoring a fresh view of picks committed while the writer waited. The server advances the checkpoint and broadcasts only after commit.

- `shared/src/index.ts` contains public types, bucket choices and request validators. Only backend code sees the database, credentials and role enforcement.
- `backend/src/modules` separates auth, matches, predictions, chat and AI. The match router brings their functions together. One Drizzle store owns transactions that span deliveries and predictions. The server only exposes the looping match `demo`.
- `frontend/src/hooks/useMatch.ts` loads a snapshot, connects using the last sequence and merges typed events. Signed-in viewers start with two over groups and up to 40 chat messages. Guests see the same layout with score-only delivery rows. The highlights bar, commentary controls and member actions use the existing account dialog. The UI shows no private chat, rankings or AI text until sign-in. Groups use the game, innings and over number, so wides and no-balls stay with their legal deliveries. Each request to `GET /api/matches/demo/overs?before=<oldestSeq>` retrieves the preceding group in ascending sequence order. The feed displays newest first. During expansion, newly arrived balls preserve the older pages. Latest overs collapses the view. The full history remains available through REST. The service worker saves public UI assets. Local storage keeps the latest two public over groups for a timestamped offline scorecard. Chat and account data stay outside that cache.
- The T20 simulator uses the [starting XIs](https://www.tribuneindia.com/news/sports/ipl-2026-royal-challengers-bengaluru-wins-toss-opts-to-field-vs-gujarat-titans-in-final/amp) and [batting order of the teams](https://www.iplt20.com/news/article/tata-ipl-2026-final-rcb-v-gt-match-report) from the 31 May 2026 IPL final. The demo keeps the starting XIs throughout both innings and omits Impact Player substitutions. The simulator rotates five bowlers per team. Each can bowl four overs. The score and player actions are simulated. A delivery records striker, partner, outcome, cycle, innings, over, sequence, timestamp, target and cumulative score. Eleven possible outcomes have fixed meanings. A no-ball or wide is one extra with no legal delivery. This simulator omits combinations such as a no-ball hit for six. Byes count toward the team only. A wicket replaces the striker. Odd runs and over changes swap ends.
- A match ends after the second innings. Each innings ends after 120 legal balls, ten wickets or reaching a chase target. The next game resets match totals and preserves the stream sequence. Overs use quotient and remainder by six. Rate is undefined before the first legal ball.
- A delivery has primary key (match, sequence). The latest row is the restart checkpoint. A prediction has primary key (match, cycle, innings, over, user). The API accepts the required three fields and an optional cycle to reject stale picks across games. The next over opens for predictions as soon as the preceding over starts. The opening delivery locks it even when illegal. If an innings ends early, an unplayed over earns no points.
- The UI highlights a requested bucket immediately and disables all three options until the server responds. A rejection clears the selection. A successful response keeps the selection locked and shows a checkmark. During that over the pick remains visible below the next question. A fan's accepted bucket is remembered in session storage using account, match, game, innings and over. When the over closes, the browser sums bat runs and extras, shows a dismissible result for seven seconds and removes the stored pick. The browser and server share the bucket scoring function. Only the server changes points.
- The same transaction writes the closing ball and awards 10, 3 or 0 points using the over total including extras. When an innings ends it also settles any later unplayed pick in that innings at zero. The UI distinguishes a cancelled over from a wrong pick using the final over number. The leaderboard sums settled points across demo cycles with a stable user-ID tiebreak. Chat stores only accepted messages. Five attempts per rolling ten seconds per user are enforced in memory. Restarting the server clears the limiter.

### Replay and recovery

Each WebSocket hub publishes the deliveries its own simulator commits. If two servers append to one sequence, each hub can miss the other server's deliveries. Subscribers then see a gap and the hub closes the connection with code 1013 to request replay. To prevent this, the local simulator uses the PostgreSQL key `demo-local` and Render keeps `demo`. Each key scopes its advisory locks, deliveries, picks, standings, chat and summaries. Both servers expose `demo` on the wire. One writer per key is still required. The shared user table and per-outcome commentary cache have no delivery cursor.

1. Register a socket in buffering mode. Take the latest published sequence H from the single writer. Before its first broadcast, simultaneous joins share an in-flight database read.
2. A client already at H needs no history query. For older cursors, read rows strictly after the cursor through H in ascending batches of 256. Concurrent socket requests for the same range share a pending read. Remove it on success or failure. Each client has its own cursor and send queue. HTTP streams a single JSON array. Neither path silently trims history.
3. Send queued events after the replay, ignoring duplicate sequences, then switch to live events. A gap closes the socket. The browser reconnects from the last contiguous sequence. Serialize live balls once per audience. Guest sockets receive only balls with null commentary.
4. Close a connection with code 1013 when a reader exceeds the 512 KiB send budget or the replay queue reaches 128 events. Ping every 25 seconds. The UI reconnects with a staggered delay and watches for a stalled feed.
5. A new tab starts from the latest snapshot. The tab keeps its own confirmed sequence in memory and session storage. Manual Retry, a socket close and network restoration all resume from that sequence. A signed-in reload waits for session verification so an interim guest socket cannot advance the cursor.
6. The reconnect snapshot sets the end of the missed interval. The browser buffers consecutive deliveries through that endpoint and ignores duplicates. A gap or a dropped connection during replay leaves the original cursor intact. Once complete, the browser applies the snapshot, retains any expanded history and handles subsequent balls normally. HTTP and socket replay use the same visibility rules.
7. The two-over feed would discard earlier missed deliveries during a fast replay. A separate in-memory panel plays the recovered balls oldest first, one every 1.8 seconds. It remains available until dismissal or page teardown. Live scores and prediction deadlines continue independently. A long absence costs memory proportional to the missed deliveries. Only the cursor and the public offline score survive a reload.

Early games ended after five overs. History reads one extra row to detect a change of innings or game even at a page boundary. This confirms the previous delivery ended the innings and supplies the next prediction window. The extra row stays outside the response until its own page. The original rows and sequence numbers stay intact.

### Guest and member access

The public match snapshot skips chat, standings and summary queries. The HTTP history and over endpoints remove commentary unless the request includes a valid bearer token. The leaderboard, predictions, chat and Ask endpoints require a signed-in user. Invalid credentials return 401. The browser strips commentary when saving and loading offline scores.

The public WebSocket URL stays unchanged. For member features the client adds `auth=1` and sends its token as the first frame. The URL contains no token. The hub waits up to ten seconds for a verified session and checks its expiry. Login and logout replace the match connection and clear the previous view. Closed or expired sockets do not count toward generation.

### AI boundaries and limitations

The live tick publishes the committed delivery before any model request. Without a verified line, the feed shows a plain outcome. Only a validated Gemini line has the AI label.

- **M6(a)** The database caches one line per exact simulator outcome. The server loads these into memory on startup. A pending set coalesces concurrent requests. The model receives the outcome, runs, extras and legality with allowed phrases. The validator accepts a short phrase and optional prefix that express those facts. A successful line updates all matching visible deliveries and future replay. Only a signed-in socket can enable a new call or retry. A previously unseen guest outcome can acquire a line when it next occurs with a signed-in viewer. Invalidate or version cached lines if an outcome's meaning changes or existing wording becomes invalid.
- **M6(b)** Ask supports current-innings score, last completed over, overs, rate, wickets, top scorer including ties, boundaries and target. Normalize surrounding quotes, whitespace and common contractions before matching the allowlist. The last completed over is the integer part of legal balls divided by six. Sum all its bat runs and extras, count wickets and read the closing score. A partial over is excluded. Top scorers use bat runs only.
- **Player questions** Match an exact name or a unique name part against batters and bowlers in stored deliveries. Sum bat runs for the batter. Bowling figures exclude byes and leg byes. The partnership includes extras since the most recent wicket. The first innings total is the chase target minus one. This last rule assumes the simulator's unchanged target. Unsupported questions and ambiguous names receive a refusal.
- **Ask cache** Direct questions such as “What is the score in the last over?” use stored facts without calling Gemini. For a supported paraphrase such as “What happened in the last over?”, Gemini must confirm the expected category. No model text enters the answer. The router shares up to 128 pending or confirmed classifications by normalized wording and evicts the oldest first. A failure or disagreement on a paraphrase produces a refusal and clears that check. Restarting clears the cache. Each question reads the current innings again so the same wording can return a new score.
- **Chat UI** Fan Chat follows new messages until the reader scrolls up. The input stays outside the scrolling region. The separate Ask panel keeps the latest 20 question and answer pairs in React state while mounted. Closing it preserves the conversation. Sign-out or a page reload clears it. Each request sends only the new question, so follow-ups must stand on their own.
- **M5** The match snapshot includes `aiConfigured` for the read-only state. An initial word filter rejects obvious abuse. Other text must pass Gemini moderation with a strict boolean. Every attempt counts toward the fan limit. Identical text can share a pending or confirmed decision for 60 seconds within the same match. The cache holds at most 128 entries. Rejections return 422. A provider failure returns 503, clears the failed check and never saves or broadcasts unchecked text.
- **G2** With Gemini configured and a signed-in viewer connected at the final tick, the final delivery and a summary with an empty highlights array commit together. Guest-only innings create no backlog. This durable marker uses the existing table. A worker checks pending rows after startup and at innings end, only with a verified viewer connected. It handles the newest first and checks for older work after five minutes. Gemini chooses three distinct indexes into computed facts. The server saves the corresponding text and only exposes complete summaries. Clients ignore an older summary arriving after a newer one. Earlier historical gaps without markers remain unchanged.
- **Highlight freshness** Both apps call `lastCompletedInnings` with the newest ball on the scorecard. A finishing ball identifies its own innings. During the chase, innings one is complete. During a new game's opening innings, the previous chase is the most recent finish and carries a **Previous game** label. The server looks up that exact match, game and innings. The UI checks the same identity on every render because a reconnect snapshot can lead replay and a model result can arrive late. If the keys differ or the summary is pending, members see no panel. This adds no model calls.
- **Operational limits** Commentary and summary retries back off from one minute to one hour. A restart clears timers and request counters. PostgreSQL retains queued summaries and validated lines. A signed-in background tab counts until disconnect or token expiry. Existing requests may finish after logout. Guest sockets and health probes cannot start AI work. See [request limits](BUILD_PLAN.md#gemini) before deployment.
