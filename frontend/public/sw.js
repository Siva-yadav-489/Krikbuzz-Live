/* global self, caches, fetch, URL */
// Cache only the public application shell. The last score lives in localStorage.
const name = "krikbuzz-shell-v1"

async function shell() {
  const page = await fetch("/", { cache: "no-cache" })
  if (!page.ok) throw new Error("Shell unavailable")
  const html = await page.clone().text()
  const files = Array.from(html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g), m => m[1])
  const cache = await caches.open(name)
  await cache.addAll([...files, "/manifest.webmanifest", "/icon.svg"])
  await cache.put("/", page.clone())
  return page
}
self.addEventListener("install", event => event.waitUntil(shell()))
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()))
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || event.request.method !== "GET") return
  if (url.pathname === "/") {
    event.respondWith(shell().catch(() => caches.match("/")))
  } else if (url.pathname.startsWith("/assets/") || ["/icon.svg", "/manifest.webmanifest"].includes(url.pathname)) {
    event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)))
  }
})
