import { defineConfig } from "drizzle-kit"
import { databaseUrl } from "./src/config/env.js"

// SQL generation only needs the schema files. Migration requires an explicit URL.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  schemaFilter: ["krikbuzz"],
  ...(process.argv.includes("migrate") ? { dbCredentials: { url: databaseUrl() } } : {}),
})
