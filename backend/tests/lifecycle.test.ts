import { createServer } from "node:http"
import { once } from "node:events"
import { expect, it, vi } from "vitest"
import request from "supertest"
import { createApp } from "../src/app.js"
import { createShutdown } from "../src/shutdown.js"
import { authService } from "../src/modules/auth/auth.service.js"

const clientOrigin = "https://frontend.example"

it("keeps the contest health route available while database readiness changes", async () => {
  const auth = authService({ create: vi.fn(), findByEmail: vi.fn(), findById: vi.fn() }, "x".repeat(32))
  const checkDatabase = vi.fn().mockRejectedValueOnce(new Error("private database error"))
    .mockResolvedValueOnce(undefined)
  const api = request(createApp({ clientOrigin, auth, checkDatabase }))
  await api.get("/api/ready").expect(503, { status: "unavailable" })
  await api.get("/api/health").expect(200, { status: "ok" })
  await api.get("/api/ready").expect(200, { status: "ready" })
  expect(checkDatabase).toHaveBeenCalledTimes(2)
})

it("marks a health-only instance unavailable for authenticated traffic", async () => {
  await request(createApp({ clientOrigin })).get("/api/ready").expect(503)
})

it("drains an in-flight request before closing the pool exactly once", async () => {
  const server = createServer()
  const close = vi.fn(async () => {})
  const shutdown = createShutdown(server, close)
  server.listen(0, "127.0.0.1")
  try {
    await once(server, "listening")
    const started = once(server, "request")
    const response = request(server).get("/").expect(200).then(r => r.text)
    const [, res] = await started
    const finished = shutdown()
    expect(shutdown()).toBe(finished)
    expect(server.listening).toBe(false)
    expect(close).not.toHaveBeenCalled()
    res.end("done")
    expect(await response).toBe("done")
    await finished
    expect(close).toHaveBeenCalledTimes(1)
  } finally {
    server.closeAllConnections()
    if (server.listening) server.close()
  }
})
