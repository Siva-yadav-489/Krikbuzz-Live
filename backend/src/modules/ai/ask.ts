import type { Ball } from "@krikbuzz/shared"
import type { Generate } from "./gemini.js"

const refusal = "I can’t answer that from the recorded deliveries in this innings."
const intents = {
  firstScore: /^(?:(?:what (?:is|was) )?(?:the )?(?:first|1st) innings (?:score|total)|(?:what (?:is|was) )?(?:the )?score (?:in |of )?(?:the )?(?:first|previous) innings)$/,
  partnership: /^(?:what is )?(?:the )?(?:current )?partnership(?: score| runs)?$/,
  bowler: /^(?:who (?:is|was) (?:the )?(?:current )?bowler|who is bowling)$/,
  top: /^(?:who (?:is|was) (?:the )?(?:top|highest) (?:scorer|run scorer)|who (?:has )?scored (?:the )?most runs|top scorer)$/,
  lastOver: /^(?:(?:(?:what (?:is|was) )?(?:the )?(?:score|runs)|how many runs(?: were scored| did we score)?) (?:in |from |for )?)?(?:the )?(?:last|previous) over(?: score| runs)?$/,
  score: /^(?:(?:what is )?(?:the )?(?:current |live )?(?:score|total)|how many runs(?: have been scored)?|score update|how many runs do we have)$/,
  wickets: /^(?:how many )?wickets(?: (?:have )?(?:fallen|lost))?$/,
  rate: /^(?:what is )?(?:the )?(?:current )?run rate$/,
  overs: /^(?:how many )?overs(?: (?:have been )?(?:bowled|played))?$/,
  boundaries: /^(?:how many )?(?:boundaries|fours|sixes)(?: (?:have been )?hit)?$/,
  target: /^(?:what is )?(?:the )?target$/,
}

// More conversational wording needs a second check. Only ask about a known
// statistic and never let a model choose a different one or supply a number.
const paraphrases = {
  top: /^who (?:is (?:leading (?:the )?scoring|on (?:the )?most runs)|leads (?:the )?scoring)$/,
  lastOver: /^(?:what happened (?:in |during )?(?:the )?(?:last|previous) over|how did (?:the )?(?:last|previous) over go)$/,
  score: /^(?:how (?:are we|is (?:the )?batting (?:side|team)) doing|where (?:do we|does (?:the )?score) stand)$/,
  partnership: /^(?:how many runs (?:have )?they put on together|how big is (?:the )?(?:current )?stand)$/,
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
    if (!generate) return false
    const existing = checks.get(question)
    if (existing) return existing
    const check = generate(
      'Classify the cricket question as {"intent":"..."}. Return exactly one label: top (leading run scorer), lastOver (last completed over), score (current team total), partnership (current stand), or unsupported. "What happened in the last over?" means lastOver.',
      { question }, "ask",
    ).then(output => {
      const matches = !!output && typeof output === "object" && "intent" in output && output.intent === intent
      if (!matches) checks.delete(question)
      return matches
    }).catch(() => {
      // Retry on the next paraphrase. Direct scorecard questions never need Gemini.
      checks.delete(question)
      return false
    })
    if (checks.size >= 128) checks.delete(checks.keys().next().value!)
    checks.set(question, check)
    return check
  }

  return async function ask(question: string, balls: Ball[]) {
    const normalized = normalize(question)
    if (!balls.length) return refusal
    // Resolve names exactly against the scoreboard. No player data goes to the model.
    const named = playerAnswer(normalized, balls)
    if (named) return named
    const direct = Object.entries(intents).find(([, pattern]) => pattern.test(normalized))?.[0]
    const intent = direct ?? Object.entries(paraphrases).find(([, pattern]) => pattern.test(normalized))?.[0]
    if (!intent) return refusal
    if (intent === "lastOver" && balls.at(-1)!.legalBalls < 6) {
      return "No over has been completed in this innings yet."
    }
    if (!direct && !await confirmed(normalized, intent)) return refusal
    return describe(intent, balls)
  }
}

function playerAnswer(question: string, balls: Ball[]) {
  const batting = question.match(/^(?:how many runs (?:did|has) (.+?) (?:score|scored)|(?:what is )?(.+?)(?:['’]s)? (?:score|batting figures)|runs (?:by|for) (.+))$/)
  const bowling = question.match(/^(?:bowling figures (?:for|of) (.+)|(.+?)(?:['’]s)? bowling figures|how many wickets (?:has|did) (.+?) (?:take|taken))$/)
  const name = (bowling ?? batting)?.slice(1).find(Boolean)
  if (!name) return
  const role = bowling ? "bowler" : "batter"
  const names = [...new Set(balls.map(b => b[role]))].filter(player => {
    const full = player.toLowerCase()
    return full === name || full.split(" ").includes(name)
  })
  if (names.length !== 1) return
  const faced = balls.filter(b => b[role] === names[0])
  const runs = faced.reduce((sum, b) => sum + b.batRuns + (bowling && !b.legal ? b.extras : 0), 0)
  if (bowling) {
    const legal = faced.filter(b => b.legal).length
    const wickets = faced.filter(b => b.wicket).length
    return `${names[0]} · ${Math.floor(legal / 6)}.${legal % 6} overs, ${runs} runs conceded, ${wickets} ${wickets === 1 ? "wicket" : "wickets"} on those deliveries.`
  }
  return `${names[0]} · ${runs} runs in this innings.`
}

function describe(intent: string, balls: Ball[]) {
  const last = balls.at(-1)!
  switch (intent) {
    case "firstScore": return last.target === null ? refusal : `The first innings total was ${last.target - 1} runs.`
    case "bowler": return `${last.bowler} bowled the latest delivery.`
    case "partnership": {
      if (last.finished) return refusal
      const wicket = [...balls].reverse().find(b => b.wicket)
      return `The current partnership is ${last.runs - (wicket?.runs ?? 0)} runs, including extras.`
    }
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
