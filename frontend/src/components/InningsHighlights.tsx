import { ChevronDown, Sparkles } from "lucide-react"
import type { Summary } from "@krikbuzz/shared"

export function InningsHighlights({ summary }: { summary: Summary }) {
  return <details className="panel highlights">
    <summary>
      <Sparkles size={16}/>Innings highlights
      <span>Game {summary.cycle} · Innings {summary.innings}</span>
      <ChevronDown size={16}/>
    </summary>
    {/* Older summaries have a sequence ID instead of a cricket delivery label. */}
    <ul>{summary.highlights.map((line, i) =>
      <li key={i}>{line.replace(/^Ball #\d+ · /, "")}</li>)}</ul>
  </details>
}
