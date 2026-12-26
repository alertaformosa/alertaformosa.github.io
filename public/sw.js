// Red primero; la copia guardada solo se usa sin conexión (la app muestra la fecha de cada dato)
const CACHE = 'fa-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)) }
        return r
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  )
})
