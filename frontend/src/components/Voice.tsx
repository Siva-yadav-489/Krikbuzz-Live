import { useEffect, useRef, useState } from "react"
import { Mic } from "lucide-react"

interface Recognition {
  start(): void
  abort(): void
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onend: () => void
  onerror: () => void
}
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }

export function Voice({ onText }: { onText: (value: string) => void }) {
  const [message, setMessage] = useState("")
  const mic = useRef<Recognition | null>(null)
  useEffect(() => () => mic.current?.abort(), [])

  function listen() {
    const browser = window as SpeechWindow
    const Recognizer = browser.SpeechRecognition ?? browser.webkitSpeechRecognition
    if (!Recognizer) return setMessage("Voice is unavailable in this browser. Type your question.")
    if (mic.current) return
    const speech = new Recognizer()
    mic.current = speech
    setMessage("Listening…")
    speech.onresult = event => {
      onText(event.results[0][0].transcript.slice(0, 300))
      setMessage("Review your question before sending.")
    }
    speech.onerror = () => setMessage("Couldn’t hear you. Check microphone access or type instead.")
    speech.onend = () => {
      mic.current = null
      setMessage(value => value === "Listening…" ? "" : value)
    }
    try {
      speech.start()
    } catch {
      mic.current = null
      setMessage("Voice unavailable. Type your question.")
    }
  }
  return <div className="voice">
    <button type="button" onClick={listen}>Use voice <Mic size={17} fill="currentColor"/></button>
    <p role="status">{message}</p>
  </div>
}
