import { and, desc, eq, gt, gte, isNull, lte, sql } from "drizzle-orm"
import type { Ball, Match, Prediction, Rank, User, WindowKey } from "@krikbuzz/shared"
import type { openDatabase } from "../../db/index.js"
import { commentary, deliveries as d, messages, predictions as p, summaries, users } from "../../db/schema.js"
import { lastCompletedInnings, oversPerInnings, points, sameOver, scoreOnly } from "@krikbuzz/shared"
import { ended, nextRow, nextWindow, publicBall, type Row } from "./game.js"

type Database = ReturnType<typeof openDatabase>["db"]
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0]

// A local preview can serve the production bundle too. Only Render owns the live sequence.
export function demoStore({ db, writer }: Pick<ReturnType<typeof openDatabase>, "db" | "writer">, onRender: boolean) {
  return matchStore(db, onRender ? "demo" : "demo-local", writer, "demo")
}

// Keep the database key (including advisory locks) separate from the public API name.
export function matchStore(db: Database, id = "demo", writer = db, publicId = id) {
  const match = eq(d.matchId, id)
  const lines = new Map<string, string>()

  async function latest(connection: Database | Tx = db) {
    const [row] = await connection.select().from(d).where(match).orderBy(desc(d.seq)).limit(1)
    return row as Row | undefined
  }

  // Different fans can predict together. The delivery's exclusive lock still
  // waits for all open prediction transactions before closing the window.
  async function lock(tx: Tx) {
    await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtext(${id}))`)
    return latest(tx)
  }

  function ball(row: Row) {
    const event = publicBall(row, lines.get(row.outcome) ?? null)
    event.matchId = publicId
    return event
  }

  function deliveryRuns(row: Row) {
    const { batRuns, extras } = ball(row)
    return batRuns + extras
  }

  // Older games used five overs. A stored innings transition is authoritative
  // even if today's rules would let the earlier innings continue.
  function replayBall(row: Row, following?: Row) {
    const event = ball(row)
    if (following && (row.cycle !== following.cycle || row.innings !== following.innings)) {
      const { cycle, innings, over } = following
      event.finished = true
      event.next = { cycle, innings, over }
    }
    return event
  }

  async function history(since: number, through: number): Promise<Ball[]> {
    // One extra row resolves a transition exactly at the replay page boundary.
    const size = Math.min(256, through - since)
    if (size <= 0) return []
    const rows = await db.select().from(d).where(and(match, gt(d.seq, since)))
      .orderBy(d.seq).limit(size + 1)
    return rows.slice(0, size).filter(row => row.seq <= through).map((row, i) => replayBall(row, rows[i + 1]))
  }

  // Read backwards through complete overs. Wides and no-balls make fixed row limits unreliable.
  async function recentRows(before?: number, count = 1, connection = db) {
    const rows: Row[] = []
    let after: Row | undefined
    let cursor = before
    let groups = 0
    for (;;) {
      const page = await connection.select().from(d).where(and(match, cursor === undefined ? undefined : lte(d.seq, cursor)))
        .orderBy(desc(d.seq)).limit(24)
      for (const row of page) {
        if (row.seq === before) {
          after = row
          continue
        }
        if (!rows.length || !sameOver(row, rows[rows.length - 1])) {
          if (++groups > count) return { rows: rows.reverse(), after }
        }
        rows.push(row)
        cursor = row.seq - 1
      }
      if (page.length < 24) return { rows: rows.reverse(), after }
    }
  }

  async function recentOvers(before?: number, count = 1) {
    const { rows, after } = await recentRows(before, count)
    return rows.map((row, i) => replayBall(row, rows[i + 1] ?? after))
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

  // liveMatch serializes manual and automatic ticks. Rebuild this checkpoint on
  // startup or a failed write. The (match, seq) primary key rejects stale writers.
  let checkpoint: { last?: Row; overRuns: number } | undefined

  async function advance(manual = false, queueSummary = false) {
    if (!checkpoint) {
      const { rows } = await recentRows(undefined, 1, writer)
      const overRuns = rows.reduce((sum, row) => sum + deliveryRuns(row), 0)
      checkpoint = { last: rows.at(-1), overRuns }
    }
    const { last, overRuns } = checkpoint
    if (!manual && last && Date.now() - last.time < 2200) return
    const row = nextRow(id, last)
    const opening = !last || !sameOver(last, row)
    const runs = (opening ? 0 : overRuns) + deliveryRuns(row)
    const settled = ended(row) || row.legalBalls === row.over * 6

    // Take the same transaction lock as predictions inside the insert itself.
    const delivery = { ...row, matchId: sql`(select ${id}::text from pg_advisory_xact_lock(hashtext(${id})))` }
    try {
      if (!settled) {
        await writer.insert(d).values(delivery)
      } else {
        // At innings end cancel any pick for a future over in this innings only.
        const score = { points: sql`case
          when ${p.over} > ${row.over} then 0
          when ${p.bucket} = '0-5' then ${points(runs, "0-5")}::int
          when ${p.bucket} = '6-10' then ${points(runs, "6-10")}::int
          else ${points(runs, "11+")}::int end` }
        const picks = and(eq(p.matchId, id), eq(p.cycle, row.cycle), eq(p.innings, row.innings),
          ended(row) ? gte(p.over, row.over) : eq(p.over, row.over), isNull(p.points))
        // Guest-only innings never create a backlog of model calls for a later login.
        const needsSummary = queueSummary && ended(row)
        const marker = { matchId: id, cycle: row.cycle, innings: row.innings, highlights: [] }
        if (opening || (ended(row) && row.over < oversPerInnings)) {
          // A pick for this opening ball or an unplayed next over may commit
          // while the insert waits for the lock. Score with a fresh snapshot.
          await writer.transaction(async tx => {
            await tx.insert(d).values(delivery)
            const queued = tx.$with("queued").as(tx.insert(summaries).values(marker).returning())
            await tx.with(...(needsSummary ? [queued] : [])).update(p).set(score).where(picks)
          })
        } else {
          // The over is already locked. PostgreSQL commits both writes atomically.
          const closing = writer.$with("closing").as(writer.insert(d).values(delivery).returning({ seq: d.seq }))
          const queued = writer.$with("queued").as(writer.insert(summaries).values(marker).returning())
          await writer.with(closing, ...(needsSummary ? [queued] : [])).update(p).set(score).where(picks)
        }
      }
    } catch (error) {
      checkpoint = undefined
      throw error
    }
    checkpoint = { last: row, overRuns: runs }
    return { row, settled }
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

  async function snapshot(access: "guest" | "member"): Promise<Match> {
    const balls = await recentOvers(undefined, 2)
    const next = balls.at(-1)?.next ?? nextWindow()
    if (access === "guest") {
      return { id: publicId, next, balls: balls.map(scoreOnly), chat: [], leaderboard: [], summary: null }
    }
    const chat = await db.select({ name: users.name, text: messages.text, time: messages.time, id: messages.id })
      .from(messages).innerJoin(users, eq(messages.userId, users.id))
      .where(eq(messages.matchId, id)).orderBy(desc(messages.id)).limit(40)
    const completed = lastCompletedInnings(balls.at(-1))
    const [summary] = completed ? await db.select({
      cycle: summaries.cycle, innings: summaries.innings, highlights: summaries.highlights,
    }).from(summaries).where(and(
      eq(summaries.matchId, id), eq(summaries.cycle, completed.cycle), eq(summaries.innings, completed.innings),
      sql`cardinality(${summaries.highlights}) = 3`,
    )) : []
    return { id: publicId, next, balls, chat: chat.reverse(), leaderboard: await leaderboard(), summary: summary ?? null }
  }

  // Share only in-flight reads with the same visibility.
  const reading: Partial<Record<"guest" | "member", Promise<Match>>> = {}
  return {
    id: publicId, latest, history, recentOvers, advance, predict, leaderboard, ball, inningsRows,
    snapshot(access: "guest" | "member") {
      reading[access] ??= snapshot(access).finally(() => { delete reading[access] })
      return reading[access]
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
    async pendingSummary() {
      const [job] = await db.select().from(summaries).where(and(eq(summaries.matchId, id),
        sql`cardinality(${summaries.highlights}) = 0`))
        .orderBy(desc(summaries.cycle), desc(summaries.innings)).limit(1)
      if (!job) return
      const [last] = await db.select().from(d).where(and(match, eq(d.cycle, job.cycle),
        eq(d.innings, job.innings))).orderBy(desc(d.seq)).limit(1)
      return last
    },
    async saveSummary({ cycle, innings }: WindowKey, highlights: string[]) {
      await db.update(summaries).set({ highlights }).where(and(eq(summaries.matchId, id),
        eq(summaries.cycle, cycle), eq(summaries.innings, innings)))
    },
  }
}
export type MatchStore = ReturnType<typeof matchStore>
