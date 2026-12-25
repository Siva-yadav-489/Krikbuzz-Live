import { Router } from "express"
import { once } from "node:events"
import { askSchema, chatSchema, predictionSchema } from "@krikbuzz/shared"
import { requireUser } from "../../middleware/auth.js"
import type { AuthService } from "../auth/auth.service.js"
import { createAsk } from "../ai/ask.js"
import { chatLimit, chatModerator } from "../chat/moderation.js"
import type { Live } from "./live.js"

export function cursor(raw: unknown) {
  if (raw === undefined || raw === null) return 0
  if (typeof raw !== "string" || !/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) return null
  return Number(raw)
}

export function matchRoutes(auth: AuthService, live: Live) {
  const router = Router()
  const allow = chatLimit()
  const { store, generate, publish } = live
  const ask = createAsk(generate)
  const moderate = chatModerator(generate)
  const authenticated = requireUser(auth)
  router.get("/", async (_req, res) => {
    res.json({ matches: [{ ...await store.snapshot(), aiConfigured: Boolean(generate) }] })
  })
  router.use("/:id", (req, res, next) => {
    if (req.params.id !== store.id) return res.status(404).json({ error: "Unknown match." })
    next()
  })
  router.get("/:id/overs", async (req, res) => {
    const before = cursor(req.query.before)
    if (!before || before > 2147483647) return res.status(400).json({ error: "Invalid sequence." })
    res.json({ balls: await store.recentOvers(before) })
  })
  router.get("/:id/balls", async (req, res) => {
    let since = cursor(req.query.since)
    if (since === null) return res.status(400).json({ error: "Invalid sequence." })
    const end = (await store.latest())?.seq ?? 0
    res.type("json").write('{"balls":[')
    let separator = ""
    while (since < end && !res.destroyed) {
      const page = await store.history(since, end)
      if (!page.length) throw new Error("Missing delivery")
      since = page[page.length - 1].seq
      if (!res.write(separator + JSON.stringify(page).slice(1, -1))) {
        await once(res, "drain", { signal: AbortSignal.timeout(15000) })
      }
      separator = ","
    }
    res.end("]}")
  })
  router.post("/:id/simulate", requireUser(auth, "admin"), async (_req, res) => {
    const ball = await live.tick(true)
    if (!ball) return res.status(409).json({ error: "Delivery already in progress." })
    res.json({ ball })
  })
  router.post("/:id/predictions", authenticated, async (req, res) => {
    const input = predictionSchema.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: "Invalid over or bucket." })
    const result = await store.predict(res.locals.user.id, input.data)
    if (result !== "accepted") return res.status(409).json({ error: result === "locked" ?
      "This over is locked. Choose the upcoming over." : "You already predicted this over." })
    res.status(201).json({ prediction: input.data })
  })
  router.get("/:id/leaderboard", async (_req, res) => res.json({ leaderboard: await store.leaderboard() }))
  router.post("/:id/chat", authenticated, async (req, res) => {
    const parsed = chatSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: "Enter up to 300 characters." })
    if (!allow(res.locals.user.id)) return res.status(429).json({ error: "Five messages per ten seconds. Try again shortly." })
    const { text } = parsed.data
    const safe = await moderate(text).catch(() => null)
    if (safe === null) return res.status(503).json({ error: "Moderation unavailable. Message was not sent." })
    if (!safe) return res.status(422).json({ error: "Please keep the chat respectful." })
    const message = await store.post(res.locals.user, text)
    publish({ type: "chat", message })
    res.status(201).json({ message })
  })
  router.post("/:id/ask", authenticated, async (req, res) => {
    const parsed = askSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: "Ask a question of up to 300 characters." })
    const last = await store.latest()
    const balls = last ? (await store.inningsRows(last)).map(store.ball) : []
    res.json({ answer: await ask(parsed.data.question, balls) })
  })
  return router
}
