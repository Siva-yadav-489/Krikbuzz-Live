# Delivery and verification plan

The agreed features are implemented locally. All three migrations are on Supabase. Live Gemini smoke tests passed locally. Next, confirm the project quotas, deploy and test the public link. See [current status](README.md) and [the evaluator contract](CONTEST.md).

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
| 26 Dec afternoon | Mandatory release rehearsal | Run all contracts, failure cases and 50/150/250 workloads. Fix core defects first. Record the highest verified load. |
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
- [ ] Compare measured usage with the project's AI Studio quotas before deployment.
- [ ] Deploy Vercel and Render. Verify the frontend status and network requests on the public hosts.
- [x] At M1 add JWT validation, role checks, login and signup screens and cross-origin support. Apply the users migration.
- [x] Implement the simulator, admin trigger, replay, predictions, moderated chat, questions, AI cache, highlights, offline scorecard and voice input. Apply migration 0002.
- [ ] Verify hosted auth, protected routes, WebSocket origins, AI output, voice and the complete public load matrix.

### Gemini

1. On 25 Dec 2026, `gemini-3.5-flash-lite` passed the metadata lookup and two moderation requests. Check [active model limits](https://aistudio.google.com/rate-limit) for requests per minute, tokens per minute and requests per day. Record limits without credentials.
2. The screenshot shows free standard input/output for the displayed pricing row. It does not identify the model or establish project quotas. Check [pricing and data use](https://ai.google.dev/gemini-api/docs/pricing) before sending content. Send minimum relevant text, with no account identifiers, secrets or raw user records. Tell users about AI processing.
3. On 25 Dec the 18 latest completed innings averaged 126.9 deliveries. At 2.5 seconds per delivery, continuous viewing would use about 272 summary calls per day (34,560 / 126.9). This is a projection. With no connected viewers, summary calls drop to zero. On return the latest pending innings can use one call. The simulator still runs. With all 11 lines cached, commentary costs zero calls on repeat outcomes.
   - Estimate daily calls as messages passing local checks + new question classifications + viewed or resumed summaries + commentary misses and retries. Include local development if it shares the project. Check both peak requests per minute and daily totals. Allow room for chat bursts.
   - If the measured budget is too small, prioritize chat moderation. Consider generating optional summaries on explicit expansion. This would trade immediate G2 highlights for lower usage. Never publish unchecked messages to save requests.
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

**25 Dec 2026, short local runs only.** Windows loopback with local PostgreSQL 17 and a substitute model. For ten manually triggered deliveries per run, worst elapsed time from row timestamp to observing all clients was 112 ms at 50, 104 ms at 150 and 123 ms at 250. All sequences matched. The 250-client run joined in groups of 50 before scoring began. Two attempts to connect all 250 at once hit connection refusals even after changing the listener backlog. Restored the default. Cause unconfirmed. These timings include test polling. No public latency or sustained capacity claim.

Interpret the requested buffer as **100–200 additional concurrent viewers** above 50. Test 150 then 250 total. These are validation targets, never admission limits or demonstrated capacity.

| Stage | Workload | Status |
|---|---|---|
| Baseline | 50 sockets on the submitted URL | Unmeasured |
| Lower buffer | 150 sockets with the same feed | Unmeasured |
| Upper buffer | 250 sockets with the same feed | Unmeasured |

- Use an external load client against our deployment. Record release, URL, region, instance size, generator location, run duration and clock uncertainty. Synchronize clocks and timestamp each delivery at creation and receipt. Server send time alone cannot prove receipt.
- At each stage hold all clients for at least 10 minutes. Repeat with chat, prediction bursts, delayed AI and a reconnect wave. Track independent sequence histories against stored events. Separate offline replay time from live latency.
- Require every connected client to receive every live ball within 1,000 ms, zero missing, duplicated or reordered balls, no unintended disconnects, replay before live and demo gaps no longer than 3 seconds. Report worst case alongside p50/p95/p99. Any late pair fails the run. Treat uncertain timing as inconclusive.
- Record expected and observed deliveries, slowest replay, CPU, memory, event-loop delay, outbound queues, database latency and AI backlog. Investigate failures and rerun. Publish the highest passing workload and first failing condition, including any gaps in testing. Never extrapolate to 100,000 users.
