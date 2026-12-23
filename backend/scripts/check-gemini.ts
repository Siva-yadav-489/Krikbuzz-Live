import dotenv from "dotenv"

dotenv.config({ quiet: true })

async function checkGemini() {
  const key = process.env.GEMINI_API_KEY?.trim()
  const model = process.env.GEMINI_MODEL?.trim()
  if (!key || !model || !/^[a-zA-Z0-9._-]+$/.test(model)) {
    console.error("Set GEMINI_API_KEY and GEMINI_MODEL (bare model ID) in backend/.env.")
    process.exitCode = 1
    return
  }

  // Retrieve model metadata without submitting a prompt or any match data.
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}`, {
    headers: { "x-goog-api-key": key },
    signal: AbortSignal.timeout(10000),
    redirect: "error",
  })
  if (!response.ok) {
    console.error(`Gemini model lookup failed (HTTP ${response.status}). Check model ID and key access.`)
    process.exitCode = 1
    return
  }
  console.log("Gemini model metadata accessible. Generation and quota still need verification.")
}

checkGemini().catch(() => {
  console.error("Gemini model lookup failed. Check network connectivity.")
  process.exitCode = 1
})
