import { once } from "node:events"
import { createServer } from "node:http"
import { expect, it } from "vitest"
import { WebSocket } from "ws"
import { attachHub } from "../src/ws/hub.js"
import { nextRow, publicBall } from "../src/modules/matches/game.js"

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
