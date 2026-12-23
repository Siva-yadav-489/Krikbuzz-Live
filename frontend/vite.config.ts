import { fileURLToPath } from "node:url"
import { defineConfig, loadEnv } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig(({ mode }) => {
  const { DEV_PROXY_TARGET } = loadEnv(mode, process.cwd(), "DEV_")
  const target = DEV_PROXY_TARGET || "http://127.0.0.1:3000"
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: { proxy: { "/api": target, "/ws": { target, ws: true } } },
  }
})
