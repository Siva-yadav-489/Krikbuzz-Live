import type { HealthResponse } from "@krikbuzz/shared"
import cors from "cors"
import express, { type ErrorRequestHandler } from "express"
import { fileURLToPath } from "node:url"
import { requireUser } from "./middleware/auth.js"
import { authRoutes } from "./modules/auth/auth.routes.js"
import type { AuthService } from "./modules/auth/auth.service.js"
import type { Live } from "./modules/matches/live.js"
import { matchRoutes } from "./modules/matches/routes.js"

type AppOptions = {
  clientOrigin: string
  serveFrontend?: boolean
  auth?: AuthService
  live?: Live
  checkDatabase?: () => Promise<void>
}

export function createApp({ clientOrigin, serveFrontend = false, auth, live, checkDatabase }: AppOptions) {
  const app = express()
  if (process.env.RENDER === "true") app.set("trust proxy", 1)
  app.use("/api", cors({
    origin: [clientOrigin],
    methods: ["GET", "POST"],
    allowedHeaders: ["Authorization", "Content-Type"],
  }))
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store")
    next()
  })

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" } satisfies HealthResponse)
  })

  // Keep the contest liveness response independent of configuration and storage.
  app.get("/api/ready", async (_req, res) => {
    if (auth && checkDatabase) {
      try {
        await checkDatabase()
        res.json({ status: "ready" })
        return
      } catch {
        // Do not expose provider details on a public probe.
      }
    }
    res.status(503).json({ status: "unavailable" })
  })

  if (auth) {
    app.use("/api/auth", express.json({ limit: "8kb" }), authRoutes(auth))
    if (live) app.use("/api/matches", express.json({ limit: "8kb" }), matchRoutes(auth, live))
    else app.post("/api/matches/:id/simulate", requireUser(auth, "admin"), (_req, res) => {
      res.status(503).json({ error: "Match storage unavailable." })
    })
  } else {
    app.use(["/api/auth", "/api/matches"], (_req, res) => {
      res.status(503).json({ error: "Authentication is not configured." })
    })
  }

  const onError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error)
    if (error.type === "entity.parse.failed" || error.type === "entity.too.large") {
      res.status(error.status).json({ error: "Invalid JSON or request too large." })
      return
    }
    res.status(500).json({ error: "Request failed. Please try again." })
  }
  app.use(onError)

  if (serveFrontend) {
    app.use(express.static(fileURLToPath(new URL("../../frontend/dist/", import.meta.url))))
  }

  return app
}
