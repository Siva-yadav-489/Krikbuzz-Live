import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { createServer } from "node:http"
import { eq } from "drizzle-orm"
import { expect, it } from "vitest"
import request from "supertest"
import { WebSocket } from "ws"
import { createApp } from "../src/app.js"
import { openDatabase } from "../src/db/index.js"
import { users } from "../src/db/schema.js"
import { authService } from "../src/modules/auth/auth.service.js"
import { userRepository } from "../src/modules/auth/auth.repository.js"
import { matchStore } from "../src/modules/matches/store.js"
import { liveMatch } from "../src/modules/matches/live.js"
import { attachHub } from "../src/ws/hub.js"
import { points, sameOver, type Ball } from "@krikbuzz/shared"

const url = process.env.TEST_DATABASE_URL
it.skipIf(!url)("checks the migrated match API, concurrency, restart and socket fan-out", async () => {
  if (new URL(url!).hostname !== "127.0.0.1") throw new Error("Use disposable local PostgreSQL only")
  process.env.DATABASE_URL = url
  const { db, close, checkDatabase } = openDatabase()
  const auth = authService(userRepository(db), randomUUID())
  const store = matchStore(db, randomUUID())
  const clientOrigin = "http://localhost:5173"
  const server = createServer()
  const hub = attachHub(server, store, clientOrigin)
  const live = liveMatch(store, hub.publish, async (instruction, data) => {
    if (instruction.startsWith("Moderate")) return { safe: true }
    if (instruction.startsWith("Classify")) return { intent: "top" }
    if (instruction.startsWith("Pick")) return { indexes: [0, 1, 2] }
    return { line: (data as { phrases: string[] }).phrases[0] }
  })
  const sockets: WebSocket[] = []
  server.on("request", createApp({ clientOrigin, auth, live, checkDatabase }))
  server.listen(0, "127.0.0.1")
  try {
    await once(server, "listening")
    const address = server.address()
    if (!address || typeof address === "string") throw new Error("Missing port")
    const api = request(server)
    const path = "/api/matches/" + store.id
    await api.get("/api/ready").expect(200)
    const configured = await api.get("/api/matches").expect(200)
    expect(configured.body.matches[0].aiConfigured).toBe(true)
    const withoutModel = request(createApp({ clientOrigin, auth, live: liveMatch(store, hub.publish) }))
    const unavailable = await withoutModel.get("/api/matches").expect(200)
    expect(unavailable.body.matches[0].aiConfigured).toBe(false)
    await api.get(path + "/balls?since=-1").expect(400)
    await api.get("/api/matches/unknown/balls").expect(404)
    const { body } = await api.post("/api/auth/signup").send({
      email: randomUUID() + "@example.org", name: "Test", password: randomUUID(),
    }).expect(201)
    const post = (route: string) => api.post(path + route).set("Authorization", "Bearer " + body.token)
    await withoutModel.post(path + "/chat").set("Authorization", "Bearer " + body.token)
      .send({ text: "Good game" }).expect(503)
    expect((await store.snapshot()).chat).toHaveLength(0)
    await post("/simulate").expect(403)
    const predict = () => post("/predictions").send({ innings: 1, over: 1, bucket: "6-10" })
    const results = await Promise.all([predict(), predict()])
    expect(results.map(r => r.status).sort()).toEqual([201, 409])
    await db.update(users).set({ role: "admin" }).where(eq(users.id, body.user.id))

    const connect = async (seq: number) => {
      const socket = new WebSocket(`ws://127.0.0.1:${address.port}/ws?matchId=${store.id}&since=${seq}`)
      sockets.push(socket)
      const seen: number[] = []
      socket.on("message", data => {
        const event = JSON.parse(data.toString())
        if (event.type === "ball") seen.push(event.seq)
      })
      await once(socket, "open")
      return seen
    }
    const count = Number(process.env.TEST_CLIENTS ?? 50)
    const batch = Number(process.env.TEST_BATCH ?? 50)
    if (![count, batch].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error("Expected positive client counts")
    const histories: number[][] = []
    while (histories.length < count) {
      const size = Math.min(batch, count - histories.length)
      histories.push(...await Promise.all(Array.from({ length: size }, () => connect(0))))
    }
    let worst = 0
    for (let seq = 1; seq <= 10; seq++) {
      const { body: { ball } } = await post("/simulate").expect(200)
      await expect.poll(() => histories.every(h => h.at(-1) === seq), { interval: 5, timeout: 1000 }).toBe(true)
      worst = Math.max(worst, Date.now() - ball.time)
      if (seq === 1) await predict().expect(409)
    }
    expect(worst).toBeLessThanOrEqual(1000)
    console.log(count, "local clients × 10 deliveries, worst observed", worst, "ms")
    for (const h of histories) expect(h).toEqual([1,2,3,4,5,6,7,8,9,10])
    const replay = await connect(7)
    await post("/simulate").expect(200)
    await expect.poll(() => replay).toEqual([8,9,10,11])
    const restored = matchStore(db, store.id)
    expect((await restored.latest())?.seq).toEqual(11)
    const { body: { balls } } = await api.get(path + "/balls?since=7").expect(200)
    expect(balls.map((b: { seq: number }) => b.seq)).toEqual(replay)
    const first = (await restored.history(0, 11)).filter(b => b.over === 1)
    if (first.at(-1)?.legalBalls === 6) {
      expect((await restored.leaderboard())[0].points).toEqual(points(first.at(-1)!.runs, "6-10"))
    }
    await post("/ask").send({ question: "Who is the top scorer?" }).expect(200)
    await post("/chat").send({ text: "You idiot" }).expect(422)
    for (let i = 0; i < 4; i++) await post("/chat").send({ text: "Good game" }).expect(201)
    await post("/chat").send({ text: "Again" }).expect(429)
    expect((await restored.snapshot()).chat).toHaveLength(4)
    // Finish two innings without waiting for the normal 2.5-second timer.
    let last = await restored.latest()
    for (let i = 0; i < 400 && last?.cycle === 1; i++) {
      await live.tick(true)
      last = await restored.latest()
    }
    expect(last?.cycle).toBe(2)
    expect(last?.innings).toBe(1)
    const recent = (await restored.snapshot()).balls
    const oldest = recent[0]
    expect(oldest.cycle).toBe(1)
    expect(oldest.innings).toBe(2)
    expect(recent.slice(0, -1).every(ball => sameOver(oldest, ball))).toBe(true)
    const previous = await api.get(path + "/overs?before=" + oldest.seq).expect(200)
    const page: Ball[] = previous.body.balls
    expect(page.at(-1)?.seq).toBe(oldest.seq - 1)
    expect(page.every(ball => sameOver(page[0], ball))).toBe(true)
    expect(sameOver(page[0], oldest)).toBe(false)
    await api.get(path + "/overs?before=1").expect(200, { balls: [] })
    await api.get(path + "/overs?before=-1").expect(400)
    await expect.poll(async () => (await restored.snapshot()).summary?.innings).toBe(2)
    expect((await restored.snapshot()).summary?.highlights).toHaveLength(3)
    await restored.loadLines()
    expect((await restored.history(0, 11)).every(b => b.commentary)).toBe(true)
  } finally {
    for (const socket of sockets) socket.terminate()
    live.stop()
    hub.close()
    server.close()
    await close()
  }
}, 60000)
