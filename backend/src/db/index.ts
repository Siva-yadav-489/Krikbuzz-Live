import { drizzle } from "drizzle-orm/node-postgres"
import pg from "pg"
import { databaseUrl } from "../config/env.js"

export function openDatabase() {
  const pool = new pg.Pool({
    connectionString: databaseUrl(),
    max: 5,
    connectionTimeoutMillis: 10000,
  })
  return { db: drizzle(pool), close: () => pool.end() }
}
