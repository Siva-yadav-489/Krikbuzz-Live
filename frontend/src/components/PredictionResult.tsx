import { useEffect, useState } from "react"
import { Check, Target, X } from "lucide-react"
import { buckets, points, type Ball, type WindowKey } from "@krikbuzz/shared"
import { groupOvers } from "../hooks/useMatch"
import { overRuns } from "./BallFeed"

export function pickKey(userId: string, window: WindowKey) {
  return ["krikbuzz", "demo", userId, window.cycle, window.innings, window.over].join(".")
}

function Notice({ id, group }: { id: string; group: Ball[] }) {
  const [pick] = useState(() => {
    const saved = sessionStorage.getItem(id)
    return buckets.find(bucket => bucket === saved)
  })
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    if (!pick) return
    sessionStorage.removeItem(id)
    const timer = window.setTimeout(() => setVisible(false), 7000)
    return () => window.clearTimeout(timer)
  }, [id, pick])
  if (!pick || !visible) return null
  const runs = overRuns(group)
  const earned = points(runs, pick)
  const outcome = earned === 10 ? "correct" : earned === 3 ? "close" : "missed"
  const Icon = outcome === "correct" ? Check : outcome === "close" ? Target : X
  return <div className="prediction-result" data-outcome={outcome} role="status">
    <span className="result-icon" aria-hidden="true"><Icon size={18} strokeWidth={2.4}/></span>
    <div>
      <b>{outcome === "correct" ? "Correct!" : outcome === "close" ? "Close!" : "Missed this time"} · +{earned} points</b>
      <p>Over {group[0].over} · You picked {pick} · {runs} {runs === 1 ? "run" : "runs"} scored</p>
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
  return <Notice key={id} id={id} group={group}/>
}
