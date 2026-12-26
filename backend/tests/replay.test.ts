import { once } from "node:events"
import { createServer } from "node:http"
import { expect, it, vi } from "vitest"
import { WebSocket } from "ws"
import { attachHub } from "../src/ws/hub.js"
import { nextRow, publicBall } from "../src/modules/matches/game.js"
import type { Update } from "@krikbuzz/shared"

it("keeps guest replay and live events score-only alongside a verified viewer", async () => {
  const server = createServer()
  const first = nextRow("demo", undefined, "four")
  const user = { id: "fan", email: "fan@example.org", name: "Fan", role: "fan" as const }
  const hub = attachHub(server, {
    id: "demo", latest: async () => first, history: async () => [publicBall(first, "Four!")],
  }, "http://localhost:5173", async token =>
    token === "valid" ? { user, expiresAt: Date.now() + 1500 } : null)
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("Missing port")
  const base = `ws://127.0.0.1:${address.port}/ws?matchId=demo&since=0`
  const sockets: WebSocket[] = []
  function connect(token?: string) {
    const socket = new WebSocket(base + (token ? "&auth=1" : ""))
    sockets.push(socket)
    const events: Update[] = []
    if (token) socket.once("open", () => socket.send(token))
    socket.on("message", data => events.push(JSON.parse(data.toString())))
    return { events, closed: once(socket, "close") }
  }
  try {
    const guest = connect()
    const invalid = connect("invalid")
    expect((await invalid.closed)[0]).toBe(4001)
    expect(invalid.events).toEqual([])
    await expect.poll(() => guest.events.length).toBe(1)
    expect(hub.hasSignedInViewers()).toBe(false)
    const member = connect("valid")
    await expect.poll(() => member.events.length).toBe(1)
    expect(hub.hasSignedInViewers()).toBe(true)
    hub.publish({ type: "commentary", outcome: "four", commentary: "Four!" })
    hub.publish({ type: "summary", summary: { cycle: 1, innings: 1, highlights: ["a", "b", "c"] } })
    hub.publish({ type: "leaderboard", leaderboard: [] })
    hub.publish({ type: "chat", message: { name: "Fan", text: "Great!", id: 1, time: 1 } })
    const second = nextRow("demo", first, "six")
    hub.publish(publicBall(second, "Six!"))
    await expect.poll(() => guest.events.length).toBe(2)
    expect(guest.events).toEqual([publicBall(first), publicBall(second)])
    await expect.poll(() => member.events.length).toBe(6)
    expect(member.events[0]).toMatchObject({ commentary: "Four!" })
    expect(member.events.at(-1)).toMatchObject({ commentary: "Six!" })
    expect((await member.closed)[0]).toBe(4001)
    expect(hub.hasSignedInViewers()).toBe(false)
    hub.publish(publicBall(nextRow("demo", second, "dot")))
    await expect.poll(() => guest.events.length).toBe(3)
  } finally {
    for (const socket of sockets) socket.terminate()
    hub.close()
    server.close()
  }
})

it("shares in-flight reads during a reconnect wave and skips reads at the live cursor", async () => {
  const server = createServer()
  const first = nextRow("demo", undefined, "single")
  const second = nextRow("demo", first, "dot")
  const third = nextRow("demo", second, "wide")
  let release!: () => void
  const barrier = new Promise<void>(resolve => { release = resolve })
  const latest = vi.fn(async () => first)
  const history = vi.fn(async () => {
    await barrier
    return [publicBall(first), publicBall(second)]
  })
  const hub = attachHub(server, { id: "demo", latest, history }, "http://localhost:5173")
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("Missing port")
  const base = `ws://127.0.0.1:${address.port}/ws`
  const clients: WebSocket[] = []
  async function connect(since: number) {
    const socket = new WebSocket(`${base}?matchId=demo&since=${since}`)
    clients.push(socket)
    const seen: number[] = []
    socket.on("message", data => seen.push(JSON.parse(data.toString()).seq))
    await once(socket, "open")
    return seen
  }
  try {
    hub.publish(publicBall(second))
    const current = await connect(2)
    const wave = await Promise.all([connect(0), connect(0), connect(0)])
    hub.publish(publicBall(third))
    release()
    await expect.poll(() => wave).toEqual([[1, 2, 3], [1, 2, 3], [1, 2, 3]])
    expect(current).toEqual([3])
    expect(latest).not.toHaveBeenCalled()
    expect(history).toHaveBeenCalledTimes(1)
    expect(history).toHaveBeenCalledWith(0, 2)
  } finally {
    release()
    for (const client of clients) client.terminate()
    hub.close()
    server.close()
  }
})

it("queues a live delivery during replay and drops overlap at the history boundary", async () => {
  const server = createServer()
  const first = nextRow("demo", undefined, "dot")
  const second = nextRow("demo", first, "wide")
  const third = nextRow("demo", second, "six")
  const hub = attachHub(server, {
    id: "demo", latest: async () => second,
    async history() {
      hub.publish(publicBall(second))
      hub.publish(publicBall(third))
      return [publicBall(first), publicBall(second)]
    },
  }, "http://localhost:5173")
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("Missing port")
  const base = `ws://127.0.0.1:${address.port}/ws`
  expect(hub.hasSignedInViewers()).toBe(false)
  const client = new WebSocket(base + "?matchId=demo&since=0")
  const received: number[] = []
  client.on("message", data => received.push(JSON.parse(data.toString()).seq))
  try {
    await expect.poll(() => received).toEqual([1, 2, 3])
    expect(hub.hasSignedInViewers()).toBe(false)
    const other = new WebSocket(base + "?matchId=other&since=0")
    expect((await once(other, "close"))[0]).toBe(1008)
    client.close()
    await expect.poll(hub.hasSignedInViewers).toBe(false)
  } finally {
    client.terminate()
    hub.close()
    server.close()
  }
})
