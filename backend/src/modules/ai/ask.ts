import type { Ball } from "@krikbuzz/shared"
import type { Generate } from "./gemini.js"

const refusal = "I can’t answer that from the recorded deliveries in this innings."
const intents = {
  top: /^(?:who (?:is|was) (?:the )?(?:top|highest) (?:scorer|run scorer)|who (?:has )?scored (?:the )?most runs|top scorer)$/,
  score: /^(?:(?:what is )?(?:the )?(?:current |live )?(?:score|total)|how many runs(?: have been scored)?)$/,
  wickets: /^(?:how many )?wickets(?: (?:have )?(?:fallen|lost))?$/,
  rate: /^(?:what is )?(?:the )?(?:current )?run rate$/,
  overs: /^(?:how many )?overs(?: (?:have been )?(?:bowled|played))?$/,
  boundaries: /^(?:how many )?(?:boundaries|fours|sixes)(?: (?:have been )?hit)?$/,
  target: /^(?:what is )?(?:the )?target$/,
}

export async function answer(question: string, balls: Ball[], generate?: Generate) {
  const last = balls.at(-1)
  if (!last) return refusal
  const normalized = question.toLowerCase().trim().replace(/[’']s\b/g, " is")
    .replace(/[?.!]+$/, "").replace(/ (?:so far|right now|(?:in )?this innings)$/, "").trim()
  const intent = Object.entries(intents).find(([, pattern]) => pattern.test(normalized))?.[0]
  if (!intent) return refusal
  if (generate) {
    // Never let model output select a different statistic or supply a number.
    const output = await generate('Classify this question about the current innings as {"intent":"..."}. Allowed values are top, score, wickets, rate, overs, boundaries, target, unsupported.', { question })
    if (!output || typeof output !== "object" || !("intent" in output) || output.intent !== intent) return refusal
  }
  switch (intent) {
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
