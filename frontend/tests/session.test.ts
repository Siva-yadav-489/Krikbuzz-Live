import { afterEach, expect, it, vi } from "vitest"
import { restoreSession } from "../src/session"

const signal = new AbortController().signal
const user = { id: "47c252de-cb55-4d69-b0ce-a3bde129b431", email: "fan@example.org", name: "Fan", role: "fan" }

function mockApi() {
  vi.stubEnv("VITE_API_URL", "https://api.example.org")
  const fetch = vi.fn()
  vi.stubGlobal("fetch", fetch)
  return fetch
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it("keeps the token on a temporary outage and accepts the next successful lookup", async () => {
  const fetch = mockApi()
    .mockResolvedValueOnce(new Response("<html>Starting</html>", { status: 503 }))
    .mockResolvedValueOnce(Response.json({ user }))
  expect(await restoreSession("test", signal)).toEqual({ status: "unavailable", token: "test" })
  expect(await restoreSession("test", signal)).toEqual({ status: "signedIn", session: { token: "test", user } })
  expect(fetch.mock.calls[1][0].pathname).toBe("/api/auth/me")
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe("Bearer test")
})

it("recognizes a rejected token even if a proxy stripped the JSON body", async () => {
  mockApi().mockResolvedValue(new Response(null, { status: 401 }))
  expect(await restoreSession("expired", signal)).toEqual({ status: "anonymous" })
})

it("never shows a signed-in user on a network error or a malformed success", async () => {
  mockApi().mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(Response.json({ user: { ...user, role: "unknown" } }))
  expect((await restoreSession("test", signal)).status).toBe("unavailable")
  expect((await restoreSession("test", signal)).status).toBe("unavailable")
})
