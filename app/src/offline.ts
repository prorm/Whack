import { useEffect, useState } from 'react'

export type OfflineStatus = 'unsupported' | 'caching' | 'ready'
export type DeliveryMode = 'rich' | 'lite' | 'offline'
type NetworkInfo = { saveData?: boolean; effectiveType?: string } & EventTarget
const connection = (navigator as Navigator & { connection?: NetworkInfo }).connection

export function useOffline() {
  const [status, setStatus] = useState<OfflineStatus>(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator) || location.protocol === 'chrome-extension:') return 'unsupported'
    return navigator.serviceWorker.controller ? 'ready' : 'caching'
  })
  const [online, setOnline] = useState(navigator.onLine)
  const [poor, setPoor] = useState(() => prefersLite())

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    const network = () => setPoor(prefersLite())
    addEventListener('online', update)
    addEventListener('offline', update)
    connection?.addEventListener('change', network)
    return () => {
      removeEventListener('online', update)
      removeEventListener('offline', update)
      connection?.removeEventListener('change', network)
    }
  }, [])

  useEffect(() => {
    // inside the browser extension the files are already local: no service worker
    if (!import.meta.env.PROD || !('serviceWorker' in navigator) || location.protocol === 'chrome-extension:') return
    let stopped = false
    const workers = navigator.serviceWorker
    let controller = workers.controller
    let reloading = false
    let registration: ServiceWorkerRegistration | undefined
    let installing: ServiceWorker | null = null
    const update = () => {
      if (!stopped && workers.controller) setStatus('ready')
    }
    const changed = () => {
      const next = workers.controller
      if (stopped || !next || next === controller) return
      // Initial install claims the current page. Only changes between builds need a reload.
      if (controller && !reloading) {
        reloading = true
        location.reload()
        return
      }
      controller = next
      update()
    }
    const check = () => {
      if (stopped) return
      if (!workers.controller && installing?.state === 'redundant') setStatus('unsupported')
      else update()
    }
    const watch = () => {
      installing?.removeEventListener('statechange', check)
      installing = registration?.installing ?? null
      installing?.addEventListener('statechange', check)
      if (!workers.controller && installing) setStatus('caching')
      check()
    }
    const reconnect = () => { void registration?.update().catch(() => {}) }
    workers.addEventListener('controllerchange', changed)
    addEventListener('online', reconnect)
    void workers.register('/sw.js', { updateViaCache: 'none' }).then((registered) => {
      if (stopped) return
      registration = registered
      registration.addEventListener('updatefound', watch)
      watch()
    }).catch(() => { if (!stopped && !workers.controller) setStatus('unsupported') })
    return () => {
      stopped = true
      workers.removeEventListener('controllerchange', changed)
      removeEventListener('online', reconnect)
      registration?.removeEventListener('updatefound', watch)
      installing?.removeEventListener('statechange', check)
    }
  }, [])

  return { status, online, poor }
}

function prefersLite() {
  return !!connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '')
}
