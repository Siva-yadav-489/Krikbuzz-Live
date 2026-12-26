import { useEffect, useRef, useState } from "react"
import { sameOver, scoreOnly, type Ball, type Match, type Update } from "@krikbuzz/shared"
import { ApiError, request } from "../api/client"

const cacheKey = "krikbuzz.lastScore.ipl2026-final"
function cached(): Ball[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(cacheKey) ?? "[]")
    const balls = Array.isArray(parsed) ? parsed : [parsed]
    return balls.every(b => b?.type === "ball" && b.matchId === "demo" && Number.isInteger(b.seq)) ? balls.map(scoreOnly) : []
  } catch {
    return []
  }
}

// The array stays chronological for replay. Group by the full over key, including demo cycle.
export function groupOvers(balls: Ball[]) {
  const groups: Ball[][] = []
  for (const ball of balls) {
    const last = groups.at(-1)
    if (last && sameOver(last[0], ball)) last.push(ball)
    else groups.push([ball])
  }
  return groups
}

export function merge(match: Match, event: Update, expanded = false): Match {
  switch (event.type) {
    case "ball": {
      if (event.seq <= (match.balls.at(-1)?.seq ?? 0)) return match
      const balls = [...match.balls, event]
      return { ...match, balls: expanded ? balls : groupOvers(balls).slice(-2).flat(), next: event.next }
    }
    case "commentary":
      return { ...match, balls: match.balls.map(ball => ball.outcome === event.outcome ?
        { ...ball, commentary: event.commentary } : ball) }
    case "chat":
      if (match.chat.some(m => m.id === event.message.id)) return match
      return { ...match, chat: [...match.chat.slice(-39), event.message] }
    case "leaderboard": return { ...match, leaderboard: event.leaderboard }
    case "summary": {
      const { summary } = match
      if (summary && (summary.cycle > event.summary.cycle ||
        (summary.cycle === event.summary.cycle && summary.innings >= event.summary.innings))) return match
      return { ...match, summary: event.summary }
    }
  }
}

function headers(token?: string) {
  return token ? { Authorization: "Bearer " + token } : undefined
}

export function useMatch(token: string | undefined, logout: () => void) {
  const [match, setMatch] = useState<Match>()
  const [saved] = useState(cached)
  const [status, setStatus] = useState("Connecting")
  const [attempt, retry] = useState(0)
  const expanded = useRef(false)
  const pending = useRef(false)
  const [history, setHistory] = useState<"initial" | "loading" | "expanded" | "failed">("initial")

  useEffect(() => {
    if (!match?.balls.length) return
    try {
      localStorage.setItem(cacheKey, JSON.stringify(groupOvers(match.balls).slice(-2).flat().map(scoreOnly)))
    } catch { /* Private browsing can disable storage. */ }
  }, [match?.balls])

  async function loadOlder() {
    const before = match?.balls[0]?.seq
    if (!before || before <= 1 || pending.current) return
    pending.current = true
    expanded.current = true
    setHistory("loading")
    try {
      const data = await request("/api/matches/demo/overs?before=" + before, { headers: headers(token) }) as { balls: Ball[] }
      if (data.balls.at(-1)?.seq !== before - 1) throw new Error("Incomplete over")
      setMatch(old => old?.balls[0]?.seq === before ? { ...old, balls: [...data.balls, ...old.balls] } : old)
      setHistory("expanded")
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return logout()
      setHistory("failed")
    } finally {
      pending.current = false
    }
  }

  function collapse() {
    expanded.current = false
    setHistory("initial")
    setMatch(old => old && ({ ...old, balls: groupOvers(old.balls).slice(-2).flat() }))
  }

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let socket: WebSocket | undefined
    let timer = 0
    let watchdog = 0
    let seq: number | undefined
    let failures = 0

    function reconnect() {
      if (signal.aborted) return
      window.clearTimeout(watchdog)
      setStatus(navigator.onLine ? "Reconnecting" : "Offline")
      timer = window.setTimeout(connect, Math.min(10000, 750 * 2 ** failures++) + Math.random() * 350)
    }

    async function connect() {
      try {
        const response = await request("/api/matches", { signal, headers: headers(token) }) as { matches: Match[] }
        const snapshot = response.matches.find(m => m.id === "demo")
        if (signal.aborted) return
        if (!snapshot) return reconnect()
        const last = snapshot.balls.at(-1)
        if (seq === undefined || seq > (last?.seq ?? 0)) {
          seq = last?.seq ?? 0
          setMatch(snapshot)
        } else {
          setMatch(old => old && ({ ...snapshot, balls: old.balls.map(ball =>
            snapshot.balls.find(fresh => fresh.seq === ball.seq) ?? ball), next: old.next }))
        }
        const url = new URL("/ws", import.meta.env.VITE_WS_URL || import.meta.env.VITE_API_URL || location.origin)
        url.protocol = ["https:", "wss:"].includes(url.protocol) ? "wss:" : "ws:"
        url.searchParams.set("matchId", "demo")
        url.searchParams.set("since", String(seq))
        if (token) url.searchParams.set("auth", "1")
        const ws = new WebSocket(url)
        socket = ws
        const reset = () => {
          window.clearTimeout(watchdog)
          watchdog = window.setTimeout(() => ws.close(), 9000)
        }
        reset()
        ws.onopen = () => {
          if (signal.aborted) return
          if (token) ws.send(token)
          setStatus("Syncing")
        }
        ws.onmessage = message => {
          if (signal.aborted || ws.readyState !== WebSocket.OPEN) return
          const event: Update = JSON.parse(message.data)
          if (event.type === "ball") {
            if (event.seq <= seq!) return
            if (event.seq !== seq! + 1) return ws.close()
            seq = event.seq
            failures = 0
            reset()
            setStatus(seq < (last?.seq ?? 0) ? "Syncing" : "Live")
          }
          const keepHistory = expanded.current
          setMatch(old => old && merge(old, event, keepHistory))
        }
        ws.onclose = event => {
          if (signal.aborted) return
          if (event.code === 4001) return logout()
          reconnect()
        }
      } catch (error) {
        if (signal.aborted) return
        if (error instanceof ApiError && error.status === 401) return logout()
        reconnect()
      }
    }
    void connect()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
      window.clearTimeout(watchdog)
      socket?.close()
    }
  }, [attempt, token, logout])
  const balls = match?.balls ?? saved
  return { match, balls, last: balls.at(-1), status, history, loadOlder, collapse, retry: () => retry(n => n + 1) }
}
