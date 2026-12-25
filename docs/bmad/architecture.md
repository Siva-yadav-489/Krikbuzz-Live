# Krikbuzz Live architecture review

24 December 2026 • [Contest requirements](../../CONTEST.md) • [Current implementation](../../ARCHITECTURE.md) • [Implementation risks](gate-check.md)

## 1. System overview

A fan opening the demo on a phone should see the current score quickly and recover every missed delivery. The main constraint is delivery to all 50 clients in one second while the simulator, storage and AI share a small budget.

## 2. Architecture pattern

Keep a modular monolith. One Node process hosts the REST API, simulator and WebSocket hub. Each feature owns its rules and database queries. PostgreSQL holds durable facts. The browser can rebuild its view after any interruption. This keeps the number of services small and makes one process restart visible to all fans.

## 3. Component design

| Requirement | Owner and implementation approach |
|---|---|
| M1 | Auth routes validate input. The service verifies credentials and the guard checks the current stored role. The browser can retry an interrupted identity lookup. |
| M2 | Matches owns simulation, storage and a pure scoring function. Replay and incremental updates use the same arithmetic. |
| M3 | The hub delivers committed events. The browser advances only through contiguous sequence numbers and reconnects from the last applied one. |
| M4 | Predictions uses a database constraint and the same transaction boundary as the first ball of an over. Settle a correct or adjacent prediction once. |
| M5 | Chat checks the rolling limit and moderation before saving and broadcasting to a match. |
| M6 | AI reuses verified outcome lines. Ask selects an allowed query and formats facts from storage. Neither can delay the next delivery. |
| M7 | React owns keyboard navigation, responsive layout, meaningful announcements, empty, error and recovery states. |

## 4. Data model

One stable match ID can span many demo cycles. Keep the delivery key unique on (match, seq). Include cycle in the prediction key alongside fan, match, innings and over. A fan can then play the first over again in a new game. A late duplicate cannot overwrite a previously settled prediction. Keep the score snapshot and its cursor consistent in one transaction.

## 5. API specifications

Use the [exact evaluator contract](../../CONTEST.md#evaluator-contract). A plain WebSocket client must work at `/ws?matchId=demo&since=40`. The first missed sequence is 41. The browser may bootstrap from a recent snapshot. Explicit history requests must still return every event after the requested cursor.

## 6. Non-functional requirements mapping

| ID | Driver | Design and validation |
|---|---|---|
| N1 | Performance and scalability | Serialize once per room. Measure every client and ball pair externally at 50, then 150 and 250. Fail on any live delay over 1,000 ms or loss. |
| N2 | Replay reliability | Buffer during catch-up. Inject a ball during replay and require zero missing, duplicated or reordered deliveries. Disconnect slow readers with a recoverable cursor. |
| N3 | Security | Enforce roles in Express, protect secrets on the server and verify remote database TLS. Test forged role, missing token and fan denial. |
| N4 | Availability | Check readiness and actual demo progress through 31 January. Verify gaps at most 3 seconds. Recovery during a host outage remains an open risk. |
| N5 | Accessibility | Test each primary action by keyboard and a screen reader and check a 360 px screen for horizontal overflow. |
| N6 | Cost and storage | Measure bytes per day and model calls per distinct outcome. Check quota and history recovery before cleanup. Provider headroom remains unknown. |

## 7. Technology stack

Keep TypeScript, shared Zod contracts, React, Express, Drizzle, Supabase PostgreSQL and native WebSockets because they fit the existing code and public protocol. Vitest and Supertest let us exercise the rules and HTTP behavior without provisioning cloud accounts.

## 8. Trade-offs

| Decision | Reason | Cost and check |
|---|---|---|
| Store cumulative scores with each delivery | A restart can resume from a single row. | The extra columns use space. Recompute scores in tests to catch drift. |
| Serialize prediction writes and deliveries per match | When the first ball is a wide, the over still locks immediately. | Writers can queue. Measure latency during a burst of predictions. |
| Replay history in batches and bound the live queue | A slow phone cannot indefinitely grow server memory. | A lagging client may reconnect. Test a new ball arriving during replay. |
| Cache validated text for each outcome | Identical outcomes share one model request. | Commentary can repeat. A change in outcome meaning requires cache invalidation. |
| Run one process on Render | The timer and socket hub can share committed events directly. | A restart interrupts every connection. Test restart recovery on the public URL. |

## 9. Deployment architecture

Build Vercel separately and build both apps on Render. This costs another frontend build and gives us one candidate URL with assets, REST and upgrades. Distinguish HTTP liveness from database readiness. Verify both deployments and the chosen public URL. See the [deployment plan](../../BUILD_PLAN.md#public-link-and-availability).

## 10. Future considerations

At 100,000 sockets, measure outbound throughput, event-loop stalls and memory per client before adding infrastructure. A possible alternative is several hubs with shared pub/sub and one writer. Durable replay would still be required. G1 remains outside scope.

## Appendix

For maintainability, record independent decisions, implementation status and test evidence in the [engineering journal](../../ENGINEERING.md). See the [load matrix](../../BUILD_PLAN.md#capacity-evidence) for measurement rules.
