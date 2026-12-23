import { sql } from "drizzle-orm"
import { openDatabase } from "../src/db/index.js"

async function checkDatabase() {
  const { db, close } = openDatabase()
  try {
    const result = await db.execute(sql`select to_regnamespace('krikbuzz') is not null as ready`)
    if (!result.rows[0]?.ready) {
      console.error("PostgreSQL connected but krikbuzz schema is missing. Check migrations.")
      process.exitCode = 1
      return
    }
    console.log("PostgreSQL connected and krikbuzz schema found.")
  } finally {
    await close()
  }
}

checkDatabase().catch(() => {
  console.error("Database check failed. Check backend/.env DATABASE_URL, network and TLS settings.")
  process.exitCode = 1
})
