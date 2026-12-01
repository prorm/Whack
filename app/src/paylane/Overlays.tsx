// Two small overlays shown by the site chrome: the "back to your module" bar for labs and lessons opened from the course,
// and the presenter's jump menu (visible only with ?demo, so it is never part of the product a learner sees).
import { routeParam } from '../router'
import { MODULES } from './curriculum'
import { approveAllGates, examHref, moduleHref, resetPaylane } from './state'

export function CourseReturn() {
  const from = routeParam('from')
  if (!from) return null
  const fromRole = routeParam('fromRole') ?? undefined
  const m = MODULES.find((x) => x.id === from)
  const liveModule = !m && from.startsWith('u-') && fromRole
  if (!m && !liveModule && from !== 'capstone') return null
  const href = m ? moduleHref(m.id, 'practice') : liveModule ? moduleHref(from, 'practice', fromRole) : fromRole ? `#/paylane-course?role=${fromRole}` : '#/paylane-course?at=capstone'
  return <div className="pl-return" role="navigation" aria-label="Return to your course">
    <a href={href}>← Back to {m ? `Module ${m.n} · ${m.title}` : liveModule ? 'your module' : fromRole ? 'the course' : 'the capstone'}</a>
    <span>Your course</span>
  </div>
}

const JUMPS: { group: string; items: [string, string][] }[] = [
  { group: 'Employer', items: [['Post the role', '#/paylane-hire?step=post'], ['Requirements (G1)', '#/paylane-hire?step=review'], ['Curriculum (G2)', '#/paylane-hire?step=curriculum'],
    ['Resources & reels (G3, G4)', '#/paylane-hire?step=resources'], ['Assessment (G5)', '#/paylane-hire?step=assessment'], ['Candidates', '#/paylane-hire?step=candidates']] },
  { group: 'Learner', items: [['Home', '#/home'], ['Career GPS', '#/gps'], ['Course', '#/paylane-course'], ['Module 7 · Idempotency', moduleHref('m07')], ['Motion lesson', '#/fl-lesson?id=p1&from=m07'],
    ['AI Pair', '#/ailab?from=m07'], ['Incident reel', '#/incident-reel?v=refund'], ['Revise', '#/flux-reels?goal=job-payments-support'], ['Proctored test', examHref()],
    ['Signed receipts', '#/capable-proof'], ['Certificate', '#/paylane-certificate'], ['Passport', '#/sp-passport?job=job-payments-support'], ['Jobs · Paylane', '#/exchange?target=o-paylane']] },
]

export function DemoJump() {
  return <details className="pl-demo">
    <summary>Demo</summary>
    <div>
      {JUMPS.map((g) => <section key={g.group}><b>{g.group}</b><ul>{g.items.map(([t, h]) => <li key={h}><a href={h}>{t}</a></li>)}</ul></section>)}
      <div className="pl-demo-actions">
        <button onClick={() => { approveAllGates(); location.reload() }}>Approve all gates</button>
        <button onClick={() => { resetPaylane(); location.reload() }}>Reset Paylane progress</button>
      </div>
    </div>
  </details>
}
