import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react"
import { ArrowDown, ArrowUp, ChevronDown, LockKeyhole, MessageCircle, MessageSquareText, SendHorizontal, Sparkles, X } from "lucide-react"
import type { Match } from "@krikbuzz/shared"
import { type Account, useSend } from "../hooks/useSend"
import { Voice } from "./Voice"

const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })

export function FanChat({ match, account }: { match: Match; account: Account }) {
  const [open, setOpen] = useState(() => window.matchMedia("(min-width: 801px)").matches)
  const [text, setText] = useState("")
  const [scrolledUp, setScrolledUp] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const { busy, send, error } = useSend(account)
  const readOnly = !!account.session && match.aiConfigured === false

  function latest() {
    follow.current = true
    if (log.current) log.current.scrollTop = log.current.scrollHeight
    setScrolledUp(false)
  }

  useLayoutEffect(() => {
    if (!open || !log.current) return
    if (follow.current) log.current.scrollTop = log.current.scrollHeight
  }, [match.chat, open])

  async function post(event: FormEvent) {
    event.preventDefault()
    if (await send("chat", { text })) {
      setText("")
      latest()
    }
  }

  return <section className="panel fan-chat">
    <h2><button className="panel-toggle" aria-expanded={open} aria-controls="chat-body"
      onClick={() => { setOpen(!open); latest() }}>
      <MessageSquareText size={18} fill="currentColor"/> Fan chat <ChevronDown size={16}/>
    </button></h2>
    <div id="chat-body" hidden={!open}>
      <div className="chat-stream">
        <div className="messages" ref={log} role="log" aria-label="Recent fan messages" tabIndex={0}
          onScroll={event => {
            const box = event.currentTarget
            follow.current = box.scrollHeight - box.scrollTop - box.clientHeight < 24
            setScrolledUp(!follow.current)
          }}>
          {!account.session ? <button className="empty-chat" onClick={account.login} aria-haspopup="dialog">
            <MessageCircle size={24} strokeWidth={1.5}/>
            <b>Join the conversation</b>
            <span>Sign in to read and send messages.</span>
          </button> : !match.chat.length && <div className="empty-chat">
            <MessageCircle size={24} strokeWidth={1.5}/>
            <b>No messages yet</b>
            {!readOnly && <span>Start the conversation about this match.</span>}
          </div>}
          {account.session && match.chat.map(m => <div className="message" key={m.id}>
            <span className="avatar" aria-hidden="true">{Array.from(m.name)[0]?.toUpperCase()}</span>
            <p><b>{m.name}</b> <time>{clock.format(m.time)}</time><br/>{m.text}</p>
          </div>)}
        </div>
        {scrolledUp && <button className="jump" onClick={latest}><ArrowDown size={14}/>Latest</button>}
      </div>
      {!account.session ? <div className="composer">
        <button className="prompt guest-chat" aria-haspopup="dialog" onClick={account.login}>
          Say something… <SendHorizontal size={17} aria-hidden="true"/>
        </button>
      </div> : readOnly ? <p className="chat-unavailable"><LockKeyhole size={15}/>Chat is read-only while moderation is unavailable.</p>
        : <form className="composer" onSubmit={post}>
          <div className="prompt">
            <input value={text} aria-label="Your message" placeholder="Say something…" readOnly={busy}
              maxLength={300} required onChange={event => setText(event.target.value)}/>
            <button disabled={busy || !text.trim()} aria-label="Send"><SendHorizontal size={17}/></button>
          </div>
          <p role="status">{busy ? "Checking message…" : error || (match.aiConfigured && "Gemini checks messages for abuse.")}</p>
        </form>}
    </div>
  </section>
}

type Turn = { question: string; answer: string }
const prompts = ["Who is the top scorer?", "How many runs in the last over?", "What’s the current run rate?"]

export function AskMatch({ account, configured }: { account: Account; configured?: boolean }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [turns, setTurns] = useState<Turn[]>([])
  const trigger = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const { busy, send, error } = useSend(account)

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    input.current?.focus()
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) close()
    }
    window.addEventListener("keydown", escape)
    return () => window.removeEventListener("keydown", escape)
  }, [open])

  useLayoutEffect(() => {
    if (open && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [open, turns, busy])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const question = text.trim()
    if (!question) return
    const result = await send("ask", { question })
    if (result?.answer) {
      const answer = result.answer
      setTurns(previous => [...previous.slice(-19), { question, answer }])
      setText("")
    }
  }

  return <div className="assistant">
    <button className="ask-trigger" ref={trigger} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? "ask-panel" : undefined}
      onClick={() => !account.session ? account.login() : open ? close() : setOpen(true)}>
      <Sparkles size={17} aria-hidden="true"/> Ask AI the match
    </button>
    {open && <section className="ask-panel panel" id="ask-panel" role="dialog" aria-labelledby="ask-title">
      <header><Sparkles size={17}/><h2 id="ask-title">Ask AI the match</h2>
        <button onClick={close} aria-label="Close Ask AI"><X size={18}/></button>
      </header>
      <div ref={log} role="log" aria-label="Match questions" className="conversation" tabIndex={0}>
        {!turns.length && <div className="suggestions">
          <b>Ask about this innings</b>
          {prompts.map(prompt => <button key={prompt} onClick={() => {
            setText(prompt)
            input.current?.focus()
          }}>{prompt}</button>)}
        </div>}
        {turns.map(({ question, answer }, index) => <div key={index}>
          <p className="question">{question}</p>
          <p className="reply"><Sparkles size={14} aria-label="AI"/>{answer}</p>
        </div>)}
        {busy && <p role="status">Checking the scorecard…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      <form className="composer" onSubmit={submit}>
        <div className="prompt">
          <input ref={input} aria-label="Your question" value={text} readOnly={busy} placeholder="Ask a question…"
            required maxLength={300} onChange={e => setText(e.target.value)}/>
          <button disabled={busy || !text.trim()} aria-label="Ask"><ArrowUp size={18}/></button>
        </div>
        <Voice onText={setText}/>
        {configured && <p>Gemini helps interpret questions. Keep personal details private.</p>}
      </form>
    </section>}
  </div>
}
