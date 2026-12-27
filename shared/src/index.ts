import { z } from "zod"

export const healthSchema = z.strictObject({ status: z.literal("ok") })
export type HealthResponse = z.infer<typeof healthSchema>

export const roleSchema = z.enum(["fan", "admin"])
const email = z.string().trim().toLowerCase().max(254).pipe(z.email())
const password = z.string().min(8).max(128)
const name = z.string().trim().min(1).max(80)

export const loginSchema = z.strictObject({ email, password })
export const signupSchema = loginSchema.extend({ name })
export const userSchema = z.strictObject({ id: z.uuid(), email, name, role: roleSchema })
export const sessionSchema = z.strictObject({ token: z.string().min(1), user: userSchema })
export const currentUserSchema = z.strictObject({ user: userSchema })

export type Login = z.infer<typeof loginSchema>
export type Signup = z.infer<typeof signupSchema>
export type User = z.infer<typeof userSchema>
export type Session = z.infer<typeof sessionSchema>

export const outcomes = ["dot", "single", "double", "three", "four", "six", "wide", "noBall", "bye", "legBye", "wicket"] as const
export type Outcome = typeof outcomes[number]
export const teams = ["Gujarat Titans", "Royal Challengers Bengaluru"] as const
export const abbreviations = ["GT", "RCB"] as const
export const oversPerInnings = 20
export const buckets = ["0-5", "6-10", "11+"] as const
export const predictionSchema = z.strictObject({
  cycle: z.int().positive().optional(), innings: z.int().min(1).max(2),
  over: z.int().min(1).max(oversPerInnings), bucket: z.enum(buckets),
})
export type Prediction = z.infer<typeof predictionSchema>
export const chatSchema = z.strictObject({ text: z.string().trim().min(1).max(300) })
export const askSchema = z.strictObject({ question: z.string().trim().min(1).max(300) })

export type WindowKey = { cycle: number; innings: number; over: number }

export function sameOver(a: WindowKey, b: WindowKey) {
  return a.cycle === b.cycle && a.innings === b.innings && a.over === b.over
}

export function points(runs: number, bucket: Prediction["bucket"]) {
  const actual = runs <= 5 ? 0 : runs <= 10 ? 1 : 2
  const distance = Math.abs(actual - buckets.indexOf(bucket))
  return distance === 0 ? 10 : distance === 1 ? 3 : 0
}

export type Ball = WindowKey & {
  type: "ball"
  matchId: string
  seq: number
  time: number
  batter: string
  bowler: string
  outcome: Outcome
  batRuns: number
  extras: number
  legal: boolean
  wicket: boolean
  runs: number
  wickets: number
  legalBalls: number
  overs: string
  runRate: number | null
  target: number | null
  finished: boolean
  next: WindowKey
  commentary: string | null
}

// Guest responses and offline storage share this projection. Never mutate a
// cached delivery that a signed-in reader may be receiving at the same time.
export function scoreOnly(ball: Ball): Ball {
  return { ...ball, commentary: null }
}

// The sixth delivery is 8.6 even though the scoreboard already reads 9.0 overs.
export function deliveryLabel({ over, legalBalls, legal }: Ball) {
  const completed = over - 1
  const position = legalBalls - completed * 6 + Number(!legal)
  return `${completed}.${position}`
}

export type Chat = { name: string; text: string; time: number; id: number }
export type Rank = { id: string; name: string; points: number }
export type Summary = { cycle: number; innings: number; highlights: string[] }

// The simulator starts a new game immediately after the chase ends.
export function lastCompletedInnings(last?: Ball) {
  if (!last) return null
  const { cycle, innings } = last
  if (last.finished) return { cycle, innings }
  if (innings === 2) return { cycle, innings: 1 }
  return cycle > 1 ? { cycle: cycle - 1, innings: 2 } : null
}

export type Update = Ball | { type: "chat"; message: Chat } |
  { type: "leaderboard"; leaderboard: Rank[] } |
  { type: "commentary"; outcome: Outcome; commentary: string } |
  { type: "summary"; summary: Summary }

export type Match = {
  id: string
  aiConfigured?: boolean
  balls: Ball[]
  chat: Chat[]
  leaderboard: Rank[]
  summary: Summary | null
  next: WindowKey
}
