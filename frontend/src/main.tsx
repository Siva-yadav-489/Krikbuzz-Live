import { healthSchema } from "@krikbuzz/shared"
import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { Badge } from "@/components/ui/badge"
import "./index.css"

function ApiStatus() {
  const [message, setMessage] = useState("Checking API…")

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])
    const origin = import.meta.env.VITE_API_URL || window.location.origin
    async function checkHealth() {
      try {
        const response = await fetch(new URL("/api/health", origin), { signal })
        if (!response.ok) throw new Error("Health check failed")
        healthSchema.parse(await response.json())
        setMessage("API connected")
      } catch {
        if (!controller.signal.aborted) setMessage("API unavailable")
      }
    }
    void checkHealth()
    return () => controller.abort()
  }, [])

  return <p role="status" className="text-sm">{message}</p>
}

createRoot(document.getElementById("root")!).render(
  <main className="grid min-h-screen place-content-center justify-items-center gap-4">
    <Badge>Cricket match centre</Badge>
    <h1 className="text-5xl font-bold tracking-tight">Krikbuzz-Live</h1>
    <ApiStatus />
  </main>
)
