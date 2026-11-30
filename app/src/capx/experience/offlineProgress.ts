import { useEffect, useRef, useState } from 'react'
import { newId } from '../../api'
import { CapxError } from '../platform/api'
import type { Api } from '../platform/contract'

interface LaneChange { courseId: string; version: number; unitId: string; lane: string; resourceId?: string }
interface Pending extends LaneChange { id: string }

export function useOfflineProgress(api: Api, userId: string, onSync: () => void) {
  const key = 'capx:lane-queue:' + userId
  const memory = useRef<Pending[]>([])
  const flushing = useRef(false)
  const flush = useRef<() => void>(() => {})
  const callback = useRef(onSync)
  const [count, setCount] = useState(0)
  const [notice, setNotice] = useState('')

  useEffect(() => { callback.current = onSync }, [onSync])

  useEffect(() => {
    function refresh() {
      const waiting = stored()
      setCount(waiting.length)
      if (!waiting.length || !navigator.onLine || flushing.current) return
      flushing.current = true
      void (async () => {
        try {
          let item = stored()[0]
          while (item && navigator.onLine) {
            const { id, ...change } = item
            try {
              await api('/learner/progress', { method: 'POST', body: change })
            } catch (error) {
              if (!(error instanceof CapxError) || ![400, 404, 409].includes(error.status)) return
              setNotice('A saved update belonged to a course or resource that is no longer available.')
            }
            persist(stored().filter((entry) => entry.id !== id))
            callback.current()
            item = stored()[0]
          }
        } finally {
          flushing.current = false
        }
      })()
    }
    flush.current = refresh
    refresh()
    window.addEventListener('online', refresh)
    return () => { flush.current = () => {}; window.removeEventListener('online', refresh) }

    function stored(): Pending[] {
      try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? memory.current } catch { return memory.current }
    }
    function persist(items: Pending[]) {
      memory.current = items
      try { localStorage.setItem(key, JSON.stringify(items)) } catch { /* Keep this tab’s queue in memory. */ }
      setCount(items.length)
    }
  }, [api, key])

  async function save(change: LaneChange) {
    let items = memory.current
    try { items = JSON.parse(localStorage.getItem(key) ?? 'null') ?? items } catch { /* Keep this tab’s queue in memory. */ }
    if (navigator.onLine && !items.length && !flushing.current) {
      try {
        await api('/learner/progress', { method: 'POST', body: change })
        callback.current()
        return
      } catch (error) {
        if (error instanceof CapxError || navigator.onLine) throw error
      }
    }
    if (items.length >= 100) throw new Error('Reconnect to sync the saved course updates.')
    const next = [...items, { ...change, id: newId() }]
    memory.current = next
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* Keep this tab’s queue in memory. */ }
    setCount(next.length)
    flush.current()
  }
  return { save, count, notice }
}
