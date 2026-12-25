import { useState, type FormEvent } from "react"
import { Check, CircleUserRound, LockKeyhole, LogOut, RefreshCw, Send, Target, Trophy } from "lucide-react"
import { abbreviations, buckets, oversPerInnings, teams, type Ball, type Match, type WindowKey } from "@krikbuzz/shared"
import { useMatch } from "../hooks/useMatch"
import { type Account, useSend } from "../hooks/useSend"
import { BallFeed, BallSymbol } from "./BallFeed"
import { InningsHighlights } from "./InningsHighlights"
import { Voice } from "./Voice"
import { pickKey, PredictionResult } from "./PredictionResult"

function Score({ last, balls }: { last: Ball; balls: Ball[] }) {
  const { innings, runs, wickets, target, finished } = last
  const margin = target === null ? 0 : runs - target + 1
  const [first, chasing] = abbreviations
  const detail = target === null ? finished ? `${chasing} need ${runs + 1} to win` : `${first} batting first` :
    finished ? margin === 0 ? "Match tied" : margin > 0 ? `${chasing} win` : `${first} win by ${-margin} runs` :
    `${chasing} need ${target - runs} from ${oversPerInnings * 6 - last.legalBalls} balls`
  const current = balls.filter(b => b.cycle === last.cycle && b.innings === innings && b.over === last.over)
  return <>
    <div className="teams" aria-live="polite" aria-atomic="true">
      {teams.map((name, index) => {
        const batting = index === innings - 1
        return <div className={batting ? "team batting" : "team"} key={name}>
          <span className="crest" data-team={abbreviations[index]} aria-hidden="true">{abbreviations[index]}</span>
          <span className="team-name">{name}</span>
          {batting ? <span className="total"><small>{last.overs} ov</small> {runs}/{wickets}</span>
            : <span className="other-score">{target ? `${target - 1} runs` : "Yet to bat"}</span>}
        </div>
      })}
    </div>
    <div className="match-detail"><span>{detail}</span><span>CRR <b>{last.runRate?.toFixed(2) ?? "—"}</b></span></div>
    <div className="over">
      <span>Over {last.over}</span>
      {current.map(b => <BallSymbol key={b.seq} ball={b}/>)}
      {target && <span className="target">Target <b>{target}</b></span>}
    </div>
  </>
}

function Prediction({ next, account, current }: { next: WindowKey; account: Account; current?: Ball }) {
  const id = account.session && pickKey(account.session.user.id, next)
  const [pick, setPick] = useState(() => id ? sessionStorage.getItem(id) ?? "" : "")
  const { send, busy, error } = useSend(account)
  const inPlay = current && !current.finished && current.legalBalls < current.over * 6 && account.session
    ? sessionStorage.getItem(pickKey(account.session.user.id, current)) : null

  async function choose(bucket: string) {
    if (!id) return account.login()
    if (pick || busy) return
    setPick(bucket)
    const accepted = await send("predictions", { ...next, bucket })
    if (accepted) sessionStorage.setItem(id, bucket)
    else setPick("")
  }

  return <section className="panel predict" aria-labelledby="prediction-title">
    <div className="prediction-target">
      <h2 id="prediction-title"><Target size={18} fill="currentColor"/>Predict runs</h2>
      <span id="prediction-target" title={`Innings ${next.innings} · Game ${next.cycle}`}>
        {abbreviations[next.innings - 1]} · Over {next.over}
      </span>
    </div>
    <div className="choices" role="group" aria-labelledby="prediction-title prediction-target" aria-busy={busy}>
      {buckets.map(bucket => <button type="button" key={bucket} data-bucket={bucket} disabled={busy || !!pick}
        aria-pressed={pick === bucket} onClick={() => choose(bucket)}>
        {pick === bucket && !busy && <Check size={14} strokeWidth={3} aria-hidden="true"/>}
        {bucket}
      </button>)}
    </div>
    <p className="prediction-status" role="status">
      {busy ? `Saving ${pick} runs…` : error || (pick
        ? <><LockKeyhole size={15} aria-hidden="true"/> Locked in · {pick} runs for over {next.over}</>
        : "10 pts for exact · 3 pts for an adjacent range")}
    </p>
    {inPlay && current && <p className="prediction-in-play">In play · Over {current.over} · Your pick <b>{inPlay} runs</b></p>}
  </section>
}

function Discussion({ ask, account, match }: { ask: boolean; account: Account; match: Match }) {
  const readOnly = !ask && match.aiConfigured === false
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
      {ask ? <p className="hint mb-3">Ask about this innings. Try “Who is the top scorer?” or “How many runs in the last over?”</p> :
      <div className="messages" role="log" aria-label="Recent fan messages">
        {!match.chat.length && !readOnly && <p className="hint">Start the conversation about this match.</p>}
        {match.chat.slice().reverse().map(m => <p key={m.id}><b>{m.name}</b> {m.text}</p>)}
      </div>}
    {readOnly ? <p className="chat-unavailable" role="status">
      <LockKeyhole size={17} aria-hidden="true"/>
      Fan chat is read-only while AI moderation is unavailable.
    </p> : <form onSubmit={submit}>
      <label htmlFor="question">{ask ? "Your question" : "Your message"}</label>
      <div className="field">
        <input id="question" value={text} disabled={busy} maxLength={300} required onChange={e => setText(e.target.value)}/>
        <button className="p-3" disabled={busy || !text.trim()} aria-label={ask ? "Ask" : "Send"}><Send/></button>
      </div>
      {ask && <Voice onText={setText}/>}
      <p role="status" className="my-3">{busy ? "Sending…" : error || answer}</p>
      {match.aiConfigured && <p className="hint">{ask
        ? "Gemini helps interpret supported questions."
        : "Gemini checks messages for abuse before they appear."} Keep personal details private.</p>}
    </form>}
  </>
}

function FanZone({ match, account }: { match: Match; account: Account }) {
  const [tab, choose] = useState("Standings")
  return <aside>
    {account.session && <PredictionResult userId={account.session.user.id} balls={match.balls}/>}
    <Prediction account={account} next={match.next} current={match.balls.at(-1)}
      key={pickKey(account.session?.user.id ?? "guest", match.next)}/>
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
      <Discussion key={tab + account.session?.user.id} ask={tab === "Ask the match"} match={match} account={account}/>}
  </aside>
}

export function MatchCentre({ account }: { account: Account }) {
  const { match, last, status, retry, history, loadOlder, collapse } = useMatch()
  const disconnected = status === "Offline" || status === "Reconnecting"
  const balls = match?.balls ?? (last ? [last] : [])
  return <main className="centre">
    <header className="mast">
      <div className="wrap">
        <div className="brand"><img alt="" src="/icon.svg" width="28" height="28"/>Krikbuzz<span>Live</span></div>
        {account.session ? <div className="account">
          <span className="account-name" title={account.session.user.name}>{account.session.user.name}</span>
          <button className="sign-out" onClick={account.logout} aria-label="Sign out" title="Sign out">
            <span>Sign out</span><LogOut size={16} aria-hidden="true"/>
          </button>
        </div> : <button onClick={account.login}><CircleUserRound size={16}/> Sign in</button>}
      </div>
    </header>
    <div className="wrap workspace">
      <div className="score-stack">
        <section className="panel score">
          <div className="match-meta">
            <h1>IPL 2026 <span>·</span> Final</h1>
            <span>Simulation</span>
            <b role="status" className={status === "Live" ? "live" : undefined}>{status}</b>
          </div>
          {last ? <Score last={last} balls={balls}/> : <p className="hint">{disconnected ? "Score unavailable" : "Waiting for the first ball…"}</p>}
          {disconnected && <div className="retry">
            {last && <span>Last update {new Date(last.time).toLocaleString()}</span>}
            <button onClick={retry}><RefreshCw size={14}/> Retry</button>
          </div>}
        </section>
        {match?.summary && <InningsHighlights summary={match.summary}/>}
      </div>
      {match && <>
        <FanZone match={match} account={account}/>
        <BallFeed match={match} history={history} loadOlder={loadOlder} collapse={collapse}/>
      </>}
    </div>
  </main>
}
