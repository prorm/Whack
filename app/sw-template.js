const VERSION = '__VERSION__'
const SHELL = `scrollproof-${VERSION}`
const URLS = new Set(__URLS__)
const NAVIGATION_PATHS = new Set(['/', '/index.html', '/verify'])

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL)
    .then((cache) => cache.addAll([...URLS].map((url) => new Request(new URL(url, self.location.origin), {
      cache: 'reload', redirect: 'error',
    }))))
    .then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('scrollproof-') && name !== SHELL) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

async function rangeResponse(request, response) {
  const buf = await response.arrayBuffer()
  const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '')
  const length = buf.byteLength
  const start = match?.[1] ? Number(match[1]) : Math.max(0, length - Number(match?.[2]))
  const end = match?.[1] && match[2] ? Math.min(length - 1, Number(match[2])) : length - 1
  if (!match || (!match[1] && !match[2]) || start > end || start >= length) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${length}` } })
  }
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream',
      'Content-Range': `bytes ${start}-${end}/${length}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  })
}

async function fromPack(path, request) {
  const cache = await caches.open(SHELL)
  const response = await cache.match(new URL(path, self.location.origin))
  if (!response) return fetch(request)
  return request.headers.has('range') ? rangeResponse(request, response) : response
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || request.headers.has('authorization')) return
  if (request.mode === 'navigate') {
    // Hash routes share one static shell. Do not store navigation URLs, including verification tokens.
    if (NAVIGATION_PATHS.has(url.pathname)) {
      const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
      // Give the local server a chance to redirect a demo address before falling back offline.
      event.respondWith(loopback ? fetch(request).catch(() => fromPack('/index.html', request)) : fromPack('/index.html', request))
    }
  } else if (URLS.has(url.pathname)) {
    event.respondWith(fromPack(url.pathname, request))
  }
})
