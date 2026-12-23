# Phase 1 walkthrough

The starter works offline after package installation. Run the commands below from the repository root. The configured Supabase project passed the migration and connection check on 23 Dec 2026. Gemini and hosting are pending.

## 1. Read the first test

Run `pnpm test`. [Vitest](https://vitest.dev/guide/) finds files ending in `.test.ts`. Each `it` describes behavior. Each `expect` checks a result. When a check fails, start with the test name and compare the expected and received values.

Open [health.test.ts](backend/tests/health.test.ts). The first test follows three steps.

1. **Arrange** — create the Express app with a known frontend origin. Importing [app.ts](backend/src/app.ts) registers routes without running [index.ts](backend/src/index.ts), which starts the long-lived server.
2. **Act** — [Supertest](https://github.com/forwardemail/supertest) sends an HTTP GET to the app through a temporary listener. No separate `pnpm dev` terminal is needed.
3. **Assert** — verify status 200, JSON and the exact object. The expected literal is independent of the shared schema so accidentally changing the schema cannot silently change the contest contract.

The other tests check malformed responses, cross-origin headers and configuration. [env.test.ts](backend/tests/env.test.ts) passes plain values into small functions. Those are unit tests. The HTTP tests exercise multiple pieces together. Neither suite needs credentials. For a faster feedback loop after the first build use `pnpm --filter backend exec vitest` in watch mode.

## 2. Connect a development Supabase project

**What each tool does** — Supabase hosts PostgreSQL. The `pg` driver manages network connections. Drizzle ORM builds queries over that driver. Drizzle Kit compares TypeScript definitions with saved snapshots to produce versioned SQL. A PostgreSQL schema groups database objects under a name. A Zod schema checks data shapes in JavaScript. Those are two different uses of “schema”.

1. In the [Supabase dashboard](https://supabase.com/dashboard), create or select a **development** project. Check the plan before creating it, choose a region close to Render and save the database password privately.
2. Open **Connect**. Use the direct Postgres URI if reachable or the **Session pooler** URI on port 5432 for an IPv4 network. Copy the complete URI including its supplied username. The project URL and publishable key are different credentials. See [connection options](https://supabase.com/docs/guides/database/connecting-to-postgres).
3. In `backend/.env`, set `DATABASE_URL` to that URI. Replace the password placeholder with the URL-encoded password. Keep secrets out of chat, screenshots, logs, Git and frontend settings. Remote connections use verified TLS. Resolve certificate or network errors before proceeding.
4. Confirm the URI points to the intended development project. Review [0000_app_schema.sql](backend/drizzle/0000_app_schema.sql). It creates just the `krikbuzz` namespace. Keep it outside Supabase's exposed Data API schemas and restrict access to the backend. Drizzle maintains its own migration history.

```sh
pnpm --filter backend db:migrate
pnpm --filter backend db:check
```

**Expected result** — `PostgreSQL connected and krikbuzz schema found.` The check executes a read-only query and closes the pool. A successful health response alone says nothing about database access.

### Supabase pooler and TLS

The configured connection used the shared transaction pooler on port 6543. The initial namespace migration succeeded on it. Prefer a direct connection or the session pooler for future work that needs persistent session state.

If Node reports `SELF_SIGNED_CERT_IN_CHAIN`, the client could not establish trust in the server certificate. The backend now supplies [Supabase's public CA certificate](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt) from `backend/certs/supabase-ca.crt` for shared pooler hosts. Both Drizzle Kit and the app use the same URL helper. It retains `sslmode=verify-full` and respects an explicitly configured `sslrootcert`. Keep the certificate in the Render checkout and run backend commands through pnpm so the path resolves from `backend/`.

When the CA changes, obtain its replacement from [Supabase SSL configuration](https://supabase.com/docs/guides/platform/ssl-enforcement), update the certificate test and run `pnpm --filter backend db:check`. Never disable verification to work around a trust error.

### When the data model changes

Edit [schema.ts](backend/src/db/schema.ts), run `pnpm --filter backend db:generate --name=describe_change` and inspect the generated SQL and metadata in `backend/drizzle/`. Commit them together. Generation works without a database. Migration writes to the configured database. Test migrations against an isolated development target, then apply reviewed migrations once to the deployment database before new code depends on them. Never run destructive tests against the public project. [Drizzle PostgreSQL guide](https://orm.drizzle.team/docs/get-started/postgresql-new)

## 3. Connect Gemini

1. In [AI Studio](https://aistudio.google.com/apikey), choose a project and create a backend API key. Verify model availability, free-tier eligibility and [project quota](https://aistudio.google.com/rate-limit).
2. Set `GEMINI_API_KEY` and `GEMINI_MODEL` in `backend/.env`. Use the model ID without a `models/` prefix.
3. Run `pnpm --filter backend gemini:check`. It requests [model metadata](https://ai.google.dev/api/models) without sending a prompt or printing the key. A successful lookup still leaves generation quality, latency and quota testing for M5/M6. Leave `JWT_SECRET` blank until M1.

## 4. Connect the hosts when ready

- **Render** — Use [render.yaml](render.yaml) as a Blueprint with repository-root access. Confirm the free plan and enter the frontend origin as `CLIENT_URL`. If the Vercel hostname is unknown, keep the local default origin until the public hostname is available and update it then. The service health path is `/api/health`. No migration runs automatically.
- **Vercel** — Import the same repository with its root directory unchanged. [vercel.json](vercel.json) builds the frontend and shared package and publishes `frontend/dist`. Set `VITE_API_URL` to the HTTPS Render origin before building. Rebuild after changing public Vite variables. Keep private credentials solely in Render when their features need them.
- **Verify** — Load Vercel in incognito, confirm the API status and check the actual network request. The Phase 1 cross-origin header covers health only. The split setup still needs a single submitted origin for relative API and WebSocket requests. Test that explicitly at M3. For the existing Express fallback, run the full workspace build on Render with `VITE_API_URL` empty so it can serve the compiled frontend and API together.

Never put secret values in either deployment manifest. See the [build plan](BUILD_PLAN.md) for performance and availability checks.
