import { useEffect, useRef } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"
import { abbreviations, deliveryLabel, type Ball, type Match } from "@krikbuzz/shared"
import { groupOvers, type useMatch } from "../hooks/useMatch"

const labels = {
  dot: "Dot ball", single: "One run", double: "Two runs", three: "Three runs", four: "Four!",
  six: "Six!", wicket: "Wicket!", noBall: "No-ball", wide: "Wide", bye: "One bye", legBye: "One leg bye",
}

export function BallSymbol({ ball }: { ball: Ball }) {
  const extra = { wide: "Wd", noBall: "Nb", bye: "B", legBye: "Lb" }
  const value = ball.wicket ? "W" : ball.outcome in extra ? extra[ball.outcome as keyof typeof extra] : ball.batRuns
  return <span className={"result " + ball.outcome} title={labels[ball.outcome]}>{value}</span>
}

export function overRuns(balls: Ball[]) {
  return balls.reduce((sum, ball) => sum + ball.batRuns + ball.extras, 0)
}

type Props = Pick<ReturnType<typeof useMatch>, "history" | "loadOlder" | "collapse"> & { match: Match }

export function BallFeed({ match, history, loadOlder, collapse }: Props) {
  const button = useRef<HTMLButtonElement>(null)
  const hasMore = match.balls[0]?.seq > 1
  // The first tap opts into continuous scrolling. Keep the button usable from the keyboard.
  useEffect(() => {
    if (history !== "expanded" || !hasMore || !button.current || !("IntersectionObserver" in window)) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void loadOlder()
    })
    observer.observe(button.current)
    return () => observer.disconnect()
  }, [history, hasMore, loadOlder])

  const groups = groupOvers(match.balls).reverse()
  return <section className="feed" aria-labelledby="feed-heading">
    {match.summary && <details>
      <summary>Highlights · Game {match.summary.cycle}, innings {match.summary.innings}</summary>
      {/* Previously saved highlights have only a sequence ID, without an over label. */}
      <ol>{match.summary.highlights.map((line, i) =>
        <li key={i}>{line.replace(/^Ball #\d+ · /, "")}</li>)}</ol>
    </details>}
    <div className="flex items-center justify-between gap-2">
      <h2 id="feed-heading">Ball by ball</h2>
      {history !== "initial" && <button className="collapse-feed" disabled={history === "loading"}
        onClick={collapse}>Latest overs <ChevronUp size={16}/></button>}
    </div>
    {!groups.length && <p className="hint">Waiting for the first ball…</p>}
    {groups.map(group => {
      const last = group[group.length - 1]
      const runs = overRuns(group)
      return <section className="feed-over" key={group[0].seq}>
        <h3><span>{abbreviations[last.innings - 1]} · Over {last.over}</span>
          <small>Game {last.cycle}</small><strong>{runs} {runs === 1 ? "run" : "runs"}</strong>
        </h3>
        <ol>{group.slice().reverse().map(b => <li key={b.seq} className="delivery">
          <small>{deliveryLabel(b)}</small>
          <BallSymbol ball={b}/>
          <div><b>{b.bowler} to {b.batter}</b><p>{b.commentary ?? labels[b.outcome]}{b.commentary && <small className="ml-2">AI</small>}</p></div>
          <strong>{b.runs}/{b.wickets}</strong>
        </li>)}</ol>
      </section>
    })}
    {hasMore && <button ref={button} className="older-over" disabled={history === "loading"} onClick={loadOlder}>
      <ChevronDown size={19} aria-hidden="true"/>
      {history === "loading" ? "Loading…" : history === "failed" ? "Retry loading previous over" : "Load previous over"}
    </button>}
    {!hasMore && groups.length > 0 && <p className="hint mt-4 text-center">Start of match history</p>}
  </section>
}
