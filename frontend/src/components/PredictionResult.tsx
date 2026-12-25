import { useEffect, useState } from "react"
import { Check, CircleMinus, Target, X } from "lucide-react"
import { buckets, points, type Ball, type WindowKey } from "@krikbuzz/shared"
import { groupOvers } from "../hooks/useMatch"
import { overRuns } from "./BallFeed"

export function pickKey(userId: string, window: WindowKey) {
  return ["krikbuzz", "demo", userId, window.cycle, window.innings, window.over].join(".")
}

function Notice({ id, group, userId }: { id: string; group: Ball[]; userId: string }) {
  const last = group.at(-1)!
  const nextId = pickKey(userId, { ...last, over: last.over + 1 })
  const [cancelled] = useState(() => last.finished && !!sessionStorage.getItem(nextId))
  const [pick] = useState(() => {
    const saved = sessionStorage.getItem(id)
    return buckets.find(bucket => bucket === saved)
  })
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    if (!pick && !cancelled) return
    sessionStorage.removeItem(id)
    if (cancelled) sessionStorage.removeItem(nextId)
    const timer = window.setTimeout(() => setVisible(false), 7000)
    return () => window.clearTimeout(timer)
  }, [id, pick, cancelled, nextId])
  if ((!pick && !cancelled) || !visible) return null
  const runs = overRuns(group)
  const earned = pick ? points(runs, pick) : 0
  const outcome = !pick ? "cancelled" : earned === 10 ? "correct" : earned === 3 ? "close" : "missed"
  const Icon = { cancelled: CircleMinus, correct: Check, close: Target, missed: X }[outcome]
  return <div className="prediction-result" data-outcome={outcome} role="status">
    <span className="result-icon" aria-hidden="true"><Icon size={18} strokeWidth={2.4}/></span>
    <div>
      {pick && <>
        <b>{outcome === "correct" ? "Correct!" : outcome === "close" ? "Close!" : "Missed this time"} · +{earned} points</b>
        <p>Over {last.over} · You picked {pick} · {runs} {runs === 1 ? "run" : "runs"} scored</p>
      </>}
      {cancelled && <p>Over {last.over + 1} pick cancelled. The innings ended early. No points awarded.</p>}
    </div>
    <button onClick={() => setVisible(false)} aria-label="Dismiss prediction result"><X size={18}/></button>
  </div>
}

export function PredictionResult({ userId, balls }: { userId: string; balls: Ball[] }) {
  const group = groupOvers(balls).reverse().find(over => {
    const last = over[over.length - 1]
    return last.finished || last.legalBalls === last.over * 6
  })
  if (!group) return null
  const id = pickKey(userId, group[0])
  return <Notice key={id} id={id} group={group} userId={userId}/>
}
