// Read-only benchmark. Run beside the local server so ball.time and receipt use the same clock.
import assert from "node:assert/strict"
import { once } from "node:events"
import { setTimeout as wait } from "node:timers/promises"
import { WebSocket } from "ws"
import type { Ball, Match, Update } from "@krikbuzz/shared"

const count = Number(process.argv[2] ?? 50)
const seconds = Number(process.argv[3] ?? 60)
assert(Number.isInteger(count) && count >= 2)
assert(Number.isInteger(seconds) && seconds >= 15)
const host = "127.0.0.1:" + (process.env.PORT ?? 3000)
const sockets: WebSocket[] = []
let errors = 0

async function get(path: string) {
  const response = await fetch("http://" + host + "/api/matches" + path, { signal: AbortSignal.timeout(15000) })
  assert.equal(response.status, 200)
  return response.json()
}

async function subscribe(since: number) {
  const socket = new WebSocket(`ws://${host}/ws?matchId=demo&since=${since}`, { handshakeTimeout: 10000 })
  sockets.push(socket)
  const seen: { seq: number; received: number }[] = []
  socket.on("error", () => errors++)
  socket.on("message", data => {
    const event: Update = JSON.parse(data.toString())
    if (event.type === "ball") seen.push({ seq: event.seq, received: Date.now() })
  })
  await once(socket, "open")
  return seen
}

try {
  const { matches }: { matches: Match[] } = await get("")
  const initial = matches.find(m => m.id === "demo")?.balls.at(-1)
  assert(initial, "No demo delivery")
  const clients = []
  // Keep one viewer for the reconnect check, within the requested total.
  while (clients.length < count - 1) {
    const size = Math.min(count - 1 - clients.length, 50)
    clients.push(...await Promise.all(Array.from({ length: size }, () => subscribe(initial.seq))))
  }
  const probe = await subscribe(initial.seq)
  const original = sockets.at(-1)!
  const start = Date.now()
  console.log(count, "connected for", seconds, "seconds from sequence", initial.seq)
  await wait(seconds * 500)
  const closed = once(original, "close")
  original.close()
  await closed
  sockets.pop()
  const cursor = probe.at(-1)?.seq
  assert(cursor, "No delivery before disconnect")
  await wait(5500)
  const replay = await subscribe(cursor)
  await wait(Math.max(0, start + seconds * 1000 - Date.now()))
  const end = Date.now()
  await wait(1100)
  const { balls }: { balls: Ball[] } = await get("/demo/balls?since=" + initial.seq)
  const expected = balls.filter(b => b.time <= end)
  const live = expected.filter(b => b.time >= start)
  assert(live.length >= 2, "Feed stalled")
  const times: number[] = []
  let maxArrivalGap = 0
  const reconnect = [...probe, ...replay]
  for (const seen of [...clients, reconnect]) {
    assert(seen.length >= expected.length, "Incomplete replay or live stream")
    for (const [i, event] of seen.entries()) {
      assert.equal(event.seq, initial.seq + i + 1, "Gap, duplicate or reordered delivery")
      const ball = expected[i]
      if (!ball || ball.time < start || seen === reconnect) continue
      times.push(event.received - ball.time)
      if (i && expected[i - 1].time >= start) {
        maxArrivalGap = Math.max(maxArrivalGap, event.received - seen[i - 1].received)
      }
    }
  }
  expected.forEach((b, i) => assert.equal(b.seq, initial.seq + i + 1))
  assert.equal(errors, 0)
  assert(sockets.every(s => s.readyState === WebSocket.OPEN), "Unexpected disconnect")
  const gaps = live.slice(1).map((b, i) => b.time - live[i].time)
  const maxGap = Math.max(live[0].time - start, ...gaps, end - live.at(-1)!.time)
  times.sort((a, b) => a - b)
  const percentile = (p: number) => times[Math.ceil(times.length * p) - 1]
  const late = times.filter(ms => ms > 1000).length
  console.log({ clients: count, balls: live.length, receipts: times.length, replayThroughLive: replay.length,
    p50: percentile(.5), p95: percentile(.95), p99: percentile(.99), worst: percentile(1), late,
    maxGap, maxArrivalGap })
  assert.equal(times.length, (count - 1) * live.length)
  assert(times[0] >= 0 && !late && maxGap <= 3000 && maxArrivalGap <= 3000, "Timing target missed")
} finally {
  for (const socket of sockets) socket.terminate()
}
