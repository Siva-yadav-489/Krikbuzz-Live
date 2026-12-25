# Engineering journal and walkthrough

## Decisions and trade-offs

| State | Choice and reason | Cost or revisit trigger |
|---|---|---|
| Implemented in b48af0d | One pnpm workspace and shared lock keep client and API changes reviewable together. TypeScript checks both. Zod validates the port at runtime. | Dependency updates can affect both builds. Static types alone cannot validate HTTP input. |
| Implemented in b48af0d | React and Vite with Tailwind v4 and local shadcn/ui components support a mobile-first UI. Express and tsx keep the server small. | We maintain component accessibility and styles. The current badge is only a starter. |
| Implemented in b48af0d | Vite proxies local requests. Express can serve compiled files for a single-process production smoke test. | This test does not establish that the split deployment works. |
| Selected for deployment | Vercel UI and Render backend keep a long-running simulator beside the sockets. Skip G1 to focus on the 100 core points. | One backend is a failure domain. Verify same-origin routing and uptime before claiming availability. |
| Implemented locally | One shared package exposes public Zod contracts to both apps. Keep pnpm, one lockfile and root ESLint. Split environment files to match the two hosts. | Both deployments must build shared code and accept the previous public contract during rollout. |
| M1 implemented | Auth separates routes, business rules and SQL. Future match modules will use the same pattern. | A database lookup per protected request makes role changes effective immediately. Check database latency under load. |
| Selected | Supabase hosts PostgreSQL. Drizzle gives typed queries over `pg`, reviewed SQL migrations and database constraints for races. Express handles JWT bearer auth and roles. | Manage pooling, schema changes, query plans, retention and database capacity. No separate Supabase Auth or Realtime dependency. |
| Local tests ready | Vitest runs logic tests and Supertest checks Express contracts. Real `ws` clients exercise replay and fan-out. | Fast deterministic tests need separate deployed checks for browser UX, network delay and provider behavior. |
| Selected | Cache Gemini text by exact delivery facts. Repeated outcomes cost no new generation. This replaces the initial idea of one request every three balls. | Generic lines can repeat. Equivalent outcomes must be indistinguishable for every fact used in the line. Disclose reuse because the rubric leaves freshness unspecified. |
| Selected | Review storage after 15 days and clean eligible data by day 20. Preserve ordered history across cleanup. | An archive adds retrieval time. Verify equivalent replay before removing a live copy. Watch growth from day one. |

## File inventory

Paths in application rows are relative to the indicated directory. Update alongside each change.

| Directory | Files and responsibilities |
|---|---|
| Root | `package.json` coordinates scripts and shared tools. `pnpm-workspace.yaml` declares packages and install policy. `pnpm-lock.yaml` pins resolved dependencies for repeatable installs. |
| Root | `eslint.config.js` enforces TS and React Hooks rules. `.gitignore` excludes local secrets and artifacts. The starter's root `.env.example` was replaced by one example per app. |
| Root | `README.md` gives setup, status and AI use. `ARCHITECTURE.md` explains runtime boundaries and proposed data flow. |
| Root | `CONTEST.md` preserves the rubric and contract. `BUILD_PLAN.md` turns them into acceptance checks. `ENGINEERING.md` records trade-offs, file responsibilities and interview evidence. |
| backend | `package.json` defines API dependencies and lifecycle. `tsconfig.json` compiles Node ESM to dist. `src/index.ts` starts the server using validated config. `tsconfig.check.json` includes tests, scripts and Drizzle config without shipping them. |
| frontend | `package.json` defines UI dependencies and scripts. `tsconfig.json` checks JSX and aliases. `vite.config.ts` configures React, Tailwind, alias resolution and development proxies. |
| frontend | `components.json` configures shadcn/ui paths. `index.html` provides the browser entry and mount point. `src/main.tsx` mounts the match screen, registers the production service worker and checks the health response. |
| frontend | `src/index.css` defines theme tokens and base styling. `src/components/ui/badge.tsx` renders a reusable label. `src/lib/utils.ts` merges conditional and conflicting Tailwind classes. |
| backend | `certs/supabase-ca.crt` is the public Supabase Root 2021 CA used to authenticate the shared pooler. It contains no project credentials. |
| backend | `drizzle/0001_users.sql` creates the role type, users table and unique email index. `drizzle/meta/0001_snapshot.json` tracks the new schema and `drizzle/meta/_journal.json` orders the migration. |
| backend | `src/modules/auth/auth.routes.ts` handles validation, statuses and failed attempts. `src/modules/auth/auth.service.ts` hashes passwords, verifies logins and signs and verifies tokens. `src/modules/auth/auth.repository.ts` queries users and limits the columns returned. |
| backend | `src/middleware/auth.ts` checks bearer identity and permissions. `tests/auth.test.ts` exercises the HTTP contract, token expiry, concurrent signup, role changes, throttling, CORS and missing configuration. |
| frontend | `src/api/auth.ts` sends requests and validates responses. `src/components/AuthForm.tsx` handles both forms, password visibility and feedback. `src/App.tsx` restores the tab session, owns the account dialog and resets chat state on sign-out. |
| frontend | `src/components/Chat.tsx` renders the live fan log and floating Ask panel. `src/hooks/useSend.ts` shares authenticated submission and error handling with predictions. |
| Root | `SETUP.md` explains first tests, account setup and migrations. `vercel.json` specifies the frontend build and output. `render.yaml` configures the Node build, startup, health path and client origin. |
| shared | `package.json` declares the private library and its exports. `tsconfig.json` emits ESM and types. `src/index.ts` defines public Zod inputs, auth, health, match types, predictions and event variants. |
| frontend | `.env.example` describes the local proxy and public origins. `vite.config.ts` now reads only the frontend's development target. |
| backend | `.env.example` separates private provider settings from public frontend values. `src/config/env.ts` validates server settings and requires a PostgreSQL URI for database operations. |
| backend | `src/app.ts` registers exact health JSON, origin-specific read access and optional static serving. Separating it from startup lets tests create independent apps. |
| backend | `src/db/index.ts` creates the Drizzle client and closes its pool. `src/db/schema.ts` declares the namespace, tables, keys and indexes. `drizzle.config.ts` directs SQL generation and migration. |
| backend | `drizzle/0000_app_schema.sql` creates the namespace. `drizzle/meta/0000_snapshot.json` records its shape for future comparisons. `drizzle/meta/_journal.json` orders migrations. |
| backend | `scripts/check-db.ts` verifies the database namespace. `scripts/check-gemini.ts` checks model access without sending user content. Both are opt-in commands. |
| backend | `tests/health.test.ts` checks the real Express response, strict schema and origin behavior. `tests/env.test.ts` covers defaults, invalid settings and remote TLS. |
| backend | `src/shutdown.ts` drains HTTP before closing pg. `tests/lifecycle.test.ts` covers readiness, response privacy and shutdown order. |
| backend | `drizzle/0002_live_match.sql` adds five tables. `drizzle/meta/0002_snapshot.json` and `_journal.json` provide the migration baseline and order. |
| backend | `src/modules/matches/scorecard.ts` counts runs, wickets and legal balls. `game.ts` manages players, deliveries, chase, over and loop transitions. `store.ts` owns transactions, history, ranks, chat and reusable text. |
| backend | `src/modules/matches/live.ts` schedules ticks and non-blocking tasks. `routes.ts` serves the match contract. `src/ws/hub.ts` handles joins, ordered replay, slow readers, broadcast and heartbeat. |
| shared | `src/index.ts` includes team names, over identity and the scoring rule shared with the UI. |
| backend | `src/modules/chat/moderation.ts` implements the rolling window and moderation policy. |
| backend | `src/modules/ai/gemini.ts` calls Gemini, validates outcome lines and selects three highlights. `ask.ts` checks intent and formats stored facts. |
| backend | `tests/scorecard.test.ts` checks arithmetic and cursor rules. `tests/game.test.ts` checks game transitions, scoring, rate limits, Gemini and grounding. `tests/replay.test.ts` injects live events into replay. `tests/live.test.ts` tests the migrated database, sockets, roles, duplicate picks, chat and a full cycle. |
| frontend | `src/api/client.ts` handles base URL, HTTP errors, cancellation and timeouts. `src/session.ts` decides how to recover logins. `tests/session.test.ts` exercises outages, malformed responses and 401. |
| frontend | `src/hooks/useMatch.ts` handles snapshot, WebSocket, reconnect and score cache. `src/components/MatchCentre.tsx` renders the scoreboard, feed and fan controls. `Voice.tsx` adds optional browser transcription. |
| frontend | `src/components/BallFeed.tsx` groups deliveries, totals runs and loads earlier overs. `src/components/PredictionResult.tsx` displays the temporary result. `tests/feed.test.ts` covers pagination state, extras, duplicates and game boundaries. |
| frontend | `public/manifest.webmanifest` provides app identity. `public/icon.svg` supplies an original icon. `public/sw.js` caches only public shell assets. `index.html` links the manifest and icon. |
| docs/bmad | `architecture.md` maps each requirement to the component responsible for it. `gate-check.md` documents deployment risks, design coverage and remaining checks. |

## Walkthrough rehearsal

Use actual code and test evidence as each feature lands. Current answers below describe the design.

- **How does recovery work?** Draw the boundary between persisted history and live delivery in [architecture](ARCHITECTURE.md). Demonstrate a new ball arriving during replay and show the sequence trace.
- **How do you prevent invented numbers?** Show the stored delivery data, deterministic calculation, permitted question types and refusal path. Contrast a supported top-scorer query with an unsupported prediction.
- **What breaks at 100,000 fans?** At 1 KB per delivery the hub would send roughly 100 MB per tick before overhead. Investigate network saturation, per-socket memory and event-loop stalls first. Measure before naming the first bottleneck. Future work could shard connections across hubs with pub/sub, one simulator writer and durable replay. G1 remains out of scope.
- **What failed, and how did AI help?** Pick a real failure with a reproducer, root cause, fix and regression test. Explain which suggestions were accepted, changed or rejected and why. Never present a hypothetical failure as an incident.

## Change record

- **b48af0d, 22 Dec 2026** — Workspace and health endpoint. Lint, typecheck, production build, local development HTTP, proxied health and production smoke checks passed. No load or deployed feature evidence yet.
- **Documentation revision** — Captured eight screenshots, deadline conflict and project priorities. Added evaluation checks, future design and this inventory. No runtime changes.
- **23 Dec 2026 · planning** — Adopted the dashboard deadline, confirmed feature and testing choices, and replaced per-ball generation with an outcome cache design. Updated README, contest brief, architecture, this journal and the implementation plan. Compared provider documentation with the pricing screenshot. Actual account limits, deployments, cache performance and database growth remain unverified.

### 23 Dec 2026 · Phase 1 foundation

- **Workspace** — Updated all manifests, workspace membership and lockfile. Root scripts build shared first to prevent missing types on fresh installs. App filters include shared through the dependency graph. The existing root ESLint rules already covered TypeScript.
- **Configuration** — Created untracked local env copies from safe examples. The proxy target and Express port are now independent and must agree. The simple origin header covers only the current GET. Extend it for authenticated preflight requests at M1.
- **Database and tests** — Chose a namespace-only first migration so configuration is testable before business tables exist. A disposable PostgreSQL 17 instance bound to loopback passed two migration runs and a namespace check. Stopped it and removed its temporary database and binaries. No persistent local database is running. No Supabase account was used.
- **Evidence** — Frozen installation, lint, type checks, six Vitest tests, full build and both filtered deployment builds passed. Checked exact health directly and through Vite on a custom proxy target. Checked HTML, the development module and production JavaScript asset over HTTP. Verified missing credentials stop both provider checks. No live Gemini request, public deployment, UI browser test or load claim.
- **Limits** — Vite reported removable annotation comments from Zod. Installation reported the existing ESLint 9 deprecation and two transitive dependency warnings. Revisit upgrades separately. Codex assisted with setup and tests. Review the migration, shared contract and test assertions in the walkthrough.

### 23 Dec 2026 · Supabase migration and TLS trust

- **Failure** — The first hosted connection failed with `SELF_SIGNED_CERT_IN_CHAIN` before SQL ran. A read-only check with the published CA confirmed the application namespace and migration journal were absent.
- **Decision** — Updated `backend/src/config/env.ts` to supply the [public Supabase root](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt) for shared pooler hosts only. Kept hostname verification and explicit CA overrides. This scopes trust to the database connection and requires tracking CA replacement. The certificate expires 26 Apr 2031.
- **Evidence** — Ran `db:migrate` against the configured transaction pooler. A new `db:check` connection confirmed the schema. A separate read-only check found one journal entry matching the local SQL hash and migration timestamp, and zero application tables. The first business tables belong to M1.
- **Regression test** — Added a seventh check in `backend/tests/env.test.ts` for pooler-specific CA selection, readable certificate and explicit override. Updated README, setup, architecture and plan. No connection string or password is recorded here.

### 23 Dec 2026 · Phase 1 release and M1

- **Release boundary** — Phase 1 commit `e161c41` was pushed and verified on origin/main before starting M1. The following work is separate.
- **Database** — Added the exported role enum and users table to `backend/src/db/schema.ts`. Initial SQL review found a reference to an enum without its creation statement. Exporting the enum made Drizzle Kit discover it. Regenerated the unapplied draft, checked creation order, applied both migrations twice locally and verified the hosted checksum, six required columns and unique email index. No hosted test accounts were added.
- **API** — Extended `shared/src/index.ts` with strict public input, user and session schemas. Updated `backend/src/index.ts` to inject the real repository when configured and `backend/src/app.ts` to mount CORS, auth, JSON error handling and the admin gate. Updated backend manifest and root lockfile for Argon2id, jose, cors and express-rate-limit. Updated `backend/.env.example` and `render.yaml` with signing and database requirements.
- **Security choices** — Argon2id uses 19 MiB of memory, two passes and one lane following [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). The library creates the salt. The database default and strict input prevent self-promotion. A generic login failure hides which login field failed. Signup conflicts still reveal registered addresses. Revisit throttling for shared networks and review [session trade-offs](ARCHITECTURE.md) before launch.
- **UI** — Updated `frontend/src/main.tsx` to render the auth screen and keep the health indicator. `frontend/src/index.css` handles field focus, responsive layout and the illustrated header. React lint flagged a synchronous state update on mount. Initializing the loading flag from the stored token removed the extra render.
- **Evidence** — Codex implemented the code, reviewed SQL and ran 17 offline checks. Separate HTTP tests using disposable PostgreSQL proved one 201 and one 409 under competing inserts, login and real role changes. Headless Edge verified desktop health and mobile signup, reload, sign-out and login at 375 and 360 pixels. The admin guard allows admins through to a 501 placeholder. M2 must replace it and prove successful simulation. Public URL checks remain pending.

### 24–25 Dec 2026 · Live match centre and verification

- **Architecture** — One Express process hosts the simulator and WebSocket hub. PostgreSQL preserves delivery order across restarts. The [design trade-offs](docs/bmad/architecture.md#8-trade-offs) explain the cost of that choice. The [release checks](docs/bmad/gate-check.md) cover public testing and provider access.
- **M1 and hosting** — A temporary failure of `/me` previously erased a valid login. Retry preserves a token while hiding identity. Updated the app, auth client, form, session schema and both test scripts. Separated process health from readiness. Type checking exposed a mismatch between pg's per-query timeout and its declaration. The three-second probe uses a typed query with the driver timeout property. It returns no account rows. Updated Render to build the UI and backend, start from the backend directory, check readiness and request private Gemini settings.
- **M2 and M3** — Chose a short fictional T5 game to demonstrate innings transitions. Store every event and its score in the same row for fast restart. A small amount of derived data avoids replaying months of history to serve one page. A wide opens an over without using a legal delivery. A manual tick can precede a scheduled one, so a skipped tick retries promptly. One HTTP listener handles Express and WebSockets. The hub registers before reading history and drains the live queue afterward. Added ws and its types, frontend Vitest and the lockfile updates.
- **M4 and M5** — The same PostgreSQL transaction lock serializes a new delivery and fan predictions. A database key stops concurrent duplicates. The match-wide board includes all game cycles. Approved chat is persisted before broadcast. Unavailable moderation makes sending temporarily unavailable. In-memory counters reset when the one server restarts.
- **M6 and G2** — One asynchronous model call per unseen outcome, shared across fans and equivalent deliveries. A constrained phrase limits variety. Ask only supports recorded current-innings categories, with deterministic answers if the provider is unavailable. G2 selects exactly three verified statements. A missed summary has no durable retry. Gemini usage and quality remain unverified.
- **M7 and extras** — A dark green stadium illustration anchors the score. Lime highlights mark live status and wickets in the total. The feed introduces new deliveries with a short motion that respects reduced-motion settings. Native dialog and button controls support keyboard operation. Offline storage excludes auth and chat. Browser speech recognition requires permission and support. No push notifications or G1.
- **Storage evidence** — Reviewed the five-table migration, ran it twice against disposable PostgreSQL 17 and tested competing submissions, roles, replay and chat. With approval, migrated Supabase and verified all six table references and the exact 0002 journal checksum. All synthetic users, scores and model fixtures were confined to disposable PostgreSQL.
- **Runtime evidence** — Checked production health, readiness, page and JS in headless Edge at 1280 and 360 px. Verified signup, prediction, a grounded question, rejection of obvious abuse, offline reload, reconnect and simulated microphone denial. Five automatic tick intervals ranged from 2505 to 2516 ms. [Short local socket results](BUILD_PLAN.md#capacity-evidence) include the failed 250-connection burst. A successful grouped run does not establish public service capacity.
- **Final checks** — 38 tests passed with the disposable database enabled, 35 backend and three frontend. This includes the replay race, a complete demo rollover, restored commentary, three distinct highlights, a simulated HTTP 429 and three identical balls published during a single pending Gemini call. Lint, type checking and the production build passed. The temporary PostgreSQL instance was stopped. Run the integration suite only with a disposable local database.
- **Remaining work** — Configure Gemini and deployment accounts, verify real moderation, generation, quota, voice, screen-reader behavior and the ten-minute public load runs. Maintain the live URL through 31 January.

### 25 Dec 2026 · T20 teams, over history and prediction feedback

- **M2 timing** — Observed 3574 ms and 3781 ms gaps on the local app connected to Supabase. In `live.ts` the prior timer counted from row creation, after a lock and read. A simulated 600 ms read produced a 3100 ms interval. Measuring the full tick with a monotonic clock restored the 2500 ms target in `game.test.ts`. A subsequent 13-ball sample measured 2417–2595 ms between event timestamps and up to 2818 ms between browser-facing socket receipts. This sample cannot guarantee public performance.
- **M2 simulation** — Verified the [starting XIs](https://www.tribuneindia.com/news/sports/ipl-2026-royal-challengers-bengaluru-wins-toss-opts-to-field-vs-gujarat-titans-in-final/amp) for Gujarat Titans and Royal Challengers Bengaluru. Updated `game.ts`, shared constants and `MatchCentre.tsx` for 20 overs and five bowling options per team. No migration. Existing deliveries store player indexes, so viewing old demo history applies today's names to the earlier simulated actions. Earlier games may have ended after five overs.
- **M2 and M7 feed** — `store.ts` reads backward through indexed sequences in small batches. `routes.ts` adds a previous-over endpoint without limiting the contest replay route. `useMatch.ts` keeps two groups until the first request for history. `BallFeed.tsx` uses the bottom button and an intersection observer. Expanded history uses more browser memory until collapsed.
- **M4 feedback** — Moved the scoring formula from `backend/src/modules/predictions/scoring.ts` to the shared library. `PredictionResult.tsx` displays the result from the accepted pick and recorded events in the submitting tab. Clearing tab storage loses this notice. It never affects persisted points. `index.css` styles the result, feed sections, mobile text and selected range.
- **Evidence** — Codex added the feed and game tests and extended `live.test.ts` for T20 rollover, validation and one-over pagination. The full suite passed 42 checks, including a fresh disposable PostgreSQL database. In headless Edge the arrow changed the feed from two to three groups. Scrolling fetched a fourth. A pick of 6–10 with seven runs scored displayed +10, matched the persisted leaderboard and disappeared after seven seconds. The mobile layout fit 360 px.

### 25 Dec 2026 · Update the demo to the IPL 2026 final

- **M2** — Updated the [toss XIs](https://www.tribuneindia.com/news/sports/ipl-2026-royal-challengers-bengaluru-wins-toss-opts-to-field-vs-gujarat-titans-in-final/amp) in `game.ts` and the shared team names. As in the [match report](https://www.iplt20.com/news/article/tata-ipl-2026-final-rcb-v-gt-match-report), GT bat first and RCB chase. The simulator keeps the starting players for the full game. Over outcomes and bowling changes remain simulated.
- **UI and replay** — `MatchCentre.tsx` derives chase messages from shared abbreviations. `useMatch.ts` uses a fixture-specific cache key to prevent displaying a previous fixture’s offline score. Existing rows keep their sequence and totals and resolve player indexes through the updated lineups.
- **Checks** — Updated the game and feed tests for the openers, bowlers and grounded scorer names. All 42 checks passed with disposable PostgreSQL, along with lint, type checking and the production build. Headless Edge at 360 px confirmed the switch from GT to RCB, the chase message and the first delivery from Mohammed Siraj to Virat Kohli. No database migration is required.

### 25 Dec 2026 · Prediction feedback and fan chat availability

- **M4 and M7** — Updated `MatchCentre.tsx` and `index.css`. The target over has a distinct label with team, innings and game. The requested range highlights immediately. All choices disable with a blocked cursor. The checkmark appears only after server acceptance. A failed request reopens the choices. A saved pick stays visible while that over is in progress.
- **M5** — Missing provider settings previously left the message form active even though moderation could never approve a send. `routes.ts` now includes `aiConfigured` in the shared match response. `shared/src/index.ts` keeps this field optional for older snapshots. Chat shows the read-only reason when disabled. The configured form explains how Gemini is used. The brief requires AI moderation and HTTP 422 for abuse. The wording and chosen provider are project decisions.
- **Checks** — Extended `backend/tests/live.test.ts` to verify both configuration states and that a message rejected with 503 never enters chat history. All 42 tests passed with disposable local PostgreSQL. Type checking, lint and production build passed. In Edge at desktop and mobile widths, verified disabled buttons, blocked cursor, saved selection after reload, the next over opening, retry after a failed save and read-only chat. Real Gemini moderation remains unverified.

### 25 Dec 2026 · Live Fan Chat moderation

- **M5** — Codex ran the real Express chat route with `gemini-3.5-flash-lite`, a disposable local PostgreSQL database, test fans and two WebSocket clients. The simulator stayed off in this isolated test. This kept test messages out of Supabase and isolated the two Gemini requests from other AI work.
- **Results** — Model lookup succeeded. Gemini approved “Great shot through cover!” (HTTP 201 from Express) and rejected “Everyone here is a pathetic clown.” (422). Provider responses took 3,505 ms and 2,760 ms respectively. Only the approved message persisted and reached both sockets.
- **Local checks** — Anonymous send returned 401. “You idiot” returned 422 without a model call. A separate fan received five 422 responses and then a 429 within ten seconds, also without model calls.
- **Dev server** — The running process still reported `aiConfigured: false` after the environment edit. Reloading the backend picked up the settings. Verified the flag through Vite and the enabled Fan Chat input and Gemini notice in Edge.
- **Limits** — This verifies two examples locally. Broader language coverage, project quota, sustained traffic and deployed behavior still need testing. Updated the status in `README.md` and `BUILD_PLAN.md`. No application code changed.

### 25 Dec 2026 · Ask fixes and Gemini usage

- **M6(b)** — Codex reproduced both reported refusals with zero provider calls. In `backend/src/modules/ai/ask.ts` normalize copied quotes and common contractions, support the last complete over, and share up to 128 Gemini intent checks per router. `backend/src/modules/matches/routes.ts` initializes the cache. `frontend/src/components/MatchCentre.tsx` lists both examples. Only classifications are reusable. Current scores always come from the database.
- **M6(a)** — Supabase had nine cached outcomes. Gemini returned “That’s a single” and “That’s a wicket” but the exact phrase check rejected the articles. Updated allowed phrases in `backend/src/modules/ai/gemini.ts`. Verified all 11 outcomes subsequently persisted. The new phrases describe the same facts, so existing lines remain valid.
- **G2 and quota** — `backend/src/ws/hub.ts` exposes viewer presence via `backend/src/index.ts`. `backend/src/modules/matches/live.ts` delays retries and defers summaries without viewers. Only the newest deferred innings is retained. The mandatory simulation and first attempts at commentary continue. See [budget calculation](BUILD_PLAN.md#gemini).
- **Real Gemini checks** — A synthetic four produced “That’s four” in 652 ms (106 total tokens). A synthetic 20-over innings produced three validated facts in 861 ms (381 tokens). Independently matched all three facts in a stored summary against Supabase deliveries. With disposable PostgreSQL, the authenticated Ask route answered both reported questions. The last-over and top-scorer classification calls took 2,227 ms (80 tokens) and 1,095 ms (77 tokens) in the repeat run. Repeating after a six updated the leader to Jos Buttler with seven, including his earlier single. Both repeats and an unsupported prediction used zero new calls. Timings are samples.
- **Regression checks** — `backend/tests/game.test.ts` exercises over boundaries, extras, copied questions, concurrent checks, outages, exact outcome validation, retry timing and idle summaries. `backend/tests/replay.test.ts` verifies viewer arrival and departure. All 42 backend and five frontend tests passed, along with type checking, lint and production builds. Updated `README.md`, `SETUP.md`, `ARCHITECTURE.md` and `BUILD_PLAN.md`. Project quota and public deployment remain unverified.

### 25 Dec 2026 · Highlight delivery labels

- **G2 and M7** — Codex moved delivery formatting to `shared/src/index.ts` so `backend/src/modules/ai/gemini.ts` and `frontend/src/components/BallFeed.tsx` show the same cricket notation. The last delivery of the ninth over is 8.6 even when the scorecard shows 9.0. Sequence IDs remain available internally for replay and ordering.
- **Saved highlights** — The feed omits the old sequence prefix when reading an existing summary and removes sequence tooltips. This preserves the recorded play without an extra history lookup or database rewrite. `backend/tests/game.test.ts` checks new highlight text. `frontend/tests/feed.test.ts` covers mixed formats and the sixth ball.

### 25 Dec 2026 · Compact match centre

- **M4 and M7** — Codex removed `frontend/src/pitch.svg` and replaced the illustrated header with both teams and a smaller score in `MatchCentre.tsx`. The previous innings total comes from the target minus one. The snapshot lacks the previous wicket count, so the row shows runs only. `index.css` uses neutral colors and consistent spacing. Prediction choices are 34 px tall on desktop and 36 px on mobile. `AuthForm.tsx`, `index.html`, `public/icon.svg` and `public/manifest.webmanifest` follow the same palette.
- **M5 and M6** — Added `Chat.tsx` and `useSend.ts`. A fixed-height chat log leaves the composer visible. Fan Chat and Leaderboard start collapsed at widths up to 800 px to keep the feed near the score. Ask opens separately in the bottom right and retains up to 20 turns in memory. `App.tsx` preserves drafts during login and resets both chats on logout. `BallFeed.tsx` marks generated text with a leading sparkle and an accessible label. `tests/feed.test.ts` checks placement.
- **Checks** — Six frontend tests, frontend type checking, lint and production build passed. Edge checks used live match data for layout and synthetic API and socket responses for scrolling, keyboard dismissal, login, draft retention, prediction lock and logout. No horizontal overflow at 320, 390, 768, 820 and 1024 px. Real microphone and screen-reader checks remain pending. Updated the README and architecture notes.

### 25 Dec 2026 · Match colours and mobile controls

- **M7** — Codex updated `public/icon.svg` with a red cricket ball. `MatchCentre.tsx` and `index.css` use an 8 px round red indicator only for Live and a 12% red sign-out background. The initials keep their team colours when the batting side changes. The palettes draw on [GT’s navy and gold](https://www.gujarattitansipl.com/static-assets/pdfs/GT_final_presentation-GHG_emissions_summary.pdf) and [RCB’s red and blue](https://www.royalchallengers.com/rcb-cricket-news/news/rcb-unveil-new-jersey-ahead-of-ipl-2024).
- **M2 and M4** — The over strip and feed use the same eleven outcome colours. All retain numeric or letter labels. Prediction backgrounds use 10% opacity by default and 26% when selected. The lighter selection in `index.css` keeps a distinct border, dark text and a confirmation checkmark.
- **Chat and voice** — Filled icons distinguish predictions, fan chat and standings. Blue sparkles identify AI. `Chat.tsx` and `Voice.tsx` use the updated icons. At widths up to 800 px the launcher and chat panel share a horizontal centre. The voice control sits on the right with its red microphone after the label. Updated the README directions.
- **Verification** — Viewed the live match on desktop and mobile. Browser fixtures confirmed eleven distinct delivery backgrounds, the sign-out and prediction tints, selection locking and centred mobile controls. All six frontend tests, type checking, lint and the frontend production build passed.

### 25 Dec 2026 · Live pulse and prediction notices

- **M4 and M7** — In `frontend/src/index.css`, a soft ring pulses around the fixed 8 px Live dot every 1.8 seconds. It stays still during other connection states and when reduced motion is enabled. `PredictionResult.tsx` pairs the result text with a green check for an exact pick, an amber target for an adjacent pick or a rose cross for a miss. The light neutral surface keeps the details legible. Scoring and the seven-second dismissal timer are unchanged.

### 25 Dec 2026 · Innings highlights below the scorecard

- **G2 and M7** — Extracted the collapsible summary from `BallFeed.tsx` into `frontend/src/components/InningsHighlights.tsx`. `MatchCentre.tsx` and `index.css` group the panel with the scorecard so it stays directly below the score on desktop and mobile. The panel appears only when a summary exists and keeps its game and innings labels. Updated `frontend/tests/feed.test.ts` to verify saved highlights separately and the README to describe the new location.

### 25 Dec 2026 · Highlights and account controls

- **M7** — `InningsHighlights.tsx` uses an unordered list for three independent facts. `frontend/tests/feed.test.ts` checks the list structure. `MatchCentre.tsx` separates the display name from the sign-out action. `index.css` shows bullet markers, truncates long names and hides the button text at 800 px and below. The icon retains the accessible name “Sign out”.

For every feature or fix, append a dated entry with requirement ID, commit or PR, behavior, files added or changed and purpose, decision, alternatives, trade-offs, AI contribution, verification and remaining limits. Record actual failures and fixes. Update the inventory, README status and AI log, architecture and measured results in the same change. Keep credentials and personal data out of examples.
