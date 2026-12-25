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
- Health is independent of providers. Readiness checks all six tables without fetching any user data. Authentication and matches use one pool of five connections. SIGTERM stops the timer and socket hub, drains HTTP requests, then closes the pool. A 15-second deadline limits shutdown. See [setup](SETUP.md).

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
- **Browser** keeps the token in session storage and checks it through `GET /api/auth/me` after a reload. Sign-out clears the tab's token. A copied token remains valid until expiry. Same-origin JavaScript can read session storage, so avoid injecting HTML from users or AI. There is no refresh flow. Only a 401 clears a rejected token. Network, malformed response and service errors offer Retry or Sign out and hide unverified account details.
- **Abuse controls** share an in-memory limit of 30 failed submissions per IP over ten minutes across signup and login. Successful requests are discounted. Restarts reset this counter. Render assumes one trusted proxy hop. Verify the client IP behavior before public evaluation. Browser cross-origin access is restricted to the configured origin. API authorization is enforced separately.

## Selected design for the contest

The diagram describes the implemented application and intended hosting. The [component map](docs/bmad/architecture.md#3-component-design) connects each contest requirement to its implementation. See the [deployment checks](BUILD_PLAN.md) and [trade-offs](ENGINEERING.md).

```mermaid
flowchart LR
  Browser -->|page and assets| UI[Vercel React app or Render static files]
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

### Responsibilities and game data

- `shared/src/index.ts` contains public types, bucket choices and request validators. Only backend code sees the database, credentials and role enforcement.
- `backend/src/modules` separates auth, matches, predictions, chat and AI. The match router brings their functions together. One Drizzle store owns transactions that span deliveries and predictions. The server only exposes the looping match `demo`.
- `frontend/src/hooks/useMatch.ts` loads a snapshot, connects using the last sequence and merges typed events. React holds 24 deliveries and 40 chat messages. The full history remains available through REST. The service worker saves public UI assets. Only the last public score is saved in local storage. An offline score has a timestamp.
- The five-over simulator uses two fictional squads. A delivery records striker, partner, outcome, cycle, innings, over, sequence, timestamp, target and cumulative score. Eleven possible outcomes have fixed meanings. A no-ball or wide is one extra with no legal delivery. This simulator omits combinations such as a no-ball hit for six. Byes count toward the team only. A wicket replaces the striker. Odd runs and over changes swap ends.
- A match ends after the second innings. Each innings ends after 30 legal balls, ten wickets or reaching a chase target. The next game resets match totals and preserves the stream sequence. Overs use quotient and remainder by six. Rate is undefined before the first legal ball.
- A delivery has primary key (match, sequence). The latest row is the restart checkpoint. A prediction has primary key (match, cycle, innings, over, user). The API accepts the required three fields and an optional cycle to reject stale picks across games. The next over opens for predictions as soon as the preceding over starts. The opening delivery locks it even when illegal. If an innings ends early, an unplayed over earns no points.
- The same transaction writes the closing ball and awards 10, 3 or 0 points using the over total including extras. The leaderboard sums settled points across demo cycles with a stable user-ID tiebreak. Chat stores only accepted messages. Five attempts per rolling ten seconds per user are enforced in memory. Restarting the server clears the limiter.

### Replay and recovery

1. Register a socket in buffering mode before reading the latest committed sequence H.
2. Read rows strictly after the supplied cursor through H in ascending batches of 256. HTTP streams a single JSON array. Neither path silently trims history.
3. Send queued events after the replay, ignoring duplicate sequences, then switch to live events. A gap closes the socket. The browser reconnects from the last contiguous sequence. One serialization is shared across live clients per event.
4. Close a connection with code 1013 when a reader exceeds the 512 KiB send budget or the replay queue reaches 128 events. Ping every 25 seconds. The UI reconnects with a staggered delay and watches for a stalled feed.
5. A fresh page uses a snapshot and subscribes from its last ball. Reconnecting tabs refresh chat and ranks while keeping the delivery cursor. HTTP and socket clients share the same public ball projection.

### AI boundaries and limitations

The live tick publishes the committed delivery before any model request. Without a verified line, the feed shows a plain outcome. Only a validated Gemini line has the AI label.

- **M6(a)** The database caches one line per exact simulator outcome. The server loads these into memory on startup. A pending set coalesces concurrent requests. The model receives the outcome, runs, extras and legality with allowed phrases. The validator accepts a short phrase and optional prefix that express those facts. A successful line updates all matching visible deliveries and future replay. Calls may occur with no viewers on a new outcome. Any change to the outcome vocabulary or prompt requires invalidating or versioning the cache before rollout.
- **M6(b)** Ask supports current-innings score, overs, rate, wickets, top scorer including ties, boundaries and target. An allowlist rejects other questions. When Gemini returns a classification, its intent must agree. Only database values and deterministic calculations supply numbers. If the provider is unavailable, the same supported queries work directly.
- **M5** An initial word filter rejects obvious abuse. Other text must pass Gemini moderation with a strict boolean. Rejections return 422. A provider failure returns 503 and never saves or broadcasts unchecked text. Test the actual moderation quality before release.
- **G2** After each innings, Gemini chooses exactly three distinct indexes into a list of computed facts. The backend renders the corresponding verified highlights. The latest stored summary is shown in the feed. No model-written statistics enter the UI.
- **Operational limits** A failed commentary attempt can retry on the next identical outcome after a minute. Pending jobs are in memory. A crash or quota error can leave lines or summaries missing. There is no durable job queue. Monitor Gemini usage, particularly the per-innings requests. Budget and real output quality remain unverified.
