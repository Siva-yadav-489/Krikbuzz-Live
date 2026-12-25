import { sessionSchema, currentUserSchema, type Login, type Signup } from "@krikbuzz/shared"
import { request } from "./client"

export async function signIn(input: Signup | Login) {
  const data = await request("name" in input ? "/api/auth/signup" : "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  })
  return sessionSchema.parse(data)
}

export async function getUser(token: string, signal: AbortSignal) {
  const data = await request("/api/auth/me", { headers: { Authorization: "Bearer " + token }, signal })
  return currentUserSchema.parse(data).user
}
