import { expect, it, vi } from "vitest"
import { nextRow, publicBall, type Row } from "../src/modules/matches/game.js"
import { points } from "@krikbuzz/shared"
import { createAsk } from "../src/modules/ai/ask.js"
import { gemini, highlights, requestBudget, writeLine } from "../src/modules/ai/gemini.js"
import { liveMatch } from "../src/modules/matches/live.js"
import type { MatchStore } from "../src/modules/matches/store.js"
import { chatLimit, chatModerator, moderate } from "../src/modules/chat/moderation.js"

it("locks on a wide and continues the same over until six legal balls", () => {
  let row = nextRow("demo", undefined, "wide")
  expect(publicBall(row).next.over).toBe(2)
  for (let i = 0; i < 6; i++) row = nextRow("demo", row, "dot")
  expect(row).toMatchObject({ seq: 7, runs: 1, over: 1, legalBalls: 6 })
  expect(nextRow("demo", row, "noBall").over).toBe(2)
})

it("resets innings totals on a chase and keeps sequence through the loop", () => {
  let row: Row | undefined
  for (let i = 0; i < 120; i++) row = nextRow("demo", row, "dot")
  expect(publicBall(row!)).toMatchObject({ finished: true, overs: "20.0" })
  row = nextRow("demo", row, "single")
  expect(publicBall(row)).toMatchObject({ target: 1, finished: true, seq: 121, innings: 2 })
  expect(nextRow("demo", row, "dot")).toMatchObject({ cycle: 2, innings: 1, seq: 122, runs: 0, target: null })
})

it("opens with GT facing RCB and rotates five bowlers over a full T20 innings", () => {
  let row = nextRow("demo", undefined, "dot")
  expect(publicBall(row)).toMatchObject({ batter: "Sai Sudharsan", bowler: "Bhuvneshwar Kumar" })
  const spells = new Map<string, number>()
  for (let i = 0; i < 120; i++) {
    const { bowler } = publicBall(row)
    spells.set(bowler, (spells.get(bowler) ?? 0) + 1)
    row = nextRow("demo", row, "dot")
  }
  expect([...spells.values()]).toEqual([24, 24, 24, 24, 24])
  expect(publicBall(row)).toMatchObject({ batter: "Virat Kohli", bowler: "Mohammed Siraj" })
})

it("rotates strike for odd runs and replaces a dismissed batter", () => {
  const first = nextRow("demo", undefined, "single")
  const second = nextRow("demo", first, "wicket")
  expect(second.striker).toBe(1)
  expect(nextRow("demo", second, "four").striker).toBe(2)
})

it("awards exact and adjacent buckets at both boundaries", () => {
  expect([0,5,6,10,11].map(r => points(r, "0-5"))).toEqual([10,10,3,3,0])
  expect([0,5,6,10,11].map(r => points(r, "6-10"))).toEqual([3,3,10,10,3])
  expect([0,5,6,10,11].map(r => points(r, "11+"))).toEqual([0,0,3,3,10])
})

it("uses a rolling chat window and refuses unsafe or unverified chat", async () => {
  const allow = chatLimit()
  for (let i = 0; i < 5; i++) expect(allow("fan", i)).toBe(true)
  expect(allow("fan", 9999)).toBe(false)
  expect(allow("second", 9999)).toBe(true)
  expect(allow("fan", 10000)).toBe(true)
  expect(await moderate("a personal insult", async () => ({ safe: false }))).toBe(false)
  await expect(moderate("hello", async () => ({ safe: "true" }))).rejects.toThrow()
  await expect(moderate("hello")).rejects.toThrow()
})

it("answers only supported questions from recorded facts and excludes extras", async () => {
  const wide = nextRow("demo", undefined, "wide")
  const balls = [publicBall(wide), publicBall(nextRow("demo", wide, "four"))]
  const generate = vi.fn(async () => ({ intent: "top", answer: "999" }))
  const answer = createAsk(generate)
  expect(await answer("“Who is the top scorer?", balls)).toContain("Sai Sudharsan · 4")
  const next = nextRow("demo", nextRow("demo", wide, "four"), "six")
  expect(await answer("Who’s the top scorer?”", [...balls, publicBall(next)])).toContain("Sai Sudharsan · 10")
  expect(await answer("Who will win?", balls)).toContain("can’t answer")
  expect(await answer("Current score?", balls)).toContain("5/0")
  expect(generate).not.toHaveBeenCalled()
  expect(await answer("Who is leading the scoring?", balls)).toContain("Sai Sudharsan · 4")
  expect(await answer("Where do we stand?", balls)).toContain("can’t answer")
  expect(await answer("How many wickets?", [])).toContain("can’t answer")
})

it("answers exact last-over questions locally and shares paraphrase checks", async () => {
  const generate = vi.fn(async () => ({ intent: "lastOver" }))
  const ask = createAsk(generate)
  let row: Row | undefined
  const balls = (["wide","four","wicket","noBall","dot","dot","dot","dot","six"] as const)
    .map(outcome => publicBall(row = nextRow("demo", row, outcome)))
  expect(await ask("Last over?", balls.slice(0, 7))).toContain("No over")
  expect(generate).not.toHaveBeenCalled()
  const replies = await Promise.all([
    ask("whats the score in last over", balls.slice(0, 8)),
    ask("  “What's   the score in last over?” ", balls),
  ])
  expect(replies).toEqual(Array(2).fill("Over 1 · 6 runs, 1 wicket. Score after the over was 6/1."))
  expect(await ask("How many runs in the last over?", balls)).toBe(replies[0])
  expect(await ask("What is the score in the last over?", balls)).toBe(replies[0])
  expect(generate).not.toHaveBeenCalled()
  await Promise.all(["What happened in the last over?", "what happened in the last over"]
    .map(async question => expect(await ask(question, balls)).toBe(replies[0])))
  expect(generate).toHaveBeenCalledTimes(1)
})

it("answers player, partnership and first-innings questions from the scorecard", async () => {
  let last: Row | undefined
  const balls = (["four", "wide", "wicket", "bye", "six"] as const)
    .map(outcome => publicBall(last = nextRow("demo", last, outcome)))
  const ask = createAsk()
  expect(await ask("How many runs did Sai Sudharsan score?", balls)).toContain("4 runs")
  expect(await ask("What's Sudharsan's score?", balls)).toContain("4 runs")
  expect(await ask("Bowling figures for Bhuvneshwar Kumar?", balls)).toContain("0.4 overs, 11 runs conceded, 1 wicket")
  expect(await ask("Current partnership?", balls)).toContain("7 runs")
  expect(await ask("Who's bowling?", balls)).toContain("Bhuvneshwar Kumar")
  expect(await ask("First innings score?", balls)).toContain("can’t answer")
  expect(await ask("First innings score?", [{ ...balls[0], innings: 2, target: 171 }])).toContain("170 runs")
  expect(await ask("How many runs did Nobody score?", balls)).toContain("can’t answer")
})

it("reserves requests for moderation and restores minute and day budgets", () => {
  const allow = requestBudget()
  for (let i = 0; i < 8; i++) expect(allow("summary", 0)).toBe(true)
  expect(allow("summary", 0)).toBe(false)
  expect(allow("ask", 0)).toBe(true)
  expect(allow("commentary", 0)).toBe(true)
  expect(allow("ask", 0)).toBe(false)
  for (let i = 0; i < 5; i++) expect(allow("chat", 0)).toBe(true)
  expect(allow("chat", 59_999)).toBe(false)
  for (let i = 15; i < 500; i++) expect(allow("chat", i * 60_000)).toBe(true)
  expect(allow("chat", 86_399_999)).toBe(false)
  expect(allow("chat", 86_400_000)).toBe(true)
})

it("shares identical checks, expires results and never reuses moderation failures", async () => {
  const generate = vi.fn().mockResolvedValue({ safe: true })
  const check = chatModerator(generate)
  await Promise.all([check("Great shot", 0), check("Great shot", 0)])
  expect(await check("Great shot", 10)).toBe(true)
  expect(generate).toHaveBeenCalledTimes(1)
  generate.mockRejectedValueOnce(new Error("Quota"))
  await expect(check("Great shot", 60000)).rejects.toThrow()
  expect(await check("Great shot", 60001)).toBe(true)
  expect(generate).toHaveBeenCalledTimes(3)
  expect(await check("Great shot idiot", 60002)).toBe(false)
})

it("keeps direct answers available and retries a failed paraphrase check", async () => {
  const generate = vi.fn().mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValue({ intent: "score" })
  const ask = createAsk(generate)
  const balls = [publicBall(nextRow("demo", undefined, "wide"))]
  expect(await ask("Where do we stand?", balls)).toContain("can’t answer")
  expect(await ask("What's the score?", balls)).toContain("1/0")
  expect(await ask("Where do we stand?", balls)).toContain("1/0")
  expect(await ask("Where do we stand?", [publicBall(nextRow("demo", undefined, "six"))])).toContain("6/0")
  expect(generate).toHaveBeenCalledTimes(2)
})

it("rejects invented commentary and requires three distinct highlights", async () => {
  const ball = publicBall(nextRow("demo", undefined, "four"))
  expect(await writeLine(async () => ({ line: "That’s four!" }), ball)).toBe("That’s four!")
  await expect(writeLine(async () => ({ line: "Four! Reaches 100!" }), ball)).rejects.toThrow()
  await expect(highlights(async () => ({ indexes: [0,0,1] }), [ball])).rejects.toThrow()
  const result = await highlights(async () => ({ indexes: [0,1,3] }), [ball])
  expect(result).toHaveLength(3)
  expect(result[2]).toBe("0.1 · Sai Sudharsan hit 4.")
})

it("accepts Gemini's natural articles only for the matching outcome", async () => {
  const single = publicBall(nextRow("demo", undefined, "single"))
  const wicket = publicBall(nextRow("demo", undefined, "wicket"))
  const line = async () => ({ line: "That’s a single." })
  expect(await writeLine(line, single)).toBe("That’s a single.")
  expect(await writeLine(async () => ({ line: "That’s a wicket" }), wicket)).toBe("That’s a wicket")
  await expect(writeLine(line, wicket)).rejects.toThrow()
})

it("uses the REST response envelope and rejects HTTP failures without leaking the key", async () => {
  vi.stubEnv("GEMINI_API_KEY", "test-only")
  vi.stubEnv("GEMINI_MODEL", "test-model")
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({
    candidates: [{ content: { parts: [{ text: '{"safe":true}' }] } }],
  })).mockResolvedValueOnce(new Response(null, { status: 429 }))
  vi.stubGlobal("fetch", fetch)
  try {
    const generate = gemini()!
    expect(await moderate("Great shot", generate)).toBe(true)
    expect(fetch.mock.calls[0][0]).not.toContain("test-only")
    await expect(moderate("Nice", generate)).rejects.toThrow("Generation unavailable")
  } finally {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})

it("includes database latency in the 2.5-second simulation interval", async () => {
  vi.useFakeTimers()
  const started = Date.now()
  const times: number[] = []
  const store = {
    async advance() {
      // Lock and read the latest delivery before recording the new timestamp.
      await new Promise(resolve => setTimeout(resolve, 600))
      const row = nextRow("demo", undefined, "dot")
      await new Promise(resolve => setTimeout(resolve, 300))
      return { row, settled: false }
    },
    ball: publicBall,
  } as unknown as MatchStore
  const live = liveMatch(store, () => times.push(Date.now() - started))
  try {
    const firstTick = live.start()
    await vi.advanceTimersByTimeAsync(6000)
    await firstTick
    expect(times).toEqual([900, 3400, 5900])
  } finally {
    live.stop()
    vi.useRealTimers()
  }
})

it("broadcasts three equivalent deliveries while one generation is still pending", async () => {
  let last: Row | undefined
  let resolve!: (output: unknown) => void
  const generate = vi.fn(() => new Promise<unknown>(done => { resolve = done }))
  const saveLine = vi.fn()
  const store = {
    async advance() {
      last = nextRow("demo", last, "four")
      return { row: last, settled: false }
    },
    ball: publicBall, saveLine, pendingSummary: async () => undefined,
  } as unknown as MatchStore
  const publish = vi.fn()
  const live = liveMatch(store, publish, generate, () => true)
  for (let i = 0; i < 3; i++) await live.tick()
  expect(generate).toHaveBeenCalledTimes(1)
  expect(publish.mock.calls.map(([b]) => b.seq)).toEqual([1,2,3])
  resolve({ line: "Four!" })
  await expect.poll(() => saveLine.mock.calls).toEqual([["four", "Four!"]])
  expect(publish.mock.calls.at(-1)?.[0].type).toBe("commentary")
})

it("backs off repeated commentary failures and pauses retries without viewers", async () => {
  let watching = false
  const row = nextRow("demo", undefined, "single")
  const store = {
    async advance() { return { row, settled: false } },
    pendingSummary: async () => undefined,
    ball: publicBall,
  } as unknown as MatchStore
  const generate = vi.fn().mockRejectedValue(new Error("Quota exceeded"))
  const live = liveMatch(store, vi.fn(), generate, () => watching)
  vi.useFakeTimers()
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
  try {
    async function tickAfter(ms: number) {
      await vi.advanceTimersByTimeAsync(ms)
      await live.tick()
    }
    await tickAfter(0)
    await tickAfter(60_000)
    expect(generate).not.toHaveBeenCalled()
    watching = true
    await tickAfter(0)
    await tickAfter(60_000)
    expect(generate).toHaveBeenCalledTimes(2)
    watching = false
    await tickAfter(120_000)
    expect(generate).toHaveBeenCalledTimes(2)
    watching = true
    await tickAfter(0)
    expect(generate).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(0)
  } finally {
    warn.mockRestore()
    vi.useRealTimers()
  }
})

it("does not start a summary call if the last member leaves during the innings read", async () => {
  let watching = true
  const row = nextRow("demo", undefined, "dot")
  const generate = vi.fn()
  const store = {
    advance: async () => ({ row, settled: false }),
    ball: (ball: Row) => publicBall(ball, "Dot ball"),
    pendingSummary: async () => row,
    inningsRows: async () => { watching = false; return [row] },
  } as unknown as MatchStore
  const live = liveMatch(store, vi.fn(), generate, () => watching)
  await live.tick()
  await expect.poll(() => watching).toBe(false)
  await live.tick()
  expect(generate).not.toHaveBeenCalled()
})

it("prioritizes the newest queued summary when a viewer returns", async () => {
  let watching = false
  const row = nextRow("demo", undefined, "dot")
  const first = { ...row, legalBalls: 120, over: 20, seq: 120 }
  const second = { ...first, innings: 2, seq: 240 }
  const rows = [first, second, row, row]
  const saveSummary = vi.fn()
  const store = {
    async advance() { return { row: rows.shift(), settled: false } },
    pendingSummary: async () => second,
    ball: (ball: Row) => publicBall(ball, "Dot ball"),
    inningsRows: async (ball: Row) => [ball],
    saveSummary,
  } as unknown as MatchStore
  const generate = vi.fn(async () => ({ indexes: [0,1,2] }))
  const live = liveMatch(store, vi.fn(), generate, () => watching)
  await live.tick()
  await live.tick()
  expect(generate).not.toHaveBeenCalled()
  watching = true
  await live.tick()
  await live.tick()
  await expect.poll(() => saveSummary.mock.calls.length).toBe(1)
  expect(saveSummary.mock.calls[0][0]).toBe(second)
  expect(generate).toHaveBeenCalledTimes(1)
})

it("retries failed summary generation after a delay without blocking balls", async () => {
  const last = nextRow("demo", undefined, "single")
  const saveSummary = vi.fn()
  const store = {
    advance: async () => ({ row: last, settled: false }),
    ball: (row: Row) => publicBall(row, "A single."),
    pendingSummary: async () => last,
    inningsRows: async () => [last], saveSummary,
  } as unknown as MatchStore
  const generate = vi.fn().mockRejectedValueOnce(new Error("Timeout")).mockResolvedValue({ indexes: [0,1,2] })
  const live = liveMatch(store, vi.fn(), generate, () => true)
  vi.useFakeTimers()
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
  try {
    for (const ms of [0, 5000, 55000]) {
      await vi.advanceTimersByTimeAsync(ms)
      expect(await live.tick()).toBeDefined()
    }
    await vi.advanceTimersByTimeAsync(0)
    expect(generate).toHaveBeenCalledTimes(2)
    expect(saveSummary).toHaveBeenCalledTimes(1)
  } finally {
    warn.mockRestore()
    vi.useRealTimers()
  }
})
