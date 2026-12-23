# Krikbuzz-Live

A mobile cricket match centre in development for AccioJob India AI Open. Phase 1 provides a React frontend, an Express health endpoint and a shared TypeScript contract. Use Node.js 22.12+ and pnpm 10.19.0.

## Run locally

From the repository root, run the following commands. No cloud accounts are required.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:5173. **API connected** means the browser received exactly `{"status":"ok"}` from `/api/health`. Express listens on http://localhost:3000 by default. This check is independent of PostgreSQL and Gemini.

Both apps work with defaults. On a fresh checkout, copy [backend/.env.example](backend/.env.example) to `backend/.env` and [frontend/.env.example](frontend/.env.example) to `frontend/.env` when customizing them. Existing local values belong in the corresponding app file. The old root env file is no longer read.

- Change backend `PORT` and frontend `DEV_PROXY_TARGET` together. Leave `VITE_API_URL` empty to use the local proxy. Set it to a public backend origin for split hosting. `VITE_WS_URL` is reserved for M3.
- Use the exact frontend origin for backend `CLIENT_URL`, including protocol and port with no trailing slash. Restart development servers after changing env files.
- Keep credentials in backend settings only. Commit both examples, the lockfile and Drizzle migrations. Keep private env files, dependency directories and compiled output out of Git.

| Root command | What it does |
|---|---|
| `pnpm test` | Build shared contracts and run local Vitest checks |
| `pnpm lint` | Check both apps and the shared library |
| `pnpm typecheck` | Check the library, apps, tests, scripts and Drizzle config |
| `pnpm build` | Compile the library and both apps |
| `pnpm start` | After a full build, serve the UI and API together on port 3000 |

**Supabase verified on 23 Dec 2026.** The configured database has the initial `krikbuzz` namespace. Run `pnpm --filter backend db:check` to verify connectivity without changing data. See [setup](SETUP.md) for migration, Gemini and deployment instructions.

## Contest and progress

See the [requirements and submission checklist](CONTEST.md), [delivery and test plan](BUILD_PLAN.md), [architecture](ARCHITECTURE.md) and [decision log and file inventory](ENGINEERING.md). Update these with each feature or fix.

Submit by 27 Dec 2026, 11:59 PM IST. Review operations at results on 11 Jan 2027 and keep the live link available through 31 Jan.

| Feature | Status |
|---|---|
| Phase 1 local foundation | Shared package, separate env, tests and PostgreSQL migration verified locally |
| Cloud setup | Supabase migration and connection verified. Vercel and Render configuration prepared. Gemini and public deployment checks pending |
| M1–M7 and deployed contract tests | Pending. No test accounts or live URL yet. |
| G2 | Planned after mandatory verification |
| Offline scorecard and voice questions | Conditional on time |
| G1 and wicket notifications | Out of scope |

## AI usage log

- Codex helped scaffold both apps and configure builds. Local lint, type checks, builds and HTTP checks verified the setup.
- Codex organized the supplied contest screenshots, checked public rules and documented the proposed design. Deployment and performance assumptions still need live tests.
- Codex compared workspace and testing options and documented the selected Supabase, Drizzle and Gemini setup. The plan reuses validated Gemini lines for identical outcomes. Confirm cache coverage, provider quotas and live behavior before claiming M6(a).
- Codex implemented the shared health contract, app factory, provider check scripts and tests. Tested migration repeatability using a disposable PostgreSQL 17 instance. No provider secrets or prompts were sent.
- No runtime AI integration exists yet. Record future tool or model use, purpose, checks and limitations here.
- Codex diagnosed the Supabase TLS trust error, added the public CA and checked that the hosted migration record matched the reviewed SQL.
