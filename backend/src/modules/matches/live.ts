import type { Ball, Update } from "@krikbuzz/shared"
import type { MatchStore } from "./store.js"
import { highlights, writeLine, type Generate } from "../ai/gemini.js"

export type Publish = (update: Update) => void

export function liveMatch(store: MatchStore, publish: Publish, generate?: Generate) {
  const pending = new Set<string>()
  const retry = new Map<string, number>()
  let timer: NodeJS.Timeout | undefined
  let stopped = false
  let writing = false

  function background(key: string, task: () => Promise<void>) {
    if (pending.has(key) || (retry.get(key) ?? 0) > Date.now()) return
    pending.add(key)
    task().catch(() => {
      if (!key.startsWith("summary") && key !== "leaderboard") retry.set(key, Date.now() + 60000)
      console.warn("Background match update unavailable", key)
    }).finally(() => pending.delete(key))
  }

  async function tick(manual = false): Promise<Ball | undefined> {
    if (writing || stopped) return
    writing = true
    try {
      const result = await store.advance(manual)
      if (!result) return
      const { row, settled } = result
      const ball = store.ball(row)
      publish(ball)
      if (settled) background("leaderboard", async () => {
        publish({ type: "leaderboard", leaderboard: await store.leaderboard() })
      })
      const { outcome, cycle, innings } = ball
      if (generate && !ball.commentary) background(outcome, async () => {
        const commentary = await writeLine(generate, ball)
        await store.saveLine(outcome, commentary)
        publish({ type: "commentary", outcome, commentary })
      })
      if (generate && ball.finished) background(`summary-${cycle}-${innings}`, async () => {
        const rows = await store.inningsRows(row)
        const lines = await highlights(generate, rows.map(store.ball))
        await store.saveSummary(row, lines)
        publish({ type: "summary", summary: { cycle, innings, highlights: lines } })
      })
      return ball
    } finally {
      writing = false
    }
  }

  async function loop() {
    // Include lock acquisition, the latest delivery read and the commit in one interval.
    const started = performance.now()
    let wait = 500
    try {
      const ball = await tick()
      // A manual delivery may land just before our regular timer. Recheck
      // promptly if another writer already advanced the stream.
      if (ball) wait = Math.max(100, 2500 - (performance.now() - started))
    } catch {
      console.error("Demo delivery failed. Retrying on the next tick.")
    }
    if (!stopped) timer = setTimeout(loop, wait)
  }

  return { store, publish, generate, tick, start: loop, stop() { stopped = true; clearTimeout(timer) } }
}
export type Live = ReturnType<typeof liveMatch>
