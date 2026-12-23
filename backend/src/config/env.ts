import dotenv from "dotenv"
import { resolve } from "node:path"
import { z } from "zod"

// pnpm runs backend commands from the backend package directory.
dotenv.config({ quiet: true })

export function readServerConfig(env: NodeJS.ProcessEnv = process.env) {
  const port = z.coerce.number().int().min(1).max(65535).parse(env.PORT ?? 3000)
  const clientOrigin = z.url({ protocol: /^https?$/ }).parse(env.CLIENT_URL ?? "http://localhost:5173")
  if (new URL(clientOrigin).origin !== clientOrigin) {
    throw new Error("CLIENT_URL must be an HTTP(S) origin without a path or trailing slash")
  }
  return { port, clientOrigin }
}

export function databaseUrl(value = process.env.DATABASE_URL) {
  if (!value || !URL.canParse(value)) throw new Error("Set DATABASE_URL in backend/.env")
  const url = new URL(value)
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname) {
    throw new Error("DATABASE_URL must be a PostgreSQL connection string")
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  if (!local) url.searchParams.set("sslmode", "verify-full")
  // Supabase signs the shared pooler's certificate with its own root CA.
  if (url.hostname.endsWith(".pooler.supabase.com") && !url.searchParams.has("sslrootcert")) {
    url.searchParams.set("sslrootcert", resolve("certs/supabase-ca.crt"))
  }
  return url.toString()
}
