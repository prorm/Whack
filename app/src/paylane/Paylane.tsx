// The Paylane learner side (Junior Backend Engineer, Paylane Fintech · DEMO): the course, its modules, the proctored unseen
// test and the certificate. Nothing on these pages awards evidence except the server-graded unseen check, CodeLab and AI Pair.
import { useEffect, useMemo, useState } from 'react'
import { routeParam } from '../router'
import { Shell, SpAssess } from '../sp/Sp'
import { usePassport } from '../flux/passportStore'
import { byId, type CompetencyId } from '../flux/skills'
import { useEvidence, useReceipts } from '../os/store'
import { stateOf } from '../os/evidence'
import { CAP } from '../os/taxonomy'
import {
  AI_VIDEO_DIR, CAPSTONE, PAYLANE_CAPS, PAYLANE_GOAL, PAYLANE_OPP, PAYLANE_REQ, VIDEOS,
  aiVideoSrc, embedUrl, fmt, resourceSwarm, studyMinutes, type Clip, type Module, type Reading,
} from './curriculum'
import { CUT_MAP, ModuleCuts, UnitReels } from './cuts'
import { useCourseView, type CourseView, type Lesson } from './live'
import type React from 'react'
import { examHref, moduleHref, useGates, useProgress, withFrom } from './state'
import '../os/ui/os.css'
import '../flux/flux.css'
import '../sp/sp.css'
import './paylane.css'

const capTitle = (id: string) => CAP[id]?.title ?? id
const demoOn = () => { try { return routeParam('demo') != null || localStorage.getItem('capable:demo') === '1' } catch { return false } }

function VideoSlot({ moduleId, title }: { moduleId: string; title: string }) {
  const src = aiVideoSrc(moduleId)
  const [ok, setOk] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    fetch(src, { method: 'HEAD' }).then((r) => { if (live) setOk(r.ok && (r.headers.get('content-type') ?? '').startsWith('video/')) }).catch(() => { if (live) setOk(false) })
    return () => { live = false }
  }, [src])
  const base = src.replace(/\.mp4$/, '')
  if (ok) return <figure className="pl-ai-video"><video src={src} controls preload="metadata" playsInline poster={`${base}.jpg`}>
    <track kind="captions" src={`${base}.vtt`} srcLang="en" label="English" default /></video>
    <figcaption>AI explainer · {title} · rendered by CAPABLE's motion compiler, every number re-checked by code · ElevenLabs voice</figcaption></figure>
  return <div className="pl-slot" role="note"><b>AI explainer video</b>
    <span>{ok === null ? 'Checking…' : 'Coming soon for this module.'}</span>
    {demoOn() && ok === false && <code>Drop {moduleId}.mp4 into app/public{AI_VIDEO_DIR}/ and rebuild</code>}
  </div>
}

function ClipPlayer({ clips }: { clips: Clip[] }) {
  const [i, setI] = useState(0)
  const c = clips[i]
  if (!c) return null
  const v = c.credit ?? VIDEOS[c.videoId]
  return <div className="pl-clips">
    <div className="pl-frame"><iframe key={embedUrl(c)} title={`${v.title} — ${c.label}`} src={embedUrl(c)} loading="lazy"
      allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>
    <p className="pl-credit">Video: <b>{v.title}</b> by <a href={v.channelUrl} target="_blank" rel="noreferrer">{v.channel}</a> on YouTube · {c.start || c.end ? <>plays only {fmt(c.start)}–{c.end ? fmt(c.end) : 'end'} · </> : null}embedded with privacy-enhanced mode</p>
    {clips.length > 1 && <ol className="pl-cliplist">{clips.map((x, k) => <li key={k}><button aria-pressed={k === i} onClick={() => setI(k)}>
      <b>{x.label}</b><span>{(x.credit ?? VIDEOS[x.videoId]).channel} · {fmt(x.start)}–{x.end ? fmt(x.end) : 'end'}{x.end ? ` · ${Math.round((x.end - x.start) / 60)} min` : ''}</span></button></li>)}</ol>}
  </div>
}

function ReadingCard({ r, revisit }: { r: Reading; revisit?: number }) {
  const [open, setOpen] = useState(false)
  return <article className="pl-read">
    <header><div><b>{r.title}</b><span className="pl-credit">By {r.by} · {r.site}</span></div>
      {revisit !== undefined && <span className="pl-tag">Revisit from M{revisit}</span>}</header>
    <p className="pl-focus"><b>Read for:</b> {r.focus}</p>
    {r.notes.length > 0 && <ul className="pl-notes">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
    {r.frame ? <>
      <button className="fx-btn ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close reader' : 'Read it here'}</button>
      {open && <div className="pl-reader"><iframe title={r.title} src={r.url} loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" /></div>}
    </> : <p className="pl-fine">{r.site} does not allow being shown inside other sites, so CAPABLE gives you study notes above.</p>}
    <p className="pl-fine">Credit: {r.by}. <a href={r.url} target="_blank" rel="noreferrer">Original ↗</a> · CAPABLE stores only the link and its own notes.</p>
  </article>
}

// ---------------------------------------------------------------- the course: #/paylane-course (curated Paylane) or ?role=<id> (generated, any role)
function CourseGate({ children }: { children: (view: CourseView) => React.ReactNode }) {
  const { view, error } = useCourseView()
  if (view) return <>{children(view)}</>
  return <Shell tab="learn"><main className="pl-page"><h1 className="sp-h1">{error ? 'This course could not open' : 'Opening the course…'}</h1>
    <p role="status" className="os-muted">{error || 'Reading the published course from the pipeline.'}</p>
    {error && <p className="pl-fine">The live pipeline server must be running. <a href="#/paylane-hire">Back to the hiring workspace</a></p>}</main></Shell>
}
export function PaylaneCourse() { return <CourseGate>{(view) => <CourseHub view={view} />}</CourseGate> }

function CourseHub({ view }: { view: CourseView }) {
  const [progress, setProgress] = useProgress()
  const [gates] = useGates()
  const pp = usePassport()
  const isGoal = pp.s.goal === PAYLANE_GOAL
  const rq = view.live ? view.key : undefined
  const modules = view.modules
  const done = modules.filter((m) => progress.studied[m.id]).length
  const nextM = modules.find((m) => !progress.studied[m.id])
  useEffect(() => { if (routeParam('at') === 'capstone') document.getElementById('capstone')?.scrollIntoView() }, [])
  const labs = [...new Map(modules.flatMap((m) => (m.lab ? [[m.lab.href, m.lab.label] as const] : []))).entries()]
  return <Shell tab="learn">
    <header className="pl-head"><div><p className="fx-kicker">Course · {view.live ? `${view.role} · ${view.org}` : 'Backend & Payments Engineering'}</p>
      <h1 className="sp-h1">{view.live ? view.title : 'Build a payment backend that never loses or doubles money'}</h1>
      <p className="fx-sub">{view.subtitle}</p>
      <div className="pl-row">{nextM ? <a className="fx-cta in" href={moduleHref(nextM.id, undefined, rq)}>{done ? `Continue · Module ${nextM.n}: ${nextM.title}` : 'Start · Module 1'} →</a>
        : view.live ? <span className="os-state ok">All modules studied</span> : <a className="fx-cta in" href={examHref()}>All modules studied — take the proctored test →</a>}
        {!view.live && <a className="fx-btn ghost" href="#/paylane-course?at=capstone">Capstone</a>}</div></div>
      {!view.live && <div className="pl-goalbox">{isGoal ? <><b>Your goal</b><span>{PAYLANE_REQ.role} · Paylane</span><a href={`#/exchange?target=${PAYLANE_OPP}`}>See my match →</a></>
        : <><b>Make this your goal?</b><span>Plan, Revise and Jobs will point at this role.</span><button className="fx-cta in" onClick={() => pp.setGoal(PAYLANE_GOAL)}>Set as my career goal</button></>}</div>}
    </header>
    {!view.live && (!gates.G2 || !gates.G3) && <p className="pl-banner" role="note">Preview: the mentor has not yet approved {!gates.G2 ? 'the curriculum (G2)' : ''}{!gates.G2 && !gates.G3 ? ' and ' : ''}{!gates.G3 ? 'its resources (G3)' : ''}. <a href="#/paylane-hire?step=curriculum">Open the mentor review →</a></p>}
    {view.live && <p className="pl-banner" role="note">{view.provenance}. Written by AI from the job post, checked by code, approved by a person. Skills with no validated test are <b>study only</b>: CAPABLE cannot award them. <a href="#/paylane-hire?step=post">Hiring workspace →</a></p>}
    <div className="pl-meter"><i style={{ width: `${(done / Math.max(1, modules.length)) * 100}%` }} /></div>
    <p className="pl-fine">{done} of {modules.length} modules studied · studying never awards a skill; unseen graded work does.</p>
    {!view.live && <VideoSlot moduleId="intro" title="Course introduction" />}
    {view.groups.map((g) => <section key={g.name} className="pl-stagegroup"><h2 className="sp-h2">{g.name} <small>· modules {g.modules} · {g.outcome}</small></h2>
      <div className="pl-modgrid">{modules.filter((m) => m.stage === g.name).map((m) => <ModuleCard key={m.id} m={m} rq={rq} studied={!!progress.studied[m.id]} next={m.id === nextM?.id} />)}</div></section>)}
    {!view.live && <section id="capstone" className="pl-stagegroup"><h2 className="sp-h2">Capstone <small>· all modules · deliver a reliable payment backend</small></h2>
      <div className="pl-two"><div><h3>Mandatory failure scenarios</h3>
        <table className="pl-table"><tbody>{CAPSTONE.scenarios.map((x) => <tr key={x.s}><td>{x.s}</td><td>{x.expect}</td><td><a href={moduleHref(`m${String(x.module).padStart(2, '0')}`)}>M{x.module}</a></td></tr>)}</tbody></table></div>
        <div><h3>Four invariants</h3><ol className="pl-notes">{CAPSTONE.invariants.map((i) => <li key={i.t}>{i.t}</li>)}</ol>
          <h3>Deliverables</h3><ul className="pl-notes">{CAPSTONE.deliverables.map((d) => <li key={d}>{d}</li>)}</ul>
          <label className="c2-field"><span>Your capstone repository (for mentor review)</span><input className="pl-input" placeholder="https://github.com/you/payment-backend" value={progress.repo ?? ''} onChange={(e) => setProgress({ ...progress, repo: e.target.value })} /></label>
          <p className="pl-fine">A repository link is practice for mentor review, not evidence. Proof comes from the unseen tests below.</p></div></div>
    </section>}
    <section className="pl-stagegroup"><h2 className="sp-h2">Prove it</h2>
      {view.live ? <><p className="os-muted">None of this role’s skills has a validated unseen test yet, so CAPABLE shows them as study only instead of pretending. Practise in the labs; a reviewer can add a validated assessment later.</p>
        <div className="pl-row">{labs.map(([href, label]) => <a key={href} className="fx-btn ghost" href={withFrom(href, 'capstone', rq)}>{label}</a>)}</div></>
        : <><p className="os-muted">Unseen work graded by code. Open any time; the more you have studied, the better you will do.</p>
          <div className="pl-row"><a className="fx-cta in" href={examHref()}>Proctored unseen test</a><a className="fx-btn ghost" href="#/codelab?from=capstone">CodeLab unseen incident</a><a className="fx-btn ghost" href="#/ailab?from=capstone">AI Pair</a><a className="fx-btn ghost" href="#/paylane-certificate">Certificate</a></div></>}
    </section>
  </Shell>
}
function ModuleCard({ m, studied, next, rq }: { m: Module & { studyOnly?: boolean }; studied: boolean; next: boolean; rq?: string }) {
  return <a className={`pl-mod ${studied ? 'done' : ''} ${next ? 'next' : ''}`} href={moduleHref(m.id, undefined, rq)}>
    <span className="pl-modn">M{m.n}{next ? ' · up next' : ''}</span><b>{m.title}</b><span>{m.purpose}</span>
    <small>{m.clips.length} video{m.clips.length === 1 ? '' : 's'} · {m.readings.length} reading{m.readings.length === 1 ? '' : 's'} · ~{studyMinutes(m)} min{m.core ? '' : ' · extension'}{m.studyOnly ? ' · study only' : ''}{studied ? ' · ✓ studied' : ''}</small>
  </a>
}

// ---------------------------------------------------------------- one module: #/paylane-module?m=m07 (&role=<id> for a generated course)
type Lane = 'watch' | 'read' | 'explain' | 'practice' | 'check'
const LANES: Lane[] = ['watch', 'read', 'explain', 'practice', 'check']
const cap1 = (s: string) => s[0].toUpperCase() + s.slice(1)
export function PaylaneModule() { return <CourseGate>{(view) => <ModulePage view={view} />}</CourseGate> }
function ModulePage({ view }: { view: CourseView }) {
  const m = view.modules.find((x) => x.id === routeParam('m')) ?? view.modules[0]
  const rq = view.live ? view.key : undefined
  const [progress, setProgress] = useProgress()
  const [lane, setLaneState] = useState<Lane>(() => (LANES.includes(routeParam('lane') as Lane) ? routeParam('lane') : 'watch') as Lane)
  const go = (l: Lane) => { setLaneState(l); window.scrollTo(0, 0) }
  const swarm = useMemo(() => (view.live ? [] : resourceSwarm().filter((x) => x.module === m.n)), [m.n, view.live])
  const recall = progress.recall[m.id] ?? {}
  const tasks = progress.tasks[m.id] ?? []
  const i = view.modules.indexOf(m)
  const answered = Object.keys(recall).length
  const studied = !!progress.studied[m.id]
  const li = LANES.indexOf(lane)
  const prev = view.modules[i - 1], nextMod = view.modules[i + 1]
  const end = view.live ? <a className="fx-cta in" href={`#/paylane-course?role=${view.key}`}>Back to the course →</a> : <a className="fx-cta in" href={examHref()}>Proctored test →</a>
  return <Shell tab="learn">
    <a className="sp-back" href={view.live ? `#/paylane-course?role=${view.key}` : '#/paylane-course'}>← {view.live ? view.title : 'Backend & Payments course'}</a>
    <p className="fx-kicker">Module {m.n} of {view.modules.length} · {m.stage}{m.core ? '' : ' · extension'}</p>
    <h1 className="sp-h1">{m.title}</h1>
    <p className="fx-sub">{m.purpose}</p>
    {m.caps.length > 0 && <p className="pl-fine">Teaches toward: {m.caps.map(capTitle).join(', ')} — {(m as { studyOnly?: boolean }).studyOnly ? 'study only: no validated test exists yet, so it cannot be awarded.' : 'proven only by unseen graded work.'}</p>}
    <nav className="pl-lanes" role="tablist" aria-label="Learn lanes">{LANES.map((l, k) =>
      <button key={l} role="tab" aria-selected={lane === l} onClick={() => go(l)}>{k + 1} · {cap1(l)}{l === 'check' && answered ? ` · ${answered}/${m.recall.length}` : ''}</button>)}</nav>
    <section className="pl-lane-body">
      {lane === 'watch' && <>{!view.live && <VideoSlot moduleId={m.id} title={m.title} />}
        {m.clips.length ? <ClipPlayer clips={m.clips} /> : <p className="os-muted">No video was approved for this module — read the lesson next.</p>}
        {m.lessons.length > 0 && <p className="pl-row">{m.lessons.map((l) => <a key={l.id} className="fx-btn ghost" href={withFrom(`#/fl-lesson?id=${l.id}`, m.id)}>Interactive motion lesson: {l.title} →</a>)}</p>}</>}
      {lane === 'read' && <div className="pl-reads">
        {(m as { lesson?: Lesson }).lesson && <LessonCard lesson={(m as { lesson: Lesson }).lesson} />}
        {m.readings.map((r, k) => <ReadingCard key={r.url + k} r={r} revisit={swarm[k]?.duplicateOf} />)}
        {!m.readings.length && !(m as { lesson?: Lesson }).lesson && <p className="os-muted">No reading is attached to this module yet.</p>}</div>}
      {lane === 'explain' && <div>
        <h3>Key ideas</h3><ul className="pl-notes">{m.concepts.map((c) => <li key={c}>{c}</li>)}</ul>
        <h3>Explain it back</h3><p>{m.checkpoint}</p>
        <textarea className="pl-input pl-area" rows={6} aria-label="Your explanation" placeholder="In your own words…" value={progress.notes[m.id] ?? ''} onChange={(e) => setProgress({ ...progress, notes: { ...progress.notes, [m.id]: e.target.value } })} />
        <p className="pl-fine">Notes stay on this device. A mentor can read them only if you share them.</p></div>}
      {lane === 'practice' && <div>
        <h3>Practical task{view.live ? '' : ' · add it to your payment service'}</h3>
        {(m as { lesson?: Lesson }).lesson?.context && <p className="os-muted">{(m as { lesson: Lesson }).lesson.context}</p>}
        <ul className="pl-tasks">{m.task.map((t, k) => <li key={t}><label><input type="checkbox" checked={tasks.includes(k)} onChange={() => setProgress({ ...progress, tasks: { ...progress.tasks, [m.id]: tasks.includes(k) ? tasks.filter((x) => x !== k) : [...tasks, k] } })} /> {t}</label></li>)}</ul>
        <div className="pl-row">{m.lessons.map((l) => <a key={l.id} className="fx-btn ghost" href={withFrom(`#/fl-lesson?id=${l.id}`, m.id)}>Motion lesson: {l.title}</a>)}
          {m.lab && <a className="fx-cta in" href={withFrom(m.lab.href, m.id, rq)}>{m.lab.label} →</a>}</div>
        <p className="pl-fine">Practice is never proof. {m.lab ? 'A bar at the top of the lab brings you back here.' : ''}</p></div>}
      {lane === 'check' && <div>
        {m.recall.map((q, k) => <RecallQ key={k} q={q} picked={recall[k]} pick={(o) => setProgress({ ...progress, recall: { ...progress.recall, [m.id]: { ...recall, [k]: o } } })} />)}
        {!m.recall.length && <p className="os-muted">This module has no recall questions yet. Explain it back in the Explain lane, then mark it studied.</p>}
        <div className="pl-row">
          <button className="fx-cta in" disabled={answered < m.recall.length || studied} onClick={() => setProgress({ ...progress, studied: { ...progress.studied, [m.id]: Date.now() } })}>{studied ? '✓ Module studied' : answered < m.recall.length ? `Answer all ${m.recall.length} checks to finish` : 'Mark module studied'}</button>
        </div>
        {studied && <div className="pl-done"><b>Module {m.n} done.</b>
          {Object.values(CUT_MAP).some((c) => c.module === m.id) ? <span>Its revision reels are unlocked: watch them below, or in <a href="#/flux-reels">Revise</a>.</span>
            : m.lessons[0] && <span>Its revision reels appear in <a href="#/flux-reels?goal=job-payments-support">Revise</a> once you finish the motion lesson.</span>}
          <div className="pl-row">{nextMod ? <a className="fx-cta in" href={moduleHref(nextMod.id, undefined, rq)}>Next: Module {nextMod.n} · {nextMod.title} →</a> : end}
            {m.lab && <a className="fx-btn ghost" href={withFrom(m.lab.href, m.id, rq)}>{m.lab.label}</a>}</div></div>}
        {view.live ? <UnitReels capabilityIds={m.caps} studied={studied} /> : <ModuleCuts moduleId={m.id} />}
        <p className="pl-fine">Recall checks are practice. They never award a skill.</p></div>}
    </section>
    <div className="pl-row pl-stepper">
      {li > 0 ? <button className="fx-btn ghost" onClick={() => go(LANES[li - 1])}>← {cap1(LANES[li - 1])}</button>
        : prev ? <a className="fx-btn ghost" href={moduleHref(prev.id, undefined, rq)}>← Module {prev.n}</a> : <span />}
      {li < LANES.length - 1 ? <button className="fx-cta in" onClick={() => go(LANES[li + 1])}>Next: {cap1(LANES[li + 1])} →</button>
        : nextMod ? <a className="fx-cta in" href={moduleHref(nextMod.id, undefined, rq)}>Module {nextMod.n} →</a> : end}
    </div>
  </Shell>
}
function LessonCard({ lesson }: { lesson: Lesson }) {
  return <article className="pl-read"><header><div><b>Lesson</b><span className="pl-credit">Drafted by AI from this role’s requirements · validated by code · approved by a mentor (DEMO)</span></div></header>
    <p>{lesson.explanation}</p>
    {lesson.workedExample && <><h4>Worked example</h4><p>{lesson.workedExample}</p></>}
    {lesson.criteria.length > 0 && <><h4>You can do this when…</h4><ul className="pl-notes">{lesson.criteria.map((c) => <li key={c}>{c}</li>)}</ul></>}
    {lesson.misconceptions.length > 0 && <><h4>Common mistake</h4>{lesson.misconceptions.map((x) => <p key={x.text}><b>✗ {x.text}</b><br />✓ {x.correction}</p>)}</>}
  </article>
}
function RecallQ({ q, picked, pick }: { q: Module['recall'][number]; picked?: number; pick: (o: number) => void }) {
  const done = picked !== undefined
  return <fieldset className="pl-recall"><legend>{q.q}</legend>
    {q.options.map((o, k) => <button key={k} disabled={done} className={done ? (o.ok ? 'ok' : k === picked ? 'bad' : '') : ''} onClick={() => pick(k)}>{o.t}</button>)}
    {done && <p className="pl-fine">{q.options[picked].ok ? '✓ ' : '✗ '}{q.why}</p>}
  </fieldset>
}

// ---------------------------------------------------------------- the proctored unseen test: #/paylane-exam?c=pay.idempotency
const LIMIT_MS = 15 * 60_000
type Integrity = { focusLost: number; fullscreenExits: number; pasteBlocked: number; startedAt: number }
const clarify = (q: string, leftMs: number): string => {
  const s = q.toLowerCase()
  if (/\b(answer|solve|solution|correct|formula|hint|how (do|should) i|calculate|work out|what is the result|is it)\b/.test(s)) return 'I can’t help with the method or the answer. I can clarify what the words in the task mean, the units, or the rules.'
  if (/unit|paise|rupee|₹|format|decimal|number/.test(s)) return 'Type a plain number in the unit shown next to the box (for example “times” or “paise”). No symbols, no commas.'
  if (/time|minute|long|left/.test(s)) return `About ${Math.max(0, Math.ceil(leftMs / 60_000))} minutes remain.`
  if (/retry|retries|redeliver|deliver/.test(s)) return 'In the task, a retry means the client sent the same request again after not receiving a reply.'
  if (/idempoten|key/.test(s)) return 'An idempotency key is an id the client attaches to a request so that repeats of it can be recognised. The task states whether one is sent.'
  if (/backoff|jitter|delay/.test(s)) return 'Backoff is the wait before the next retry. The task gives every delay you need.'
  if (/calculator|notes|google|search|tab/.test(s)) return 'Stay on this tab. Paper and a calculator are fine; leaving the tab is recorded as an integrity note.'
  return 'I can only clarify wording, units and rules. Try rephrasing as a question about what a word in the task means.'
}
export function PaylaneExam() {
  const cid = (routeParam('c') ?? 'pay.idempotency') as CompetencyId
  const comp = byId(cid)
  const [started, setStarted] = useState(false)
  const [consent, setConsent] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [integ, setInteg] = useState<Integrity>({ focusLost: 0, fullscreenExits: 0, pasteBlocked: 0, startedAt: 0 })
  const [chat, setChat] = useState<{ q: string; a: string }[]>([])
  const [ask, setAsk] = useState('')
  const [open, setOpen] = useState(false)
  const left = started ? Math.max(0, LIMIT_MS - (now - integ.startedAt)) : LIMIT_MS
  useEffect(() => {
    if (!started) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    const vis = () => { if (document.hidden) setInteg((x) => ({ ...x, focusLost: x.focusLost + 1 })) }
    const fs = () => { if (!document.fullscreenElement) setInteg((x) => ({ ...x, fullscreenExits: x.fullscreenExits + 1 })) }
    const paste = (e: ClipboardEvent) => { if ((e.target as HTMLElement)?.closest('.pl-clarify')) return; e.preventDefault(); setInteg((x) => ({ ...x, pasteBlocked: x.pasteBlocked + 1 })) }
    document.addEventListener('visibilitychange', vis); document.addEventListener('fullscreenchange', fs); document.addEventListener('paste', paste)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); document.removeEventListener('fullscreenchange', fs); document.removeEventListener('paste', paste) }
  }, [started])
  useEffect(() => { if (started) sessionStorage.setItem(`capable:paylane:integrity:${cid}`, JSON.stringify(integ)) }, [integ, started, cid])
  if (!comp.assessment) return <Shell tab="proof"><h1 className="sp-h1">No validated test</h1><p>{comp.title} has no validated assessment yet.</p></Shell>
  if (!started) return <Shell tab="proof">
    <a className="sp-back" href="#/paylane-course">← Course</a>
    <p className="fx-kicker">Unseen test · proctored · {comp.assessment.label}</p>
    <h1 className="sp-h1">{comp.title}</h1>
    <ul className="pl-notes pl-rules">
      <li><b>Unseen.</b> The server issues a fresh task when you start. Its seed and answer key stay on the server; it is graded there, once.</li>
      <li><b>Timed.</b> {LIMIT_MS / 60_000} minutes.</li>
      <li><b>Watched.</b> Leaving this tab, leaving full screen and pasting are recorded as integrity notes for the reviewer. They do not change the grade.</li>
      <li><b>Assistant.</b> A scripted clarification assistant explains wording, units and rules only. It never hints and never grades.</li>
      <li><b>Not an identity check.</b> CAPABLE never claims your identity was verified.</li>
    </ul>
    <label className="pl-consent"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I understand. Record integrity notes on this device for this attempt.</label>
    <button className="fx-cta in" disabled={!consent} onClick={() => { void document.documentElement.requestFullscreen?.().catch(() => {}); const t = Date.now(); setNow(t); setInteg({ focusLost: 0, fullscreenExits: 0, pasteBlocked: 0, startedAt: t }); setStarted(true) }}>Start the timed test</button>
  </Shell>
  const over = left === 0
  return <div className="pl-exam">
    <SpAssess />
    {over && <div className="pl-timeup" role="alertdialog" aria-label="Time is up"><div><h2>Time is up</h2><p>Your answers were not submitted. Start a new unseen task when you are ready.</p><a className="fx-cta in" href="#/paylane-course">Back to the course</a></div></div>}
    <aside className="pl-proctor" aria-label="Proctoring">
      <b className={left < 120_000 ? 'warn' : ''}>⏱ {fmt(Math.ceil(left / 1000))}</b>
      <span title="Tab switches">Tab ↗ {integ.focusLost}</span><span title="Full-screen exits">Full screen ✕ {integ.fullscreenExits}</span><span title="Blocked pastes">Paste ⛔ {integ.pasteBlocked}</span>
      <button className="fx-btn ghost" aria-expanded={open} onClick={() => setOpen(!open)}>Clarify</button>
    </aside>
    {open && <section className="pl-clarify" aria-label="Clarification assistant">
      <header><b>Clarification assistant</b><small>Scripted · DEMO · not a model · cannot give answers</small></header>
      <ol>{chat.map((c, k) => <li key={k}><p className="q">{c.q}</p><p className="a">{c.a}</p></li>)}</ol>
      <form onSubmit={(e) => { e.preventDefault(); if (!ask.trim()) return; setChat([...chat, { q: ask, a: clarify(ask, left) }]); setAsk('') }}>
        <input className="pl-input" value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="e.g. what unit should I answer in?" /><button className="fx-cta in">Ask</button></form>
    </section>}
  </div>
}

// ---------------------------------------------------------------- certificate (PDF via print) + Open Badges 3.0 file: #/paylane-certificate
export function PaylaneCertificate() {
  const ev = useEvidence()
  const receipts = useReceipts()
  const pp = usePassport()
  const [sample, setSample] = useState(false)
  const rows = PAYLANE_CAPS.map((id) => {
    const st = stateOf(ev, id)
    const rec = receipts.find((r) => r.receipt.record.passed && r.receipt.record.awards?.includes(id))
    return { id, st, pending: CAP[id].proof.kind === 'pending', rec, source: ev[id]?.source }
  })
  const earned = rows.filter((r) => r.st === 'evidenced')
  const assessable = rows.filter((r) => !r.pending)
  const issuedAt = earned.length ? Math.max(...earned.map((r) => ev[r.id]?.at ?? 0)) : 0
  const show = earned.length > 0 || sample
  const badge = () => {
    const doc = {
      '@context': ['https://www.w3.org/ns/credentials/v2', 'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json'],
      type: ['VerifiableCredential', 'OpenBadgeCredential'],
      issuer: { id: `${location.origin}/verify`, type: ['Profile'], name: 'CAPABLE (DEMO issuer)' },
      validFrom: new Date(issuedAt).toISOString(),
      name: `${PAYLANE_REQ.role} · evidenced capabilities`,
      credentialSubject: {
        type: ['AchievementSubject'],
        achievement: { id: `${location.origin}/#/paylane-course`, type: ['Achievement'], name: 'Backend & Payments Engineering — evidenced capabilities',
          description: 'Only capabilities with graded, unseen evidence are listed. Lessons, reels and watch time never award anything.',
          criteria: { narrative: 'Pass server-issued unseen work graded by code (quick-checks, CodeLab, AI Pair). Pending capabilities are never awarded.' } },
        result: earned.map((r) => ({ type: ['Result'], resultDescription: capTitle(r.id), value: 'evidenced' })),
      },
      evidence: earned.map((r) => r.rec ? { id: `receipt:${r.rec.receipt.record.id}`, type: ['Evidence'], name: `Signed receipt (${r.rec.receipt.record.kind})`, description: `Ed25519 signature by key ${r.rec.receipt.keyId}; digest ${r.rec.receipt.record.digest}` }
        : { id: `capable:${r.id}`, type: ['Evidence'], name: `Server-graded check (${r.source ?? 'FLUX'})` }),
      note: 'Unsigned Open Badges 3.0 document generated on this device for the DEMO. The signed parts are the linked receipts.',
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a'); a.href = url; a.download = 'capable-paylane-open-badge.json'; a.click(); URL.revokeObjectURL(url)
  }
  return <Shell tab="proof">
    <div className="pl-noprint"><a className="sp-back" href="#/sp-passport">← Proof Passport</a>
      <p className="fx-kicker">Certificate · PDF + Open Badge</p><h1 className="sp-h1">Certificate of evidenced capabilities</h1>
      <p className="fx-sub">Lists only what graded, unseen work proved — never lessons, reels or watch time.</p>
      {!earned.length && <p className="pl-banner">Nothing evidenced yet on this device. Pass the proctored test, a CodeLab incident or AI Pair first. <a href={examHref()}>Start the test →</a>
        {' '}<button className="pl-linkbtn" onClick={() => setSample(!sample)}>{sample ? 'Hide sample layout' : 'Preview the layout (SAMPLE, not a credential)'}</button></p>}
      {earned.length > 0 && <div className="pl-row"><button className="fx-cta in" onClick={() => print()}>Download PDF</button><button className="fx-btn ghost" onClick={badge}>Download Open Badge 3.0 (.json)</button><a className="fx-btn ghost" href={`#/exchange?target=${PAYLANE_OPP}`}>Apply with this evidence →</a></div>}
    </div>
    {show && <article className={`pl-cert ${earned.length ? '' : 'sample'}`}>
      {!earned.length && <div className="pl-watermark" aria-hidden="true">SAMPLE · NOT ISSUED</div>}
      <p className="pl-cert-k">CAPABLE · DEMO issuer</p>
      <h2>Certificate of evidenced capabilities</h2>
      <p className="pl-cert-for">Awarded to <b>{pp.s.learnerName || 'the holder of this device'}</b> <small>(name as entered — identity not verified)</small></p>
      <p>toward <b>{PAYLANE_REQ.role}</b> · {PAYLANE_REQ.org}</p>
      <table className="pl-table"><thead><tr><th>Capability</th><th>Status</th><th>Evidence</th></tr></thead><tbody>
        {rows.map((r) => <tr key={r.id}><td>{capTitle(r.id)}</td>
          <td>{r.st === 'evidenced' ? <span className="os-state ok">Evidenced</span> : r.pending ? <span className="os-state">No validated test yet</span> : <span className="os-state">Not yet</span>}</td>
          <td className="pl-mono">{r.rec ? `receipt ${r.rec.receipt.record.id.slice(0, 10)}… · key ${r.rec.receipt.keyId}` : r.st === 'evidenced' ? `server-graded · ${r.source ?? 'FLUX'}` : '—'}</td></tr>)}
      </tbody></table>
      <p><b>{earned.length} of {assessable.length}</b> assessable capabilities evidenced{rows.some((r) => r.pending) ? ` · ${rows.filter((r) => r.pending).length} awaiting a validated test` : ''}.</p>
      <p className="pl-fine">{issuedAt ? `Issued ${new Date(issuedAt).toLocaleDateString()}. ` : ''}Verify each receipt at {location.host}/verify. A revoked share link returns 410. Fictional employer, labelled DEMO.</p>
    </article>}
  </Shell>
}

