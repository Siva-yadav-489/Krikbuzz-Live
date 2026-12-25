# Krikbuzz-Live

A mobile cricket match centre in development for AccioJob India AI Open. A looping five-over match runs on Express and Supabase PostgreSQL. React renders the live score, predictions, standings, chat and match questions. Use Node.js 22.12+ and pnpm 10.19.0.

## Run locally

Run these commands from the repository root. The health route and offline tests work without cloud accounts. For the simulator and authentication, first [configure PostgreSQL and JWT signing](SETUP.md#authentication-setup).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:5173. **API connected** means the browser received exactly `{"status":"ok"}` from `/api/health`. Express listens on http://localhost:3000 by default. This check is independent of PostgreSQL and Gemini.

On a fresh checkout, copy [backend/.env.example](backend/.env.example) to `backend/.env` and [frontend/.env.example](frontend/.env.example) to `frontend/.env` when customizing them. Existing local values belong in the corresponding app file. The old root env file is no longer read.

- Change backend `PORT` and frontend `DEV_PROXY_TARGET` together. Leave `VITE_API_URL` empty to use the local proxy. Set it to a public backend origin for split hosting. `VITE_WS_URL` optionally overrides the socket origin.
- Use the exact frontend origin for backend `CLIENT_URL`, including protocol and port with no trailing slash. Restart development servers after changing env files.
- Keep credentials in backend settings only. Commit both examples, the lockfile and Drizzle migrations. Keep private env files, dependency directories and compiled output out of Git.

| Root command | What it does |
|---|---|
| `pnpm test` | Build shared contracts and run local Vitest checks |
| `pnpm lint` | Check both apps and the shared library |
| `pnpm typecheck` | Check the library, apps, tests, scripts and Drizzle config |
| `pnpm build` | Compile the library and both apps |
| `pnpm start` | After a full build, serve the UI and API together on port 3000 |

**Supabase verified on 25 Dec 2026.** Migrations 0000–0002 are applied. Check `GET /api/ready` for application database access. Starting a configured server writes live demo deliveries every 2.5 seconds. Use a disposable local database for tests and run one simulator per database. [Testing and setup](SETUP.md) explains how.

Open the scorecard without signing in. Choose **Sign in → Create account** to try predictions, chat and Ask. No hosted test logins have been seeded. Admin roles require a trusted database operator. Gemini requires two [private backend settings](SETUP.md#3-connect-gemini). Without them, score events have plain outcome labels, chat cannot publish, supported questions use deterministic answers and highlights are unavailable.

## Contest and progress

See the [requirements and submission checklist](CONTEST.md), [delivery and test plan](BUILD_PLAN.md), [architecture](ARCHITECTURE.md) and [decision log and file inventory](ENGINEERING.md). See the [design review](docs/bmad/gate-check.md) for the checks that remain before release.

Submit by 27 Dec 2026, 11:59 PM IST. Review operations at results on 11 Jan 2027 and keep the live link available through 31 Jan.

| Feature | Status |
|---|---|
| Phase 1 local foundation | Shared package, separate env, tests and PostgreSQL migration verified locally |
| Cloud setup | Supabase migration and connection verified. Vercel and Render configuration prepared. Gemini and public deployment checks pending |
| M1 | Signup, login, tab session, recovery and admin-only manual deliveries tested locally |
| M2–M4 | Live T5 demo, replay, native WebSockets, predictions and rankings implemented. [Local load evidence](BUILD_PLAN.md#capacity-evidence) |
| M5 | Match chat, rolling limit and moderation with fail-closed behavior. Live Gemini check pending |
| M6 | Reusable outcome commentary and current-innings questions. Model behavior tested with substitutes. Live Gemini check pending |
| M7 | Responsive interface, keyboard controls, status messages and recovery. Manual screen-reader review pending |
| G2 | Gemini selects three verified highlights per innings. Live check pending |
| PWA and voice | Offline scorecard tested locally. Voice input depends on browser support and consent. Real microphone test pending |
| G1 and wicket notifications | Out of scope |

## AI usage log

- Codex helped scaffold both apps and configure builds. Local lint, type checks, builds and HTTP checks verified the setup.
- Codex organized the supplied contest screenshots, checked public rules and documented the proposed design. Deployment and performance assumptions still need live tests.
- Codex compared workspace and testing options and documented the selected Supabase, Drizzle and Gemini setup. The plan reuses validated Gemini lines for identical outcomes. Confirm cache coverage, provider quotas and live behavior before claiming M6(a).
- Codex implemented the shared health contract, app factory, provider check scripts and tests. Tested migration repeatability using a disposable PostgreSQL 17 instance. No provider secrets or prompts were sent.
- Codex diagnosed the Supabase TLS trust error, added the public CA and checked that the hosted migration record matched the reviewed SQL.
- Codex implemented M1 and tested it with synthetic local accounts. SQL review caught an omitted enum before deployment. The corrected migration passed locally and its checksum matched the hosted record.
- Codex helped implement the simulator, replay, AI features, offline scorecard and UI. The [journal](ENGINEERING.md) records the tests, results and limitations.
- Runtime Gemini uses only delivery facts for commentary, candidate facts for highlights and submitted text for moderation and question classification. Scores, rankings and answer numbers come from application code. No actual Gemini generation has been verified.
