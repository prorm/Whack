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
    // A page already controlled by an older worker was served the old build. When the new worker takes over, reload
    // once so a fresh deploy shows immediately (trial and lesson progress live in localStorage, so nothing is lost).
    const upgrading = Boolean(workers.controller)
    const settle = setTimeout(() => sessionStorage.removeItem('capable:sw-reloaded'), 10_000)
    const update = () => {
      if (!stopped && workers.controller) setStatus('ready')
    }
    const changed = () => {
      if (!stopped && upgrading && !sessionStorage.getItem('capable:sw-reloaded')) {
        sessionStorage.setItem('capable:sw-reloaded', '1')
        location.reload()
        return
      }
      update()
    }
    workers.addEventListener('controllerchange', changed)
    void workers.register('/sw.js').then((registration) => {
      const check = () => {
        if (stopped) return
        if (!workers.controller && registration.installing?.state === 'redundant') setStatus('unsupported')
        else update()
      }
      const watch = () => {
        const installing = registration.installing
        installing?.addEventListener('statechange', () => {
          if (!stopped && !workers.controller && installing.state === 'redundant') setStatus('unsupported')
          else check()
        })
      }
      if (!stopped) {
        registration.addEventListener('updatefound', watch, { once: true })
        watch()
        check()
      }
    }).catch(() => { if (!stopped && !workers.controller) setStatus('unsupported') })
    return () => {
      stopped = true
      clearTimeout(settle)
      workers.removeEventListener('controllerchange', changed)
    }
  }, [])

  return { status, online, poor }
}

function prefersLite() {
  return !!connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '')
}
