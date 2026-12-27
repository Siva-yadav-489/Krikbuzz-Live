# Setup walkthrough

Health and the automated suite work offline after package installation. Run the commands below from the repository root. All three migrations were verified on the configured Supabase project by 25 Dec 2026. Local Gemini checks passed. Public hosting checks are pending.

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

### Choosing a free model

Start with [Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite) for fast, short JSON replies. In [AI Studio rate limits](https://aistudio.google.com/rate-limit), select your project and compare requests per minute and per day with [3.1 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite). Use `gemini-3.1-flash-lite` if 3.5 is unavailable or has less usable free quota. [Limits apply per project](https://ai.google.dev/gemini-api/docs/rate-limits). Extra keys in the same project share those limits.

Use the free project's default key or select **Create API key**. If the project is missing, import it under **Dashboard → Projects**. See [Google's key guide](https://ai.google.dev/gemini-api/docs/api-key). Edit the two existing lines in `backend/.env`. Keep the real key out of Git, the frontend, screenshots and chat. For deployment, set both variables on Render.

```dotenv
GEMINI_API_KEY=replace_with_your_private_key
GEMINI_MODEL=gemini-3.5-flash-lite
```

Identical chat text can reuse a moderation result for 60 seconds. Each distinct message that passes local checks needs a model request. Direct Ask questions use stored statistics. Try “What happened in the last over?” after six legal balls to test Gemini classification. Repeated paraphrases share confirmed classifications and recompute the statistics. Commentary, retries and summaries need a verified signed-in match socket. Guest-only innings create no summary work. Health checks and guest sockets use zero model calls.

### Verify Ask, commentary and highlights

1. Sign in and open **Ask the match**. Paste `“Who is the top scorer?` including the opening quote. Compare with batter runs excluding extras. Repeat after the score changes.
2. Try `whats the score in last over`. Compare with the most recent six legal deliveries in a completed over, including any extra deliveries in that over. Check the runs, wickets and cumulative score. During the first over the response explains why a completed over is unavailable.
3. Ask `Who will win?` and expect a refusal. The app supports specific current-innings questions.
4. Watch the feed for validated commentary across repeated outcomes. Expand **Highlights** after an innings finishes and compare all three facts with its deliveries. During idle periods the latest completed innings replaces older pending ones. A returning viewer may need to wait for the next ball and model response.

### Verify Fan Chat

After the metadata check, stop the previous dev process and run `pnpm dev`. Open [the app](http://localhost:5173) in two windows. Sign in to both windows. Select **Fan chat** in both. In the sender's browser open **DevTools → Network**, filter by `chat` and inspect the status of each POST. Use test text only. Approved messages are stored and visible to other fans.

| Send | Expected result |
| --- | --- |
| Great shot through cover! | 201. Both windows receive it without refreshing. Reload to verify persistence. |
| You idiot | 422. The local filter blocks it before Gemini. |
| Everyone here is a pathetic clown. | Expect 422. This tests Gemini's judgment because the message contains no locally blocked words. A 201 is a moderation miss. |

After a ten-second pause, send the local filter example six times within ten seconds. Expect five 422 responses and then a 429. This tests the rolling limit without using model quota. A 503 means moderation could not complete. Check model access, quota, connectivity and the eight-second timeout. No unchecked message should appear.

## 4. Connect the hosts when ready

Both hosts should build the same reviewed commit on GitHub `main`. Local edits are invisible until pushed. Keep the repository root on both hosts so pnpm can resolve `shared/` and the single lockfile. Do not commit private env files, dependencies or build output.

**Simulator isolation.** Render supplies [`RENDER=true`](https://render.com/docs/environment-variables) and uses the existing `demo` rows. Leave that variable unset locally. Both `pnpm dev` and a local `pnpm start` use `demo-local` in PostgreSQL. No migration is required. The browser, HTTP routes and WebSocket subscriptions always use `demo`. A local score can start from zero after this change. The deployed history stays intact.

Run one backend per stored match. Two local servers on the same database can still compete, as can two Render instances. A separate database is preferable for development because users, cached commentary and database capacity are shared when both servers point at the same Supabase project. Both simulators write even with no viewers. Stop unused servers to conserve storage. The existing Supabase project already has all three migrations. A fresh database needs the reviewed migrations in section 2.

### Render

In the [Render dashboard](https://dashboard.render.com/), select **New → Web Service**, connect the GitHub repository and choose `main`. Use a single [Node web service](https://render.com/docs/web-services) on the Free plan. Leave Root Directory empty. Choose Frankfurt for the existing [Ireland database](https://supabase.com/docs/guides/platform/regions) to minimize database round trips. Review the [available regions](https://render.com/docs/regions) before creation. The alternative [Blueprint](render.yaml) omits the region and [defaults to Oregon](https://render.com/docs/blueprint-spec). Use only one deployment method.

| Setting | Value |
|---|---|
| Name | `krikbuzz-live` or an available variant |
| Build Command | `pnpm install --frozen-lockfile --prod=false && pnpm build` |
| Start Command | `cd backend && exec node dist/index.js --production` |
| Health Check Path | `/api/ready` |
| `DATABASE_URL` | Working private Supabase URI from `backend/.env` |
| `JWT_SECRET` | Generate a private production secret with at least 32 random bytes using section 2 |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Two separate settings matching the working backend configuration |
| `CLIENT_URL` | Exact Vercel production origin without a path or trailing slash. If unknown, use `http://localhost:5173` temporarily and replace it after deploying Vercel |

Let Render supply `PORT`. Leave both Vite URL variables unset on Render so the compiled page uses its own origin. The start command runs inside `backend/` for the Supabase certificate. Deploy, copy the actual HTTPS origin and check both `/api/health` and `/api/ready`.

### Vercel

In [Vercel](https://vercel.com/new), import the same repository and select the repository root (`./`). Choose **Other** as the framework preset. The root [vercel.json](vercel.json) specifies `pnpm install --frozen-lockfile`, `pnpm --filter frontend... run build` and output `frontend/dist`. See [build settings](https://vercel.com/docs/builds/configure-a-build).

Set `VITE_API_URL` in Production to the actual Render origin, for example `https://your-service.onrender.com`. Omit `/api`. Leave `VITE_WS_URL` unset. The browser derives the secure WebSocket origin and adds `/ws` automatically. Vite variables become public at build time. Keep all secrets on Render. Redeploy Vercel after any public variable change.

Deploy and copy the stable production domain. In Render → Environment, set `CLIENT_URL` to that HTTPS origin and save with a redeploy. The API and WebSocket check the exact origin. Temporary preview domains can differ.

### Verify both URLs

Open both domains in incognito. The Render origin should serve the app, `/api/health` with `{"status":"ok"}`, `/api/ready` with `{"status":"ready"}`, and `/api/matches` with the demo. On each page use DevTools → Network → WS to check the upgrade and increasing ball sequences. Repeat the signup, prediction, replay, chat and Ask checks below. The Render origin is the proposed single contest link because the required paths are on the same host. The Vercel build is a separate static frontend. Repeat the [public load checks](BUILD_PLAN.md#public-deployment-checks) before claiming hosted results. Review [Render Free sleep and usage limits](https://render.com/docs/free) before relying on continuous operation.

## 5. Exercise the match locally

1. Use one server per stored match. Start with `pnpm dev` after migrations. With database and signing credentials the simulator starts writing immediately, even without a browser open. Health works with no credentials. The feed and signup then stay unavailable.
2. Open a guest window and a separate signed-in window. Verify that both windows show the score, two overs and the feature controls. In the guest window, select highlights, the AI commentary link and a delivery. Each should open the account dialog. Press Escape to dismiss it. Compare incoming ball sequences with `GET /api/matches/demo/balls?since=1`. Disconnect one tab briefly and watch it recover. Only signed-in fans can see chat messages, rankings and AI responses, or submit a prediction. Both windows can load score history. Click the down arrow and verify a third appears. Scroll to the bottom for one additional over, then use **Latest overs** to collapse. The API streams the complete requested interval.
3. In the signed-in window, choose a range, wait for the predicted over to finish and compare the seven-second result with the change in leaderboard points. Try sending the same pick twice through the API. Expect 409. A fan attempting manual simulation should receive 403.
4. Sign in to the second window too. With Gemini configured, send safe chat, verify it appears in the second tab, then test the five-per-ten-second window. If either Gemini setting is missing, the app shows read-only chat. The API returns 503 for messages it cannot check. Restart the backend after editing its environment and refresh the page. The configuration flag indicates whether a model client was created. It cannot confirm quota, valid credentials or provider uptime. Ask “Who is the top scorer?” and compare with bat runs only. Try voice on a browser with speech recognition and review the transcript before sending. Browser speech recognition may process audio through the browser provider.
5. Run `pnpm build` and `pnpm start` for offline verification at localhost:3000. Wait for a score and the service worker, switch the browser offline and reload. Check the last update timestamp, then go online and verify the sequence catches up. Only the shell and most recent public score are cached for offline use.

### Optional integration test with real PostgreSQL

Use a disposable database on 127.0.0.1. The test adds synthetic records, including a test admin and mock commentary. Never point this at a shared or hosted database. Use a fresh PowerShell terminal and close it when done so the temporary variables disappear.

```powershell
$env:DATABASE_URL = 'postgresql://postgres@127.0.0.1:5432/krikbuzz_test'
$env:TEST_DATABASE_URL = $env:DATABASE_URL
pnpm --filter backend db:migrate
pnpm test
$env:TEST_CLIENTS = '50'
$env:TEST_BATCH = '50'
pnpm --filter backend exec vitest run tests/live.test.ts --reporter=verbose
```

Substitute your own local test port and database name. With no `TEST_DATABASE_URL`, the real database test is skipped. The test increases connections in groups of `TEST_BATCH`, waits for all clients and then checks ten deliveries, replay and a full cycle. Set both counts equal to test a connection burst.

### Check browser reconnects

1. In a live tab, record the last ball's `seq` in the WebSocket messages. Set the browser network to Offline for about 40 seconds while the server continues to run.
2. Restore the network. Check that the next socket requests `since` equal to the recorded sequence. Compare the replay with `GET /api/matches/demo/balls?since=<seq>` through the last ball of the reconnect snapshot.
3. Pause **While you were away** and step through the balls. Verify the score after each, including any over change. New live balls should update the scoreboard without replacing the replay.
4. Repeat with Retry and with a same-tab offline reload, both as a guest and a signed-in fan. Offline reload requires the production service worker to have activated. Confirm sign-in recovers automatically after connectivity returns.

### Measure the automatic feed with Supabase

Start one local backend with the usual private Supabase settings. Wait until the match is live. Use a second terminal at the repository root for the following checks. Leave the server running and avoid builds or code edits that would restart the development server.

```sh
pnpm --filter backend exec tsx scripts/load-feed.ts 51 75
pnpm --filter backend exec tsx scripts/load-feed.ts 75 600
```

The arguments are total viewers and seconds. The script connects to loopback on port 3000 unless the shell sets `PORT`. It needs no database credentials. It opens sockets in groups of up to 50. One of the requested viewers disconnects halfway through for 5.5 seconds and resumes from its last sequence. The first command measures 50 continuous viewers plus one reconnect probe. The second measures 74 continuous viewers plus one reconnect probe.

All sequences are checked against HTTP history. Latency includes persistence and reception on the same machine. The script fails for missing, duplicate or reordered deliveries, unexpected disconnects, live latency above one second or gaps above three seconds. See [measured results](BUILD_PLAN.md#capacity-evidence).

The probe sends no predictions, simulated balls or chat. The server stores normal deliveries. These guest connections alone cannot start Gemini requests. Never point the write-based Vitest suite at Supabase.
