import type { Server } from "node:http"
import { setTimeout as delay } from "node:timers/promises"
import { WebSocket, WebSocketServer } from "ws"
import { scoreOnly, type Ball, type Update } from "@krikbuzz/shared"
import type { AuthService } from "../modules/auth/auth.service.js"
import type { MatchStore } from "../modules/matches/store.js"
import { cursor } from "../modules/matches/routes.js"

type Feed = Pick<MatchStore, "id" | "latest" | "history">
const maxBytes = 512 * 1024

export function attachHub(server: Server, store: Feed, clientOrigin: string, authenticate?: AuthService["authenticate"]) {
  const hub = new WebSocketServer({ server, path: "/ws", maxPayload: 1024 })
  const clients = new Map<WebSocket, { seq: number; queue?: Update[]; alive: boolean; expiresAt: number }>()
  // One writer publishes committed balls. Before its first publish, share the startup read.
  let published: number | undefined
  let starting: Promise<number> | undefined
  const pages = new Map<string, Promise<Ball[]>>()

  function head() {
    if (published !== undefined) return published
    starting ??= store.latest().then(row => row?.seq ?? 0).finally(() => { starting = undefined })
    return starting
  }

  // A reconnect wave usually asks for the same page. Share it only while it is loading.
  function replayPage(since: number, end: number) {
    const key = `${since}:${end}`
    let page = pages.get(key)
    if (!page) {
      page = store.history(since, end).finally(() => pages.delete(key))
      pages.set(key, page)
    }
    return page
  }

  function send(socket: WebSocket, event: Update, json?: string) {
    const state = clients.get(socket)
    if (!state || socket.readyState !== WebSocket.OPEN) return
    if (state.expiresAt && state.expiresAt <= Date.now()) return socket.close(4001, "Session expired")
    if (!state.expiresAt && event.type !== "ball") return
    if (event.type === "ball") {
      if (event.seq <= state.seq) return
      if (event.seq !== state.seq + 1) return socket.close(1013, "Reconnect to recover gap")
      state.seq = event.seq
    }
    if (socket.bufferedAmount > maxBytes) return socket.close(1013, "Slow connection")
    socket.send(json ?? JSON.stringify(!state.expiresAt && event.type === "ball" ? scoreOnly(event) : event))
  }

  async function join(socket: WebSocket, since: number, expiresAt = 0) {
    const queue: Update[] = []
    clients.set(socket, { seq: since, queue, alive: true, expiresAt })
    const end = await head()
    if (since > end) return socket.close(1008, "Cursor ahead of match")
    while (since < end && socket.readyState === WebSocket.OPEN) {
      const page = await replayPage(since, end)
      if (!page.length) throw new Error("Missing history")
      for (const event of page) {
        if (socket.readyState !== WebSocket.OPEN) return
        for (let i = 0; i < 100 && socket.bufferedAmount >= maxBytes / 2; i++) await delay(20)
        send(socket, event)
        since = event.seq
      }
    }
    const state = clients.get(socket)
    if (!state) return
    state.queue = undefined
    for (const update of queue) send(socket, update)
  }

  hub.on("connection", (socket, req) => {
    socket.on("error", () => socket.terminate())
    socket.on("close", () => clients.delete(socket))
    socket.on("pong", () => {
      const state = clients.get(socket)
      if (state) state.alive = true
    })
    const query = new URL(req.url!, "http://localhost").searchParams
    const since = cursor(query.get("since"))
    const origin = req.headers.origin
    if (origin && origin !== clientOrigin && origin !== "https://" + req.headers.host &&
        origin !== "http://" + req.headers.host) return socket.close(1008, "Unknown origin")
    if (since === null || query.get("matchId") !== store.id) return socket.close(1008, "Invalid subscription")
    // The normal contest URL remains public. Members send their bearer token
    // in the first frame so the credential stays out of request URLs and logs.
    if (query.get("auth") === "1") {
      let timer = setTimeout(() => socket.close(4001, "Sign in required"), 10000)
      socket.once("close", () => clearTimeout(timer))
      socket.once("message", async (data, binary) => {
        try {
          const session = !binary && await authenticate?.(data.toString())
          if (socket.readyState !== WebSocket.OPEN) return
          if (!session || session.expiresAt <= Date.now()) return socket.close(4001, "Sign in required")
          clearTimeout(timer)
          timer = setTimeout(() => socket.close(4001, "Session expired"), session.expiresAt - Date.now())
          await join(socket, since, session.expiresAt)
        } catch {
          socket.close(1011, "Subscription interrupted")
        }
      })
      return
    }
    join(socket, since).catch(() => socket.close(1011, "Replay interrupted"))
  })
  const heartbeat = setInterval(() => {
    for (const [socket, state] of clients) {
      if (!state.alive) socket.terminate()
      else {
        state.alive = false
        socket.ping()
      }
    }
  }, 25000)
  heartbeat.unref()
  return {
    hasSignedInViewers() {
      for (const [socket, state] of clients) {
        if (state.expiresAt > Date.now() && socket.readyState === WebSocket.OPEN) return true
      }
      return false
    },
    publish(event: Update) {
      if (event.type === "ball") published = event.seq
      const json = JSON.stringify(event)
      const publicJson = event.type === "ball" ? JSON.stringify(scoreOnly(event)) : undefined
      for (const [socket, state] of clients) {
        if (!state.expiresAt && !publicJson) continue
        if (!state.queue) send(socket, event, state.expiresAt ? json : publicJson)
        else if (state.queue.length >= 128) socket.close(1013, "Replay too slow")
        else state.queue.push(event)
      }
    },
    close() {
      clearInterval(heartbeat)
      for (const socket of hub.clients) socket.terminate()
      hub.close()
    },
  }
}
