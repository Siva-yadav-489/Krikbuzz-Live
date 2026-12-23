import { X509Certificate } from "node:crypto"
import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import { databaseUrl, readServerConfig } from "../src/config/env.js"

it("uses local defaults and accepts a custom port and origin", () => {
  expect(readServerConfig({})).toEqual({ port: 3000, clientOrigin: "http://localhost:5173" })
  expect(readServerConfig({ PORT: "4000", CLIENT_URL: "https://frontend.example" }))
    .toEqual({ port: 4000, clientOrigin: "https://frontend.example" })
})

it("rejects out-of-range ports and client URLs with paths", () => {
  expect(() => readServerConfig({ PORT: "65536" })).toThrow()
  expect(() => readServerConfig({ CLIENT_URL: "https://example.org/path" })).toThrow()
})

it("requires a PostgreSQL URL and enforces verified TLS on remote databases", () => {
  expect(() => databaseUrl("")).toThrow("DATABASE_URL")
  expect(() => databaseUrl("https://example.org")).toThrow("PostgreSQL")
  expect(databaseUrl("postgres://localhost/dev")).toBe("postgres://localhost/dev")
  const remote = new URL(databaseUrl("postgres://db.example/dev?sslmode=disable"))
  expect(remote.searchParams.get("sslmode")).toBe("verify-full")
  expect(remote.searchParams.has("sslrootcert")).toBe(false)
})

it("uses the Supabase root CA for its shared pooler and respects an explicit CA", () => {
  const pooler = "postgresql://region.pooler.supabase.com:6543/postgres"
  const params = new URL(databaseUrl(pooler)).searchParams
  expect(params.get("sslmode")).toBe("verify-full")
  const certificate = new X509Certificate(readFileSync(params.get("sslrootcert")!))
  expect(certificate.ca).toBe(true)
  expect(certificate.subject).toContain("CN=Supabase Root 2021 CA")
  const custom = new URL(databaseUrl(pooler + "?sslrootcert=custom.crt"))
  expect(custom.searchParams.get("sslrootcert")).toBe("custom.crt")
})
