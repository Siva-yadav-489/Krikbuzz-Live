import { oversPerInnings, type Ball, type Outcome, type WindowKey } from "@krikbuzz/shared"
import type { deliveries } from "../../db/schema.js"
import { applyDelivery, scorecard, startInnings } from "./scorecard.js"

export type Row = typeof deliveries.$inferSelect
// Starting XIs from the 2026 IPL final. The bowling rotation and outcomes are simulated.
const players = [
  ["Sai Sudharsan", "Shubman Gill", "Jos Buttler", "Washington Sundar", "Rahul Tewatia",
    "Nishant Sindhu", "Jason Holder", "Rashid Khan", "Kagiso Rabada", "Arshad Khan", "Mohammed Siraj"],
  ["Virat Kohli", "Devdutt Padikkal", "Rajat Patidar", "Jitesh Sharma", "Tim David",
    "Krunal Pandya", "Romario Shepherd", "Bhuvneshwar Kumar", "Jacob Duffy", "Josh Hazlewood", "Rasikh Salam Dar"],
]
const bowlingOrder = [
  [10, 8, 9, 6, 7],
  [7, 9, 8, 5, 10],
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
  const fielding = 2 - innings
  const rotation = bowlingOrder[fielding]
  return {
    type: "ball", matchId, cycle, innings, over, time, seq, outcome, target, runs, wickets, legalBalls,
    overs, runRate, wicket, batRuns, extras: wides + noBalls + byes + legByes, legal: !wides && !noBalls,
    batter: players[innings - 1][row.striker], bowler: players[fielding][rotation[(over - 1) % rotation.length]],
    finished: ended(row), next: nextWindow(row), commentary,
  }
}
