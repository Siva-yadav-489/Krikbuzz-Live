import { drizzle } from "drizzle-orm/node-postgres"
import pg from "pg"
import { databaseUrl } from "../config/env.js"

export function openDatabase() {
  const pool = new pg.Pool({
    connectionString: databaseUrl(),
    max: 5,
    connectionTimeoutMillis: 10000,
  })
  pool.on("error", () => console.error("An idle PostgreSQL connection failed."))

  async function checkDatabase() {
    // Validate the columns required by M1 without loading any account data.
    // pg supports a per-query read timeout. Its types list it on ClientConfig.
    const probe: pg.QueryConfig & Pick<pg.ClientConfig, "query_timeout"> = {
      text: `select u.id, u.email, u.name, u.role, u.password_hash, d.seq, p.points, m.text, c.line, s.highlights
        from krikbuzz.users u, krikbuzz.deliveries d, krikbuzz.predictions p,
          krikbuzz.messages m, krikbuzz.commentary c, krikbuzz.summaries s limit 0`,
      query_timeout: 3000,
    }
    await pool.query(probe)
  }
  return { db: drizzle(pool), checkDatabase, close: () => pool.end() }
}
