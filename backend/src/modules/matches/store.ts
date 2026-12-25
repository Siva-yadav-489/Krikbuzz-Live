import { and, desc, eq, gt, isNull, lt, lte, sql } from "drizzle-orm"
import type { Ball, Match, Prediction, Rank, User, WindowKey } from "@krikbuzz/shared"
import type { openDatabase } from "../../db/index.js"
import { commentary, deliveries as d, messages, predictions as p, summaries, users } from "../../db/schema.js"
import { points, sameOver } from "@krikbuzz/shared"
import { ended, nextRow, nextWindow, publicBall, type Row } from "./game.js"

type Database = ReturnType<typeof openDatabase>["db"]
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0]

export function matchStore(db: Database, id = "demo") {
  const match = eq(d.matchId, id)
  const lines = new Map<string, string>()

  async function latest(connection: Database | Tx = db) {
    const [row] = await connection.select().from(d).where(match).orderBy(desc(d.seq)).limit(1)
    return row as Row | undefined
  }

  // Use a transaction lock, compatible with Supabase transaction pooling.
  async function lock(tx: Tx) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${id}))`)
    return latest(tx)
  }

  function ball(row: Row) {
    return publicBall(row, lines.get(row.outcome) ?? null)
  }

  async function history(since: number, through: number): Promise<Ball[]> {
    const rows = await db.select().from(d).where(and(match, gt(d.seq, since), lte(d.seq, through)))
      .orderBy(d.seq).limit(256)
    return rows.map(ball)
  }

  // Read backwards through complete overs. Wides and no-balls make fixed row limits unreliable.
  async function recentOvers(before?: number, count = 1): Promise<Ball[]> {
    const rows: Row[] = []
    let cursor = before
    let groups = 0
    for (;;) {
      const page = await db.select().from(d).where(and(match, cursor === undefined ? undefined : lt(d.seq, cursor)))
        .orderBy(desc(d.seq)).limit(24)
      for (const row of page) {
        if (!rows.length || !sameOver(row, rows[rows.length - 1])) {
          if (++groups > count) return rows.reverse().map(ball)
        }
        rows.push(row)
        cursor = row.seq
      }
      if (page.length < 24) return rows.reverse().map(ball)
    }
  }

  // Read the current innings backwards via the primary key.
  async function inningsRows(last: Row) {
    const rows: Row[] = []
    let cursor = last.seq
    while (cursor > 0) {
      const page = await db.select().from(d).where(and(match, lte(d.seq, cursor))).orderBy(desc(d.seq)).limit(64)
      if (!page.length) break
      for (const row of page) {
        if (row.cycle !== last.cycle || row.innings !== last.innings) return rows.reverse()
        rows.push(row)
        cursor = row.seq - 1
      }
    }
    return rows.reverse()
  }

  async function advance(manual = false) {
    return db.transaction(async tx => {
      const last = await lock(tx)
      if (!manual && last && Date.now() - last.time < 2200) return
      const row = nextRow(id, last)
      await tx.insert(d).values(row)
      const settled = ended(row) || row.legalBalls === row.over * 6
      if (settled) {
        const [before] = row.over === 1 ? [] : await tx.select({ runs: d.runs }).from(d)
          .where(and(match, lte(d.seq, row.seq), eq(d.cycle, row.cycle), eq(d.innings, row.innings), eq(d.over, row.over - 1)))
          .orderBy(desc(d.seq)).limit(1)
        const runs = row.runs - (before?.runs ?? 0)
        await tx.update(p).set({ points: sql`case ${p.bucket}
          when '0-5' then ${points(runs, "0-5")}::int
          when '6-10' then ${points(runs, "6-10")}::int
          else ${points(runs, "11+")}::int end` })
          .where(and(eq(p.matchId, id), eq(p.cycle, row.cycle), eq(p.innings, row.innings),
            eq(p.over, row.over), isNull(p.points)))
      }
      return { row, settled }
    })
  }

  async function predict(userId: string, input: Prediction) {
    return db.transaction(async tx => {
      const window = nextWindow(await lock(tx))
      if (input.innings !== window.innings || input.over !== window.over ||
          (input.cycle !== undefined && window.cycle !== input.cycle)) return "locked"
      const rows = await tx.insert(p).values({ matchId: id, userId, ...window, bucket: input.bucket })
        .onConflictDoNothing().returning({ bucket: p.bucket })
      return rows.length ? "accepted" : "duplicate"
    })
  }

  async function leaderboard(): Promise<Rank[]> {
    const total = sql<number>`coalesce(sum(${p.points}), 0)::int`
    return db.select({ id: users.id, name: users.name, points: total }).from(p)
      .innerJoin(users, eq(p.userId, users.id)).where(eq(p.matchId, id))
      .groupBy(users.id).orderBy(desc(total), users.id)
  }

  async function snapshot(): Promise<Match> {
    const balls = await recentOvers(undefined, 2)
    const chat = await db.select({ name: users.name, text: messages.text, time: messages.time, id: messages.id })
      .from(messages).innerJoin(users, eq(messages.userId, users.id))
      .where(eq(messages.matchId, id)).orderBy(desc(messages.id)).limit(40)
    const [summary] = await db.select().from(summaries).where(eq(summaries.matchId, id))
      .orderBy(desc(summaries.cycle), desc(summaries.innings)).limit(1)
    return { id, next: balls.at(-1)?.next ?? nextWindow(), balls,
      chat: chat.reverse(), leaderboard: await leaderboard(), summary: summary ?? null }
  }

  // Concurrent page loads can share one snapshot. Never reuse a completed read.
  let reading: Promise<Match> | undefined
  return {
    id, latest, history, recentOvers, advance, predict, leaderboard, ball, inningsRows,
    snapshot() {
      reading ??= snapshot().finally(() => { reading = undefined })
      return reading
    },
    async post(user: User, text: string) {
      const time = Date.now()
      const [message] = await db.insert(messages).values({ userId: user.id, time, text, matchId: id })
        .returning({ id: messages.id })
      return { name: user.name, time, text, id: message.id }
    },
    async loadLines() {
      for (const entry of await db.select().from(commentary)) lines.set(entry.outcome, entry.line)
    },
    async saveLine(outcome: Row["outcome"], line: string) {
      await db.insert(commentary).values({ outcome, line }).onConflictDoNothing()
      lines.set(outcome, line)
    },
    async saveSummary({ cycle, innings }: WindowKey, highlights: string[]) {
      await db.insert(summaries).values({ matchId: id, cycle, innings, highlights }).onConflictDoNothing()
    },
  }
}
export type MatchStore = ReturnType<typeof matchStore>
