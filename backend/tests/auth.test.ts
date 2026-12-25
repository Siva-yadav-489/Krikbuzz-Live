import { randomBytes, randomUUID } from "node:crypto"
import { sessionSchema, type User } from "@krikbuzz/shared"
import request from "supertest"
import { expect, it, vi } from "vitest"
import { createApp } from "../src/app.js"
import { authService } from "../src/modules/auth/auth.service.js"
import type { UserRepository } from "../src/modules/auth/auth.repository.js"

const clientOrigin = "https://frontend.example"
const credentials = { email: "fan@example.org", password: randomUUID() }
const signup = { ...credentials, name: "Test Fan" }

// Replace only persistence. The router, password hashing and JWT checks run for real.
function fixture() {
  const users = new Map<string, User & { passwordHash: string }>()
  const repo: UserRepository = {
    async create({ name, email, passwordHash }) {
      if (users.has(email)) return null
      const user: User = { id: randomUUID(), name, email, role: "fan" }
      users.set(email, { ...user, passwordHash })
      return user
    },
    async findByEmail(email) { return users.get(email) ?? null },
    async findById(id) {
      const user = [...users.values()].find((row) => row.id === id)
      return user ? { id, email: user.email, name: user.name, role: user.role } : null
    },
  }
  const auth = authService(repo, randomBytes(32).toString("hex"))
  return { users, api: request(createApp({ clientOrigin, auth })) }
}

it("creates a fan, normalizes email, stores a hash and logs in with a safe response", async () => {
  const { api, users } = fixture()
  const created = await api.post("/api/auth/signup")
    .send({ ...signup, email: " FAN@example.org " }).expect(201)
  const session = sessionSchema.parse(created.body)
  expect(session.user).toMatchObject({ email: credentials.email, role: "fan", name: signup.name })
  expect(users.get(credentials.email)?.passwordHash).toMatch(/^\$argon2id\$/)
  const login = await api.post("/api/auth/login").send(credentials).expect(200)
  expect(sessionSchema.parse(login.body).user).toEqual(session.user)
  await api.get("/api/auth/me").auth(login.body.token, { type: "bearer" })
    .expect(200, { user: session.user })
})

it("rejects bad inputs and self-assigned roles before persisting", async () => {
  const { api, users } = fixture()
  for (const invalid of [{ role: "admin" }, { password: "short" }, { email: "bad" }, { name: " " }]) {
    await api.post("/api/auth/signup").send({ ...signup, ...invalid }).expect(400)
  }
  await api.post("/api/auth/login").type("json").send("{").expect(400)
  expect(users.size).toBe(0)
})

it("accepts only one competing signup and returns a conflict for the other", async () => {
  const { api } = fixture()
  const responses = await Promise.all([signup.email, signup.email.toUpperCase()].map(email =>
    api.post("/api/auth/signup").send({ ...signup, email })))
  expect(responses.map(r => r.status).sort()).toEqual([201, 409])
})

it("uses the same failure response for an unknown email and a wrong password", async () => {
  const { api } = fixture()
  const unknown = await api.post("/api/auth/login").send(credentials).expect(401)
  await api.post("/api/auth/signup").send(signup).expect(201)
  await api.post("/api/auth/login").send({ ...credentials, password: randomUUID() })
    .expect(401, unknown.body)
})

it("rejects missing, invalid, incorrectly signed and expired tokens", async () => {
  const { api } = fixture()
  const { body } = await api.post("/api/auth/signup").send(signup).expect(201)
  await api.get("/api/auth/me").expect(401)
  await api.get("/api/auth/me").set("Authorization", "Bearer invalid").expect(401)
  await fixture().api.get("/api/auth/me").auth(body.token, { type: "bearer" }).expect(401)
  vi.useFakeTimers({ toFake: ["Date"] })
  try {
    vi.setSystemTime(Date.now() + 61 * 60 * 1000)
    await api.get("/api/auth/me").auth(body.token, { type: "bearer" }).expect(401)
  } finally {
    vi.useRealTimers()
  }
})

it("consults the stored role on every request even when match storage is unavailable", async () => {
  const { api, users } = fixture()
  const { body } = await api.post("/api/auth/signup").send(signup).expect(201)
  const simulate = () => api.post("/api/matches/demo/simulate")
  const signed = () => simulate().auth(body.token, { type: "bearer" })
  await simulate().expect(401)
  await signed().expect(403)
  const account = users.get(signup.email)!
  account.role = "admin"
  await signed().expect(503)
  account.role = "fan"
  await signed().expect(403)
  users.clear()
  await signed().expect(401)
})

it("preflights JSON and bearer requests for the configured origin", async () => {
  await fixture().api.options("/api/auth/login").set("Origin", clientOrigin)
    .set("Access-Control-Request-Method", "POST")
    .expect("Access-Control-Allow-Origin", clientOrigin)
    .expect("Access-Control-Allow-Headers", /Authorization/).expect(204)
})

it("keeps health available with unconfigured auth", async () => {
  const api = request(createApp({ clientOrigin }))
  await api.post("/api/auth/login").send(credentials).expect(503)
  await api.get("/api/health").expect(200, { status: "ok" })
})

it("throttles failed submissions without blocking health", async () => {
  const { api } = fixture()
  for (let i = 0; i < 30; i++) {
    await api.post("/api/auth/login").send({}).expect(400)
  }
  await api.post("/api/auth/signup").send(signup).expect(429)
  await api.get("/api/health").expect(200)
})

it("rejects short signing secrets", () => {
  expect(() => authService({} as UserRepository, "short")).toThrow("JWT_SECRET")
})
