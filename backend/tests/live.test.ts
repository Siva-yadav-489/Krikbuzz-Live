import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { createServer } from "node:http"
import { eq, sql } from "drizzle-orm"
import { expect, it, vi } from "vitest"
import request from "supertest"
import { WebSocket } from "ws"
import { createApp } from "../src/app.js"
import { openDatabase } from "../src/db/index.js"
import { deliveries, predictions, summaries, users } from "../src/db/schema.js"
import * as game from "../src/modules/matches/game.js"
import { authService } from "../src/modules/auth/auth.service.js"
import { userRepository } from "../src/modules/auth/auth.repository.js"
import { demoStore, matchStore } from "../src/modules/matches/store.js"
import { liveMatch } from "../src/modules/matches/live.js"
import { attachHub } from "../src/ws/hub.js"
import { points, sameOver, type Ball } from "@krikbuzz/shared"

const url = process.env.TEST_DATABASE_URL
it.skipIf(!url)("isolates local and Render writers while both serve the public demo match", async () => {
  if (new URL(url!).hostname !== "127.0.0.1") throw new Error("Use disposable local PostgreSQL only")
  process.env.DATABASE_URL = url
  const database = openDatabase()
  const { db } = database
  try {
    const local = demoStore(database, false)
    const render = demoStore(database, true)
    const [fan] = await db.insert(users).values({
      name: "Test", email: randomUUID() + "@example.org", passwordHash: "unused",
    }).returning()
    const stores = [local, render]
    const start = await Promise.all(stores.map(store => store.latest()))
    const cursors = start.map(row => row?.seq ?? 0)
    expect(await local.predict(fan.id, { ...game.nextWindow(start[0]), bucket: "6-10" })).toBe("accepted")
    expect((await render.leaderboard()).some(row => row.id === fan.id)).toBe(false)
    expect(await render.predict(fan.id, { ...game.nextWindow(start[1]), bucket: "6-10" })).toBe("accepted")
    const message = await local.post(fan, "Local only")
    expect((await render.snapshot("member")).chat).not.toContainEqual(message)
    expect((await local.snapshot("member")).chat).toContainEqual(message)

    const streams = stores.map(store => liveMatch(store, vi.fn()))
    for (let offset = 1; offset <= 8; offset++) {
      const balls = await Promise.all(streams.map(stream => stream.tick(true)))
      balls.forEach((ball, i) => expect(ball).toMatchObject({ matchId: "demo", seq: cursors[i] + offset }))
    }
    await streams[0].tick(true)
    expect(await local.latest()).toMatchObject({ matchId: "demo-local", seq: cursors[0] + 9 })
    expect(await render.latest()).toMatchObject({ matchId: "demo", seq: cursors[1] + 8 })
    for (const [index, store] of stores.entries()) {
      const since = cursors[index]
      expect(store.id).toBe("demo")
      expect((await store.snapshot("guest")).id).toBe("demo")
      expect((await store.history(since, since + 8)).map(b => [b.matchId, b.seq]))
        .toEqual(Array.from({ length: 8 }, (_, i) => ["demo", since + i + 1]))
    }
  } finally {
    await database.close()
  }
})

it.skipIf(!url)("never substitutes older highlights for a missing or pending innings", async () => {
  if (new URL(url!).hostname !== "127.0.0.1") throw new Error("Use disposable local PostgreSQL only")
  process.env.DATABASE_URL = url
  const { db, close } = openDatabase()
  try {
    const id = randomUUID()
    const store = matchStore(db, id)
    const row = { ...game.nextRow(id, undefined, "dot"), cycle: 60, innings: 2, target: 180 }
    await db.insert(deliveries).values(row)
    const key = { matchId: id, cycle: 60, innings: 1 }
    await db.insert(summaries).values({ ...key, cycle: 58, highlights: ["Old", "Game", "Stats"] })
    expect((await store.snapshot("member")).summary).toBeNull()
    await db.insert(summaries).values({ ...key, highlights: [] })
    expect((await store.snapshot("member")).summary).toBeNull()
    await store.saveSummary({ ...key, over: 20 }, ["Score", "Boundaries", "Extras"])
    expect((await store.snapshot("member")).summary).toMatchObject({ cycle: 60, innings: 1 })
    await db.insert(deliveries).values({ ...row, seq: 2, runs: 180 })
    expect((await store.snapshot("member")).summary).toBeNull()
  } finally {
    await close()
  }
})

it.skipIf(!url)("restores over runs on restart, recovers from a sequence conflict and scores a one-ball chase", async () => {
  if (new URL(url!).hostname !== "127.0.0.1") throw new Error("Use disposable local PostgreSQL only")
  process.env.DATABASE_URL = url
  const { db, close } = openDatabase()
  try {
    const [fan] = await db.insert(users).values({
      name: "Test", email: randomUUID() + "@example.org", passwordHash: "unused",
    }).returning()
    const id = randomUUID()
    const store = matchStore(db, id)
    await store.predict(fan.id, { innings: 1, over: 1, bucket: "6-10" })
    // A restart with five legal deliveries, including four bat runs and two extras.
    let last: game.Row | undefined
    for (const outcome of ["four", "wide", "noBall", "dot", "dot", "dot", "dot"] as const) {
      last = game.nextRow(id, last, outcome)
      await db.insert(deliveries).values(last)
    }
    const next = game.nextRow
    const force = (outcome: game.Row["outcome"]) => vi.spyOn(game, "nextRow")
      .mockImplementationOnce((match, previous) => next(match, previous, outcome))
    force("dot")
    await store.advance(true)
    expect((await store.leaderboard())[0].points).toBe(10)
    const other = matchStore(db, id)
    await other.advance(true)
    await expect(store.advance(true)).rejects.toThrow()
    expect((await store.advance(true))?.row.seq).toBe(10)

    const chase = matchStore(db, randomUUID())
    await db.insert(deliveries).values({
      ...game.nextRow(chase.id, undefined, "dot"), legalBalls: 120, over: 20,
    })
    await chase.predict(fan.id, { innings: 2, over: 1, bucket: "0-5" })
    force("single")
    expect((await chase.advance(true, true))?.settled).toBe(true)
    expect((await chase.leaderboard())[0].points).toBe(10)
    const restarted = matchStore(db, chase.id)
    expect((await restarted.snapshot("member")).summary).toBeNull()
    const pending = await restarted.pendingSummary()
    expect(pending?.innings).toBe(2)
    await restarted.saveSummary(pending!, ["Score", "Boundaries", "Extras"])
    expect(await restarted.pendingSummary()).toBeUndefined()
    expect((await restarted.snapshot("member")).summary?.highlights).toHaveLength(3)

    const early = matchStore(db, randomUUID())
    await db.insert(deliveries).values({
      ...game.nextRow(early.id, undefined, "dot"), innings: 2, target: 1,
    })
    // Hold the prediction open until the winning ball is waiting for its lock.
    const winning = await db.transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtext(${early.id}))`)
      await tx.insert(predictions).values({
        matchId: early.id, cycle: 1, innings: 2, over: 2, userId: fan.id, bucket: "0-5",
      })
      force("single")
      const finishing = early.advance(true)
      await expect.poll(async () => (await tx.execute(sql`
        select 1 from pg_locks where locktype = 'advisory' and not granted
          and pg_backend_pid() = any(pg_blocking_pids(pid))
      `)).rowCount).toBe(1)
      return { finishing }
    })
    await winning.finishing
    const [cancelled] = await db.select().from(predictions).where(eq(predictions.matchId, early.id))
    expect(cancelled.points).toBe(0)
    expect(await early.pendingSummary()).toBeUndefined()

    // The prior simulator ended at five overs. Look ahead without leaking the
    // next delivery across the requested replay cutoff.
    const legacy = matchStore(db, randomUUID())
    const old = { ...game.nextRow(legacy.id, undefined, "dot"), seq: 256, over: 5, legalBalls: 30 }
    const following = { ...game.nextRow(legacy.id, undefined, "single"), seq: 257, innings: 2, target: 1 }
    await db.insert(deliveries).values([old, following])
    const page = await legacy.history(255, 256)
    expect(page).toHaveLength(1)
    expect(page[0]).toMatchObject({ seq: 256, finished: true, next: { innings: 2, over: 1 } })
    expect(await legacy.recentOvers(257)).toEqual(page)
  } finally {
    vi.restoreAllMocks()
    await close()
  }
})

it.skipIf(!url)("checks the migrated match API, concurrency, restart and socket fan-out", async () => {
  if (new URL(url!).hostname !== "127.0.0.1") throw new Error("Use disposable local PostgreSQL only")
  process.env.DATABASE_URL = url
  const { db, writer, close, checkDatabase } = openDatabase()
  const auth = authService(userRepository(db), randomUUID())
  const store = matchStore(db, randomUUID(), writer)
  const clientOrigin = "http://localhost:5173"
  const server = createServer()
  const hub = attachHub(server, store, clientOrigin, auth.authenticate)
  const live = liveMatch(store, hub.publish, async (instruction, data) => {
    if (instruction.startsWith("Moderate")) return { safe: true }
    if (instruction.startsWith("Classify")) return { intent: "top" }
    if (instruction.startsWith("Pick")) return { indexes: [0, 1, 2] }
    return { line: (data as { phrases: string[] }).phrases[0] }
  }, hub.hasSignedInViewers)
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
    const guest = await api.get("/api/matches").expect(200)
    expect(guest.body.matches[0].aiConfigured).toBe(false)
    await api.get("/api/matches").set("Authorization", "Bearer invalid").expect(401)
    await api.post(path + "/ask").send({ question: "Score?" }).expect(401)
    await api.post(path + "/chat").send({ text: "Hello" }).expect(401)
    await api.get(path + "/leaderboard").expect(401)
    const withoutModel = request(createApp({ clientOrigin, auth, live: liveMatch(store, hub.publish) }))
    await api.get(path + "/balls?since=-1").expect(400)
    await api.get("/api/matches/unknown/balls").expect(404)
    const { body } = await api.post("/api/auth/signup").send({
      email: randomUUID() + "@example.org", name: "Test", password: randomUUID(),
    }).expect(201)
    const post = (route: string) => api.post(path + route).set("Authorization", "Bearer " + body.token)
    const member = (route: string) => api.get(route).set("Authorization", "Bearer " + body.token)
    const configured = await member("/api/matches").expect(200)
    expect(configured.body.matches[0].aiConfigured).toBe(true)
    const unavailable = await withoutModel.get("/api/matches").set("Authorization", "Bearer " + body.token).expect(200)
    expect(unavailable.body.matches[0].aiConfigured).toBe(false)
    await withoutModel.post(path + "/chat").set("Authorization", "Bearer " + body.token)
      .send({ text: "Good game" }).expect(503)
    expect((await store.snapshot("member")).chat).toHaveLength(0)
    await post("/simulate").expect(403)
    const predict = () => post("/predictions").send({ innings: 1, over: 1, bucket: "6-10" })
    const results = await Promise.all([predict(), predict()])
    expect(results.map(r => r.status).sort()).toEqual([201, 409])
    await db.update(users).set({ role: "admin" }).where(eq(users.id, body.user.id))

    const chatLogs: string[][] = []
    const rankings: number[][] = []
    const connect = async (seq: number) => {
      const socket = new WebSocket(`ws://127.0.0.1:${address.port}/ws?matchId=${store.id}&since=${seq}&auth=1`)
      sockets.push(socket)
      const seen: number[] = []
      const chat: string[] = []
      const scores: number[] = []
      chatLogs.push(chat)
      rankings.push(scores)
      socket.on("message", data => {
        const event = JSON.parse(data.toString())
        if (event.type === "ball") seen.push(event.seq)
        if (event.type === "chat") chat.push(event.message.text)
        if (event.type === "leaderboard") scores.push(event.leaderboard[0].points)
      })
      await once(socket, "open")
      socket.send(body.token)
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
    await expect.poll(hub.hasSignedInViewers).toBe(true)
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
      const earned = points(first.at(-1)!.runs, "6-10")
      expect((await restored.leaderboard())[0].points).toEqual(earned)
      const standings = await member(path + "/leaderboard").expect(200)
      expect(standings.body.leaderboard[0].points).toBe(earned)
      await expect.poll(() => rankings.slice(0, count).every(scores => scores.includes(earned))).toBe(true)
    }
    await post("/ask").send({ question: "Who is the top scorer?" }).expect(200)
    await post("/chat").send({ text: "You idiot" }).expect(422)
    for (let i = 0; i < 4; i++) await post("/chat").send({ text: "Good game" }).expect(201)
    await post("/chat").send({ text: "Again" }).expect(429)
    expect((await restored.snapshot("member")).chat).toHaveLength(4)
    const second = await api.post("/api/auth/signup").send({
      email: randomUUID() + "@example.org", name: "Second fan", password: randomUUID(),
    }).expect(201)
    await api.post(path + "/chat").set("Authorization", "Bearer " + second.body.token)
      .send({ text: "Great over" }).expect(201)
    const other = matchStore(db, randomUUID())
    await api.post("/api/matches/" + other.id + "/chat").set("Authorization", "Bearer " + second.body.token)
      .send({ text: "Wrong room" }).expect(404)
    await other.post(second.body.user, "Other room")
    expect((await other.snapshot("member")).chat.map(message => message.text)).toEqual(["Other room"])
    await expect.poll(() => chatLogs.every(log => log.length === 5)).toBe(true)
    for (const log of chatLogs) expect(log).toEqual([...Array(4).fill("Good game"), "Great over"])
    // Finish two innings without waiting for the normal 2.5-second timer.
    let last = await restored.latest()
    for (let i = 0; i < 400 && last?.cycle === 1; i++) {
      await live.tick(true)
      last = await restored.latest()
    }
    expect(last?.cycle).toBe(2)
    expect(last?.innings).toBe(1)
    const recent = (await restored.snapshot("member")).balls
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
    await expect.poll(async () => (await restored.snapshot("member")).summary?.innings).toBe(2)
    expect((await restored.snapshot("member")).summary?.highlights).toHaveLength(3)
    await restored.loadLines()
    expect((await restored.history(0, 11)).every(b => b.commentary)).toBe(true)
    const publicMatch = (await api.get("/api/matches").expect(200)).body.matches[0]
    expect(publicMatch).toMatchObject({ aiConfigured: false, chat: [], leaderboard: [], summary: null })
    expect(publicMatch.balls.every((b: Ball) => b.commentary === null)).toBe(true)
    const signedMatch = (await member("/api/matches").expect(200)).body.matches[0]
    expect(signedMatch.chat).toHaveLength(5)
    expect(signedMatch.summary.highlights).toHaveLength(3)
    for (const suffix of ["/balls?since=7", "/overs?before=11"]) {
      const anonymous = (await api.get(path + suffix).expect(200)).body.balls as Ball[]
      const signed = (await member(path + suffix).expect(200)).body.balls as Ball[]
      expect(anonymous.map(b => b.seq)).toEqual(signed.map(b => b.seq))
      expect(anonymous.every(b => b.commentary === null)).toBe(true)
      expect(signed.some(b => b.commentary)).toBe(true)
    }
  } finally {
    for (const socket of sockets) socket.terminate()
    live.stop()
    hub.close()
    server.close()
    await close()
  }
}, 60000)
