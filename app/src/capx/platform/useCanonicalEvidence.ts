import { useEffect, useState } from 'react'
import { sessionApi } from './api'
import type { EvidenceSummaryDTO } from './contract'

type Reading = { mode: 'pending' | 'legacy' | 'account'; summary?: EvidenceSummaryDTO }
const modeKey = 'capx:account-mode'

export function useCanonicalEvidence(): Reading {
  const [reading, setReading] = useState<Reading>({ mode: 'pending' })
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      let knownAccount = false
      try { knownAccount = sessionStorage.getItem(modeKey) === 'account' } catch { /* Storage can be unavailable. */ }
      let account = knownAccount
      try {
        const response = await fetch('/health', { cache: 'no-store', signal: controller.signal })
        const envelope = await response.json().catch(() => null)
        account = response.status === 503 || (envelope?.ok === true && envelope.data.mode !== 'legacy')
        try { sessionStorage.setItem(modeKey, account ? 'account' : 'legacy') } catch { /* Cache is optional. */ }
      } catch { /* Keep the last confirmed mode offline. */ }
      if (controller.signal.aborted) return
      if (!account) return setReading({ mode: 'legacy' })
      try {
        const summary = await sessionApi()<EvidenceSummaryDTO>('/learner/evidence', { signal: controller.signal })
        if (!controller.signal.aborted) setReading({ mode: 'account', summary })
      } catch {
        if (!controller.signal.aborted) setReading({ mode: 'account' })
      }
    }
    void load()
    return () => controller.abort()
  }, [])
  return reading
}
