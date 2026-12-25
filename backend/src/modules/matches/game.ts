import { oversPerInnings, type Ball, type Outcome, type WindowKey } from "@krikbuzz/shared"
import type { deliveries } from "../../db/schema.js"
import { applyDelivery, scorecard, startInnings } from "./scorecard.js"

export type Row = typeof deliveries.$inferSelect
const players = [
  ["Arun", "Kabir", "Rohan", "Neel", "Kiran", "Dev", "Adi", "Mohit", "Yash", "Jay", "Vijay"],
  ["Aman", "Vikram", "Suraj", "Nikhil", "Harsh", "Ravi", "Ishan", "Raj", "Kunal", "Dhruv", "Varun"],
]
const bat: Partial<Record<Outcome, number>> = { single: 1, double: 2, three: 3, four: 4, six: 6 }
const chances: Outcome[] = [
  "dot", "dot", "dot", "dot", "dot", "single", "single", "single", "single", "single",
  "double", "double", "three", "four", "four", "six", "wicket", "wide", "noBall", "bye", "legBye",
]

export function facts(outcome: Outcome) {
  return {
    batRuns: bat[outcome] ?? 0, wides: Number(outcome === "wide"), noBalls: Number(outcome === "noBall"),
    byes: Number(outcome === "bye"), legByes: Number(outcome === "legBye"), wicket: outcome === "wicket",
  }
}

export function ended(row: Row) {
  return row.legalBalls >= oversPerInnings * 6 || row.wickets >= 10 ||
    (row.target !== null && row.runs >= row.target)
}

export function nextWindow(row?: Row): WindowKey {
  if (!row) return { cycle: 1, innings: 1, over: 1 }
  const { cycle, innings, over } = row
  if (over < oversPerInnings && !ended(row)) return { cycle, innings, over: over + 1 }
  return innings === 1 ? { cycle, innings: 2, over: 1 } : { cycle: cycle + 1, innings: 1, over: 1 }
}

export function nextRow(matchId: string, last?: Row, outcome = chances[Math.floor(Math.random() * chances.length)]): Row {
  const fresh = !last || ended(last)
  const seq = (last?.seq ?? 0) + 1
  const { innings, cycle } = fresh ? nextWindow(last) : last
  const before = fresh ? startInnings(seq - 1) : { ...last, lastSeq: last.seq }
  const over = Math.floor(before.legalBalls / 6) + 1
  const { runs, wickets, legalBalls } = applyDelivery(before, { seq, ...facts(outcome) })
  const target = fresh ? last?.innings === 1 ? last.runs + 1 : null : last.target
  let striker = 0
  let partner = 1
  if (!fresh) {
    striker = last.outcome === "wicket" ? last.wickets + 1 : last.striker
    partner = last.partner
    const crossed = ["single", "three", "bye", "legBye"].includes(last.outcome)
    if (crossed !== (last.over !== over)) [striker, partner] = [partner, striker]
  }
  return { matchId, seq, time: Date.now(), cycle, innings, over, outcome, striker, partner,
    runs, wickets, legalBalls, target }
}

export function publicBall(row: Row, commentary: string | null = null): Ball {
  const { matchId, cycle, innings, over, time, seq, outcome, target, runs, wickets, legalBalls } = row
  const { overs, runRate } = scorecard({ lastSeq: seq, runs, wickets, legalBalls })
  const { batRuns, wides, noBalls, byes, legByes, wicket } = facts(outcome)
  return {
    type: "ball", matchId, cycle, innings, over, time, seq, outcome, target, runs, wickets, legalBalls,
    overs, runRate, wicket, batRuns, extras: wides + noBalls + byes + legByes, legal: !wides && !noBalls,
    batter: players[innings - 1][row.striker], bowler: players[2 - innings][10 - (over - 1) % 4],
    finished: ended(row), next: nextWindow(row), commentary,
  }
}
