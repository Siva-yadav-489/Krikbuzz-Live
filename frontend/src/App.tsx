import { useCallback, useEffect, useRef, useState } from "react"
import type { Session } from "@krikbuzz/shared"
import { X } from "lucide-react"
import { restoreSession, tokenKey, type SessionState } from "@/session"
import { AuthForm } from "@/components/AuthForm"
import { MatchCentre } from "./components/MatchCentre"

export function App() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [state, setState] = useState<SessionState>(() => {
    const token = sessionStorage.getItem(tokenKey)
    return token ? { status: "checking", token } : { status: "anonymous" }
  })

  useEffect(() => {
    if (state.status !== "unavailable") return
    const resume = () => {
      dialog.current?.close()
      setState({ status: "checking", token: state.token })
    }
    window.addEventListener("online", resume)
    return () => window.removeEventListener("online", resume)
  }, [state])

  useEffect(() => {
    if (state.status !== "checking") return
    const controller = new AbortController()
    restoreSession(state.token, controller.signal).then(result => {
      if (controller.signal.aborted) return
      if (result.status === "anonymous") sessionStorage.removeItem(tokenKey)
      if (result.status === "unavailable" && navigator.onLine) dialog.current?.showModal()
      else dialog.current?.close()
      setState(result)
    })
    return () => controller.abort()
  }, [state])

  function signedIn(data: Session) {
    dialog.current?.close()
    sessionStorage.setItem(tokenKey, data.token)
    setState({ status: "signedIn", session: data })
  }

  const signOut = useCallback(() => {
    dialog.current?.close()
    sessionStorage.removeItem(tokenKey)
    setState({ status: "anonymous" })
  }, [])

  return <>
    <MatchCentre key={state.status === "signedIn" ? state.session.user.id : "guest"}
      restoring={state.status === "checking" || state.status === "unavailable"} account={{
      session: state.status === "signedIn" ? state.session : undefined,
      login: () => dialog.current?.showModal(),
      logout: signOut,
    }}/>
    <dialog ref={dialog} aria-label="Account">
      <button aria-label="Close" className="absolute right-4 top-4" onClick={() => dialog.current?.close()}><X/></button>
      {state.status === "checking" && <p role="status">Checking session…</p>}
      {state.status === "unavailable" && <div className="grid gap-5">
        <h1>Connection interrupted</h1>
        <p role="alert">We couldn't verify your session. Try again when you're connected.</p>
        <button className="action" onClick={() => setState({ status: "checking", token: state.token })}>Retry</button>
        <button onClick={signOut}>Sign out</button>
      </div>}
      {state.status === "anonymous" && <AuthForm onSuccess={signedIn}/>}
    </dialog>
  </>
}
