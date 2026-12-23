# Krikbuzz Live | AccioJob India AI Open, Round 2

Full Stack Developer · Build level · Solo

**Submission deadline — Sunday 27 Dec 2026, 11:59 PM IST.** Use the date confirmed by the participant and shown in the [candidate dashboard](https://placement.acciojob.com/aiopen/) and FAQ. The [public rules](https://acciojob.com/aiopen/rules#build) showed 26 Dec. Aim to finish mandatory checks on the 26th and leave the 27th for final verification and submission. Late work receives no credit.

Source map for the eight supplied screenshots — 1 covers the round, 2 the system, 3 the test contract, 4 the features, 5 scoring, 6 submission, 7 the FAQ and 8 public rules. The requirements below come from those sources. [Build plan](BUILD_PLAN.md) records our choices and assumptions separately.

## What earns credit

Each item scores independently. Mandatory functionality must work on the submitted live link. Project score = min(100, core + bonus), with 100 core points and up to 30 bonus. Final weighting is 50% project and 50% AI walkthrough, ranked within Build. No per-bonus or G1/G2 points are specified.

| Area | Points | Evidence the evaluator should see |
|---|---:|---|
| M1 Authentication | 10 | Secure signup and login. Server enforces fan and admin roles, including admin-only simulation. |
| M2 Live feed and model | 12 | Persist every delivery with sequence. Replay reproduces runs, wickets, overs counting only legal balls, and run rate after each ball. |
| M3 Realtime | 20 | On the live link, every ball reaches all 50 connected clients within one second. Reconnect with the last sequence and replay all missed deliveries in order before new ones. |
| M4 Predictions | 15 | One next-over prediction per fan per over before it starts. Lock at start, score after completion, update the live leaderboard. Award 10 for correct and 3 for the next bucket. |
| M5 Fan chat | 10 | Realtime chat isolated by match. Limit to 5 messages per 10 seconds. AI blocks abuse with HTTP 422. |
| M6 AI | 18 | (a) One AI commentary line per delivery using only that ball's data, without slowing delivery. (b) Ask the match uses stored facts, gives accurate numbers and refuses unsupported questions. |
| Engineering including M7 | 15 | Contract and unit tests, documentation, meaningful commits, mobile-first responsive UI, loading, empty and error states, keyboard and screen-reader basics. |

Build a continuously looping simulator for match ID `demo` with at least one delivery every 3 seconds. Persist users, deliveries, predictions and chat. Provide a mobile scoreboard, delivery feed, predictions, rankings, chat and Ask the match. Use WebSockets for ball distribution and an LLM for commentary, questions and moderation. The stack is open.

## Evaluator contract

Preserve spelling, case, HTTP verbs and JSON keys. Use `Authorization: Bearer <token>` for authenticated HTTP calls. The brief leaves some response bodies unspecified.

| Method and path | Input and required result |
|---|---|
| `GET /api/health` | Exactly `{"status":"ok"}` |
| `POST /api/auth/signup` | `{email,password,name}` → `{token,user}` |
| `POST /api/auth/login` | `{email,password}` → `{token,user}` |
| `GET /api/matches` | Match listing including `demo` |
| `GET /api/matches/:id/balls?since=<seq>` | `{"balls":[...]}` containing **every** ball strictly after the cursor |
| `/ws?matchId=<id>&since=<seq>` | WebSocket. Each ball is a JSON message with `"type":"ball"` and increasing integer `seq`. Replay first. |
| `POST /api/matches/:id/predictions` | `{innings,over,bucket}` with string `0-5`, `6-10` or `11+` |
| `GET /api/matches/:id/leaderboard` | Current standings |
| `POST /api/matches/:id/chat` | `{text}`. Abusive content returns 422. |
| `POST /api/matches/:id/ask` | `{question}` → `{"answer":"..."}` |
| `POST /api/matches/:id/simulate` | Admin only |

The submission checklist mentions exact tool names. None are enumerated in the supplied brief. Recheck the portal before submission. Avoid inventing evaluator requirements.

## Scope decisions

- Finish and verify M1–M7 first. Engineering work runs throughout.
- G2 follows M6(a) and the mandatory checks. Generate an AI innings summary with exactly three highlights when an innings ends.
- Skip G1, the two-instance Redis pub/sub hub, and wicket push notifications.
- Only after mandatory work and G2 pass live, try an offline scorecard PWA and then voice Ask the match. Drop optional work if it puts live checks at risk.

## Submission checklist

- [ ] Verify the [repository](https://github.com/Siva-yadav-489/Krikbuzz-Live) is public and was created after the 21 Dec unlock at midnight IST. Preserve genuine commits spread across the five build days. Never backdate, copy another entry, share solutions, use a proxy participant or enter with multiple accounts.
- [ ] Check the full Git history and current tree for secrets. Exclude dependency folders, private environment values and generated builds.
- [ ] README covers setup, .env.example, safe demo logins, feature status and AI usage. ARCHITECTURE includes a diagram, actual data model and trade-offs. Review contract and tool names.
- [ ] Test the public repository and one stable live URL in incognito. Verify HTTP and WebSocket paths on that URL without operator help. Keep the app, database and AI access working through **31 Jan**.
- [ ] Enter the two links and three lines within 600 characters covering what works, how it works and what comes next. The interview starts here. Claim only demonstrated features.
- [ ] Confirm personal authorship and understanding of every line. Links lock upon submission. The FAQ allows one correction if organizers cannot open a link. Do not rely on this exception.
- [ ] Prepare for one 15–20 minute walkthrough with camera and mic on. Explain structure, failures, fixes, AI assistance and verification. See [engineering notes](ENGINEERING.md).

Treat results on **11 Jan 2027** as the first operations milestone. Company interviews begin 12 Jan where you apply. Keep the submitted link working through **31 Jan 2027**. Public rules allow a recheck request within 48 hours of results.
