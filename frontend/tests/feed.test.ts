import { expect, it, vi } from "vitest"
import { pickKey, PredictionResult } from "../src/components/PredictionResult"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { type Ball, type Match } from "@krikbuzz/shared"
import { groupOvers, merge } from "../src/hooks/useMatch"
import { BallFeed, overRuns } from "../src/components/BallFeed"
import { InningsHighlights } from "../src/components/InningsHighlights"

function ball(seq: number, over: number, change: Partial<Ball> = {}): Ball {
  return {
    type: "ball", matchId: "demo", seq, cycle: 1, innings: 1, over, time: seq * 2500,
    outcome: "single", batRuns: 1, extras: 0, legal: true, wicket: false,
    batter: "Sai Sudharsan", bowler: "Bhuvneshwar Kumar", runs: seq, wickets: 0,
    legalBalls: seq, overs: "0.1", runRate: 6, target: null, finished: false,
    next: { cycle: 1, innings: 1, over: over + 1 }, commentary: null, ...change,
  }
}

it("keeps the latest two overs complete by default and retains older groups when expanded", () => {
  const balls = [ball(1, 1), ball(2, 2), ball(3, 2, { outcome: "wide", batRuns: 0, extras: 1, legal: false })]
  const match: Match = { id: "demo", balls, chat: [], summary: null, leaderboard: [], next: balls[2].next }
  const third = ball(4, 3)
  const updated = merge(match, third)
  expect(updated.balls.map(b => b.seq)).toEqual([2, 3, 4])
  expect(overRuns(groupOvers(updated.balls)[0])).toBe(2)
  expect(merge(updated, third)).toBe(updated)
  expect(merge(match, third, true).balls.map(b => b.seq)).toEqual([1, 2, 3, 4])
})

it("separates repeated over numbers across innings and games", () => {
  const balls = [ball(1, 1), ball(2, 1, { innings: 2 }), ball(3, 1, { cycle: 2 })]
  expect(groupOvers(balls)).toHaveLength(3)
})

it("keeps the latest highlights visible when an older summary is retried", () => {
  const summary = { cycle: 3, innings: 2, highlights: ["a", "b", "c"] }
  const match: Match = { id: "demo", balls: [], leaderboard: [], chat: [], summary, next: ball(1, 1).next }
  expect(merge(match, { type: "summary", summary: { ...summary, innings: 1 } })).toBe(match)
  expect(merge(match, { type: "summary", summary: { ...summary, cycle: 4 } }).summary?.cycle).toBe(4)
})

it("only shows highlights for the last completed innings during replay and live updates", () => {
  const first = ball(1, 1, { cycle: 60 })
  const summary = { cycle: 60, innings: 1, highlights: ["Score", "Extras", "Boundaries"] }
  const render = (match: Match) => renderToStaticMarkup(createElement(InningsHighlights, {
    last: match.balls.at(-1), summary: match.summary,
  }))
  const replay: Match = { id: "demo", balls: [first], leaderboard: [], chat: [], summary, next: first.next }
  expect(render(replay)).toBe("")
  const end = merge(replay, ball(2, 20, { cycle: 60, finished: true }))
  expect(render(end)).toContain("Game 60 · Innings 1")
  const chase = merge(end, ball(3, 1, { cycle: 60, innings: 2 }))
  expect(render(chase)).toContain("Game 60 · Innings 1")
  expect(render(merge({ ...chase, summary: null }, {
    type: "summary", summary: { ...summary, cycle: 58 },
  }))).toBe("")

  const final = merge(chase, ball(4, 1, { cycle: 60, innings: 2, finished: true }))
  expect(render(final)).toBe("")
  const nextGame = merge(final, ball(5, 1, { cycle: 61 }))
  const delayed = merge(nextGame, { type: "summary", summary: { ...summary, innings: 2 } })
  expect(render(delayed)).toContain("Previous game · Innings 2")
  expect(render(merge(delayed, ball(6, 20, { cycle: 61, finished: true })))).toBe("")
})

it("keeps guest delivery details visible and offers sign-in instead of AI content", () => {
  const login = vi.fn()
  const last = ball(51, 9, { commentary: "Private commentary" })
  const feed = renderToStaticMarkup(createElement(BallFeed, {
    match: { balls: [last] }, history: "initial", loadOlder: async () => {}, collapse: () => {}, login,
  }))
  const highlights = renderToStaticMarkup(createElement(InningsHighlights, {
    last, summary: { cycle: 1, innings: 1, highlights: ["Private highlight"] }, login,
  }))
  expect(feed).toContain("Ball by ball")
  expect(feed).toContain("Sai Sudharsan")
  expect(feed).toContain("One run")
  expect(feed).toContain("Sign in for AI commentary")
  expect(feed).toContain("Load previous over")
  expect(highlights).toContain("Innings highlights")
  expect(highlights).toContain('aria-haspopup="dialog"')
  expect(feed + highlights).not.toContain("Private")
  expect(login).not.toHaveBeenCalled()
})

it("explains an unplayed over without hiding the last played result", () => {
  const end = ball(10, 2, { finished: true })
  const cancelled = pickKey("fan", { ...end, over: 3 })
  const picks = new Map([[cancelled, "0-5"]])
  vi.stubGlobal("sessionStorage", { getItem: (key: string) => picks.get(key) })
  try {
    const render = () => renderToStaticMarkup(createElement(PredictionResult, { userId: "fan", balls: [end] }))
    expect(render()).toContain("Over 3 pick cancelled")
    expect(render()).not.toContain("Missed")
    picks.set(pickKey("fan", end), "0-5")
    expect(render()).toContain("Correct!")
    expect(render()).toContain("Over 3 pick cancelled")
  } finally {
    vi.unstubAllGlobals()
  }
})

it("shows cricket delivery labels and hides sequence IDs in saved highlights and tooltips", () => {
  const last = ball(3015, 9, { innings: 2, legalBalls: 54, runs: 72, commentary: "A single." })
  const match: Match = {
    id: "demo", balls: [last], chat: [], leaderboard: [], next: last.next,
    summary: { cycle: 1, innings: 1, highlights: [
      "Ball #2971 · Rahul Tewatia hit 4.", "8.6 · Rashid Khan hit 4.", "14 boundaries.",
    ] },
  }
  const html = renderToStaticMarkup(createElement(BallFeed, {
    match, history: "initial", loadOlder: async () => {}, collapse: () => {},
  }))
  expect(html).not.toContain("<details")
  const highlights = renderToStaticMarkup(createElement(InningsHighlights, { last, summary: match.summary }))
  expect(highlights).toContain("Innings highlights")
  expect(highlights).toContain("<ul>")
  expect(highlights.match(/<li>/g)).toHaveLength(3)
  expect(highlights).toContain("Rahul Tewatia hit 4.")
  expect(highlights).toContain("8.6 · Rashid Khan hit 4.")
  expect(highlights).not.toContain("Ball #2971")
  expect(html).toContain("<small>8.6</small>")
  expect(html).toContain('aria-label="AI commentary"')
  expect(html).toContain("</svg>A single.")
  expect(html).not.toContain(">AI<")
  expect(html).not.toMatch(/2971|3015|Ball #|Sequence/)
})
