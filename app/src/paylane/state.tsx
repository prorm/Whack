// Shared state for the Paylane course on this device: gate decisions (employer / mentor / reviewer seats), learner progress,
// and the employer's posted text. Nothing here awards evidence.
import { useState } from 'react'
import { useLocal } from '../capable/client'
import { PAYLANE_GOAL } from './curriculum'

export type GateId = 'G1' | 'G2' | 'G3' | 'G4' | 'G5'
export type GateState = Partial<Record<GateId, { at: number; note: string }>>
export const GATES: Record<GateId, { who: string; what: string }> = {
  G1: { who: 'Employer · Paylane (DEMO)', what: 'Confirms the compiled requirements and the capability map' },
  G2: { who: 'Mentor (DEMO)', what: 'Approves the curriculum after the critic and the ten hard checks' },
  G3: { who: 'Mentor (DEMO)', what: 'Approves the scored, de-duplicated resources and the clip boundaries' },
  G4: { who: 'Mentor (DEMO)', what: 'Approves the module explainers and the revision reels for this course' },
  G5: { who: 'Reviewer (DEMO)', what: 'Approves the unseen assessment items' },
}
export const useGates = () => useLocal<GateState>('capable:paylane:gates', {})

export interface Progress {
  studied: Record<string, number>
  recall: Record<string, Record<number, number>>
  notes: Record<string, string>
  tasks: Record<string, number[]>
  repo?: string
}
export const useProgress = () => useLocal<Progress>('capable:paylane:progress', { studied: {}, recall: {}, notes: {}, tasks: {} })

export interface Post { text: string; org: string; role: string }
export const usePost = (initial: Post) => useLocal<Post>('capable:paylane:post', initial)

export const resetPaylane = () => {
  for (const k of ['capable:paylane:gates', 'capable:paylane:progress', 'capable:paylane:post']) localStorage.removeItem(k)
}
export const approveAllGates = () => {
  const all: GateState = Object.fromEntries((Object.keys(GATES) as GateId[]).map((g) => [g, { at: Date.now(), note: 'Rehearsal approval (DEMO)' }]))
  localStorage.setItem('capable:paylane:gates', JSON.stringify(all))
}

/** The unseen, proctored check for a payments capability. `back` makes its result lead on to the job match and certificate. */
export const examHref = (c: 'pay.idempotency' | 'pay.backoff' = 'pay.idempotency') => `#/paylane-exam?c=${c}&back=${PAYLANE_GOAL}`
export const moduleHref = (id: string, lane?: string, role?: string) => `#/paylane-module?m=${id}${lane ? `&lane=${lane}` : ''}${role ? `&role=${role}` : ''}`
/** Appends the "you came from module X" marker so a lab or lesson can lead back. */
export const withFrom = (href: string, moduleId: string, role?: string) => `${href}${href.includes('?') ? '&' : '?'}from=${moduleId}${role ? `&fromRole=${role}` : ''}`

export function Gate({ id, gates, setGates }: { id: GateId; gates: GateState; setGates: (g: GateState) => void }) {
  const g = gates[id], meta = GATES[id]
  const [note, setNote] = useState('')
  return <div className={`pl-gate ${g ? 'ok' : ''}`}>
    <div><b>{id} · {meta.who}</b><span>{meta.what}</span></div>
    {g ? <p className="pl-fine">✓ Approved {new Date(g.at).toLocaleString()}{g.note && <> · “{g.note}”</>} · <button className="pl-linkbtn" onClick={() => { const n = { ...gates }; delete n[id]; setGates(n) }}>Undo</button></p>
      : <div className="pl-row"><input className="pl-input" aria-label={`${id} note`} placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="fx-cta in" onClick={() => setGates({ ...gates, [id]: { at: Date.now(), note } })}>Approve {id}</button></div>}
    <p className="pl-fine">A human demo-role decision on this device. Approval never awards evidence.</p>
  </div>
}
