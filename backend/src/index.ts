import { createApp } from "./app.js"
import { readServerConfig } from "./config/env.js"

const { port, clientOrigin } = readServerConfig()
const serveFrontend = process.argv.includes("--production") || process.env.NODE_ENV === "production"
const app = createApp({ clientOrigin, serveFrontend })
app.listen(port, () => console.log(`Express listening on port ${port}`))
