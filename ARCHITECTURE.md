# Architecture

## Implemented in Phase 1

One pnpm workspace builds a private library and two apps with one lockfile. The library emits JavaScript for runtime validation and declaration files for TypeScript. Both apps depend on it through `workspace:*`.

```text
shared/src/index.ts  →  healthSchema + HealthResponse
                           ↓                  ↓
                 React validates JSON    Express types response
                 GET /api/health  ────→  createApp() → {"status":"ok"}

backend/src/db/schema.ts → Drizzle Kit → reviewed SQL → PostgreSQL
backend/scripts/check-db.ts → Drizzle ORM → pg pool → namespace lookup
```

- Vite reads the frontend configuration. Development requests use the local proxy unless an explicit public API origin is set. The `/ws` proxy is reserved. There is no WebSocket server yet.
- Express reads backend settings, registers health and optionally serves the production UI. The full build emits `frontend/dist`, `backend/dist` and `shared/dist`. The split Render build emits only backend and shared output.
- Health is independent of providers. The pool is opened only by the database check in Phase 1. The initial migration creates a namespace without business tables. The optional Gemini script reads metadata only. See [setup](SETUP.md).

The first hosted migration created `krikbuzz` on Supabase. Drizzle Kit writes migration history in the separate `drizzle` schema. The migration runner and the database check both use verified TLS and the Supabase CA for shared pooler hosts.

## Selected design for the contest

The following diagram describes planned match features. See the [deployment checks](BUILD_PLAN.md) and [trade-offs](ENGINEERING.md).

```mermaid
flowchart LR
  Browser -->|page and assets| UI[Vercel React app]
  Browser <-->|HTTP /api and WebSocket /ws| API[Render Express and socket hub]
  Sim[Demo simulator] -->|commit delivery| DB[(Supabase PostgreSQL)]
  DB -->|committed events and replay| API
  API <-->|users, predictions, chat| DB
  DB -->|unseen outcomes and innings summaries| Worker[In-process worker]
  Worker <--> LLM[Gemini]
  Worker -->|validated text| DB
  API <-->|moderation and question intent| LLM
```

The diagram shows logical destinations. The submitted hostname must expose the page, API and WebSocket together. One Render service runs Express, the `ws` hub, the simulator and an asynchronous worker. During overlapping deployments a database lock protects the single demo writer. Resume from the latest committed sequence after restart.

### Code boundaries

- `shared/` is a private workspace library. Define public HTTP bodies, event schemas and bucket constants with Zod and derive TypeScript types from them. Export compiled JavaScript and declarations. Keep secrets, database tables and permission checks on the server.
- `frontend/src/` will group HTTP clients in `api/`, connection and replay state in `hooks/`, reusable UI in `components/` and complete screens in `pages/`. Start with React state and a reducer for ordered match updates.
- `backend/src/app.ts` will construct the testable Express app. `index.ts` starts HTTP, sockets, simulator and worker. Keep configuration, database access, middleware, simulator and realtime code separate from feature modules.
- In `modules/{auth,matches,predictions,chat,ai}/`, routes validate inputs and map responses, services enforce business rules and repositories execute Drizzle queries. Extract only the layers a feature uses. Express owns fan and admin permissions. Supabase provides managed PostgreSQL through a shared `pg` connection pool.

### Proposed data model

- Users have a unique email, password hash, display name and server-assigned role. Matches have a stable public ID. Each demo cycle has its own innings and overs.
- Deliveries have a unique (match, seq), cycle, innings, over, batter, bowler, bat runs, extras, legality, wicket details and timestamp. Keep sequence increasing across loops. Compute totals from events and compare cached snapshots to replay.
- Predictions reference a user and a specific cycle, match, innings and over. Enforce uniqueness across those fields. Store bucket and award once. Derive rankings from settled points.
- Chat stores accepted text, author, match and time. Each delivery references one versioned outcome entry. Many deliveries can reference the same validated commentary. G2 summaries reference a completed innings. Unique job keys allow safe retries.

### Ordering and AI boundaries

Register a reconnecting socket in buffering mode before reading the highest committed sequence H. Replay stored rows after the supplied cursor through H in ascending order. Drain buffered rows above H in order, dropping duplicates, then switch to live delivery without a gap. Client advances its cursor only after applying each contiguous ball. Reconcile any gap from storage. Serialize each live ball once per match and share it across sockets.

Keep LLM calls outside the delivery transaction. For questions, let the model select an allowed intent. Compute values from stored records and render numbers directly from verified results. Reject unknown intents and missing evidence. For commentary, validate output against the individual delivery. Moderate chat before publication.

### Commentary on every ball with Gemini reuse

The cache lives in our PostgreSQL database. Gemini's paid context caching feature is unnecessary. A commentary line describes a delivery outcome only. Never infer players, tactics, field positions, milestones or match situation from an outcome.

1. Normalize the simulator's facts into a stable key. Include schema and prompt version, bat runs, extras split by type and count, legality, boundary type and dismissal type. Distinguish four runs off the bat from four byes and four completed runs from a boundary. Include any new fact in the key before allowing it in the text.
2. Store the ball with its sequence and outcome reference. A unique key creates at most one pending outcome row even when multiple deliveries share it. Reuse a ready line immediately. Broadcast the committed ball without waiting for Gemini.
3. For an unseen outcome, claim the pending row with an expiring lease. Send only normalized facts to Gemini. Validate a single short line against the facts, reject unsupported claims and store accepted text, model and version. A failed or abandoned job can retry with backoff. Report persistent gaps. A retry may cost an additional call.
4. Send a separate commentary update keyed by match and sequence to each affected live feed. Merge it into the matching ball, including when the message arrives late. Load the same line on replay. Preserve existing version references when prompts change.
5. Viewers, page refreshes and cron probes never initiate commentary requests. The first appearance of a new outcome can trigger a request even with no viewers. Ask and moderation are request-driven. G2 uses its own job once per completed innings.

**Evidence for the walkthrough** — Show a recorded delivery, normalized facts, validated Gemini response and a second equivalent delivery served from storage. Count deliveries, distinct keys, hits, provider attempts, failures and balls still missing commentary. Report reuse explicitly. A line attached to each delivery does not imply a fresh generation per delivery.
