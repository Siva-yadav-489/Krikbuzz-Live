import { useEffect, useRef, useState } from "react"
import { Mic } from "lucide-react"

interface Recognition {
  start(): void
  abort(): void
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onend: () => void
  onerror: (event: { error?: string }) => void
}
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }

export function Voice({ onText }: { onText: (value: string) => void }) {
  const [message, setMessage] = useState("")
  const [listening, setListening] = useState(false)
  const mic = useRef<Recognition | null>(null)
  useEffect(() => () => mic.current?.abort(), [])

  function listen() {
    const browser = window as SpeechWindow
    const Recognizer = browser.SpeechRecognition ?? browser.webkitSpeechRecognition
    if (!Recognizer) return setMessage("Voice is unavailable in this browser. Type your question.")
    if (mic.current) return
    let speech: Recognition
    try {
      speech = new Recognizer()
    } catch {
      return setMessage("Voice unavailable. Type your question.")
    }
    mic.current = speech
    setListening(true)
    setMessage("Listening…")
    speech.onresult = event => {
      onText(event.results[0][0].transcript.slice(0, 300))
      setMessage("Review your question before sending.")
    }
    speech.onerror = event => {
      setListening(false)
      mic.current = null
      setMessage(event?.error === "not-allowed" || event?.error === "service-not-allowed"
        ? "Microphone access denied. Allow it in your browser or type instead."
        : "Couldn’t hear you. Check microphone access or type instead.")
    }
    speech.onend = () => {
      if (mic.current !== speech) return
      mic.current = null
      setListening(false)
      setMessage(value => value === "Listening…" ? "" : value)
    }
    try {
      speech.start()
    } catch {
      mic.current = null
      setListening(false)
      setMessage("Voice unavailable. Type your question.")
    }
  }
  return <div className="voice">
    <button type="button" onClick={listen} disabled={listening} aria-busy={listening}>Use voice <Mic size={17} aria-hidden="true" fill="currentColor"/></button>
    <p role="status">{message}</p>
  </div>
}
