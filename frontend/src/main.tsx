import { createRoot } from "react-dom/client"
import { Badge } from "@/components/ui/badge"
import "./index.css"

createRoot(document.getElementById("root")!).render(
  <main className="grid min-h-screen place-content-center justify-items-center gap-4">
    <Badge>Cricket match centre</Badge>
    <h1 className="text-5xl font-bold tracking-tight">Krikbuzz-Live</h1>
  </main>
)
