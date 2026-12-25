# Setup walkthrough

Health and the automated suite work offline after package installation. Run the commands below from the repository root. All three migrations were verified on the configured Supabase project by 25 Dec 2026. Gemini and hosting are pending.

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
4. Confirm the URI points to the intended development project. Review [0000_app_schema.sql](backend/drizzle/0000_app_schema.sql), [0001_users.sql](backend/drizzle/0001_users.sql) and [0002_live_match.sql](backend/drizzle/0002_live_match.sql). They create the `krikbuzz` namespace, roles, users, deliveries, predictions, messages, commentary and innings summaries. Keep the namespace outside Supabase's exposed Data API schemas and restrict access to the backend. Drizzle maintains its own migration history.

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

## Authentication setup

1. Configure `DATABASE_URL` and apply the migrations above. In `backend/.env` set `JWT_SECRET` to a private random value with at least 32 bytes. For a new secret use a password manager or generate one locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Never paste it into a shared terminal log. Keep an existing strong value. Changing it invalidates active tokens.
2. Start `pnpm dev` and open the frontend. Select **Sign in → Create account**, enter a display name (1–80 characters), email and password (8–128 characters). A successful signup signs you in as a fan. Refresh, sign out and sign back in. Use test-only credentials on a development database.
3. If auth returns 503, check both backend settings and restart. With a configured database, a missing users migration can still prevent signup even when health and the namespace check pass.

| Route | Request | Expected response |
|---|---|---|
| `POST /api/auth/signup` | `{name,email,password}` | 201 with `{token,user}`, 400 for invalid fields, 409 for duplicate email |
| `POST /api/auth/login` | `{email,password}` | 200 with `{token,user}`, 401 for wrong credentials |
| `GET /api/auth/me` | `Authorization: Bearer <token>` | 200 with `{user}`, 401 for invalid or expired token |
| `POST /api/matches/:id/simulate` | Same bearer header | 401 anonymous, 403 fan, 200 with a new ball for an admin, 409 if a tick is in progress |

Run `pnpm test` to execute [auth tests](backend/tests/auth.test.ts). They use a temporary in-memory user repository with real Express, Argon2id and JWT operations. The role test changes an isolated account from fan to admin and back under the same token. For a real admin, verify ownership of a dedicated account and promote only its exact UUID from a trusted database session. Never publish privileged credentials. No admin signup or public promotion endpoint exists.

## 3. Connect Gemini

1. In [AI Studio](https://aistudio.google.com/apikey), choose a project and create a backend API key. Verify model availability, free-tier eligibility and [project quota](https://aistudio.google.com/rate-limit).
2. Set `GEMINI_API_KEY` and `GEMINI_MODEL` in `backend/.env`. Use the model ID without a `models/` prefix.
3. Run `pnpm --filter backend gemini:check`. It requests [model metadata](https://ai.google.dev/api/models) without sending a prompt or printing the key. A successful lookup proves model visibility. Restart the server, verify a new outcome, safe and abusive chat, a supported question, a refusal and a completed innings. Watch for 429s and missing lines. The backend uses [Gemini generateContent](https://ai.google.dev/api/generate-content) with JSON responses and a separate eight-second deadline.

## 4. Connect the hosts when ready

- **Render** — Use [render.yaml](render.yaml) as a Blueprint with repository-root access. Confirm the free plan and enter the frontend origin as `CLIENT_URL`. If the Vercel hostname is unknown, keep the local default origin until the public hostname is available and update it then. The service readiness path is `/api/ready`. It needs authentication settings and all six tables. `/api/health` always returns the contest JSON from a running server. No migration runs automatically.
- **Vercel** — Import the same repository with its root directory unchanged. [vercel.json](vercel.json) builds the frontend and shared package and publishes `frontend/dist`. Set `VITE_API_URL` to the HTTPS Render origin before building. Rebuild after changing public Vite variables. Keep private credentials solely in Render when their features need them.
- **Authentication** — Render's Blueprint prompts for `DATABASE_URL` and generates its own signing secret. Set both manually if deploying without the Blueprint. Verify the exact frontend origin, JSON preflight and bearer requests from the deployed browser.
- **Verify** — Load Vercel in incognito, confirm the API status and test signup and login. Test the Render URL as the single submission origin for the page, HTTP and WebSocket. The blueprint builds both apps. Leave `VITE_API_URL` and `VITE_WS_URL` empty on Render. Set Gemini keys in Render only.

Never put secret values in either deployment manifest. See the [build plan](BUILD_PLAN.md) for performance and availability checks.

## 5. Exercise the match locally

1. Use one server per database. Start with `pnpm dev` after migrations. With database and signing credentials the simulator starts writing immediately, even without a browser open. Health works with no credentials. The feed and signup then stay unavailable.
2. Open two tabs. Watch matching sequence numbers and compare `GET /api/matches/demo/balls?since=1`. Disconnect one tab briefly and watch it recover. The UI keeps 24 recent balls. The API streams the complete requested interval.
3. Sign in, choose a range, wait for the next over to finish and compare points. Try sending the same pick twice through the API. Expect 409. A fan attempting manual simulation should receive 403.
4. With Gemini configured, send safe chat, verify it appears in the second tab, then test the five-per-ten-second window. Without a key, unchecked messages receive 503. Ask “Who is the top scorer?” and compare with bat runs only. Try voice on a browser with speech recognition and review the transcript before sending. Browser speech recognition may process audio through the browser provider.
5. Run `pnpm build` and `pnpm start` for offline verification at localhost:3000. Wait for a score and the service worker, switch the browser offline and reload. Check the last update timestamp, then go online and verify the sequence catches up. Only the shell and most recent public score are cached for offline use.

### Optional integration test with real PostgreSQL

Use a disposable database on 127.0.0.1. The test adds synthetic records, including a test admin and mock commentary. Never point this at a shared or hosted database. Use a fresh PowerShell terminal and close it when done so the temporary variables disappear.

```powershell
$env:DATABASE_URL = 'postgresql://postgres@127.0.0.1:5432/krikbuzz_test'
$env:TEST_DATABASE_URL = $env:DATABASE_URL
pnpm --filter backend db:migrate
pnpm test
$env:TEST_CLIENTS = '250'
$env:TEST_BATCH = '50'
pnpm --filter backend exec vitest run tests/live.test.ts --reporter=verbose
```

Substitute your own local test port and database name. With no `TEST_DATABASE_URL`, the real database test is skipped. The test increases connections in groups of `TEST_BATCH`, waits for all clients and then checks ten deliveries, replay and a full cycle. Set both counts equal to test a connection burst.
