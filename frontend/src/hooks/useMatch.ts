import { useEffect, useState } from "react"
import type { Ball, Match, Update } from "@krikbuzz/shared"
import { request } from "../api/client"

const cacheKey = "krikbuzz.lastScore.ipl2026-final"
function cached(): Ball | null {
  try {
    return JSON.parse(localStorage.getItem(cacheKey) ?? "null")
  } catch {
    return null
  }
}

export function merge(match: Match, event: Update): Match {
  switch (event.type) {
    case "ball":
      if (event.seq <= (match.balls.at(-1)?.seq ?? 0)) return match
      return { ...match, balls: [...match.balls.slice(-23), event], next: event.next }
    case "commentary":
      return { ...match, balls: match.balls.map(ball => ball.outcome === event.outcome ?
        { ...ball, commentary: event.commentary } : ball) }
    case "chat":
      if (match.chat.some(m => m.id === event.message.id)) return match
      return { ...match, chat: [...match.chat.slice(-39), event.message] }
    case "leaderboard": return { ...match, leaderboard: event.leaderboard }
    case "summary": return { ...match, summary: event.summary }
  }
}

export function useMatch() {
  const [match, setMatch] = useState<Match>()
  const [saved, setSaved] = useState(cached)
  const [status, setStatus] = useState("Connecting")
  const [attempt, retry] = useState(0)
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

    function remember(ball: Ball) {
      setSaved(ball)
      try {
        localStorage.setItem(cacheKey, JSON.stringify(ball))
      } catch { /* Private browsing can disable storage. */ }
    }

    async function connect() {
      try {
        const response = await request("/api/matches", { signal }) as { matches: Match[] }
        const snapshot = response.matches.find(m => m.id === "demo")
        if (signal.aborted) return
        if (!snapshot) return reconnect()
        const last = snapshot.balls.at(-1)
        if (seq === undefined || seq > (last?.seq ?? 0)) {
          seq = last?.seq ?? 0
          if (last) remember(last)
          setMatch(snapshot)
        } else {
          setMatch(old => old && ({ ...snapshot, balls: old.balls.map(ball =>
            snapshot.balls.find(fresh => fresh.seq === ball.seq) ?? ball), next: old.next }))
        }
        const url = new URL("/ws", import.meta.env.VITE_WS_URL || import.meta.env.VITE_API_URL || location.origin)
        url.protocol = ["https:", "wss:"].includes(url.protocol) ? "wss:" : "ws:"
        url.searchParams.set("matchId", "demo")
        url.searchParams.set("since", String(seq))
        const ws = new WebSocket(url)
        socket = ws
        const reset = () => {
          window.clearTimeout(watchdog)
          watchdog = window.setTimeout(() => ws.close(), 9000)
        }
        reset()
        ws.onopen = () => { if (!signal.aborted) setStatus("Syncing") }
        ws.onmessage = message => {
          if (signal.aborted || ws.readyState !== WebSocket.OPEN) return
          const event: Update = JSON.parse(message.data)
          if (event.type === "ball") {
            if (event.seq <= seq!) return
            if (event.seq !== seq! + 1) return ws.close()
            seq = event.seq
            remember(event)
            failures = 0
            reset()
            setStatus(seq < (last?.seq ?? 0) ? "Syncing" : "Live")
          }
          setMatch(old => old && merge(old, event))
        }
        ws.onclose = reconnect
      } catch {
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
  }, [attempt])
  return { match, last: match?.balls.at(-1) ?? saved, status, retry: () => retry(n => n + 1) }
}
