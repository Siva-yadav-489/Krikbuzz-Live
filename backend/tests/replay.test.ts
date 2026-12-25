import { once } from "node:events"
import { createServer } from "node:http"
import { expect, it, vi } from "vitest"
import { WebSocket } from "ws"
import { attachHub } from "../src/ws/hub.js"
import { nextRow, publicBall } from "../src/modules/matches/game.js"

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
  expect(hub.hasViewers()).toBe(false)
  const client = new WebSocket(base + "?matchId=demo&since=0")
  const received: number[] = []
  client.on("message", data => received.push(JSON.parse(data.toString()).seq))
  try {
    await expect.poll(() => received).toEqual([1, 2, 3])
    expect(hub.hasViewers()).toBe(true)
    const other = new WebSocket(base + "?matchId=other&since=0")
    expect((await once(other, "close"))[0]).toBe(1008)
    client.close()
    await expect.poll(hub.hasViewers).toBe(false)
  } finally {
    client.terminate()
    hub.close()
    server.close()
  }
})
