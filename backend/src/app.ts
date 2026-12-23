import type { HealthResponse } from "@krikbuzz/shared"
import express from "express"
import { fileURLToPath } from "node:url"

type AppOptions = { clientOrigin: string; serveFrontend?: boolean }

export function createApp({ clientOrigin, serveFrontend = false }: AppOptions) {
  const app = express()

  app.get("/api/health", (req, res) => {
    res.vary("Origin")
    if (req.get("Origin") === clientOrigin) {
      res.set("Access-Control-Allow-Origin", clientOrigin)
    }
    res.set("Cache-Control", "no-store")
    res.json({ status: "ok" } satisfies HealthResponse)
  })

  if (serveFrontend) {
    app.use(express.static(fileURLToPath(new URL("../../frontend/dist/", import.meta.url))))
  }

  return app
}
