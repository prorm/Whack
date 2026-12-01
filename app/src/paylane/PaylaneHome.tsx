// The Learn home when the learner's goal is the Paylane role (the default): the role, where they stand, and the one next step.
import { useEffect, type ReactNode } from 'react'
import { usePassport } from '../flux/passportStore'
import { statusOf } from '../flux/passport'
import { useFlux } from '../flux/store'
import { useCourse } from '../flux/learn/courseStore'
import { useReceipts } from '../os/store'
import { MODULES, PAYLANE_GOAL, PAYLANE_REQ } from './curriculum'
import { examHref, moduleHref, useProgress } from './state'
import { useLiveRole } from './live'

export function PaylaneHero({ lab }: { lab: ReactNode }) {
  const pp = usePassport()
  const liveRole = useLiveRole()
  const course = useCourse()
  const { s: fx, now } = useFlux()
  const receipts = useReceipts()
  const [progress] = useProgress()
  // First visit: the site is built around this one role, so it is the default goal (changeable in Jobs).
  useEffect(() => { if (pp.s.goal === undefined) pp.setGoal(PAYLANE_GOAL) }, [pp])
  const studied = Object.keys(progress.studied).length
  const nextM = MODULES.find((m) => !progress.studied[m.id])
  const lessonsDone = ['p1', 'p2', 'p3'].filter((id) => course.s.done[id]).length
  const due = Object.values(fx.memory.cards).filter((c) => now() >= c.dueAt).length
  const labs = receipts.filter((r) => r.receipt.record.passed && ['code', 'aicode'].includes(r.receipt.record.kind)).length
  const idem = statusOf(pp.s.records, 'pay.idempotency').state === 'evidenced'
  const back = statusOf(pp.s.records, 'pay.backoff').state === 'evidenced'
  const proven = Number(idem) + Number(back)
  const rows: { label: string; state: string; ok: boolean; href: string; cta: string }[] = [
    { label: 'Course modules', state: `${studied} of ${MODULES.length} studied`, ok: studied === MODULES.length, href: nextM ? moduleHref(nextM.id) : '#/paylane-course', cta: studied ? 'Continue' : 'Start' },
    { label: 'Interactive motion lessons', state: `${lessonsDone} of 3 done`, ok: lessonsDone === 3, href: '#/fl-course?course=pay-101', cta: 'Open' },
    { label: 'Hands-on labs (CodeLab, AI Pair)', state: labs ? `${labs} signed receipt${labs === 1 ? '' : 's'}` : 'not tried yet', ok: labs > 0, href: '#/codelab', cta: 'Open' },
    { label: 'Revision', state: due ? `${due} due now` : 'nothing due', ok: false, href: `#/flux-reels?goal=${PAYLANE_GOAL}`, cta: 'Revise' },
    { label: 'Unseen proctored test', state: `${proven} of 2 skills proven`, ok: proven === 2, href: examHref(), cta: proven ? 'Open' : 'Start' },
    { label: 'Certificate and application', state: proven ? 'ready to view' : 'after you prove a skill', ok: false, href: '#/paylane-certificate', cta: 'Open' },
  ]
  return <section className="hm-hero hm-pl">
    <div className="hm-copy">
      <p className="hm-field">Open vacancy · {PAYLANE_REQ.org} · Bengaluru · ₹6–8 LPA (illustrative)</p>
      <h1>Become a<br /><em>{PAYLANE_REQ.role}.</em></h1>
      <p className="ln-lead">Paylane described the work. This course teaches exactly that: investigate failed payments, fix bugs without regressions, write the incident report — then prove it on work you have never seen.</p>
      <div className="ln-row">
        <a className="ln-btn primary big" href={nextM ? moduleHref(nextM.id) : examHref()}>{studied ? `Continue · Module ${nextM?.n ?? ''}` : 'Start the course'} →</a>
        <a className="hm-text-link" href="#/exchange?target=o-paylane">See the role &amp; my match</a>
      </div>
      {liveRole && <p className="pl-banner" role="note">Your generated course: <b>{liveRole.title}</b> · {liveRole.org}. <a href={`#/paylane-course?role=${liveRole.id}`}>Open it →</a></p>}
      <ol className="pl-journey" aria-label="Your progress toward this role">{rows.map((r) => <li key={r.label} className={r.ok ? 'ok' : ''}>
        <span>{r.ok ? '✓' : '○'}</span><div><b>{r.label}</b><small>{r.state}</small></div><a href={r.href}>{r.cta} →</a></li>)}</ol>
    </div>
    {lab}
  </section>
}
