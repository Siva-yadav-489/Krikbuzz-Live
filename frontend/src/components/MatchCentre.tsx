import { useState, type FormEvent } from "react"
import { ArrowRight, LogOut, RefreshCw, Send, Trophy } from "lucide-react"
import { abbreviations, buckets, oversPerInnings, teams, type Ball, type Match, type Session, type WindowKey } from "@krikbuzz/shared"
import { ApiError, request } from "../api/client"
import { useMatch } from "../hooks/useMatch"
import { Voice } from "./Voice"

const labels = {
  dot: "Dot ball", single: "One run", double: "Two runs", three: "Three runs", four: "Four!",
  six: "Six!", wicket: "Wicket!", noBall: "No-ball", wide: "Wide", bye: "One bye", legBye: "One leg bye",
}
type Account = { session?: Session; login: () => void; logout: () => void }

function symbol(b: Ball) {
  if (b.wicket) return "W"
  if (b.extras) return { wide: "Wd", noBall: "Nb", bye: "B", legBye: "Lb" }[b.outcome as "wide" | "noBall" | "bye" | "legBye"]
  return b.batRuns
}

function Score({ last, balls }: { last: Ball; balls: Ball[] }) {
  const { innings, runs, wickets, target, finished } = last
  const margin = target === null ? 0 : runs - target + 1
  const [first, chasing] = abbreviations
  const detail = target === null ? finished ? `${chasing} need ${runs + 1} to win` : `${first} batting first` :
    finished ? margin === 0 ? "Match tied" : margin > 0 ? `${chasing} win` : `${first} win by ${-margin} runs` :
    `${chasing} need ${target - runs} from ${oversPerInnings * 6 - last.legalBalls} balls`
  return <>
    <h1>{teams[innings - 1]}</h1>
    <div className="total" aria-live="polite" aria-atomic="true">
      {runs}<span>/{wickets}</span> <small>{last.overs} ov</small>
    </div>
    <div className="match-detail flex flex-wrap gap-x-5 gap-y-1 text-sm">
      <b>CRR {last.runRate?.toFixed(2) ?? "—"}</b>{target && <b>Target {target}</b>}<span>{detail}</span>
    </div>
    <div className="over">
      <span>Over {last.over}</span>
      {balls.filter(b => b.cycle === last.cycle && b.innings === innings && b.over === last.over).map(b =>
        <span className={"result " + b.outcome} key={b.seq} title={labels[b.outcome]}>{symbol(b)}</span>)}
    </div>
  </>
}

function useSend({ session, login, logout }: Account) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function send(path: string, body: unknown) {
    if (!session) { login(); return }
    if (busy) return
    setBusy(true)
    setError("")
    try {
      return await request("/api/matches/demo/" + path, {
        method: "POST", headers: { Authorization: "Bearer " + session.token, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }) as { answer?: string }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { logout(); login() }
      setError(e instanceof ApiError ? e.message : "Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }
  return { send, busy, error }
}

function Prediction({ next, account }: { next: WindowKey; account: Account }) {
  const [pick, setPick] = useState("")
  const { send, busy, error } = useSend(account)
  return <section className="predict">
    <p className="eyebrow">Innings {next.innings} · Over {next.over} · Game {next.cycle}</p>
    <h2>How many runs next over?</h2>
    <div className="choices">
      {buckets.map(bucket => <button key={bucket} disabled={busy || !!pick} aria-pressed={pick === bucket}
        onClick={async () => { if (await send("predictions", { ...next, bucket })) setPick(bucket) }}>{bucket}</button>)}
    </div>
    <p className="hint" role="status">{error || (pick ? `Prediction saved · ${pick} runs` : "10 points for exact, 3 for an adjacent range.")}</p>
  </section>
}

function Discussion({ ask, account, match }: { ask: boolean; account: Account; match: Match }) {
  const [text, setText] = useState("")
  const [answer, setAnswer] = useState("")
  const { busy, send, error } = useSend(account)
  async function submit(event: FormEvent) {
    event.preventDefault()
    const result = await send(ask ? "ask" : "chat", ask ? { question: text } : { text })
    if (result) {
      setText("")
      setAnswer(result.answer ?? "")
    }
  }
  return <>
    {ask ? <p className="hint mb-3">Ask about this innings. Try “Who is the top scorer?”</p> :
      <div className="messages" role="log" aria-label="Recent fan messages">
        {!match.chat.length && <p className="hint">Start the conversation about this match.</p>}
        {match.chat.slice().reverse().map(m => <p key={m.id}><b>{m.name}</b> {m.text}</p>)}
      </div>}
    <form onSubmit={submit}>
      <label htmlFor="question">{ask ? "Your question" : "Your message"}</label>
      <div className="field">
        <input id="question" value={text} disabled={busy} maxLength={300} required onChange={e => setText(e.target.value)}/>
        <button className="p-3" disabled={busy || !text.trim()} aria-label={ask ? "Ask" : "Send"}><Send/></button>
      </div>
      {ask && <Voice onText={setText}/>}
      <p role="status" className="my-3">{busy ? "Sending…" : error || answer}</p>
      <p className="hint">Gemini may process your text. Keep personal details private.</p>
    </form>
  </>
}

function FanZone({ match, account }: { match: Match; account: Account }) {
  const [tab, choose] = useState("Standings")
  return <aside>
    <Prediction account={account} next={match.next} key={JSON.stringify(match.next)}/>
    <div className="switcher">
      {["Standings", "Fan chat", "Ask the match"].map(name =>
        <button key={name} aria-pressed={tab === name} onClick={() => choose(name)}>{name}</button>)}
    </div>
    {tab === "Standings" ?
      <section>
        <h2 className="flex gap-2 items-center"><Trophy size={19}/>Leaderboard</h2>
        {!match.leaderboard.length && <p className="hint mt-3">Predictions score at the end of each over.</p>}
        <ol>{match.leaderboard.map((r, i) => <li className="rank" key={r.id}>
          <span>{i + 1}</span> <b>{r.name}</b> <strong>{r.points} pts</strong>
        </li>)}</ol>
      </section> :
      <Discussion key={tab} ask={tab === "Ask the match"} match={match} account={account}/>}
  </aside>
}

export function MatchCentre({ account }: { account: Account }) {
  const { match, last, status, retry } = useMatch()
  const disconnected = status === "Offline" || status === "Reconnecting"
  const balls = match?.balls ?? (last ? [last] : [])
  return <main className="centre">
    <header className="mast">
      <div className="wrap">
        <div className="brand">Krikbuzz<span>Live</span></div>
        {account.session ? <button onClick={account.logout}><span>{account.session.user.name}</span> Sign out <LogOut size={16}/></button> :
          <button onClick={account.login}>Sign in <ArrowRight size={16}/></button>}
      </div>
    </header>
    <div className="score">
      <div className="wrap">
        <div className="eyebrow"><b role="status">{status}</b> · {abbreviations.join(" v ")} · IPL 2026 final · Simulation</div>
        {last ? <Score last={last} balls={balls}/> : <h1>{disconnected ? "Score unavailable" : "Waiting for the first ball…"}</h1>}
        {disconnected && <div className="mt-4 flex gap-4 items-center text-sm">
          {last && <span>Last update {new Date(last.time).toLocaleString()}</span>}
          <button onClick={retry} className="flex items-center gap-1"><RefreshCw size={15}/> Retry</button>
        </div>}
      </div>
    </div>
    {match && <div className="wrap workspace">
      <section className="feed">
        {match.summary && <details>
          <summary>Highlights · Game {match.summary.cycle}, innings {match.summary.innings}</summary>
          <ol>{match.summary.highlights.map((line, i) => <li key={i}>{line}</li>)}</ol>
        </details>}
        <h2>Ball by ball</h2>
        <p className="hint">Latest 24 deliveries · Simulated match</p>
        <ol>{balls.slice().reverse().map(b => <li key={b.seq} className="delivery">
          <small>#{b.seq}</small><span className={"result " + b.outcome}>{symbol(b)}</span>
          <div><b>{b.bowler} to {b.batter}</b><p>{b.commentary ?? labels[b.outcome]}{b.commentary && <small className="ml-2">AI</small>}</p></div>
          <strong>{b.runs}/{b.wickets}</strong>
        </li>)}</ol>
      </section>
      <FanZone match={match} account={account} key={account.session?.user.id}/>
    </div>}
  </main>
}
