import dotenv from "dotenv"
import express from "express"
import { fileURLToPath } from "node:url"
import { z } from "zod"

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true })
const port = z.coerce.number().int().min(1).max(65535).parse(process.env.PORT ?? 3000)
const app = express()

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" })
})

if (process.argv.includes("--production") || process.env.NODE_ENV === "production") {
  app.use(express.static(fileURLToPath(new URL("../../frontend/dist/", import.meta.url))))
}

app.listen(port, () => console.log(`Express listening on port ${port}`))
