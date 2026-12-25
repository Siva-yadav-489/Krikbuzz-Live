import { useState } from "react"
import type { Session } from "@krikbuzz/shared"
import { ApiError, request } from "../api/client"

export type Account = { session?: Session; login: () => void; logout: () => void }

export function useSend({ session, login, logout }: Account) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function send(path: string, body: unknown) {
    if (!session) { login(); return }
    if (busy) return
    setBusy(true)
    setError("")
    try {
      return await request("/api/matches/demo/" + path, {
        method: "POST", headers: { Authorization: "Bearer " + session.token, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }) as { answer?: string }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { logout(); login() }
      setError(e instanceof ApiError ? e.message : "Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }
  return { send, busy, error }
}
