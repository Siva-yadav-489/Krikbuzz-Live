import { healthSchema } from "@krikbuzz/shared"
import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import { request } from "./api/client"
import "./index.css"

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => console.warn("Offline scorecard unavailable."))
}

function ApiStatus() {
  const [message, setMessage] = useState("Checking API…")

  useEffect(() => {
    const controller = new AbortController()
    let retry: number | undefined
    let pending = false
    async function checkHealth() {
      if (pending) return
      pending = true
      window.clearTimeout(retry)
      try {
        healthSchema.parse(await request("/api/health", { signal: controller.signal }))
        setMessage("API connected")
      } catch {
        if (controller.signal.aborted) return
        setMessage("API unavailable")
        retry = window.setTimeout(checkHealth, 15000)
      } finally {
        pending = false
      }
    }
    void checkHealth()
    window.addEventListener("online", checkHealth)
    return () => {
      controller.abort()
      window.clearTimeout(retry)
      window.removeEventListener("online", checkHealth)
    }
  }, [])

  return <p role="status" className="api-status">{message}</p>
}

createRoot(document.getElementById("root")!).render(
  <>
    <App />
    <ApiStatus />
  </>
)
