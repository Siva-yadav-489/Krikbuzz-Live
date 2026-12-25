import type { Server } from "node:http"

// Let requests finish using the pool before releasing it, even on repeated signals.
export function createShutdown(server: Server, closeDatabase?: () => Promise<void>) {
  let draining: Promise<void> | undefined
  return () => {
    draining ??= new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve())
    }).finally(closeDatabase)
    return draining
  }
}
