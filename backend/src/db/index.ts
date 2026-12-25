import { drizzle } from "drizzle-orm/node-postgres"
import pg from "pg"
import { databaseUrl } from "../config/env.js"

export function openDatabase() {
  const connectionString = databaseUrl()
  function createPool(max: number) {
    const pool = new pg.Pool({ connectionString, max, connectionTimeoutMillis: 10000 })
    pool.on("error", () => console.error("An idle PostgreSQL connection failed."))
    return pool
  }
  // Reserve one of the five connections for the single writer. A cold connection
  // or concurrent HTTP reads must not take the simulator's warm connection.
  const pool = createPool(4)
  const writer = createPool(1)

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
  return {
    db: drizzle(pool), writer: drizzle(writer), checkDatabase,
    async close() { await Promise.all([pool.end(), writer.end()]) },
  }
}
