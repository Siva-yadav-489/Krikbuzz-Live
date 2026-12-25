export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export async function request(path: string, options: RequestInit = {}): Promise<unknown> {
  const origin = import.meta.env.VITE_API_URL || window.location.origin
  const timeout = AbortSignal.timeout(15000)
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
  const response = await fetch(new URL(path, origin), { ...options, signal })
  if (!response.ok) {
    // Hosting providers can return HTML or empty bodies during an outage.
    const body = await response.json().catch(() => null)
    const message = typeof body?.error === "string" ? body.error : "Service unavailable. Try again."
    throw new ApiError(response.status, message)
  }
  return response.json()
}
