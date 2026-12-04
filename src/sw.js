const CACHE = 'pulse-shell-v1'

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(async cache => {
    const page = await fetch('/', { cache: 'reload' })
    if (!page.ok) throw new Error('Shell unavailable')
    const html = await page.clone().text()
    const paths = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1])
    await cache.addAll([...paths, '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/icon-maskable.png', '/dorki-sectors.webp', '/dorki-funds.webp', '/dorki-macro.webp', '/dorki-live.webp', '/dorki-market-b.webp', '/dorki-sectors-b.webp', '/dorki-funds-b.webp', '/dorki-macro-b.webp'])
    await cache.put('/', page)
  }))
})

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('pulse-shell-') && key !== CACHE).map(key => caches.delete(key)))))
})

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/')))
  } else {
    event.respondWith(caches.match(event.request).then(hit => hit || fetch(event.request)))
  }
})
