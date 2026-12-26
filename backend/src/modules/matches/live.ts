import type { Ball, Update } from "@krikbuzz/shared"
import type { MatchStore } from "./store.js"
import { highlights, writeLine, type Generate } from "../ai/gemini.js"

export type Publish = (update: Update) => void

export function liveMatch(store: MatchStore, publish: Publish, generate?: Generate, hasSignedInViewers = () => false) {
  let nextSummaryCheck = 0
  const pending = new Set<string>()
  const retry = new Map<string, { at: number; delay: number }>()
  let timer: NodeJS.Timeout | undefined
  let stopped = false
  let writing = false

  function background(key: string, task: () => Promise<void>) {
    const previous = retry.get(key)
    if (pending.has(key) || (previous && previous.at > Date.now())) return
    pending.add(key)
    task().then(() => retry.delete(key)).catch(() => {
      if (key !== "leaderboard") {
        const delay = Math.min(3_600_000, previous ? previous.delay * 2 : 60_000)
        retry.set(key, { at: Date.now() + delay, delay })
      }
      console.warn("Background match update unavailable", key)
    }).finally(() => pending.delete(key))
  }

  async function tick(manual = false): Promise<Ball | undefined> {
    if (writing || stopped) return
    writing = true
    try {
      const result = await store.advance(manual, !!generate && hasSignedInViewers())
      if (!result) return
      const { row, settled } = result
      const writeMs = Date.now() - row.time
      const ball = store.ball(row)
      publish(ball)
      if (writeMs > 500) console.warn("Slow delivery write", { seq: row.seq, writeMs, settled })
      if (ball.finished) nextSummaryCheck = 0
      if (!hasSignedInViewers()) return ball
      if (settled) background("leaderboard", async () => {
        publish({ type: "leaderboard", leaderboard: await store.leaderboard() })
      })
      const { outcome } = ball
      if (generate && !ball.commentary) background(outcome, async () => {
        const commentary = await writeLine(generate, ball)
        await store.saveLine(outcome, commentary)
        publish({ type: "commentary", outcome, commentary })
      })
      // Recover after a restart, prioritize new innings, and pace older work.
      if (generate && Date.now() >= nextSummaryCheck) background("summary", async () => {
        nextSummaryCheck = Infinity
        try {
          const completed = await store.pendingSummary()
          if (!completed) return
          const { cycle, innings } = completed
          const rows = await store.inningsRows(completed)
          // The final signed-in viewer may have left during the database reads.
          if (!hasSignedInViewers()) {
            nextSummaryCheck = 0
            return
          }
          const lines = await highlights(generate, rows.map(store.ball))
          await store.saveSummary(completed, lines)
          publish({ type: "summary", summary: { cycle, innings, highlights: lines } })
          nextSummaryCheck = Math.min(nextSummaryCheck, Date.now() + 300_000)
        } catch (error) {
          nextSummaryCheck = 0
          throw error
        }
      })
      return ball
    } finally {
      writing = false
    }
  }

  async function loop() {
    // Include the entire write and broadcast in one interval.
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
