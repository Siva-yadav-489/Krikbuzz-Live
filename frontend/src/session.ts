import type { Session } from "@krikbuzz/shared"
import { getUser } from "./api/auth"
import { ApiError } from "./api/client"

export const tokenKey = "krikbuzz.token"
export type SessionState =
  | { status: "anonymous" }
  | { status: "checking" | "unavailable"; token: string }
  | { status: "signedIn"; session: Session }

export async function restoreSession(token: string, signal: AbortSignal): Promise<SessionState> {
  try {
    const user = await getUser(token, signal)
    return { status: "signedIn", session: { token, user } }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return { status: "anonymous" }
    return { status: "unavailable", token }
  }
}
