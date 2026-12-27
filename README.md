# Krikbuzz-Live

A mobile cricket match centre for AccioJob India AI Open. A looping T20 simulation runs on Express and Supabase PostgreSQL. React renders the live score, predictions, standings, chat and match questions.

[Open the Render demo](https://krikbuzz-live-fi0q.onrender.com/) · [Test logins](#test-logins) · [HTTP and WebSocket contract](CONTEST.md#evaluator-contract) · [Feature status](#feature-status) · [AI usage log](#ai-usage-log)

## Run locally

Use Node.js 22.12+ and pnpm 10.19.0. Run `pnpm install --frozen-lockfile` from the repository root. The health route and offline tests work without cloud accounts.

For the full app, copy the environment templates below, set `DATABASE_URL` to a development PostgreSQL database and configure [JWT signing](SETUP.md#authentication-setup) in `backend/.env`. Add [Gemini settings](SETUP.md#3-connect-gemini) for AI features. Then run the following from the repository root.

```sh
pnpm --filter backend db:migrate
pnpm --filter backend db:check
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

**Supabase verified on 25 Dec 2026.** Migrations 0000–0002 are applied. Check `GET /api/ready` for application database access. Starting a configured server writes live demo deliveries on a 2.5-second target interval, including database work. Use a disposable local database for tests.

Local development and local production previews run a separate simulation from Render. Both expose `demo` in the API, so scores, predictions and chat can differ between the two sites. Run only one simulator for each stored match. [Setup](SETUP.md) explains which data is shared.

The demo uses the [starting XIs from the 31 May 2026 IPL final](https://www.tribuneindia.com/news/sports/ipl-2026-royal-challengers-bengaluru-wins-toss-opts-to-field-vs-gujarat-titans-in-final/amp). Gujarat Titans bat first against Royal Challengers Bengaluru. The simulation generates its own deliveries and scores.

Guests see the full match layout and can follow the live score, read delivery outcomes and browse older overs. Select **Innings highlights**, **Sign in for AI commentary** or a delivery to open the account dialog. Predictions, fan chat, standings and Ask AI also prompt for sign-in when used. Choose **Sign in → Create account** to join.

Once signed in, expand **Innings highlights** below the scorecard to see the most recently completed innings. During the first innings of a new game, the last chase is labeled **Previous game**. The panel stays hidden if the relevant summary is missing or still processing.

The current and previous overs are visible by default. Select **Load previous over** to enable infinite scroll and **Latest overs** to return to the live view. When you pick a range, all three options lock for that over. A checkmark confirms the saved range. When the predicted over begins, the card keeps your pick visible and opens the next prediction. After a predicted over ends, a seven-second notice shows the pick, actual runs and points.

Expand **Fan chat** or **Leaderboard** on smaller screens. Scroll up in chat to read earlier messages and select **Latest** to resume following. Open **Ask AI the match** at the bottom right on desktop or bottom centre on mobile for typed or voice questions. Escape closes it. A blue sparkle before a commentary line identifies AI text.

After a connection drops, **While you were away** replays missed deliveries in order below the scorecard. Pause, step through individual balls, replay them or dismiss the panel. The live score and prediction window keep updating. Retry and a reload in the same tab resume from the last confirmed ball. A fresh tab starts at the current score.

## Test logins

**Try the app without a shared password.** Open the [demo](https://krikbuzz-live-fi0q.onrender.com/), choose **Sign in → Create account**, enter a name, a unique email and a password of 8–128 characters. Sign out, then sign in with those details. All new accounts are fans. Try a prediction or ask “Who is the top scorer?” after a few deliveries.

| Seeded demo account | What to verify |
|---|---|
| Fan · `fan@krikbuzz.example` | Can access member features. A request to `POST /api/matches/demo/simulate` returns 403. |
| Admin · `admin@krikbuzz.example` | Can trigger one delivery through the same endpoint. Expect 200, or 409 if a delivery is already in progress. |

The seeded accounts use private passwords and exist only in the configured demo database. To check both roles locally without credentials or changing the live match, run `pnpm test`. The [authorization tests](backend/tests/auth.test.ts) use isolated accounts. See [authentication setup](SETUP.md#authentication-setup) for the bearer token flow.

Guest visits and public score sockets start zero Gemini calls. Background generation needs a connected, signed-in viewer. Calls already in progress may finish after sign-out. Gemini requires two [private backend settings](SETUP.md#3-connect-gemini). Without them, new outcomes show plain labels, fan chat is read-only, supported questions use stored facts and new highlights wait for the model.

## Feature status

See the [requirements and submission checklist](CONTEST.md), [requirements audit and test plan](BUILD_PLAN.md#requirements-audit), [architecture](ARCHITECTURE.md) and [decision log and file inventory](ENGINEERING.md). The [design review](docs/bmad/gate-check.md) covers the original plan.

Submit by 27 Dec 2026, 11:59 PM IST. Review operations at results on 11 Jan 2027 and keep the live link available through 31 Jan.

| Feature | Status |
|---|---|
| Phase 1 local foundation | Shared package, separate env, tests and PostgreSQL migration verified locally |
| Hosting | Render serves the compiled React app, API and WebSocket on one origin. Vercel is optional. The latest reconnect changes still need a hosted check after restart. |
| M1 | Signup, login, tab session, recovery and admin-only manual deliveries tested locally |
| M2–M3 | Sequenced scorecard, live delivery and ordered replay implemented. The [ten-minute Supabase run](BUILD_PLAN.md#capacity-evidence) passed locally with 74 continuous viewers and one reconnect. Worst timed receipt was 583 ms. |
| M4 | One pick per fan per over, server-side locking, scoring and live standings implemented. Unplayed predictions settle for zero when an innings ends early. |
| M5 | Chat enforces five attempts per ten seconds. Live Gemini moderation passed a local smoke test. Two WebSocket clients received only the approved message. |
| M6 | Signed-in viewers get asynchronous commentary cached by outcome. A new outcome may show only its label until generation succeeds. Ask uses recorded facts for questions such as “How many runs in the last over?” See [Gemini budget](BUILD_PLAN.md#gemini). |
| M7 | Responsive interface, keyboard controls, status messages and recovery. Manual screen-reader review pending |
| G2 | Gemini selects three verified highlights for the last completed innings. Guest-only endings skip generation. Missing summaries leave the panel hidden |
| PWA and voice | Offline reload restored both recent over groups locally. The participant confirmed live voice input on their device. Keyboard entry remains available if speech recognition is denied or unavailable |
| G1 and wicket notifications | Out of scope |

## AI usage log

- Codex helped diagnose repeated socket disconnects, separate local and hosted match writes and add ordered replay controls. Local checks covered interrupted replay and concurrent simulator isolation.

- Codex separated guest scores from signed-in match features and checked the quota gates with synthetic model responses. See the [guest and member verification](ENGINEERING.md#26-dec-2026--guest-scores-and-authenticated-ai).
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
- Codex measured database delays, reduced round trips per delivery and shared overlapping replay reads. [Run the feed checks](SETUP.md#measure-the-automatic-feed-with-supabase) against the automatic simulator.
- Codex corrected historical innings endings and early prediction settlement, added Gemini request limits and checked moderation with synthetic text. A live model check exposed a false refusal. Direct scorecard questions now use zero model requests. Gemini confirms supported paraphrases such as “What happened in the last over?” The [verification log](ENGINEERING.md#25-dec-2026--replay-and-ask-regression-checks) records the trade-offs.
- Codex traced a stale summary on Render and added checks for missing summaries, late results and replay across games. See the [highlights fix](ENGINEERING.md#27-dec-2026--match-highlights-to-the-scorecard).
