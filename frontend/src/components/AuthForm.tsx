import { useState, type FormEvent } from "react"
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from "lucide-react"
import { loginSchema, signupSchema, type Session } from "@krikbuzz/shared"
import { signIn } from "@/api/auth"
import { ApiError } from "@/api/client"

export function AuthForm({ onSuccess }: { onSuccess: (session: Session) => void }) {
  const [signup, setSignup] = useState(false)
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    const parsed = signup ? signupSchema.safeParse(fields) : loginSchema.safeParse(fields)
    if (!parsed.success) {
      setError("Check your details. Use a valid email and a password of 8–128 characters.")
      return
    }
    setBusy(true)
    setError("")
    try {
      onSuccess(await signIn(parsed.data))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to sign in. Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h1>{signup ? "Create account" : "Welcome back"}</h1>
      <p className="mt-2 mb-6 hint">
        {signup ? "Join the match centre as a fan." : "Sign in to your cricket match centre."}
      </p>
      <form key={String(signup)} onSubmit={submit} className="grid gap-5">
        {signup && <div>
          <label htmlFor="name">Display name</label>
          <div className="field">
            <UserRound aria-hidden="true" />
            <input id="name" name="name" autoComplete="name" maxLength={80} placeholder="Your name" required />
          </div>
        </div>}
        <div>
          <label htmlFor="email">Email address</label>
          <div className="field">
            <Mail aria-hidden="true" />
            <input id="email" name="email" type="email" autoComplete="email" maxLength={254}
              placeholder="you@example.com" required />
          </div>
        </div>
        <div>
          <label htmlFor="password">Password</label>
          <div className="field">
            <LockKeyhole aria-hidden="true" />
            <input id="password" name="password" type={visible ? "text" : "password"}
              autoComplete={signup ? "new-password" : "current-password"}
              minLength={8} maxLength={128} required
              placeholder={signup ? "At least 8 characters" : "Enter your password"} />
            <button type="button" className="px-3 self-stretch" aria-label={visible ? "Hide password" : "Show password"}
              onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </div>
        {error && <p role="alert" className="text-sm font-semibold">{error}</p>}
        <button className="action mt-2" disabled={busy}>
          {busy ? "Please wait…" : signup ? "Create account" : "Sign in"} <ArrowRight size={19} />
        </button>
      </form>
      <p className="mt-6 flex flex-wrap items-center justify-center gap-x-1 hint">
        {signup ? "Already have an account?" : "New to Krikbuzz?"}{" "}
        <button className="font-bold text-primary hover:underline" type="button" disabled={busy}
          onClick={() => { setError(""); setVisible(false); setSignup(!signup) }}>
          {signup ? "Sign in" : "Create account"}
        </button>
      </p>
    </>
  )
}
