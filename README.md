# Krikbuzz-Live

A mobile cricket match centre in development for AccioJob India AI Open. A looping T20 simulation runs on Express and Supabase PostgreSQL. React renders the live score, predictions, standings, chat and match questions. Use Node.js 22.12+ and pnpm 10.19.0.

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

**Supabase verified on 25 Dec 2026.** Migrations 0000–0002 are applied. Check `GET /api/ready` for application database access. Starting a configured server writes live demo deliveries on a 2.5-second target interval, including database work. Use a disposable local database for tests and run one simulator per database. [Testing and setup](SETUP.md) explains how.

The demo uses the [starting XIs from the 31 May 2026 IPL final](https://www.tribuneindia.com/news/sports/ipl-2026-royal-challengers-bengaluru-wins-toss-opts-to-field-vs-gujarat-titans-in-final/amp). Gujarat Titans bat first against Royal Challengers Bengaluru. The simulation generates its own deliveries and scores.

Open the scorecard without signing in. Expand **Innings highlights** just below it to see the latest available summary. The current and previous overs are visible by default. Select **Load previous over** to enable infinite scroll and **Latest overs** to return to the live view. When you pick a range, all three options lock for that over. A checkmark confirms the saved range. When the predicted over begins, the card keeps your pick visible and opens the next prediction. After a predicted over ends, a seven-second notice shows the pick, actual runs and points.

Choose **Sign in → Create account** to try predictions, chat and Ask. Expand **Fan chat** or **Leaderboard** on smaller screens. Scroll up in chat to read earlier messages and select **Latest** to resume following. Open **Ask AI the match** at the bottom right on desktop or bottom centre on mobile for typed or voice questions. Escape closes it. A blue sparkle before a commentary line identifies AI text.

No hosted test logins have been seeded. Admin roles require a trusted database operator. Gemini requires two [private backend settings](SETUP.md#3-connect-gemini). Without them, score events have plain outcome labels, fan chat is read-only, supported questions use deterministic answers and highlights are unavailable.

## Contest and progress

See the [requirements and submission checklist](CONTEST.md), [delivery and test plan](BUILD_PLAN.md), [architecture](ARCHITECTURE.md) and [decision log and file inventory](ENGINEERING.md). See the [design review](docs/bmad/gate-check.md) for the checks that remain before release.

Submit by 27 Dec 2026, 11:59 PM IST. Review operations at results on 11 Jan 2027 and keep the live link available through 31 Jan.

| Feature | Status |
|---|---|
| Phase 1 local foundation | Shared package, separate env, tests and PostgreSQL migration verified locally |
| Cloud setup | Supabase and Gemini access verified locally. Vercel and Render configuration prepared. Public deployment checks pending |
| M1 | Signup, login, tab session, recovery and admin-only manual deliveries tested locally |
| M2–M4 | Live GT v RCB simulation, replay, native WebSockets, predictions and rankings implemented. [Local load evidence](BUILD_PLAN.md#capacity-evidence) |
| M5 | Live Gemini moderation passed a local smoke test. Two WebSocket clients received only the approved message. Public verification pending |
| M6 | Real Gemini commentary and current-innings questions tested locally. Try “Who is the top scorer?” or “What’s the score in the last over?” |
| M7 | Responsive interface, keyboard controls, status messages and recovery. Manual screen-reader review pending |
| G2 | Real Gemini selected three verified highlights. During idle periods only the newest completed innings is queued for returning viewers |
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
- Runtime Gemini uses only delivery facts for commentary, candidate facts for highlights and submitted text for moderation and question classification. Scores, rankings and answer numbers come from application code. Codex verified moderation with two synthetic messages using Gemini 3.5 Flash-Lite. See the [test record](ENGINEERING.md#25-dec-2026--live-fan-chat-moderation).
- Codex updated the demo rosters, corrected timer drift and implemented over history and prediction feedback. Browser checks used the running feed and a separate local database with test accounts.
- Codex added the prediction lock and read-only chat state. Browser checks covered saved and rejected picks and missing moderation settings. Provider tests used a substitute for Gemini.
- Codex reproduced the two Ask refusals and fixed quote handling, last-over scoring and repeated commentary requests. Real Gemini checks covered both questions, commentary and highlights. See [quota estimates and limits](BUILD_PLAN.md#gemini).
- Codex redesigned the match centre and tested the compact layout, internal chat scrolling and floating Ask panel in Edge. Interaction tests used synthetic browser responses.
