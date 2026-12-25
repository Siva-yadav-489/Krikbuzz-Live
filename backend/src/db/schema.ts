import { sql } from "drizzle-orm"
import { bigint, bigserial, integer, pgSchema, primaryKey, smallint, text, timestamp, uniqueIndex, uuid, index } from "drizzle-orm/pg-core"
import type { Outcome, Prediction } from "@krikbuzz/shared"

// Keep application tables separate from Supabase's default public schema.
export const krikbuzz = pgSchema("krikbuzz")

export const role = krikbuzz.enum("user_role", ["fan", "admin"])

export const users = krikbuzz.table("users", {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull(),
  name: text().notNull(),
  passwordHash: text("password_hash").notNull(),
  role: role().notNull().default("fan"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("users_email_unique").on(sql`lower(${table.email})`),
])

function game() {
  return { matchId: text("match_id").notNull(), cycle: integer().notNull(), innings: smallint().notNull() }
}

export const deliveries = krikbuzz.table("deliveries", {
  ...game(), seq: integer().notNull(), time: bigint({ mode: "number" }).notNull(),
  over: smallint().notNull(), outcome: text().$type<Outcome>().notNull(),
  striker: smallint().notNull(), partner: smallint().notNull(),
  runs: smallint().notNull(), wickets: smallint().notNull(),
  legalBalls: smallint("legal_balls").notNull(), target: smallint(),
}, table => [primaryKey({ columns: [table.matchId, table.seq] })])

export const predictions = krikbuzz.table("predictions", {
  ...game(), over: smallint().notNull(),
  userId: uuid("user_id").references(() => users.id).notNull(),
  bucket: text().$type<Prediction["bucket"]>().notNull(), points: smallint(),
}, table => [primaryKey({ columns: [table.matchId, table.cycle, table.innings, table.over, table.userId] })])

export const messages = krikbuzz.table("messages", {
  id: bigserial({ mode: "number" }).primaryKey(), matchId: text("match_id").notNull(),
  userId: uuid("user_id").references(() => users.id).notNull(), text: text().notNull(),
  time: bigint({ mode: "number" }).notNull(),
}, table => [index("chat_recent").on(table.matchId, table.id)])

export const commentary = krikbuzz.table("commentary", {
  outcome: text().$type<Outcome>().primaryKey(), line: text().notNull(),
})

export const summaries = krikbuzz.table("summaries", {
  ...game(), highlights: text().array().notNull(),
}, table => [primaryKey({ columns: [table.matchId, table.cycle, table.innings] })])
