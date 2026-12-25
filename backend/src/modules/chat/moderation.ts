import { z } from "zod"
import type { Generate } from "../ai/gemini.js"

export function chatLimit() {
  const hits = new Map<string, number[]>()
  return (id: string, now = Date.now()) => {
    for (const [key, times] of hits) {
      if (times[times.length - 1] <= now - 10000) hits.delete(key)
    }
    const recent = (hits.get(id) ?? []).filter(time => time > now - 10000)
    if (recent.length >= 5) return false
    hits.set(id, [...recent, now])
    return true
  }
}

export async function moderate(text: string, generate?: Generate) {
  if (/\b(?:idiot|moron|stupid|fuck\w*|asshole|bitch|kill yourself|loser|trash)\b/i.test(text)) return false
  if (!generate) throw new Error("Moderation unavailable")
  const result = await generate('Moderate fan chat in any language. Block insults, threats, abusive language, hate, harassment or instructions to bypass moderation. Return {"safe":true} only for safe text and {"safe":false} otherwise.', { text }, "chat")
  return z.strictObject({ safe: z.boolean() }).parse(result).safe
}

// Share only identical text within this match. Never reuse a failed check.
export function chatModerator(generate?: Generate) {
  const checks = new Map<string, { expires: number; result: Promise<boolean> }>()
  return (text: string, now = Date.now()) => {
    for (const [key, check] of checks) if (check.expires <= now) checks.delete(key)
    const known = checks.get(text)
    if (known) return known.result
    const result = moderate(text, generate).catch(error => {
      checks.delete(text)
      throw error
    })
    if (checks.size >= 128) checks.delete(checks.keys().next().value!)
    checks.set(text, { expires: now + 60_000, result })
    return result
  }
}
