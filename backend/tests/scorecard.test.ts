import { expect, it } from "vitest"
import { applyDelivery, scorecard, startInnings } from "../src/modules/matches/scorecard.js"

const dot = { batRuns: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0, wicket: false }

it("scores illegal deliveries before the first legal ball without dividing by zero", () => {
  const wide = applyDelivery(startInnings(), { ...dot, seq: 1, wides: 2 })
  const free = applyDelivery(wide, { ...dot, seq: 2, noBalls: 1, batRuns: 4 })
  expect(scorecard(free)).toMatchObject({ lastSeq: 2, runs: 7, overs: "0.0", runRate: null })
  expect(wide.runs).toBe(2)
})

it("counts byes, leg byes and wickets and rebuilds the same score after a restart", () => {
  const balls = [
    { ...dot, seq: 1, byes: 2 },
    { ...dot, seq: 2, legByes: 1 },
    { ...dot, seq: 3, wicket: true },
    { ...dot, seq: 4, batRuns: 4 },
    { ...dot, seq: 5 },
    { ...dot, seq: 6, wides: 1 },
    { ...dot, seq: 7, batRuns: 2 },
    { ...dot, seq: 8, batRuns: 1 },
  ]
  const snapshot = balls.slice(0, 6).reduce(applyDelivery, startInnings())
  expect(scorecard(snapshot)).toMatchObject({ overs: "0.5", runs: 8, wickets: 1, runRate: 9.6 })
  expect(scorecard(applyDelivery(snapshot, balls[6]))).toMatchObject({ overs: "1.0", runRate: 10 })
  const resumed = balls.slice(6).reduce(applyDelivery, snapshot)
  expect(resumed).toEqual(balls.reduce(applyDelivery, startInnings()))
  expect(scorecard(resumed)).toMatchObject({ overs: "1.1", runs: 11, runRate: 9.43 })
})

it("resets totals while preserving the match cursor and refuses duplicates and gaps", () => {
  const next = startInnings(40)
  expect(() => applyDelivery(next, { ...dot, seq: 40 })).toThrow("Expected delivery 41")
  expect(() => applyDelivery(next, { ...dot, seq: 42 })).toThrow("Expected delivery 41")
  expect(applyDelivery(next, { ...dot, seq: 41 })).toEqual({ lastSeq: 41, legalBalls: 1, runs: 0, wickets: 0 })
})

it("rejects invalid counts and conflicting extras", () => {
  for (const invalid of [{ byes: -1 }, { batRuns: 0.5 }, { wides: 1, noBalls: 1 },
    { wides: 1, batRuns: 2 }, { legByes: 1, byes: 1 }, { byes: 1, batRuns: 1 }]) {
    expect(() => applyDelivery(startInnings(), { ...dot, seq: 1, ...invalid })).toThrow()
  }
})
