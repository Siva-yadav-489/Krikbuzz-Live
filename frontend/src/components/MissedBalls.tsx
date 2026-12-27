import { useEffect, useState } from "react"
import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react"
import { abbreviations, deliveryLabel, type Ball } from "@krikbuzz/shared"
import { BallSymbol } from "./BallFeed"

// Keep playback independent of live scores, prediction windows and the two-over feed.
export function MissedBalls({ balls, dismiss }: { balls: Ball[]; dismiss: () => void }) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const end = index === balls.length - 1
  const playing = !paused && !end
  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => setIndex(index + 1), 1800)
    return () => window.clearTimeout(timer)
  }, [index, playing])

  function step(to: number) {
    setPaused(true)
    setIndex(to)
  }

  const ball = balls[index]
  const Toggle = playing ? Pause : Play
  return <section className="panel replay" aria-label="Missed deliveries">
    <header>
      <h2>While you were away</h2>
      <span>{index + 1} of {balls.length}</span>
      <button onClick={dismiss} aria-label="Dismiss replay"><X size={16}/></button>
    </header>
    <div className="replay-ball" aria-live={playing ? "off" : "polite"}>
      <BallSymbol ball={ball}/>
      <div>
        <b>{ball.bowler} to {ball.batter}</b>
        <p>Game {ball.cycle} · {abbreviations[ball.innings - 1]} · {deliveryLabel(ball)}</p>
      </div>
      <strong>{ball.runs}/{ball.wickets}</strong>
    </div>
    {balls.length > 1 && <div className="replay-controls">
      <button disabled={!index} onClick={() => step(index - 1)} aria-label="Previous missed ball"><ChevronLeft size={17}/></button>
      <button onClick={() => {
        if (end) setIndex(0)
        setPaused(playing)
      }}>
        <Toggle size={14} fill="currentColor"/>{end ? "Replay" : playing ? "Pause" : "Play"}
      </button>
      <button disabled={end} onClick={() => step(index + 1)} aria-label="Next missed ball"><ChevronRight size={17}/></button>
    </div>}
  </section>
}
