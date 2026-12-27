import { ChevronDown, LockKeyhole, Sparkles } from "lucide-react"
import { lastCompletedInnings, type Ball, type Summary } from "@krikbuzz/shared"

type Props = { last: Ball | undefined; summary: Summary | null; login?: () => void }

export function InningsHighlights({ last, summary, login }: Props) {
  if (login) return <button className="panel highlights locked-highlights" aria-haspopup="dialog" onClick={login}>
    <Sparkles size={16} aria-hidden="true"/>Innings highlights
    <LockKeyhole size={15} aria-hidden="true"/>
  </button>
  // The snapshot may be ahead of replay, or a delayed summary may arrive after the next innings.
  const completed = lastCompletedInnings(last)
  if (!summary || summary.cycle !== completed?.cycle || summary.innings !== completed.innings) return null
  const previousGame = summary.cycle !== last?.cycle
  return <details className="panel highlights">
    <summary>
      <Sparkles size={16}/>Innings highlights
      <span>{previousGame ? "Previous game" : `Game ${summary.cycle}`} · Innings {summary.innings}</span>
      <ChevronDown size={16}/>
    </summary>
    {/* Older summaries have a sequence ID instead of a cricket delivery label. */}
    <ul>{summary.highlights.map((line, i) =>
      <li key={i}>{line.replace(/^Ball #\d+ · /, "")}</li>)}</ul>
  </details>
}
