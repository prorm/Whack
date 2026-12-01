// CAPABLE: one product, five seats. Learn (goal feed) → Jobs (explainable match) → Proof Passport (inspectable
// evidence, consent) → Teach (Field Scars + impact) → Employer demo (missions, shortlist, invite).
// FLUX is the engine underneath. Every person, employer and listing here is DEMO and labelled so.
import { Fragment, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Chrome, useDelivery } from '../Chrome'
import { request } from '../api'
import { routeParam, type Route } from '../router'
import { CONCEPT_NAMES } from '../flux/Episode'
import { misconception, type LearnerTask } from '../flux/assess'
import { CHECKLIST, LEVELS, intact, latestFor, levelOf, statusOf, visibleTo, type CheckId, type EvidenceRecord, type Level } from '../flux/passport'
import { allJobs, resetPassport, seedDemo, taskFor, usePassport } from '../flux/passportStore'
import { COMPETENCIES, SEED_JOBS, byId, matchJob, needsSupervision, type CompetencyId, type Job, type Match } from '../flux/skills'
import { useFlux, useScars } from '../flux/store'
import { CourseMap } from '../flux/learn/Learn'
import { Home } from '../flux/learn/Home'
import { resetCourse } from '../flux/learn/courseStore'
import { DEMO_CANDIDATES } from './demoCandidates'
import { Passport2 } from '../capable/Passport'
import type { Receipt } from '../capable/proof'
import { evidenceFrom, stateOf } from '../os/evidence'
import { CLUSTERS, GOAL_CLUSTER, addedByChange } from '../os/market'
import { useEvidence, useOs } from '../os/store'
import { CAPABILITIES, DOMAIN_LABEL } from '../os/taxonomy'
import { confirmRevoke, confirmShare, demoTrainerReviewLabel, PASSPORT_IDENTITY, passportAttemptDetails, passportEvidence, passportFluxStatus } from './passportPresentation'
import '../os/ui/os.css'
import '../flux/flux.css'
import './sp.css'

const href = (r: Route, p?: Record<string, string>) => `#/${r}${p ? '?' + new URLSearchParams(p) : ''}`
const fmt = (t: number) => new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
/** Projects have many right designs: show the rule, not one 'key'. */
const keyOf = (r: EvidenceRecord, id: string) => r.assessmentId === 'proj.rooftop' ? 'any design passing all checks' : String(r.key[id])
const LEVEL_LABEL = Object.fromEntries(LEVELS.map((l) => [l.id, l.label])) as Record<Level, string>

/** The app frame. Existing feature callers can still pass tab while Chrome reads the route. */
export function Shell({ children, light, bare }: { tab: string; children: ReactNode; light?: boolean; bare?: boolean }) {
  return <div className={`fx-root sp-root${light ? ' sp-light' : ''}${bare ? ' sp-bare' : ''}`} lang="en">
    <Chrome bare={bare} />
    <main id="sp-main" tabIndex={-1} className="sp-main">{children}</main>
  </div>
}

/** Second-level links inside one tab (Learn → labs, Proof → receipts, Teach → lab notes). */
export function SubNav({ label, items }: { label: string; items: { route: Route; text: string }[] }) {
  const here = location.hash.replace(/^#\/?/, '').split('?')[0]
  return <nav className="sp-subnav" aria-label={label}>
    {items.map((i) => <a key={i.route} href={href(i.route)} aria-current={here === i.route ? 'page' : undefined}
      ref={here === i.route ? (el) => { el?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } : undefined}>{i.text}</a>)}
  </nav>
}
export const PROOF_NAV = [{ route: 'sp-passport', text: 'Skill evidence' }, { route: 'capable-proof', text: 'Signed lab receipts' }] satisfies { route: Route; text: string }[]
export const ORG_NAV = [{ route: 'paylane-hire', text: 'Hiring workspace' }, { route: 'demand', text: 'Demand intelligence' }, { route: 'sp-employer', text: 'Candidates & missions' }] satisfies { route: Route; text: string }[]
export const TEACH_NAV = [{ route: 'sp-teach', text: 'Field Scar cards' }, { route: 'capable-scars', text: 'Lab fault notes' }] satisfies { route: Route; text: string }[]
export const LAB_NAV = [{ route: 'codelab', text: 'CodeLab' }, { route: 'datalab', text: 'DataLab' }, { route: 'ailab', text: 'AI Pair' }, { route: 'infralab', text: 'InfraLab (preview)' }, { route: 'capable', text: 'Practical Arena' }, { route: 'capable-forge', text: 'Solar Forge' }] satisfies { route: Route; text: string }[]

// ---------------------------------------------------------------- shared bits
function StateBadge({ row }: { row: Match['rows'][number] }) {
  if (row.state === 'in_person') return <span className="sp-state inperson">In person</span>
  if (row.state === 'evidenced') return <span className={`sp-state ok ${row.level}`}>{LEVEL_LABEL[row.level as Level] ?? 'Proven'}</span>
  if (row.state === 'failed') return <span className="sp-state bad">Retake</span>
  return <span className="sp-state none">Not proven</span>
}

function Meter({ m }: { m: Match }) {
  return <div className="sp-meter" role="img" aria-label={`${m.have} of ${m.need} in-app skills proven`}>
    {Array.from({ length: m.need }, (_, i) => <i key={i} className={i < m.have ? 'on' : ''} />)}
    <span>{m.have}/{m.need}</span>
  </div>
}

function MatchRows({ job, m, learner = true }: { job: Job; m: Match; learner?: boolean }) {
  return <ol className="sp-reqs">{m.rows.map((r) => {
    const c = byId(r.id)
    return <li key={r.id} className={`sp-req ${r.state}`}>
      <div><b>{c.title}</b><small>{c.can}</small>{r.state === 'in_person' && <small className="sp-note">{c.inPerson}</small>}</div>
      <div className="sp-req-side"><StateBadge row={r} />
        {learner && r.state !== 'evidenced' && r.state !== 'in_person' && <span className="sp-req-act">
          <a className="fx-btn ghost" href={'#/' + c.lessons[0].route}>Learn</a>
          <a className="fx-btn" href={href('sp-assess', { c: r.id, back: job.id })}>Prove</a></span>}
        {r.recordId && <a className="sp-link" href={href('sp-passport', { r: r.recordId })}>evidence</a>}
      </div>
    </li>
  })}</ol>
}

function DemoTag({ children = 'DEMO' }: { children?: ReactNode }) { return <span className="sp-demo">{children}</span> }

// ---------------------------------------------------------------- Learn (home): the course is the product
export function SpHome() {
  const pp = usePassport()
  const jobs = allJobs(pp.s)
  const invites = pp.s.invites.filter((i) => i.candidateId === 'me' && i.status === 'sent')
  const demo = routeParam('demo')
  useEffect(() => {
    if ((demo !== 'seed' && demo !== 'reset') || routeParam('demo') !== demo) return
    try { localStorage.setItem('capable:demo', '1') } catch { /* private mode */ } // remember this is a demo/dev session
    if (demo === 'seed') { sessionStorage.removeItem('flux:session'); seedDemo() }
    else wipeDevice()
    history.replaceState(history.state, '', '#/home')
    location.reload()
  }, [demo])
  return <Shell tab="learn">
    {invites.map((i) => { const j = jobs.find((x) => x.id === i.jobId); return j && <a key={i.id} className="sp-invite" href={href('sp-job', { id: j.id })}>
      <b>Interview invite · {j.employer}</b><span>{j.title} · {i.slot}</span><DemoTag>DEMO · not a job offer</DemoTag></a> })}
    <GoalStrip />
    <Home />
    {demoEnabled() && <DemoControls />}
  </Shell>
}

/** Returning-user "where you stand": goal readiness + the single next action, from real learner state. */
function GoalStrip() {
  const pp = usePassport()
  const os = useOs()
  const ev = useEvidence()
  const goal = allJobs(pp.s).find((j) => j.id === pp.s.goal)
  if (!goal) return null
  // Requirement changes on the goal's pathway that the learner has not yet proven: the "relearn only the delta".
  const cluster = GOAL_CLUSTER[goal.id]
  const changed = os.reqs.filter((r) => r.cluster === cluster && r.change)
  const fresh = [...new Set(changed.flatMap((r) => addedByChange(r)))].filter((id) => stateOf(ev, id) !== 'evidenced')
  const capTitle = (id: string) => CAPABILITIES.find((c) => c.id === id)?.title ?? id
  const st = (c: CompetencyId) => statusOf(pp.s.records, c)
  const m = matchJob(goal, st)
  const nextC = m.next ? byId(m.next) : null
  const proveHref = nextC?.assessment ? href('sp-assess', { c: m.next!, back: goal.id }) : href('fl-course', {})
  return <section className="sp-goalstrip sp-panel" aria-label="Your goal and next step">
    <div className="sp-goalstrip-head">
      <div><p className="fx-kicker">Your goal</p><h2 className="sp-h2">{goal.title}</h2><p className="fx-fine">{goal.employer} · {goal.city}</p></div>
      <a className="sp-link" href={href('exchange')}>Jobs: match &amp; change goal →</a>
    </div>
    <Meter m={m} />
    <p className="fx-fine sp-goalstrip-status">{m.have} of {m.need} skills proven · {m.outcome}</p>
    {fresh.length > 0 && <p className="sp-goalstrip-delta" role="status"><b>Requirements changed.</b> {changed.map((r) => r.org.replace(' (DEMO)', '')).join(', ')} on your {CLUSTERS.find((c) => c.id === cluster)?.title} pathway now also {fresh.length === 1 ? 'needs' : 'need'} {fresh.map(capTitle).join(', ')}. Your proven skills still count. <a href={`#/gps?intent=role&target=${cluster}`}>See only what’s new →</a></p>}
    <div className="fx-row">
      {nextC ? <a className="fx-cta in" href={proveHref}>{nextC.assessment ? `Prove next: ${nextC.title} →` : `Learn next: ${nextC.title} →`}</a>
        : <a className="fx-cta in" href={href('sp-job', { id: goal.id })}>See my match →</a>}
      <a className="fx-btn ghost" href={href('flux-reels', { goal: goal.id })}>Revise for this goal</a>
    </div>
  </section>
}

/** Demo scaffolding is shown only in an explicit demo/dev context, never to an ordinary visitor. */
function demoEnabled() {
  try { return routeParam('demo') != null || localStorage.getItem('capable:demo') === '1' } catch { return routeParam('demo') != null }
}

/** One course's map (the solar course today). */
export function SpCourse() {
  return <Shell tab="learn"><CourseMap /></Shell>
}

function wipeDevice() {
  resetPassport(); resetCourse()
  localStorage.removeItem('scrollproof:flux:v1'); sessionStorage.removeItem('flux:session')
  for (const k of Object.keys(localStorage)) if (k.startsWith('capable:os:')) localStorage.removeItem(k)
}
function DemoControls() {
  const [armed, setArmed] = useState(false)
  return <section className="sp-demo-ctl" aria-label="Demo controls">
    <p className="fx-kicker">Demo controls</p>
    <p className="fx-fine">Load a seeded learner: lessons 1–4 finished, two proof attempts graded by the real grader (one pass, one fail with a named mistake), marked DEMO SEED. Nothing is reviewed or shared.</p>
    <div className="fx-row">
      <button className="fx-btn" onClick={() => { sessionStorage.removeItem('flux:session'); seedDemo(); location.reload() }}>Load demo learner</button>
      <button className="fx-btn ghost" onClick={() => { if (!armed) return setArmed(true); wipeDevice(); location.reload() }}>{armed ? 'Confirm reset of demo progress' : 'Reset demo'}</button>
    </div>
  </section>
}

function JobCard({ job, m, onAim }: { job: Job; m: Match; onAim?: () => void }) {
  return <article className="sp-job">
    <header><span className="sp-muted">{job.employer} · {job.city}</span>{needsSupervision(job) && <span className="sp-sup">Supervised</span>}</header>
    <h2><a href={href('sp-job', { id: job.id })}>{job.title}</a></h2>
    <p className="sp-muted">{job.pay}</p>
    <Meter m={m} />
    <p className="sp-chips">{m.rows.map((r) => <span key={r.id} className={`sp-chip ${r.state}`}>{byId(r.id).title}</span>)}</p>
    <div className="fx-row">{onAim && <button className="fx-btn" onClick={onAim}>Make this my goal</button>}<a className="fx-btn ghost" href={href('sp-job', { id: job.id })}>Details</a></div>
  </article>
}

// ---------------------------------------------------------------- Jobs
/** Where each career goal's learning starts: the course or story that teaches its skills. */
const GOAL_LEARN: Record<string, { href: string; label: string }> = {
  'job-solar-apprentice': { href: '#/fl-course?course=solar-101', label: 'Continue the Solar course' },
  'job-payments-support': { href: '#/paylane-course', label: 'Continue Backend & Payments Engineering' },
  'job-ev-helper': { href: '#/flux-ev', label: 'Play the EV story' },
}

/**
 * The learner's career goal inside the canonical Jobs surface (#/exchange). The goal is FLUX's job model
 * (skills.ts + passportStore) and its match is matchJob — the single source of truth for goal readiness.
 */
export function GoalPanel() {
  const pp = usePassport()
  const st = (c: CompetencyId) => statusOf(pp.s.records, c)
  const jobs = allJobs(pp.s)
  const goal = jobs.find((j) => j.id === pp.s.goal)
  if (!goal) return <section className="sp-goal sp-goal-pick" aria-labelledby="goal-pick-h">
    <p className="fx-kicker">Start here</p>
    <h2 id="goal-pick-h">Pick a career goal</h2>
    <p className="sp-muted">Your goal decides what Plan, Learn, Revise and Proof put first. Change it any time.</p>
    <ul className="sp-jobs">{jobs.map((j) => <li key={j.id}><JobCard job={j} m={matchJob(j, st)} onAim={() => pp.setGoal(j.id)} /></li>)}</ul>
  </section>
  const m = matchJob(goal, st)
  const learn = GOAL_LEARN[goal.id]
  return <section className="sp-goal" aria-labelledby="goal-h">
    <div className="sp-goal-head"><p className="fx-kicker">Your goal</p><button className="sp-link" onClick={() => pp.setGoal(undefined)}>Change goal</button></div>
    <h2 id="goal-h"><a href={href('sp-job', { id: goal.id })}>{goal.title}</a></h2>
    <p className="sp-muted">{goal.employer} · {goal.city} · {goal.pay}</p>
    <Meter m={m} />
    <p className={`sp-outcome ${m.eligible ? 'ok' : ''}`}>{m.outcome}</p>
    <MatchRows job={goal} m={m} />
    <div className="fx-row">{learn && <a className="fx-cta in" href={learn.href}>{learn.label} →</a>}<a className="fx-btn ghost" href={href('flux-reels', { goal: goal.id })}>Revise for this job</a></div>
  </section>
}

/** The former FLUX job board now lives inside the canonical Jobs surface; keep the old route working. */
export function SpJobs() {
  useEffect(() => { location.replace('#/exchange') }, [])
  return null
}

export function SpJob() {
  const pp = usePassport()
  const job = allJobs(pp.s).find((j) => j.id === routeParam('id')) ?? SEED_JOBS[0]
  const m = matchJob(job, (c) => statusOf(pp.s.records, c))
  const relevant = useMemo(() => {
    const ids = new Set(job.requires.map((c) => latestFor(pp.s.records, c)?.id).filter(Boolean) as string[])
    return pp.s.records.filter((r) => ids.has(r.id))
  }, [job, pp.s.records])
  const shared = pp.s.shares.filter((x) => x.employerId === job.employerId && !x.revokedAt)
  const [pick, setPick] = useState<string[]>([])
  const [agree, setAgree] = useState(false)
  const invite = pp.s.invites.find((i) => i.jobId === job.id && i.candidateId === 'me')
  return <Shell tab="jobs">
    <a className="sp-back" href={href('exchange')}>← Back to Jobs</a>
    <p className="fx-kicker">{job.employer} · {job.city} <DemoTag /></p>
    <h1 className="sp-h1">{job.title}</h1>
    <p className="fx-sub">{job.summary}</p>
    <p className="sp-muted">{job.pay}</p>
    {needsSupervision(job) && <p className="sp-warn">Hazardous trade. Passing simulations here can only earn a <b>supervised practical assessment</b> or apprenticeship consideration, never unsupervised electrical work.</p>}
    {invite && <section className="sp-invite big" aria-label="Interview invite">
      <b>Interview invite from {job.employer}</b><span>{invite.slot}</span><p>{invite.note}</p>
      <DemoTag>DEMO · same-device preview · not a job offer</DemoTag>
      {invite.status === 'sent' ? <div className="fx-row"><button className="fx-btn" onClick={() => pp.answerInvite(invite.id, 'accepted')}>Accept slot</button><button className="fx-btn ghost" onClick={() => pp.answerInvite(invite.id, 'declined')}>Decline</button></div>
        : <p className="sp-muted">You {invite.status} this invite.</p>}
    </section>}
    <section className="sp-panel">
      <div className="sp-goal-head"><h2>Your match</h2><Meter m={m} /></div>
      <p className={`sp-outcome ${m.eligible ? 'ok' : ''}`}>{m.outcome}</p>
      <MatchRows job={job} m={m} />
      <div className="fx-row">
        <a className="fx-cta in" href={href('home')} onClick={() => pp.setGoal(job.id)}>Learn for this job →</a>
        <a className="fx-btn ghost" href={href('flux-reels', { goal: job.id })} onClick={() => pp.setGoal(job.id)}>Revise for this job</a>
      </div>
    </section>
    <section className="sp-panel" aria-labelledby="share-h">
      <h2 id="share-h">Show my evidence to {job.employer}</h2>
      <p className="sp-muted">Nothing is shared until you choose. You pick the records; you can revoke any time. This is a same-device preview: no message leaves this phone.</p>
      {relevant.length === 0 ? <p className="cap-state">No graded attempts for this job's skills yet.</p> : <>
        <ul className="sp-picks">{relevant.map((r) => <li key={r.id}><label><input type="checkbox" checked={pick.includes(r.id)} onChange={() => setPick(pick.includes(r.id) ? pick.filter((x) => x !== r.id) : [...pick, r.id])} />
          <span><b>{r.taskLabel}</b> · {Object.entries(r.outcomes).map(([c, o]) => `${byId(c as CompetencyId).title} ${o?.pass ? '✓' : '✗'}`).join(' · ')}</span></label></li>)}</ul>
        <label className="sp-agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I agree to show exactly these records, including my answers, to {job.employer}. I can revoke this.</label>
        <button className="fx-btn" disabled={!agree || !pick.length} onClick={() => { pp.share(job.employerId, pick); setPick([]); setAgree(false) }}>Share {pick.length || ''} record{pick.length === 1 ? '' : 's'}</button>
      </>}
      {shared.length > 0 && <ul className="sp-shares">{shared.map((x) => <li key={x.id}><span>Shared {x.recordIds.length} record{x.recordIds.length > 1 ? 's' : ''} · {fmt(x.at)}</span><button className="fx-btn hot" onClick={() => pp.unshare(x.id)}>Revoke</button></li>)}</ul>}
      {shared.length > 0 && <a className="sp-link" href={href('sp-employer', { job: job.id })}>See what the employer sees (demo) →</a>}
    </section>
  </Shell>
}

// ---------------------------------------------------------------- Prove (assessment)
export function SpAssess() {
  const pp = usePassport()
  const cid = (routeParam('c') ?? 'solar.series') as CompetencyId
  const back = routeParam('back')
  const comp = byId(cid)
  const a = comp.assessment
  const demoVariant = cid === 'solar.cold-max' && routeParam('demo') === 'work-order'
  const { online } = useDelivery()
  const [seed, setSeed] = useState(() => demoVariant ? 8301 : 1 + Math.floor(Math.random() * 999_999))
  const [fixedVariant, setFixedVariant] = useState(demoVariant)
  // Online, the server issues the check (seed and answer key stay there) and grades it once. Offline, or for the fixed
  // demo variant, the task is generated and graded on this device as practice, which can never be shared as proof.
  const [issued, setIssued] = useState<{ ticket: string; task: LearnerTask } | null>(null)
  const [issueError, setIssueError] = useState('')
  const [round, setRound] = useState(0)
  const server = online && !fixedVariant
  useEffect(() => {
    if (!a || !server) return
    let live = true
    request<{ ticket: string; task: LearnerTask }>('/api/proof/start', { assessmentId: a.id })
      .then((next) => { if (live) { setIssued(next); setIssueError('') } })
      .catch((error: Error) => { if (live) setIssueError(error.message) })
    return () => { live = false }
  }, [a, server, round])
  const practiceTask = useMemo(() => a ? taskFor(a.id, seed) : null, [a, seed])
  const task = server ? issued?.task ?? null : practiceTask
  const [ans, setAns] = useState<Record<string, string>>({})
  const [rec, setRec] = useState<EvidenceRecord | null>(null)
  const [grading, setGrading] = useState(false)
  if (!a) return <Shell tab="jobs"><h1 className="sp-h1">{comp.title}</h1><p className="sp-warn">{comp.inPerson}</p></Shell>
  if (!task) return <Shell tab="jobs"><h1 className="sp-h1">{comp.title}</h1><p role="status">{issueError ? `${issueError} Reconnect to take the server check.` : 'Issuing an unseen check…'}</p></Shell>
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!server || !issued) { setRec(pp.submit(practiceTask!, ans, undefined, 'practice')); return }
    setGrading(true)
    try { setRec(pp.addServerRecord((await request<{ record: EvidenceRecord }>('/api/proof/grade', { ticket: issued.ticket, response: ans })).record)) }
    catch (error) { setIssueError((error as Error).message) }
    finally { setGrading(false) }
  }
  const longLog = task.givens.length > 4
  const covered = Object.keys(rec?.outcomes ?? {}) as CompetencyId[]
  return <Shell tab="jobs">
    {back === 'job-payments-support' ? <a className="sp-back" href="#/paylane-course">← Back to the course</a>
      : back ? <a className="sp-back" href={href('flux-reels', { goal: back })}>← Back to my feed</a> : <a className="sp-back" href={href('sp-passport')}>← Back to Proof Passport</a>}
    <p className="fx-kicker">Proof check · {a.label} · v{a.version}</p>
    <h1 className="sp-h1">{comp.title}</h1>
    <p className="fx-sub">{server ? 'A fresh task issued by the server. Its seed and answer key stay on the server, and it is graded there once.'
      : `${fixedVariant ? 'Fixed demo variant' : 'Offline practice'} generated on this device from seed ${seed}. Practice is never shared as proof.`}</p>
    <div className="fx-ticket">
      <header><b>{task.label}</b><span>DEMO task</span></header>
      <p className="sp-story">{task.story}</p>
      {longLog ? <ol className="sp-log">{task.givens.map((g) => <li key={g.label}><code>{g.value}</code></li>)}</ol>
        : <dl>{task.givens.map((g) => <Fragment key={g.label}><dt>{g.label}</dt><dd>{g.value}</dd></Fragment>)}</dl>}
    </div>
    <form onSubmit={(e) => void submit(e)}>
      <div className="fx-inputs">{task.asks.map((q) => <label key={q.id}>{q.label} ({q.unit})
        <input inputMode="decimal" value={ans[q.id] ?? ''} disabled={!!rec} onChange={(e) => setAns({ ...ans, [q.id]: e.target.value })} aria-describedby={rec ? `fb-${q.id}` : undefined} /></label>)}</div>
      {!rec && <button className="fx-cta in sp-wide" disabled={grading || task.asks.some((q) => !ans[q.id]?.trim())}>{grading ? 'Grading on the server…' : 'Submit for grading'}</button>}
      {issueError && issued && <p className="fx-mis" role="alert">{issueError}</p>}
    </form>
    {rec && <section className={`fx-result ${Object.values(rec.outcomes).every((o) => o?.pass) ? 'ok' : 'bad'}`} role="status">
      {task.asks.map((q) => <p key={q.id} id={`fb-${q.id}`}><b>{q.label}: {rec.perAsk[q.id] ? '✓' : `✗ → ${rec.key[q.id]}`}</b></p>)}
      {covered.map((c) => { const o = rec.outcomes[c]!; return <div key={c} className="sp-oc"><b>{byId(c).title}: {o.pass ? 'PROVEN · system-assessed' : 'not yet'}</b>
        {o.misconceptions.map((x) => <p key={x} className="fx-mis">{misconception(x).title}. {misconception(x).repair}</p>)}</div> })}
      <details><summary>Worked solution</summary>{rec.working.map((w) => <p key={w}>{w}</p>)}</details>
      <p className="fx-fine">Saved as attempt <code>{rec.id}</code> · fingerprint <code>{rec.fingerprint}</code>. A new attempt replaces this one for matching.</p>
      <div className="fx-row">
        <a className="fx-cta in" href={href('sp-passport', { r: rec.id, ...(back ? { job: back } : {}) })}>Inspect evidence</a>
        {back === 'job-payments-support' && Object.values(rec.outcomes).every((o) => o?.pass) && <a className="fx-cta in" href="#/paylane-certificate">Get my certificate →</a>}
        {back && (Object.values(rec.outcomes).every((o) => o?.pass)
          ? <a className="fx-btn ghost" href={href('sp-job', { id: back })}>See my job match →</a>
          : <a className="fx-btn ghost" href={href('flux-reels', { goal: back })}>Practise with repair reels</a>)}
        <button className="fx-btn ghost" onClick={() => {
          const nextSeed = (seed + Math.floor(Math.random() * 999_998)) % 999_999 + 1
          setSeed(nextSeed); setFixedVariant(false); setAns({}); setRec(null); setIssued(null); setRound((n) => n + 1)
        }}>New unseen task</button>
      </div>
    </section>}
    <p className="fx-fine">Practice and reels never award anything. Only a graded attempt counts, and for safety-critical trades it earns a supervised next step, not a licence.</p>
  </Shell>
}

// ---------------------------------------------------------------- Passport
export function SpPassport() {
  const pp = usePassport()
  const sel = routeParam('r')
  const recs = [...pp.s.records].sort((a, b) => b.at - a.at)
  const open = recs.find((r) => r.id === sel)
  const job = routeParam('job')
  return <Shell tab="passport">
    <SubNav label="Proof Passport" items={PROOF_NAV} />
    <header className="sp-proof-intro">
      <h1 className="sp-h1">Proof Passport</h1>
      <p className="fx-sub">Inspect the work behind each claim and manage who can see it.</p>
      <p><strong>{PASSPORT_IDENTITY}.</strong> Grades, signatures and trainer reviews describe the work. They do not establish who performed it.</p>
    </header>
    {open ? <RecordView r={open} job={job} /> : <>
      <GoalStrip />
      {sel && <p className="cap-state">This attempt is unavailable on this device.</p>}
      <Passport2 evidence={(receipts) => <PassportMap records={recs} receipts={receipts} />} />
      <section className="sp-panel" aria-labelledby="passport-attempts"><h2 id="passport-attempts">FLUX attempts</h2>
        {recs.length === 0 ? <p className="cap-state">No FLUX attempts yet. Take an unseen proof check to add one.</p>
          : <ul className="sp-attempts">{recs.map((r) => <li key={r.id}><a href={href('sp-passport', { r: r.id })}><b>{r.taskLabel}</b><small>{fmt(r.at)}{r.source === 'demo_seed' ? ' · DEMO SEED' : ''}</small></a></li>)}</ul>}
      </section>
    </>}
  </Shell>
}

function PassportMap({ records, receipts }: { records: EvidenceRecord[]; receipts: Receipt[] }) {
  const evidence = evidenceFrom((id) => passportFluxStatus(records, id), receipts.map(({ record }) => record).filter((record) => record.kind !== 'aicode' || !record.demoCase))
  const rows = CAPABILITIES.map((capability) => {
    const { id, title, domain, proof, hazardous } = capability
    const attempt = proof.flux ? latestFor(records, proof.flux) : undefined
    const practice = Boolean(proof.flux && byId(proof.flux).assessment?.unseen === false)
    const state = passportEvidence(proof.kind, evidence[id], practice)
    const fromFlux = evidence[id]?.source === 'FLUX unseen check'
    const detail = [DOMAIN_LABEL[domain], evidence[id]?.source ?? proof.label, fromFlux && attempt?.source === 'demo_seed' && 'DEMO SEED', fromFlux && demoTrainerReviewLabel(attempt), hazardous && proof.kind !== 'in_person' && 'Supervised outcome only'].filter(Boolean).join(' · ')
    return { id, title, state, detail, attempt }
  })
  const graded = rows.filter(({ state }) => state.tone === 'verified' || state.tone === 'retake')
  const other = rows.filter(({ state }) => state.tone !== 'verified' && state.tone !== 'retake')
  const row = ({ id, title, state, detail, attempt }: typeof rows[number]) => <li key={id}>
    <div><b>{title}</b><small>{detail}</small></div>
    <div className="sp-proof-row-actions"><span className={`sp-proof-state ${state.tone}`}>{state.label}</span>
      {attempt && <a className="sp-link" href={href('sp-passport', { r: attempt.id })}>Inspect<span className="sp-visually-hidden"> {title} attempt</span></a>}</div>
  </li>
  return <section className="sp-panel sp-evidence-map" aria-labelledby="passport-map">
    <h2 id="passport-map">Evidence map</h2>
    <p className="sp-muted">Only graded unseen work counts. A revoked link removes public access to that work.</p>
    {graded.length ? <ul className="sp-skills">{graded.map(row)}</ul> : <p className="cap-state">No graded unseen evidence to show yet.</p>}
    <details><summary>Practice, pending and in-person assessments ({other.length})</summary><ul className="sp-skills">{other.map(row)}</ul></details>
  </section>
}

function RecordView({ r, job }: { r: EvidenceRecord; job: string | null }) {
  const pp = usePassport()
  const ok = intact(r)
  const { status, obsolete, outcomes, canShare } = passportAttemptDetails(r, pp.s.records)
  const [checks, setChecks] = useState<Record<CheckId, boolean>>({ version: false, response: false, working: false, conditions: false })
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const allPass = Object.values(r.outcomes).every((o) => o?.pass)
  const doReview = (decision: 'approved' | 'needs_another_attempt') => {
    try { setErr(''); pp.review(r.id, { reviewer: 'Demo trainer', demo: true, checklist: checks, decision, reason: decision === 'approved' ? undefined : reason, at: Date.now() }) } catch (e) { setErr((e as Error).message) }
  }
  return <section className="sp-panel sp-record" aria-labelledby="rec-h">
    <div className="sp-record-nav">
      <a className="sp-back" href={href('sp-passport')}>← Back to all attempts</a>
      {job && <a className="sp-link" href={href('sp-job', { id: job })}>See my job match →</a>}
    </div>
    <h2 id="rec-h">{r.taskLabel} <small>attempt {r.id}</small></h2>
    {r.source === 'demo_seed' && <DemoTag>DEMO SEED · graded by the real grader from scripted answers</DemoTag>}
    <AttemptSharing record={r} canShare={canShare} />
    <h3>Submitted vs key</h3>
    <table className="sp-table"><thead><tr><th>Ask</th><th>Answer</th><th>Key</th><th>Result</th></tr></thead><tbody>
      {r.asks.map((a) => <tr key={a.id}><td>{a.label}</td><td><code>{r.response[a.id]}</code></td><td>{keyOf(r, a.id)} {r.assessmentId === 'proj.rooftop' ? '' : a.unit}</td><td>{r.perAsk[a.id] ? 'Pass' : 'Miss'}</td></tr>)}</tbody></table>
    <dl className="sp-dl">
      <dt>Assessment</dt><dd>{r.assessmentId} · version {r.version} · seed {r.seed}</dd>
      <dt>Assessed</dt><dd>{fmt(r.at)}</dd>
      <dt>Graded by</dt><dd>Deterministic code on this device (no AI). The server re-grades from seed + answers before any share link.</dd>
      <dt>Fingerprint</dt><dd><code>{r.fingerprint}</code> {ok ? '· intact' : '· EDITED AFTER GRADING: not valid'}<br /><small>Detects edits to this record. It does not prove who took the task or rule out help.</small></dd>
      <dt>Status</dt><dd>{status}</dd>
    </dl>
    <h3>Task</h3><p>{r.story}</p>
    <ul className="sp-givens">{r.givens.map((g) => <li key={g.label}><b>{g.label}</b> {g.value}</li>)}</ul>
    <h3>Rubric</h3><ul>{r.rubric.map((x) => <li key={x}>{x}</li>)}</ul>
    {r.note && <><h3>Learner’s explanation (for trainer review, not graded)</h3><blockquote className="sp-note-q">{r.note}</blockquote></>}
    <h3>Outcome</h3>
    {outcomes.map(({ id, currentProof, level, practice }) => {
      const outcome = r.outcomes[id]!
      return <div key={id} className={`sp-oc ${currentProof ? 'ok' : 'bad'}`}>
        <b>{byId(id).title}: {currentProof && level ? LEVEL_LABEL[level] : practice && !obsolete ? 'Practice only' : 'No current proof'}</b>
        {!currentProof && <p>{ok ? 'Historical result' : 'Recorded result'}: {outcome.pass ? 'passed' : 'did not pass'}.</p>}
        {outcome.misconceptions.map((x) => <p key={x} className="fx-mis">{misconception(x).title}. {misconception(x).repair}</p>)}
      </div>
    })}
    <details><summary>Worked solution</summary>{r.working.map((w) => <p key={w}>{w}</p>)}</details>

    <h3>Trainer review</h3>
    {r.review ? <p className={`sp-oc ${r.review.decision === 'approved' ? 'ok' : 'bad'}`}><b>{r.review.decision === 'approved' ? 'Approved' : 'Needs another attempt'}</b> by {r.review.reviewer} <DemoTag /> · {fmt(r.review.at)} · bound to attempt {r.review.attemptId} and fingerprint {r.review.fingerprint}{r.review.reason ? ` · “${r.review.reason}”` : ''}</p>
      : <div className="sp-review">
        <p className="sp-muted">Trainer seat (DEMO, same device). A review binds to this exact attempt and fingerprint. A new attempt detaches it.</p>
        {CHECKLIST.map((c) => <label key={c.id}><input type="checkbox" checked={checks[c.id]} onChange={(e) => setChecks({ ...checks, [c.id]: e.target.checked })} /> {c.label}</label>)}
        <input className="sp-field" placeholder="Reason if asking for another attempt" value={reason} onChange={(e) => setReason(e.target.value)} />
        {err && <p className="fx-mis" role="alert">{err}</p>}
        <div className="fx-row"><button className="fx-btn" disabled={!allPass || !ok} onClick={() => doReview('approved')}>Approve</button><button className="fx-btn ghost" onClick={() => doReview('needs_another_attempt')}>Ask for another attempt</button></div>
        {!allPass && <p className="fx-fine">Only an attempt that passed every part can be approved.</p>}
      </div>}

  </section>
}

function AttemptSharing({ record, canShare }: { record: EvidenceRecord; canShare: boolean }) {
  const pp = usePassport()
  const { online } = useDelivery()
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const shares = pp.s.shares.filter((share) => share.recordIds.includes(record.id))
  const activePublic = shares.some((share) => share.employerId === 'public-link' && !share.revokedAt && share.token)

  async function change(action: () => Promise<string>) {
    if (busy) return
    setBusy(true); setError(''); setStatus('')
    try { setStatus(await action()) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'The sharing action could not finish.') }
    finally { setBusy(false) }
  }

  return <section className="cap-state sp-proof-sharing" aria-labelledby="attempt-sharing">
    <h3 id="attempt-sharing">Who can see this attempt</h3>
    {!shares.some((share) => !share.revokedAt) && <p>No active shares recorded on this device.</p>}
    {shares.length > 0 && <ul className="sp-shares">{shares.map((share) => {
      const isPublic = share.employerId === 'public-link'
      const audience = isPublic ? 'Anyone with the link' : SEED_JOBS.find((j) => j.employerId === share.employerId)?.employer ?? share.employerId
      const url = isPublic && share.token ? `${location.origin}${location.pathname}${href('sp-view', { t: share.token })}` : ''
      return <li key={share.id}>
        <div><b>{audience}</b>{share.revokedAt ? <p><span className="sp-proof-state revoked">Access revoked</span> <small>{fmt(share.revokedAt)}</small></p>
          : <p>{isPublic ? url ? 'Public link created' : 'Link details unavailable on this device' : 'Same-device access'}</p>}</div>
        {!share.revokedAt && <div className="sp-proof-row-actions">
          {url && <button className="fx-btn ghost" disabled={busy} onClick={() => void change(async () => {
            try { await navigator.clipboard.writeText(url) }
            catch { throw new Error('Could not copy the link. Open it to copy the address from your browser.') }
            return 'Share link copied.'
          })}>Copy link</button>}
          {url && <a className="fx-btn ghost" href={url} target="_blank" rel="noreferrer">Open link</a>}
          <button className="fx-btn hot" disabled={busy || (isPublic && (!online || !share.token))} onClick={() => void change(async () => {
            if (isPublic) {
              if (!online || !share.token) throw new Error('Revocation is unavailable on this device.')
              await confirmRevoke(() => request('/api/proof/revoke', { token: share.token }))
            }
            pp.unshare(share.id)
            return isPublic ? 'Share link revoked.' : 'Same-device access revoked.'
          })}>{isPublic ? 'Revoke link' : 'Revoke access'}</button>
        </div>}
      </li>
    })}</ul>}
    {!activePublic && <button className="fx-cta in" disabled={busy || !online || !canShare} onClick={() => void change(async () => {
      if (!online || !canShare) throw new Error('Sharing is unavailable for this attempt.')
      const token = await confirmShare(() => request('/api/proof/share', { ticket: record.id }), true)
      pp.share('public-link', [record.id], token)
      return 'Share link created.'
    })}>Create share link</button>}
    {!online && <p>Reconnect to create or revoke a public link.</p>}
    {online && !activePublic && !canShare && <p>{record.source === 'server' ? 'A public link requires a current, passing unseen assessment.' : 'This attempt was graded on this device, so it is practice. Take the server-issued check to create a shareable link.'}</p>}
    <p role="status">{status}</p>
    {error && <p className="fx-mis" role="alert">{error}</p>}
  </section>
}

// ---------------------------------------------------------------- public share link viewer
export function SpView() {
  const t = routeParam('t') ?? ''
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ status: 'loading' | 'ok' | 'revoked' | 'missing' | 'offline'; data?: { record: EvidenceRecord; regraded: boolean; at: number } }>(() => ({ status: t ? 'loading' : 'missing' }))
  useEffect(() => {
    if (!t) return
    let active = true
    fetch(`/api/proof/public/${encodeURIComponent(t)}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) }).then(async (res) => {
      if (!active) return
      if (res.status === 410) return setState({ status: 'revoked' })
      if (res.status === 404) return setState({ status: 'missing' })
      if (!res.ok) return setState({ status: 'offline' })
      const data = await res.json()
      if (active) setState({ status: 'ok', data })
    }).catch(() => { if (active) setState({ status: 'offline' }) })
    return () => { active = false }
  }, [t, attempt])
  const r = state.data?.record
  return <div className="fx-root sp-root sp-light"><main className="sp-main sp-shared" id="sp-main">
    <header className="sp-shared-header">
      <p className="fx-kicker">CAPABLE · Proof Passport</p>
      <h1 className="sp-h1">Shared evidence</h1>
    </header>
    {state.status === 'loading' && <p className="cap-state" role="status">Loading shared evidence…</p>}
    {state.status === 'revoked' && <div className="cap-state"><h2>The learner revoked this link.</h2><p>The server no longer serves this record.</p></div>}
    {state.status === 'missing' && <div className="cap-state"><h2>No record at this link.</h2><p>{t ? 'The link may be mistyped or the record was never shared.' : 'This page opens a share link from a learner’s Proof Passport.'} <a href={href('capable-public')}>Verify a signed receipt</a> or <a href={href('home')}>open CAPABLE</a>.</p></div>}
    {state.status === 'offline' && <div className="cap-state"><h2>Shared evidence is temporarily unavailable.</h2>
      <button className="fx-btn" onClick={() => { setState({ status: 'loading' }); setAttempt(n => n + 1) }}>Try again</button>
    </div>}
    {r && <section className="sp-panel sp-shared-record" aria-labelledby="shared-task">
      <header>
        <h2 id="shared-task">{r.taskLabel}</h2>
        {r.source === 'demo_seed' && <DemoTag>DEMO SEED</DemoTag>}
      </header>
      <dl className="sp-shared-meta">
        <div><dt>Shared</dt><dd>{fmt(state.data!.at)}</dd></div>
        <div><dt>Assessment record</dt><dd>{state.data!.regraded ? 'Re-graded by the server from the seed and the raw answers.' : 'Stored as submitted.'}</dd></div>
      </dl>
      <p className="cap-state"><strong>{PASSPORT_IDENTITY}.</strong> A pass on a safety-critical skill qualifies for supervised assessment only.</p>
      <ul className="sp-givens">{r.givens.map((g) => <li key={g.label}><b>{g.label}</b> {g.value}</li>)}</ul>
      <table className="sp-table">
        <caption>Assessment answers</caption>
        <thead><tr><th scope="col">Question</th><th scope="col">Answer</th><th scope="col">Key</th><th scope="col">Result</th></tr></thead>
        <tbody>{r.asks.map((a) => <tr key={a.id}><th scope="row">{a.label}</th><td><code>{r.response[a.id]}</code></td><td>{keyOf(r, a.id)}</td><td>{r.perAsk[a.id] ? 'Pass' : 'Miss'}</td></tr>)}</tbody>
      </table>
      <h3>Skill outcomes</h3>
      <ul className="sp-skills">{Object.entries(r.outcomes).map(([c, o]) => <li key={c}><b>{byId(c as CompetencyId).title}</b><span>{o?.pass ? 'Passed (system-assessed)' : 'Did not pass'}</span></li>)}</ul>
    </section>}
  </main></div>
}

// ---------------------------------------------------------------- Teach (contributors)
export function SpTeach() {
  const { scars } = useScars()
  const { s } = useFlux()
  const pp = usePassport()
  const mine = scars.filter((x) => x.contributor.name)
  const impact = (id: string, concept: string) => {
    const ans = Object.entries(s.answered).filter(([k]) => k === `scar-${id}` || k === `scar-${id}-cap`).map(([, v]) => v)
    const comp = COMPETENCIES.find((c) => c.concepts.includes(concept))
    const firstSeen = ans.length ? Math.min(...ans.map((a) => a.at)) : Infinity
    const provedAfter = comp && pp.s.records.some((r) => r.outcomes[comp.id]?.pass && r.at > firstSeen)
    return { plays: ans.length, correct: ans.filter((a) => a.correct).length, provedAfter: !!provedAfter }
  }
  return <Shell tab="teach">
    <SubNav label="Teach" items={TEACH_NAV} />
    <h1 className="sp-h1">Turn the mistake you made on site into the card that saves the next apprentice.</h1>
    <p className="fx-sub">Upload a photo of a real fault, mark it, and write the wrong belief juniors hold. It becomes two playable cards after a safety & slop sieve and two master sign-offs. Your name stays on it.</p>
    <div className="fx-row"><a className="fx-cta in" href={href('flux-studio')}>Capture a Field Scar</a><a className="fx-btn ghost" href={href('flux-queue')}>Master review queue</a></div>
    <section className="sp-panel">
      <h2>Your impact <small>events recorded on this device</small></h2>
      {mine.length === 0 ? <p className="sp-muted">No scars yet. Uploading unlocks after you beat an unseen work order in that domain (prove it to post it).</p>
        : <table className="sp-table"><thead><tr><th>Card</th><th>Status</th><th>Plays</th><th>First-try right</th><th>Learner later proved the skill</th></tr></thead><tbody>
          {mine.map((x) => { const i = impact(x.id, x.concept); return <tr key={x.id}><td>{CONCEPT_NAMES[x.concept] ?? x.concept}: {x.question}</td><td>{x.status}</td><td>{i.plays}</td><td>{i.correct}</td><td>{i.provedAfter ? 'yes' : '—'}</td></tr> })}</tbody></table>}
      <p className="fx-fine">Counted from real events only: answers to your cards and graded attempts that came after. No views, no watch time.</p>
    </section>
    <section className="sp-panel">
      <h2>Proposed mentor rewards <small>not implemented · no money moves</small></h2>
      <ul>
        <li>Paid from employer mission fees, never from learners.</li>
        <li>Weighted by <b>verified usefulness</b>: learners who missed a concept, played your card, and then passed the unseen proof check.</li>
        <li>Zero for raw views. A card under challenge earns nothing until masters patch or clear it.</li>
      </ul>
    </section>
  </Shell>
}

// ---------------------------------------------------------------- Employer (DEMO seat)
const EMPLOYERS = [...new Map(SEED_JOBS.map((j) => [j.employerId, j.employer])).entries()]

export function SpEmployer() {
  const pp = usePassport()
  const initialJob = allJobs(pp.s).find((job) => job.id === routeParam('job'))
  const [emp, setEmp] = useState(initialJob?.employerId ?? EMPLOYERS[0][0])
  const empName = EMPLOYERS.find(([id]) => id === emp)![1]
  const jobs = allJobs(pp.s).filter((j) => j.employerId === emp)
  const [jobId, setJobId] = useState(initialJob?.id ?? '')
  const job = jobs.find((j) => j.id === jobId) ?? jobs[0]
  const [inspect, setInspect] = useState<{ name: string; rec: EvidenceRecord } | null>(null)
  const [inviteFor, setInviteFor] = useState('')
  const [slot, setSlot] = useState('Thu 28 Nov · 10:30 · site office')
  const [note, setNote] = useState('Bring safety boots. The practical is supervised by our senior technician.')
  const mine = visibleTo(emp, pp.s.records, pp.s.shares)
  const cands = [
    ...(mine.length ? [{ id: 'me', name: 'Learner on this device', city: '—', note: 'Shared from their Proof Passport', records: mine, demo: false }] : []),
    ...DEMO_CANDIDATES.filter((c) => c.consentTo.includes(emp)).map((c) => ({ ...c, demo: true })),
  ]
  const ranked = job ? cands.map((c) => ({ c, m: matchJob(job, (x) => statusOf(c.records, x)) })).sort((a, b) => Number(b.m.eligible) - Number(a.m.eligible) || b.m.have - a.m.have) : []
  const short = job ? pp.s.shortlist[job.id] ?? [] : []
  return <Shell tab="">
    <SubNav label="Organization" items={ORG_NAV} />
    <p className="fx-kicker">Employer seat <DemoTag>DEMO · same device · no outbound messages</DemoTag></p>
    <label className="sp-acting">Acting as <select value={emp} onChange={(e) => { setEmp(e.target.value); setJobId('') }}>{EMPLOYERS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
    <h1 className="sp-h1">Hire for skills you can inspect</h1>
    <p className="fx-sub">Post what the work needs. Candidates appear only if they chose to share evidence with {empName}. You see their exact answers, not a score.</p>
    <NewMission employerId={emp} employer={empName} onCreated={(j) => setJobId(j.id)} />
    {job && <section className="sp-panel">
      <div className="sp-goal-head"><h2>Candidates · {job.title}</h2>
        {jobs.length > 1 && <select value={job.id} onChange={(e) => setJobId(e.target.value)} aria-label="Mission">{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</select>}</div>
      <p className="sp-chips">{job.requires.map((c) => <span key={c} className="sp-chip">{byId(c).title}</span>)}</p>
      {needsSupervision(job) && <p className="sp-warn">Hazardous work: eligible candidates go to a <b>supervised practical assessment</b>. Simulations do not license unsupervised work.</p>}
      {ranked.length === 0 ? <p className="sp-muted">No candidate has shared evidence with {empName} yet.</p> :
        <ul className="sp-cands">{ranked.map(({ c, m }) => <li key={c.id} className={m.eligible ? 'eligible' : ''}>
          <header><b>{c.name}</b>{c.demo && <DemoTag />}<span className="sp-muted">{c.city} · {c.note}</span></header>
          <Meter m={m} />
          <ol className="sp-reqs compact">{m.rows.map((r) => <li key={r.id} className={`sp-req ${r.state}`}><span>{byId(r.id).title}</span><StateBadge row={r} />
            {r.recordId && <button className="sp-link" onClick={() => setInspect({ name: c.name, rec: c.records.find((x) => x.id === r.recordId)! })}>inspect</button>}</li>)}</ol>
          <p className={`sp-outcome ${m.eligible ? 'ok' : ''}`}>{m.outcome}</p>
          <div className="fx-row">
            <button className="fx-btn ghost" aria-pressed={short.includes(c.id)} onClick={() => pp.toggleShortlist(job.id, c.id)}>{short.includes(c.id) ? '★ Shortlisted' : '☆ Shortlist'}</button>
            <button className="fx-btn" disabled={!m.eligible || !short.includes(c.id)} onClick={() => setInviteFor(c.id)}>{pp.s.invites.some((i) => i.jobId === job.id && i.candidateId === c.id) ? 'Invited ✓' : needsSupervision(job) ? 'Invite to supervised practical' : 'Invite to interview'}</button>
          </div>
          {inviteFor === c.id && <form className="sp-inviteform" onSubmit={(e) => { e.preventDefault(); pp.invite({ jobId: job.id, candidateId: c.id, slot, note }); setInviteFor('') }}>
            <label>Slot<input className="sp-field" value={slot} onChange={(e) => setSlot(e.target.value)} /></label>
            <label>Note<input className="sp-field" value={note} onChange={(e) => setNote(e.target.value)} /></label>
            <p className="fx-fine">DEMO: the invite appears in this device's learner inbox. Nothing is sent anywhere. It is not a job offer.</p>
            <button className="fx-btn">Send invite (DEMO)</button></form>}
        </li>)}</ul>}
    </section>}
    {inspect && <div className="sp-modal" role="dialog" aria-modal="true" aria-label={`Evidence from ${inspect.name}`} onClick={() => setInspect(null)}>
      <div onClick={(e) => e.stopPropagation()}><button className="sp-close" onClick={() => setInspect(null)} aria-label="Close">×</button>
        <p className="fx-kicker">Shared by {inspect.name}</p>
        <h2>{inspect.rec.taskLabel} <small>v{inspect.rec.version} · {fmt(inspect.rec.at)}</small></h2>
        {inspect.rec.source === 'demo_seed' && <DemoTag>DEMO SEED</DemoTag>}
        <ul className="sp-givens">{inspect.rec.givens.map((g) => <li key={g.label}><b>{g.label}</b> {g.value}</li>)}</ul>
        <table className="sp-table"><thead><tr><th>Ask</th><th>Answer</th><th>Key</th><th></th></tr></thead><tbody>{inspect.rec.asks.map((a) => <tr key={a.id}><td>{a.label}</td><td><code>{inspect.rec.response[a.id]}</code></td><td>{keyOf(inspect.rec, a.id)}</td><td>{inspect.rec.perAsk[a.id] ? '✓' : '✗'}</td></tr>)}</tbody></table>
        {inspect.rec.note && <blockquote className="sp-note-q">“{inspect.rec.note}”</blockquote>}
        {Object.entries(inspect.rec.outcomes).map(([c, o]) => <p key={c}><b>{byId(c as CompetencyId).title}</b>: {o?.pass ? LEVEL_LABEL[levelOf(inspect.rec, c as CompetencyId)] : 'not passed'} {o?.misconceptions.map((x) => <span key={x} className="fx-mis">{misconception(x).title}</span>)}</p>)}
        <p className="fx-fine">Fingerprint {inspect.rec.fingerprint} {intact(inspect.rec) ? 'intact' : 'BROKEN'}. Identity not verified.</p>
      </div></div>}
  </Shell>
}

function NewMission({ employerId, employer, onCreated }: { employerId: string; employer: string; onCreated: (j: Job) => void }) {
  const pp = usePassport()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [city, setCity] = useState('Bengaluru')
  const [pay, setPay] = useState('₹16,000–20,000 / month (illustrative)')
  const [req, setReq] = useState<CompetencyId[]>([])
  const [sup, setSup] = useState(false)
  const hazardous = req.some((c) => byId(c).hazardous)
  if (!open) return <button className="fx-btn" onClick={() => setOpen(true)}>+ Post a skill mission</button>
  return <form className="sp-panel sp-mission" onSubmit={(e) => {
    e.preventDefault()
    if (!title.trim() || !req.length) return
    onCreated(pp.addJob({ title: title.trim(), employer, employerId, city, pay, requires: req, supervised: sup || hazardous, summary: 'Posted from the employer seat (DEMO).' })); setOpen(false); setTitle(''); setReq([])
  }}>
    <h2>New skill mission</h2>
    <label>Role title<input className="sp-field" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Rooftop solar helper" /></label>
    <label>City<input className="sp-field" value={city} onChange={(e) => setCity(e.target.value)} /></label>
    <label>Pay (illustrative)<input className="sp-field" value={pay} onChange={(e) => setPay(e.target.value)} /></label>
    <fieldset><legend>Skills the work needs</legend>{COMPETENCIES.map((c) => <label key={c.id} className="sp-check"><input type="checkbox" checked={req.includes(c.id)} onChange={() => setReq(req.includes(c.id) ? req.filter((x) => x !== c.id) : [...req, c.id])} />
      <span><b>{c.title}</b> <small>{c.assessment ? `${c.assessment.label} v${c.assessment.version}` : 'checked in person'}{c.hazardous ? ' · hazardous' : ''}</small></span></label>)}</fieldset>
    <label className="sp-check"><input type="checkbox" checked={sup || hazardous} disabled={hazardous} onChange={(e) => setSup(e.target.checked)} /> <span>Supervised start {hazardous && <small>(required: a hazardous skill is selected)</small>}</span></label>
    <div className="fx-row"><button className="fx-btn" disabled={!title.trim() || !req.length}>Publish mission (DEMO)</button><button type="button" className="fx-btn ghost" onClick={() => setOpen(false)}>Cancel</button></div>
    <p className="fx-fine">Learners on this device see it in Jobs immediately and can aim their feed at it.</p>
  </form>
}
