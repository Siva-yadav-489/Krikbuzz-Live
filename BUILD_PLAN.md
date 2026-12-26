# Delivery and verification plan

All mandatory features have local implementations. See the [M2 and M3 retest](#capacity-evidence) for Supabase results and the [original audit](#requirements-audit) for earlier failures. All three migrations are on Supabase. Public deployment and hosted verification remain open. See [current status](README.md) and [the evaluator contract](CONTEST.md).

## Requirements audit

**Local follow-up.** The table below records the starting problems. The [engineering journal](ENGINEERING.md#25-dec-2026--mandatory-checks-and-follow-up-fixes) covers the changes since then. The [ten-minute run](#capacity-evidence) passed with a dedicated writer. A later HTTP replay of 11,306 deliveries verified consecutive sequences, runs, wickets, legal balls, overs, run rates and 105 innings transitions across 52 game changes. All 11,306 had commentary. These results cover the local server connected to Supabase. Public testing and a human screen-reader check remain open.

25 Dec 2026 · Reviewed commit `e59ee7c` against [the contest brief](CONTEST.md). These checks cover local builds. Credit depends on the submitted public URL.

| Area | Evidence and limits |
|---|---|
| M1 | Signup, login, bearer verification, stored roles and fan denial passed. A disposable database test promoted a test user and verified admin simulation. The README still lacks a hosted test login. |
| M2 | Health returned exactly `{"status":"ok"}` and readiness passed. Checked 324 consecutive changes in stored totals, wickets, legal balls, overs and run rate in one replay sample. The looping simulator exceeded the three-second interval in both timed runs below. |
| M3 | All 50 clients received each sampled ball in order. Separate reconnects matched the missed sequences through the live boundary. Both runs missed the one-second target. |
| M4 | Duplicate submissions, lock, bucket scoring and persisted rankings have test coverage. Reproduced an early chase that offered over 2 but ended in over 1. Only played overs settle. A pick for a cancelled over can stay pending without feedback. The database snapshot contained zero unscored picks in prior innings. |
| M5 | The chat route rejects abuse with 422, enforces a rolling five attempts per ten seconds and fails closed with 503 when moderation is unavailable. Only `demo` is served. Unknown match IDs are rejected. The planned two-active-match test remains unrun. |
| M6(a) | Supabase had all 11 outcome lines. The 325-ball HTTP sample spanned every outcome and had no missing commentary. The first occurrence of an uncached outcome can show a plain label while generation runs or after a failure. |
| M6(b) | Current-innings questions use stored values and a supported set of phrasings. Tests cover top scorer, completed overs, refusals and model failure. See [prior real Gemini checks](ENGINEERING.md). This audit used a substitute model for integration tests. |
| M7 and engineering | Production build, type checking and lint passed. 47 regular tests passed. The additional database test passed separately at each client count. Edge showed no horizontal overflow at 320, 390, 768, 1024 and 1280 px. Keyboard opening, Escape and focus return passed for Ask. Manual screen-reader review remains open. |
| G2 | At the audit snapshot, 13 of 52 completed innings had a stored summary. All 13 contained exactly three entries. The snapshot spans earlier development and idle periods. It cannot establish a failure rate. Only the latest idle innings waits in memory. Failed summaries have no retry. |
| Offline scorecard | A production Edge reload offline retained the score and showed Offline. The app saves only the last ball, so the current over showed one of seven symbols. Cache the full current over or label the display as the last ball. |
| Voice Ask | A simulated speech result filled the question field. Real recognition, permission denial and device support remain unverified. |
| G1 and wicket push | Intentionally excluded. |

### Timed checks against the local server and Supabase

Two roughly one-minute runs used the automatic simulator, 50 simultaneous local WebSockets and a separate reconnect. Each latency measures the server's delivery timestamp to receipt on the same machine, including persistence and any initial catch-up. A client pair means one delivery to one client.

| Run | Balls | Late pairs over 1 s | Worst latency | Largest gap between ball timestamps | Missing or reordered balls |
|---|---:|---:|---:|---:|---:|
| With other local checks | 25 | 50 / 1,250 | 4,542 ms | 3,961 ms | 0 |
| Isolated repeat | 24 | 84 / 1,200 | 2,535 ms | 3,259 ms | 0 |

In the repeat, the first delivery reached clients 318–2,535 ms after creation. A later delivery reached them in 1,060–1,070 ms. At this revision every join read the latest sequence separately. The [follow-up](#capacity-evidence) measured the resulting database delays and tested the changes.

The disposable PostgreSQL integration test passed at 50, 150 and 250 clients in groups of 50 with ten manual deliveries per run. It excludes the remote database path and automatic cadence. Run the [public load matrix](#capacity-evidence) after addressing timing. No sustained public capacity has been established.

### Submission checks

GitHub reports a public repository created 21 Dec 2026 at 7:49 PM IST. Local commits span 22, 23 and 25 Dec at the reviewed revision. Preserve genuine history. The contest asks for work spread across five days. The path and credential-pattern review found no tracked private env files, dependencies, compiled directories or matching credentials. Repeat before submission.

Verify one public origin serving the page, HTTP routes and WebSocket upgrade. The Vercel config builds static assets only. Use the combined Render origin for evaluation as planned, then verify Vercel separately. Confirm test account access, Gemini quotas, uptime monitoring through 31 Jan and the final three-line submission. No deployment was performed during this review.

## Schedule and release criteria

The dates below preserve the original IST estimates. Continue through the work as soon as each dependency is ready. Finish each feature across database, API, UI and tests before marking it complete. Keep the [engineering journal](ENGINEERING.md) and README current in each change.

| Target | Deliverable | Evidence before moving on |
|---|---|---|
| 23 Dec evening | Local foundation and Supabase complete. | Local install, package builds, health and hosted migration passed. Gemini and deployment checks pending. |
| 24 Dec morning | M1 and database setup | Fresh migrations, signup/login UI and role tests pass. Seed safe demo accounts outside source control. |
| 24 Dec afternoon | M2 persisted simulation and mobile scorecard | Demo advances without viewers. Restart and replay reproduce scores with uninterrupted sequence numbering. |
| 24 Dec evening | M3 socket hub and reconnect UI | Prove the replay race test and 50-client baseline on the deployed link early. Fix routing or latency before adding more traffic. |
| 25 Dec morning | M4 prediction window, scoring and leaderboard | Two clients see ranks change. Concurrent submissions and restart retries cannot score twice. |
| 25 Dec afternoon | M6(a) Gemini outcome cache and delivery feed | First unseen outcome generates a line. Repeats and restarts reuse it. Verify live score latency during provider failure. |
| 25 Dec evening | M5 moderated fan chat | Prove match isolation, 422 rejection and rolling limit with real clients. |
| 26 Dec morning | M6(b) grounded questions and M7 review | Demonstrate stored answers and refusals. Exercise mobile loading, failure, reconnect and accessibility states. |
| 26 Dec afternoon | Mandatory release rehearsal | Run all contracts, failure cases and 50/75 workloads. Fix core defects first. Record the highest verified load. |
| 26 Dec evening | G2 only after M1–M7 pass live | Exactly three grounded highlights appear once per innings. Check remaining Gemini quota and rerun baseline. |
| 27 Dec | Final release and walkthrough | Optional offline scorecard then voice only if time remains. Freeze scope, verify links in incognito, rehearse and submit well before 11:59 PM. |

If a provider is unavailable, continue with deterministic test doubles and record the missing live check. A mock never counts as live evidence. Cut optional features first. Preserve time to submit even if an item remains incomplete.

## Setup walkthrough

Follow the [Phase 1 setup walkthrough](SETUP.md) for Supabase, Drizzle, Vitest, Gemini and deployment. The [engineering journal](ENGINEERING.md) records verified results.

- [x] Register the shared workspace, build before app watchers, split env files, lint and type-check the new code.
- [x] Run automated tests, both deployment builds, the local development proxy and the Express production shell.
- [x] Generate and inspect the namespace migration. Apply twice and check it through Drizzle on disposable PostgreSQL 17.
- [x] Apply `0000_app_schema` on Supabase and verify the namespace and Drizzle migration history.
- [x] Connect Gemini and verify Fan Chat moderation with real requests.
- [x] Test live commentary, questions and highlights using Gemini 3.5 Flash-Lite.
- [x] Compare the supplied AI Studio usage snapshot with project quotas. Recheck the live dashboard before deployment.
- [ ] Deploy Vercel and Render. Verify the frontend status and network requests on the public hosts.
- [x] At M1 add JWT validation, role checks, login and signup screens and cross-origin support. Apply the users migration.
- [x] Implement the simulator, admin trigger, replay, predictions, moderated chat, questions, AI cache, highlights, offline scorecard and voice input. Apply migration 0002.
- [ ] Verify hosted auth, protected routes, WebSocket origins, AI output, voice and the complete public load matrix.

### Gemini

1. The participant's AI Studio screenshot for Gemini 3.5 Flash Lite showed 7 of 15 requests per minute, 1.07K of 250K tokens per minute and 45 of 500 requests per day. That left 455 daily calls at the time of capture. Check [active limits](https://aistudio.google.com/rate-limit) again before release.
2. The server counts attempted requests in rolling one-minute and 24-hour windows. It pauses optional summaries once total use reaches 8 in a minute or 325 in a day. At 10 or 400 it also pauses new commentary and question classification calls. Chat can use the full 15 and 500. Direct scorecard questions always use stored facts. New conversational paraphrases require model confirmation. Chat fails closed when moderation is unavailable. Tokens, other applications and previous server processes are outside these counters. Provider limits still apply. Send minimum relevant text and keep account details out of prompts.
3. An earlier sample of 18 innings averaged 126.9 deliveries. At 2.5 seconds per delivery, continuous signed-in viewing projects about 272 summary calls per day (34,560 / 126.9). That leaves about 228 of 500 calls for other features before retries. Without a verified member socket, background generation pauses and no new summary jobs are queued. Guest-only traffic spends no Gemini quota. The simulator still runs. With all 11 lines cached, repeat commentary costs zero calls. Seventy-five viewers do not multiply commentary or summary calls. Seventy-five different chat messages could exhaust a minute's quota.
4. [Gemini quotas apply per project](https://ai.google.dev/gemini-api/docs/rate-limits). Rotate exposed or expiring credentials for security. Changing keys in the same project adds no quota. If usage approaches limits, reduce repeated work, defer optional G2 and assess a supported free model against the same tests before switching.

## Feature acceptance tests

1. **Deployment first.** Publish the shell on Vercel and Express on Render. Confirm the final public hostname can route HTTP and upgrade a real WebSocket at the required paths as soon as M3 exists. Keep a repeatable smoke test. Never assume the development proxy runs in production.
2. **M1.** Persist users, hash passwords with a maintained library, issue bearer tokens and enforce roles in Express. Test duplicate email, invalid credentials, missing or invalid token, fake admin fields on signup, fan denial and admin success. Keep real admin credentials private.
3. **M2.** Generate deliveries on the server even without viewers. Aim for 2.5 seconds between balls to leave timing margin. Persist before publishing. Test consecutive wides and no-balls, extras, wickets, zero legal balls, over rollover, innings changes, restarts and multiple demo loops. Compute overs with quotient and remainder by six. Run rate is runs × 6 / legal deliveries with an explicit zero-ball display. Compare reconstructed and live scores after each event. Check the 120-legal-ball limit and five-bowler rotation. Verify the two latest over groups, then load history one over at a time across innings and game boundaries.
4. **M3.** Test two matches for isolation, then run the load matrix below. Disconnect after sequence 40, generate 41–44, reconnect with 40 and inject 45 during replay. Both HTTP catch-up and socket clients must agree on the ordered history. Test reconnect across a demo restart and an up-to-date cursor. Never drop history to limit response size.
5. **M4.** Serialize the first delivery and prediction lock against the same over. Even an illegal opening delivery starts the over. Race two submissions, repeat after lock and retry scoring after restart. Check totals of 0, 5, 6, 10 and 11 including extras. Show updated ranks in two browsers. Confirm the submitting tab shows actual runs, bucket and awarded points for seven seconds and allows early dismissal. Working interpretation of “next” is either adjacent bucket for 3 points, distant bucket 0. Confirm if clarified.
6. **M5.** Test two fans and two matches. Permit five messages in a rolling ten seconds per fan, reject the sixth (proposed 429), then verify expiry. Moderate before saving or broadcasting. Verify abusive content returns 422 and never appears in another tab. Simulate provider failure and show a retryable error without publishing unchecked text.
7. **M6(a).** Follow the [outcome cache design](ARCHITECTURE.md#commentary-on-every-ball-with-gemini-reuse). Send three identical unseen outcomes concurrently. Expect one successful generation in the absence of retries and three linked lines. Restart and repeat with zero additional calls. Contrast four byes and a boundary. Test malformed output, 429s, timeouts, out-of-order updates and worker crashes. Count missing lines after recovery and disclose any gap.
8. **M6(b).** Test top scorer against a fixed scorecard, ties, unknown players, empty data, unsupported forecasts and prompts requesting invented statistics. Verify every number against the same stored snapshot. Refuse when evidence is missing.
9. **M7 and engineering.** Check each feature as it lands. Rehearse on narrow and wide screens, keyboard only and a screen reader. Verify visible focus, labels, polite score announcements, loading, empty, error and reconnect states. Run lint, typecheck, build, unit and contract suites and repeat on the deployed release.
10. **G2 then optional bonuses.** Reuse M6(a)'s queue. Trigger once per completed innings, validate three highlights against stored events and deduplicate retries. For PWA, test offline reload with a dated last-known score and catch up on reconnect. For voice, test permission denial and keep typed questions available.

## Public link and availability

Use the repository root for both builds. Run `pnpm install --frozen-lockfile` and verify the standalone builds from clean checkouts. The trailing dots [include workspace dependencies](https://pnpm.io/10.x/filtering).

| Target | Build | Output or start |
|---|---|---|
| Vercel frontend | `pnpm --filter frontend... run build` | `frontend/dist` |
| Render Node service | `pnpm build` | `cd backend && exec node dist/index.js --production` |

Keep the compiled shared package available to Node. Trigger both deployments on shared contract, workspace or lockfile changes. Check redirects, static assets, exact health JSON and a real `/ws?matchId=demo&since=0` upgrade on the intended submission hostname. The planned submission origin is Render because it serves the page, API and socket on the same host. Keep Vercel as a separate frontend deployment. Verify the actual submitted URL after every change.

### Free-tier operations and retention

- **From launch** — Use a single [Render Free](https://render.com/docs/free) service. Configure the planned external cron service to request `GET /api/health` every 10 minutes and alert on failure. Confirm the provider permits this use. Health probes never start simulation or generation. Free instances can sleep after 15 idle minutes. Monitor restarts, workspace hours, missed ticks and cold starts. A health response alone does not prove the stream is advancing.
- **Daily** — At 2.5 seconds per ball expect 34,560 deliveries daily, 518,400 in 15 days and 691,200 in 20. Check the [Supabase Free database allowance](https://supabase.com/pricing) of 500 MB against actual usage including indexes. Record database growth, bandwidth, cache hit rate, unresolved commentary and Gemini usage by feature. Forecast days remaining using recent growth. Act early if capacity could run out before cleanup.
- **Days 15–20 after launch** — Review manually or use a script with a dry run. List tables, cutoff, row counts and estimated savings. Back up and verify a restore. Delete expired diagnostics, completed job records no longer needed and isolated test data in small batches. Keep active jobs, users, chat, predictions, sequence counters and referenced commentary intact. Check actual usage again.
- **If delivery storage must be reclaimed** — Archive closed cycles in a compact durable store first. Verify sequence counts and checksums. Read archived and current history together through both replay paths, including a cursor spanning the boundary. Only remove redundant database copies after equivalence and recovery tests pass. Never silently truncate `since` to a 15–20 day window. Until archive reads are implemented, keep original deliveries.
- **Through 11 Jan 2027** — Prioritize uninterrupted evaluation. Review usage before trial expiry and again at results. Retest the public link, sign-in, replay and AI features after maintenance.
- **12–31 Jan** — Keep the same link operational for interviews. A 30-day trial beginning in December needs a continuity plan before expiry. Prefer free tiers. Document any provider change and verify it before switching.

## Capacity evidence

### Ten-minute local check at the revised 75-viewer target

The test uses 74 uninterrupted sockets and one viewer who disconnects for 5.5 seconds at halfway, then resumes from the last received sequence. Only the uninterrupted sockets enter latency statistics. Every sequence, including the returning viewer's full history, is checked against HTTP replay.

With one shared pool the simulator produced 239 balls. The largest gap between creation timestamps was 2,516 ms. Two balls reached every continuously connected viewer late, affecting 148 of 17,686 receipts. Worst latency was 1,497 ms and the largest receipt interval was 3,841 ms. Replay stayed ordered. This failed the timing gate. We reserved one of five PostgreSQL connections for writes to prevent other requests from borrowing the warm connection. These timings alone do not identify the cause of either individual slow write.

**Retest with the dedicated writer.** All 17,686 timed receipts for 239 balls arrived within one second. The returning viewer received 120 events from reconnect through live play in the expected order. Both innings that finished during the run had three highlights each and no pending marker remained. A shorter run after the prediction lock, replay and quota changes held 50 uninterrupted connections and one reconnect probe. Both runs had zero missing, duplicate or reordered sequences and zero unexpected disconnects.

| Viewers and duration | Timed receipts | Median | p95 | p99 | Worst | Late | Max creation gap | Max receipt gap | Events after reconnect |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 75 for 600 s | 17,686 | 160 ms | 220 ms | 321 ms | 583 ms | 0 | 2,522 ms | 2,933 ms | 120 |
| 51 for 75 s | 1,500 | 154 ms | 214 ms | 243 ms | 244 ms | 0 | 2,516 ms | 2,577 ms | 15 |
| 75 for 90 s | 2,664 | 155 ms | 204 ms | 213 ms | 219 ms | 0 | 2,514 ms | 2,569 ms | 19 |

The final 90-second check ran after fixing the concurrent early-finish prediction case. It covered 36 live balls and ordered reconnect. The separate disposable PostgreSQL test forced a prediction to overlap a winning ball. The short Supabase run did not measure that specific race.

The longest observed receipt gap left just 67 ms under three seconds. Repeat on the submitted URL with actual network latency and mixed activity. The load generator exercised viewers, not concurrent Gemini calls.

### Earlier short Supabase retest after the first M2 and M3 changes

25 Dec 2026 · The local Windows server and load generator shared a clock. The database was the configured remote Supabase project. The demo advanced on its normal 2.5-second timer. The five-connection database pool, simulator interval and public payload stayed unchanged.

Before the change a warm database read took 156–160 ms. In a separate 50-socket test, the handshakes took 68 ms but the last of 50 individual latest-ball reads took 2,477 ms. A read queued behind those joins took 2,496 ms. The old write path needed five network trips for a typical ball and up to seven at over end. A read-only five-trip probe took 781–856 ms. That measures the cost of the round trips, not the cause of every earlier outlier.

After the change, live joins use the latest published sequence, overlapping replay reads are shared and most deliveries need one database round trip. The original 50-client probe received 1,250 of 1,250 events with a maximum latency of 196 ms. The first-to-last client spread peaked at 9 ms. Its reconnect matched all 21 expected deliveries through live play.

A separate check of the compiled hub counted one shared latest-ball query for 50 joins before the first publish, then zero for 50 joins at the published cursor. An unrelated read took 1,107 ms during startup and 157 ms after publication. A cold connection can still exceed one second. Replaying sequences 5,923–6,003 verified 80 consecutive changes in runs, wickets and legal balls across 12 over endings.

The original load test held each group for 65 seconds. One extra subscriber started halfway through from the original cursor. The [current test](SETUP.md#measure-the-automatic-feed-with-supabase) counts the reconnecting viewer within the total. All measurements below are in milliseconds. Live receipt latency starts at the delivery timestamp before the write. Replay verification uses the stored sequences separately.

| Viewers | Balls | Receipts | p50 | p95 | p99 | Worst | Late | Max creation gap | Max receipt gap |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 50 | 26 | 1,300 | 160 | 180 | 184 | 185 | 0 | 2,513 | 2,532 |
| 150 | 26 | 3,900 | 149 | 167 | 171 | 172 | 0 | 2,515 | 2,529 |
| 250 | 26 | 6,500 | 158 | 199 | 236 | 241 | 0 | 2,512 | 2,576 |

All 11,700 live receipts were on time. The three reconnect probes matched HTTP history through the live boundary, with 26, 26 and 27 events respectively. The last probe included one delivery from the connection setup period. There were no missing, duplicate or reordered sequences or unexpected disconnects. The 44 backend and six frontend tests also passed with disposable PostgreSQL.

The highest tested load was 250 viewers connected in batches of 50. These short checks used the remote database and local sockets. Connection bursts, sustained traffic, public network latency and mixed workloads still need testing on the deployment.

### Earlier disposable database checks

**25 Dec 2026, short local runs only.** Windows loopback with local PostgreSQL 17 and a substitute model. For ten manually triggered deliveries per run, worst elapsed time from row timestamp to observing all clients was 112 ms at 50, 104 ms at 150 and 123 ms at 250. All sequences matched. The 250-client run joined in groups of 50 before scoring began. Two attempts to connect all 250 at once hit connection refusals even after changing the listener backlog. Restored the default. Cause unconfirmed. These timings include test polling. No public latency or sustained capacity claim.

### Public deployment checks

Test 50 concurrent viewers for the contest and 75 for headroom. The revised target allows 25 additional viewers. The application does not enforce a viewer cap.

| Stage | Workload | Status |
|---|---|---|
| Baseline | 50 sockets on the submitted URL | Unmeasured |
| Headroom | 75 sockets with the same feed | Unmeasured |

- Use an external load client against our deployment. Record release, URL, region, instance size, generator location, run duration and clock uncertainty. Synchronize clocks and timestamp each delivery at creation and receipt. Server send time alone cannot prove receipt.
- At each stage hold all clients for at least 10 minutes. Repeat with chat, prediction bursts, delayed AI and a reconnect wave. Track independent sequence histories against stored events. Separate offline replay time from live latency.
- Require every connected client to receive every live ball within 1,000 ms, zero missing, duplicated or reordered balls, no unintended disconnects, replay before live and demo gaps no longer than 3 seconds. Report worst case alongside p50/p95/p99. Any late pair fails the run. Treat uncertain timing as inconclusive.
- Record expected and observed deliveries, slowest replay, CPU, memory, event-loop delay, outbound queues, database latency and AI backlog. Investigate failures and rerun. Publish the highest passing workload and first failing condition, including any gaps in testing. Never extrapolate to 100,000 users.
