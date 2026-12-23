# Engineering journal and walkthrough

## Decisions and trade-offs

| State | Choice and reason | Cost or revisit trigger |
|---|---|---|
| Implemented in b48af0d | One pnpm workspace and shared lock keep client and API changes reviewable together. TypeScript checks both. Zod validates the port at runtime. | Dependency updates can affect both builds. Static types alone cannot validate HTTP input. |
| Implemented in b48af0d | React and Vite with Tailwind v4 and local shadcn/ui components support a mobile-first UI. Express and tsx keep the server small. | We maintain component accessibility and styles. The current badge is only a starter. |
| Implemented in b48af0d | Vite proxies local requests. Express can serve compiled files for a single-process production smoke test. | This test does not establish that the split deployment works. |
| Selected for deployment | Vercel UI and Render backend keep a long-running simulator beside the sockets. Skip G1 to focus on the 100 core points. | One backend is a failure domain. Verify same-origin routing and uptime before claiming availability. |
| Implemented locally | One shared package exposes public Zod contracts to both apps. Keep pnpm, one lockfile and root ESLint. Split environment files to match the two hosts. | Both deployments must build shared code and accept the previous public contract during rollout. |
| Selected | Feature modules split HTTP handling, business rules and SQL. One Express process owns the simulator and the standard WebSocket endpoint via `ws`. | Restart recovery needs durable cursors. In-memory chat rate counters reset on restart. |
| Selected | Supabase hosts PostgreSQL. Drizzle gives typed queries over `pg`, reviewed SQL migrations and database constraints for races. Express handles JWT bearer auth and roles. | Manage pooling, schema changes, query plans, retention and database capacity. No separate Supabase Auth or Realtime dependency. |
| Local tests ready | Vitest runs logic tests and Supertest checks Express contracts. Real `ws` clients will test replay and load at M3. | Fast deterministic tests need separate deployed checks for browser UX, network delay and provider behavior. |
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
| frontend | `components.json` configures shadcn/ui paths. `index.html` provides the browser entry and mount point. `src/main.tsx` mounts the starter page and validates the health response with the shared schema. |
| frontend | `src/index.css` defines theme tokens and base styling. `src/components/ui/badge.tsx` renders a reusable label. `src/lib/utils.ts` merges conditional and conflicting Tailwind classes. |
| backend | `certs/supabase-ca.crt` is the public Supabase Root 2021 CA used to authenticate the shared pooler. It contains no project credentials. |
| Root | `SETUP.md` explains first tests, account setup and migrations. `vercel.json` specifies the frontend build and output. `render.yaml` configures the Node build, startup, health path and client origin. |
| shared | `package.json` declares the private library and its exports. `tsconfig.json` emits ESM and types. `src/index.ts` defines the strict Zod health contract and derived type. |
| frontend | `.env.example` describes the local proxy and public origins. `vite.config.ts` now reads only the frontend's development target. |
| backend | `.env.example` separates private provider settings from public frontend values. `src/config/env.ts` validates server settings and requires a PostgreSQL URI for database operations. |
| backend | `src/app.ts` registers exact health JSON, origin-specific read access and optional static serving. Separating it from startup lets tests create independent apps. |
| backend | `src/db/index.ts` creates the Drizzle client and closes its pool. `src/db/schema.ts` declares the app namespace. `drizzle.config.ts` directs SQL generation and migration. |
| backend | `drizzle/0000_app_schema.sql` creates the namespace. `drizzle/meta/0000_snapshot.json` records its shape for future comparisons. `drizzle/meta/_journal.json` orders migrations. |
| backend | `scripts/check-db.ts` verifies the database namespace. `scripts/check-gemini.ts` checks model access without sending user content. Both are opt-in commands. |
| backend | `tests/health.test.ts` checks the real Express response, strict schema and origin behavior. `tests/env.test.ts` covers defaults, invalid settings and remote TLS. |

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

For every feature or fix, append a dated entry with requirement ID, commit or PR, behavior, files added or changed and purpose, decision, alternatives, trade-offs, AI contribution, verification and remaining limits. Record actual failures and fixes. Update the inventory, README status and AI log, architecture and measured results in the same change. Keep credentials and personal data out of examples.
