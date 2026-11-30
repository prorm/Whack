// Device-local state for the capability layer: published demand, live requirement changes, skills a learner
// says they already have, and which organizations a learner chose to share evidence with. All DEMO, all on
// this device; nothing here is sent anywhere.
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { statusOf } from '../flux/passport.ts'
import { usePassport } from '../flux/passportStore.ts'
import { RECORDS_KEY, capableRequest, type ProofItem } from '../capable/client.ts'
import type { Requirement } from './compiler.ts'
import { CHANGE_PRESET, SEED_REQUIREMENTS } from './market.ts'
import { evidenceFrom, type ReceiptLike } from './evidence.ts'

import { aaravEvidence, demoActive, filmMoment } from './aarav.ts'
import { recordDecision, type AuditEntry, type Decision } from './audit.ts'

interface OsState { added: Requirement[]; changes: Record<string, string>; declared: string[]; shared: Record<string, number>; revealed: Record<string, string>; audit: AuditEntry[]; revision: number }
const KEY = 'capable:os:v1'
const empty: OsState = { added: [], changes: {}, declared: [], shared: {}, revealed: {}, audit: [], revision: 0 }
let state: OsState = (() => { try { return { ...empty, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return empty } })()
const stageState = (n: number): Pick<OsState, 'changes' | 'shared' | 'declared' | 'revealed'> => ({
  changes: n === 5 ? { [CHANGE_PRESET.reqId]: CHANGE_PRESET.text } : {},
  shared: n >= 4 ? { 'o-metro': 1 } : {}, declared: [], revealed: {},
})
let activeMoment = filmMoment()
let film: OsState = { ...empty, ...stageState(filmMoment()) }
export function jumpMoment(n: number, reset: boolean) {
  activeMoment = n
  film = { ...empty, ...stageState(n), revision: film.revision + 1, audit: reset ? [] : film.audit }
  subs.forEach(f => f())
}
const current = () => demoActive() ? film : state
const subs = new Set<() => void>()
function set(next: Partial<OsState>) {
  if (demoActive()) film = { ...film, ...next }
  else {
    state = { ...state, ...next }
    try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* private mode: keep the session usable */ }
  }
  subs.forEach((f) => f())
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

export function useOs() {
  const s = useSyncExternalStore(subscribe, current)
  const reqs = useMemo(() => [...SEED_REQUIREMENTS, ...s.added].map((r) => s.changes[r.id] ? { ...r, change: s.changes[r.id] } : r), [s.added, s.changes])
  return {
    s, reqs,
    publish: (r: Requirement) => set({ added: [...current().added.filter((x) => x.id !== r.id), r] }),
    remove: (id: string) => set({ added: current().added.filter((x) => x.id !== id) }),
    change: (reqId: string, text: string | null) => {
      const changes = { ...current().changes }
      if (text) changes[reqId] = text; else delete changes[reqId]
      set({ changes })
    },
    declare: (id: string, on: boolean) => set({ declared: on ? [...new Set([...current().declared, id])] : current().declared.filter((x) => x !== id) }),
    share: (orgId: string, on: boolean) => {
      const shared = { ...current().shared }
      if (on) shared[orgId] = Date.now(); else delete shared[orgId]
      const revealed = { ...current().revealed }
      if (!on) delete revealed[orgId]
      set({ shared, revealed })
    },
    reveal: (id: string, name: string) => {
      if (current().shared[id]) set({ revealed: { ...current().revealed, [id]: name.trim() } })
    },
    decide: async (id: string, decision: Decision) => {
      const snapshot = current()
      if (!snapshot.shared[id]) return
      const audit = await recordDecision(snapshot.audit, id, decision)
      if (current() !== snapshot) throw Error('The seat changed. Please retry.')
      set({ audit })
    },
    reset: () => set(empty),
  }
}

/** Signed lab receipts: the server is the source of truth, the device keeps a copy for offline use. */
function cachedReceipts(): ProofItem[] {
  try {
    const items = JSON.parse(localStorage.getItem(RECORDS_KEY) ?? '[]')
    return Array.isArray(items) ? items.filter(item => typeof item?.receipt?.record?.id === 'string') : []
  } catch { return [] }
}
let receipts = cachedReceipts()
const rsubs = new Set<() => void>()
function setReceipts(items: ProofItem[]) {
  receipts = items.slice(0, 40)
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(receipts)) } catch { /* Keep the session copy. */ }
  rsubs.forEach((f) => f())
}
addEventListener('storage', event => {
  if (event.storageArea === localStorage && (event.key === RECORDS_KEY || event.key === null)) {
    receipts = cachedReceipts()
    rsubs.forEach(f => f())
  }
})
export function addReceipt(item: ProofItem) {
  if (!receipts.some((x) => x.receipt.record.id === item.receipt.record.id)) setReceipts([item, ...receipts])
}
export function setReceiptShare(id: string, token: string | null) {
  setReceipts(receipts.map((entry) => entry.receipt.record.id === id ? { ...entry, token } : entry))
}
let pendingRefresh: Promise<void> | undefined
export function refreshReceipts() {
  if (pendingRefresh) return pendingRefresh
  const snapshot = receipts
  pendingRefresh = capableRequest<{ records: ProofItem[] }>('records', {}).then(({ records }) => {
    if (!Array.isArray(records)) throw new Error('The server did not return a receipt list.')
    // A trial or sharing change committed during this read takes precedence.
    if (snapshot === receipts) setReceipts(records)
  }).finally(() => { pendingRefresh = undefined })
  return pendingRefresh
}
const subscribeReceipts = (f: () => void) => { rsubs.add(f); return () => { rsubs.delete(f) } }
export const useCachedReceipts = () => useSyncExternalStore(subscribeReceipts, () => receipts)
export function useReceipts() {
  const items = useCachedReceipts()
  useEffect(() => {
    const refresh = () => {
      if (!demoActive() && navigator.onLine) void refreshReceipts().catch(() => {})
    }
    refresh()
    addEventListener('online', refresh)
    return () => removeEventListener('online', refresh)
  }, [])
  return items
}

const asLike = (i: ProofItem): ReceiptLike => {
  const r = i.receipt.record as unknown as ReceiptLike
  // `awards` is the server's signed list; tests, root cause and isolation let older receipts be recomputed by the same rules.
  return { kind: r.kind, passed: r.passed, at: r.at, variant: r.variant, report: r.report, awards: r.awards, tests: r.tests, rootCause: r.rootCause, isolationProven: r.isolationProven }
}

/** Every proof source, folded into one capability evidence map. */
export function useEvidence() {
  const pp = usePassport()
  const items = useReceipts()
  const moment = demoActive() ? activeMoment : 0
  return useMemo(() => moment ? aaravEvidence(moment) : evidenceFrom((id) => statusOf(pp.s.records, id), items.map(asLike)), [pp.s.records, items, moment])
}
