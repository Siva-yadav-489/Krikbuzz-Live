import type { Ball } from "@krikbuzz/shared"
import type { Generate } from "./gemini.js"

const refusal = "I can’t answer that from the recorded deliveries in this innings."
const intents = {
  top: /^(?:who (?:is|was) (?:the )?(?:top|highest) (?:scorer|run scorer)|who (?:has )?scored (?:the )?most runs|top scorer)$/,
  lastOver: /^(?:(?:(?:what (?:is|was) )?(?:the )?(?:score|runs)|how many runs(?: were scored| did we score)?) (?:in |from |for )?)?(?:the )?(?:last|previous) over(?: score| runs)?$/,
  score: /^(?:(?:what is )?(?:the )?(?:current |live )?(?:score|total)|how many runs(?: have been scored)?)$/,
  wickets: /^(?:how many )?wickets(?: (?:have )?(?:fallen|lost))?$/,
  rate: /^(?:what is )?(?:the )?(?:current )?run rate$/,
  overs: /^(?:how many )?overs(?: (?:have been )?(?:bowled|played))?$/,
  boundaries: /^(?:how many )?(?:boundaries|fours|sixes)(?: (?:have been )?hit)?$/,
  target: /^(?:what is )?(?:the )?target$/,
}

function normalize(question: string) {
  return question.toLowerCase().trim().replace(/\s+/g, " ")
    .replace(/^["'“”‘’\s]+|["'“”‘’?.!\s]+$/g, "")
    .replace(/\b(what|who)['’]?s\b/g, "$1 is")
    .replace(/ (?:so far|right now|(?:in )?this innings)$/, "").trim()
}

export function createAsk(generate?: Generate) {
  // Share intent checks across fans, never scores or other match data.
  const checks = new Map<string, Promise<boolean>>()
  async function confirmed(question: string, intent: string) {
    if (!generate) return true
    const existing = checks.get(question)
    if (existing) return existing
    const check = generate(
      'Classify this question about the current innings as {"intent":"..."}. Use top for the leading batter, lastOver for the last completed over, score for the innings total, or wickets, rate, overs, boundaries, target, unsupported.',
      { question },
    ).then(output => {
      const matches = !!output && typeof output === "object" && "intent" in output && output.intent === intent
      if (!matches) checks.delete(question)
      return matches
    }).catch(() => {
      // Keep local, allowlisted answers available during outages. Retry on the next request.
      checks.delete(question)
      return true
    })
    if (checks.size >= 128) checks.delete(checks.keys().next().value!)
    checks.set(question, check)
    return check
  }

  return async function ask(question: string, balls: Ball[]) {
    const normalized = normalize(question)
    const intent = Object.entries(intents).find(([, pattern]) => pattern.test(normalized))?.[0]
    if (!intent || !balls.length) return refusal
    if (intent === "lastOver" && balls.at(-1)!.legalBalls < 6) {
      return "No over has been completed in this innings yet."
    }
    if (!await confirmed(normalized, intent)) return refusal
    return describe(intent, balls)
  }
}

function describe(intent: string, balls: Ball[]) {
  const last = balls.at(-1)!
  switch (intent) {
    case "lastOver": {
      const over = Math.floor(last.legalBalls / 6)
      const deliveries = balls.filter(b => b.over === over)
      const end = deliveries.at(-1)
      if (!end || deliveries.filter(b => b.legal).length !== 6) return refusal
      const runs = deliveries.reduce((sum, b) => sum + b.batRuns + b.extras, 0)
      const wickets = deliveries.filter(b => b.wicket).length
      return `Over ${over} · ${runs} ${runs === 1 ? "run" : "runs"}, ${wickets} ${wickets === 1 ? "wicket" : "wickets"}. Score after the over was ${end.runs}/${end.wickets}.`
    }
    case "top": {
      const scores = new Map<string, number>()
      for (const b of balls) scores.set(b.batter, (scores.get(b.batter) ?? 0) + b.batRuns)
      const best = Math.max(...scores.values())
      const names = [...scores].filter(([, runs]) => runs === best).map(([name]) => name)
      return `${names.join(" and ")} · ${best} runs in this innings.`
    }
    case "score": return `${last.runs}/${last.wickets} after ${last.overs} overs.`
    case "wickets": return `${last.wickets} wickets down.`
    case "rate": return last.runRate === null ? refusal : `${last.runRate.toFixed(2)} runs per over.`
    case "overs": return `${last.overs} overs bowled.`
    case "boundaries": {
      const fours = balls.filter(b => b.batRuns === 4).length
      const sixes = balls.filter(b => b.batRuns === 6).length
      return `${fours + sixes} boundaries including ${fours} fours and ${sixes} sixes.`
    }
    case "target": return last.target === null ? refusal : `The target is ${last.target}.`
    default: return refusal
  }
}
