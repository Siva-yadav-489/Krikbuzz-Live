import { createApp } from "./app.js"
import { readServerConfig } from "./config/env.js"
import { openDatabase } from "./db/index.js"
import { userRepository } from "./modules/auth/auth.repository.js"
import { authService } from "./modules/auth/auth.service.js"
import { createServer } from "node:http"
import { createShutdown } from "./shutdown.js"
import { demoStore } from "./modules/matches/store.js"
import { liveMatch } from "./modules/matches/live.js"
import { attachHub } from "./ws/hub.js"
import { gemini } from "./modules/ai/gemini.js"

const { port, clientOrigin } = readServerConfig()
const serveFrontend = process.argv.includes("--production") || process.env.NODE_ENV === "production"
const secret = process.env.JWT_SECRET
const database = process.env.DATABASE_URL && secret ? openDatabase() : undefined
const auth = database && secret ? authService(userRepository(database.db), secret) : undefined
if (!auth) console.warn("Auth disabled. Configure DATABASE_URL and JWT_SECRET in backend/.env.")
const server = createServer()
const store = database && demoStore(database, process.env.RENDER === "true")
const hub = store && auth && attachHub(server, store, clientOrigin, auth.authenticate)
const live = store && hub && liveMatch(store, hub.publish, gemini(), hub.hasSignedInViewers)
const app = createApp({ clientOrigin, serveFrontend, auth, live, checkDatabase: database?.checkDatabase })
server.on("request", app)
const shutdown = createShutdown(server, database?.close)

function stop() {
  live?.stop()
  hub?.close()
  const deadline = setTimeout(() => process.exit(1), 15000)
  deadline.unref()
  shutdown().catch(() => {
    console.error("Shutdown failed.")
    process.exitCode = 1
  }).finally(() => clearTimeout(deadline))
}

process.once("SIGTERM", stop)
process.once("SIGINT", stop)
if (store && live) {
  await store.loadLines()
  await live.start()
}
server.listen(port, () => console.log(`Express listening on port ${port}`))
