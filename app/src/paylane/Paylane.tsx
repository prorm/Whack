// The Paylane demo spine: one role (Junior Backend Engineer, Paylane Fintech · DEMO) walked from the employer's words to a
// certificate, following the 12-stage / 5-gate timeline. Every gate decision here is a human demo-role decision made on
// this device. Nothing on these pages awards evidence except the server-graded unseen check, CodeLab and AI Pair.
import { useEffect, useMemo, useState } from 'react'
import { routeParam } from '../router'
import { useLocal } from '../capable/client'
import { Shell, SpAssess } from '../sp/Sp'
import { usePassport } from '../flux/passportStore'
import { useFlux } from '../flux/store'
import { CONCEPT_NAMES } from '../flux/Episode'
import { byId, type CompetencyId } from '../flux/skills'
import { useEvidence, useReceipts } from '../os/store'
import { stateOf } from '../os/evidence'
import { CAP } from '../os/taxonomy'
import { CapabilityGraph } from '../os/ui/CapabilityGraph'
import {
  AI_VIDEO_DIR, CAPSTONE, MODULES, PAYLANE_CAPS, PAYLANE_COMPILED, PAYLANE_GOAL, PAYLANE_OPP, PAYLANE_REQ, STAGES, VIDEOS,
  aiVideoSrc, allClips, criticNotes, embedUrl, fmt, hardChecks, moduleById, resourceSwarm, studyMinutes, type Clip, type Module, type Reading,
} from './curriculum'
import '../os/ui/os.css'
import '../flux/flux.css'
import '../sp/sp.css'
import './paylane.css'

const capTitle = (id: string) => CAP[id]?.title ?? id
const demoOn = () => { try { return routeParam('demo') != null || localStorage.getItem('capable:demo') === '1' } catch { return false } }

// ---------------------------------------------------------------- shared state (this device)
type GateId = 'G1' | 'G2' | 'G3' | 'G4' | 'G5'
type GateState = Partial<Record<GateId, { at: number; note: string }>>
const GATES: Record<GateId, { who: string; what: string }> = {
  G1: { who: 'Employer (Paylane · DEMO)', what: 'Confirms the compiled requirements and the capability map' },
  G2: { who: 'Mentor (DEMO)', what: 'Approves the curriculum after the critic and the ten hard checks' },
  G3: { who: 'Mentor (DEMO)', what: 'Approves the scored, de-duplicated resources and clip boundaries' },
  G4: { who: 'Mentor (DEMO)', what: 'Approves the revision reels for this course' },
  G5: { who: 'Reviewer (DEMO)', what: 'Approves the unseen assessment items' },
}
function useGates() { return useLocal<GateState>('capable:paylane:gates', {}) }
interface Progress { studied: Record<string, number>; recall: Record<string, Record<number, number>>; notes: Record<string, string>; tasks: Record<string, number[]>; repo?: string }
function useProgress() { return useLocal<Progress>('capable:paylane:progress', { studied: {}, recall: {}, notes: {}, tasks: {} }) }

function Gate({ id, gates, setGates }: { id: GateId; gates: GateState; setGates: (g: GateState) => void }) {
  const g = gates[id], meta = GATES[id]
  const [note, setNote] = useState('')
  return <div className={`pl-gate ${g ? 'ok' : ''}`}>
    <div><b>{id} · {meta.who}</b><span>{meta.what}</span></div>
    {g ? <p className="pl-fine">Approved {new Date(g.at).toLocaleString()} {g.note && <>· “{g.note}”</>} · <button className="pl-linkbtn" onClick={() => { const n = { ...gates }; delete n[id]; setGates(n) }}>Undo</button></p>
      : <div className="pl-row"><input className="pl-input" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="fx-cta in" onClick={() => setGates({ ...gates, [id]: { at: Date.now(), note } })}>Approve {id}</button></div>}
    <p className="pl-fine">A human demo-role decision on this device. Approval never awards evidence.</p>
  </div>
}

function VideoSlot({ moduleId, title }: { moduleId: string; title: string }) {
  const src = aiVideoSrc(moduleId)
  const [ok, setOk] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    fetch(src, { method: 'HEAD' }).then((r) => { if (live) setOk(r.ok && (r.headers.get('content-type') ?? '').startsWith('video/')) }).catch(() => { if (live) setOk(false) })
    return () => { live = false }
  }, [src])
  if (ok) return <figure className="pl-ai-video"><video src={src} controls preload="metadata" playsInline /><figcaption>AI explainer · {title} · generated for CAPABLE, checked by a mentor</figcaption></figure>
  return <div className="pl-slot" role="note"><b>AI explainer video</b>
    <span>{ok === null ? 'Checking…' : 'Coming soon for this module.'}</span>
    {demoOn() && ok === false && <code>Drop {moduleId}.mp4 into app/public{AI_VIDEO_DIR}/ and rebuild</code>}
  </div>
}

function ClipPlayer({ clips }: { clips: Clip[] }) {
  const [i, setI] = useState(0)
  const c = clips[i]
  if (!c) return null
  const v = VIDEOS[c.videoId]
  return <div className="pl-clips">
    <div className="pl-frame"><iframe key={embedUrl(c)} title={`${v.title} — ${c.label}`} src={embedUrl(c)} loading="lazy"
      allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>
    <p className="pl-credit">Video: <b>{v.title}</b> by <a href={v.channelUrl} target="_blank" rel="noreferrer">{v.channel}</a> on YouTube · plays only {fmt(c.start)}–{c.end ? fmt(c.end) : 'end'} · embedded with privacy-enhanced mode</p>
    {clips.length > 1 && <ol className="pl-cliplist">{clips.map((x, k) => <li key={k}><button aria-pressed={k === i} onClick={() => setI(k)}>
      <b>{x.label}</b><span>{VIDEOS[x.videoId].channel} · {fmt(x.start)}–{x.end ? fmt(x.end) : 'end'}{x.end ? ` · ${Math.round((x.end - x.start) / 60)} min` : ''}</span></button></li>)}</ol>}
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

// ---------------------------------------------------------------- the presenter timeline: #/paylane
type NodeId = '1' | '2' | '3' | 'G1' | '4' | 'G2' | '5' | 'G3' | '6' | '7' | '8' | 'G4' | '9' | 'G5' | '10' | '11' | '12'
const NODES: { id: NodeId; title: string; lane: 0 | 1 | 2; isNew?: boolean }[] = [
  { id: '1', title: 'Employer post', lane: 0 }, { id: '2', title: 'Work Compiler', lane: 0 }, { id: '3', title: 'Capability map', lane: 0 },
  { id: 'G1', title: 'Employer confirms', lane: 0 }, { id: '4', title: 'Curriculum', lane: 0 }, { id: 'G2', title: 'Mentor approves', lane: 0 },
  { id: '5', title: 'Resource swarm', lane: 1 }, { id: 'G3', title: 'Mentor approves', lane: 1 }, { id: '6', title: 'Learn lanes', lane: 1 },
  { id: '7', title: 'Hands-on', lane: 1 }, { id: '8', title: 'Revision reels', lane: 1 }, { id: 'G4', title: 'Mentor approves', lane: 1 },
  { id: '9', title: 'Unseen test', lane: 2 }, { id: 'G5', title: 'Reviewer approves', lane: 2 }, { id: '10', title: 'Signed receipts', lane: 2 },
  { id: '11', title: 'Certificate', lane: 2, isNew: true }, { id: '12', title: 'Passport', lane: 2 },
]
const LANES = ['Define the work · employer', 'Learn it · learner, mentor reviews', 'Prove it']
const PAY_CONCEPTS = ['ambiguous', 'idem', 'retry', 'paise', 'refund']

export function PaylaneRun() {
  const [gates, setGates] = useGates()
  const [progress] = useProgress()
  const ev = useEvidence()
  const receipts = useReceipts()
  const { s } = useFlux()
  const pp = usePassport()
  const initial = (routeParam('s') ?? '1') as NodeId
  const [sel, setSel] = useState<NodeId>(NODES.some((n) => n.id === initial) ? initial : '1')
  const idx = NODES.findIndex((n) => n.id === sel)
  const move = (d: number) => setSel(NODES[Math.max(0, Math.min(NODES.length - 1, idx + d))].id)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return
      if (e.key === 'ArrowRight') move(1)
      if (e.key === 'ArrowLeft') move(-1)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  useEffect(() => { history.replaceState(null, '', `#/paylane?s=${sel}${routeParam('demo') ? `&demo=${routeParam('demo')}` : ''}`) }, [sel])
  const checks = useMemo(() => hardChecks(), [])
  const swarm = useMemo(() => resourceSwarm(), [])
  const learned = PAY_CONCEPTS.filter((c) => s.memory.cards[c])
  const evidenced = PAYLANE_CAPS.filter((id) => stateOf(ev, id) === 'evidenced')
  const signed = receipts.filter((r) => r.receipt.record.passed)
  const status = (id: NodeId): 'done' | 'open' | 'wait' => {
    if (id.startsWith('G')) return gates[id as GateId] ? 'done' : 'open'
    const n = Number(id)
    if (n <= 3) return 'done'
    if (n === 4) return gates.G1 ? 'done' : 'wait'
    if (n === 5) return gates.G2 ? 'done' : 'wait'
    if (n === 6) return Object.keys(progress.studied).length ? 'done' : gates.G3 ? 'open' : 'wait'
    if (n === 7) return signed.some((r) => ['code', 'aicode', 'data'].includes(r.receipt.record.kind)) ? 'done' : 'open'
    if (n === 8) return learned.length ? 'done' : 'open'
    if (n === 9) return pp.s.records.some((r) => r.source === 'server' && Object.keys(r.outcomes).some((c) => c.startsWith('pay.'))) ? 'done' : gates.G5 ? 'open' : 'wait'
    if (n === 10) return signed.length ? 'done' : 'open'
    if (n === 11) return evidenced.length ? 'done' : 'open'
    return evidenced.length ? 'done' : 'open'
  }
  const node = NODES[idx]
  return <Shell tab="plan">
    <header className="pl-head">
      <div><p className="fx-kicker">The whole run · one role · DEMO</p>
        <h1 className="sp-h1">{PAYLANE_REQ.role} · {PAYLANE_REQ.org}</h1>
        <p className="fx-sub">Employer demand → a capability graph → a curriculum → learning → unseen work graded by code → a signed receipt → a certificate. Use ← → to step.</p></div>
      <div className="pl-row">
        {demoOn() && <button className="fx-btn ghost" onClick={() => setGates(Object.fromEntries((Object.keys(GATES) as GateId[]).map((g) => [g, { at: Date.now(), note: 'Rehearsal approval (DEMO)' }])))}>Approve all gates (rehearsal)</button>}
        {demoOn() && <button className="fx-btn ghost" onClick={() => setGates({})}>Reset gates</button>}
      </div>
    </header>
    <nav className="pl-timeline" aria-label="Timeline">
      {LANES.map((lane, li) => <div key={lane} className={`pl-lane l${li}`}><p>{lane}</p><ol>
        {NODES.filter((n) => n.lane === li).map((n) => <li key={n.id}><button aria-current={n.id === sel ? 'step' : undefined} className={`pl-node ${n.id.startsWith('G') ? 'gate' : ''} ${status(n.id)}`} onClick={() => setSel(n.id)}>
          <i>{n.id}</i><span>{n.title}</span>{n.isNew && <em>new</em>}</button></li>)}
      </ol></div>)}
    </nav>
    <section className="pl-stage" aria-live="polite">
      <div className="pl-stage-h"><p className="fx-kicker">{node.id.startsWith('G') ? `Gate ${node.id}` : `Stage ${node.id}`} · {LANES[node.lane].split(' · ')[0]}</p>
        <h2 className="sp-h2">{node.title}</h2></div>
      {sel === '1' && <Stage1 />}
      {sel === '2' && <Stage2 />}
      {sel === '3' && <><p className="os-muted">Paylane wrote {PAYLANE_COMPILED.matched.length} capabilities in its own words; the graph adds the prerequisite nobody wrote down: <b>{PAYLANE_COMPILED.implied.map(capTitle).join(', ')}</b>.</p>
        <CapabilityGraph ordered={PAYLANE_CAPS} before={PAYLANE_CAPS} evidence={ev} />
        <p className="pl-fine">{PAYLANE_CAPS.filter((id) => CAP[id].proof.kind === 'pending').map(capTitle).join(' and ')} have no validated assessment yet: they can be learned, never awarded.</p>
        <a className="fx-btn ghost" href="#/gps?intent=role&target=o-paylane">Open this role in Career GPS →</a></>}
      {sel === 'G1' && <Gate id="G1" gates={gates} setGates={setGates} />}
      {sel === '4' && <Stage4 checks={checks} />}
      {sel === 'G2' && <Gate id="G2" gates={gates} setGates={setGates} />}
      {sel === '5' && <Stage5 swarm={swarm} />}
      {sel === 'G3' && <Gate id="G3" gates={gates} setGates={setGates} />}
      {sel === '6' && <><p>Each module has five lanes: <b>Watch</b> (bounded clips + AI explainer), <b>Read</b> (credited sources, in-page where allowed), <b>Explain</b> (your notes), <b>Practice</b> (task + interactive lesson + lab) and <b>Check</b> (recall checks — practice, never proof).</p>
        <p className="os-muted">{Object.keys(progress.studied).length} of {MODULES.length} modules studied on this device.</p>
        <div className="pl-row"><a className="fx-cta in" href="#/paylane-course">Open the course</a><a className="fx-btn ghost" href="#/paylane-module?m=m07">Module 7 · Idempotency</a><a className="fx-btn ghost" href="#/fl-lesson?id=p1">Motion lesson: Charged twice</a></div></>}
      {sel === '7' && <Stage7 />}
      {sel === '8' && <><p>Reels bring back only what was studied, right before it is forgotten (1 / 3 / 7 / 21-day ladder). A lab miss moves its reel to the top in a later session.</p>
        <p className="os-muted">Studied payments concepts: {learned.length ? learned.map((c) => CONCEPT_NAMES[c] ?? c).join(', ') : 'none yet — finish a motion lesson (p1–p3) first'}.</p>
        <div className="pl-row"><a className="fx-cta in" href={`#/flux-reels?goal=${PAYLANE_GOAL}`}>Revise for this role</a><a className="fx-btn ghost" href="#/incident-reel?v=refund">Incident reel: the refund bug</a><a className="fx-btn ghost" href="#/fl-lesson?id=p3">Motion lesson: refund balance</a></div></>}
      {sel === 'G4' && <Gate id="G4" gates={gates} setGates={setGates} />}
      {sel === '9' && <Stage9 />}
      {sel === 'G5' && <><Gate id="G5" gates={gates} setGates={setGates} />
        <ul className="pl-list">{(['pay.idempotency', 'pay.backoff'] as CompetencyId[]).map((c) => { const a = byId(c).assessment!; return <li key={c}><b>{a.label} · v{a.version}</b><span>Seeded server item · graded by code · answer key never leaves the server</span></li> })}
          <li><b>CodeLab unseen incidents</b><span>From the private exam vault on the server; learner code runs in the sandbox</span></li>
          <li><b>AI Pair verified trial</b><span>Server seed; the trap patch passes every visible test and fails a hidden one</span></li></ul></>}
      {sel === '10' && <><p>Every passed lab trial is signed by the server with Ed25519. A share link is re-graded on the server from seed + raw answers; revoking makes it 410.</p>
        <p className="os-muted">{signed.length} signed passing receipt{signed.length === 1 ? '' : 's'} on this device.</p>
        <div className="pl-row"><a className="fx-cta in" href="#/capable-proof">Open signed receipts</a><a className="fx-btn ghost" href="/verify">Verify a receipt</a></div></>}
      {sel === '11' && <><p>A printable certificate (PDF) and an Open Badges 3.0 file listing only capabilities with graded, unseen evidence — each linked to its signed receipt.</p>
        <p className="os-muted">{evidenced.length} of {PAYLANE_CAPS.length} required capabilities evidenced.</p>
        <a className="fx-cta in" href="#/paylane-certificate">Open the certificate</a></>}
      {sel === '12' && <><p>The Proof Passport holds every attempt, its fingerprint, trainer review bound to that exact attempt, and the role match.</p>
        <div className="pl-row"><a className="fx-cta in" href={`#/sp-passport?job=${PAYLANE_GOAL}`}>Open the Passport</a><a className="fx-btn ghost" href={`#/exchange?target=${PAYLANE_OPP}`}>See the Paylane listing</a></div></>}
    </section>
    <div className="pl-row pl-stepper"><button className="fx-btn ghost" disabled={idx === 0} onClick={() => move(-1)}>← Previous</button><span>{idx + 1} / {NODES.length}</span><button className="fx-cta in" disabled={idx === NODES.length - 1} onClick={() => move(1)}>Next →</button></div>
  </Shell>
}

function Stage1() {
  return <div className="pl-post">
    <blockquote>“{PAYLANE_REQ.text}”</blockquote>
    <dl className="pl-dl"><dt>Organization</dt><dd>{PAYLANE_REQ.org}</dd><dt>Role</dt><dd>{PAYLANE_REQ.role}</dd><dt>Pay</dt><dd>₹6–8 LPA (illustrative)</dd><dt>Place</dt><dd>Bengaluru · open vacancy</dd></dl>
    <p className="pl-fine">Written in plain words by the employer. Fictional organization, labelled DEMO.</p>
    <a className="fx-cta in" href="#/demand?req=paylane">Open in the Work Compiler</a>
  </div>
}
function Stage2() {
  const text = PAYLANE_REQ.text.toLowerCase()
  return <div>
    <p><b>{PAYLANE_COMPILED.tasks.length} tasks · {PAYLANE_COMPILED.matched.length} capabilities · {PAYLANE_COMPILED.implied.length} implied prerequisite</b> — compiled by code on this device.</p>
    <ol className="os-tasks">{PAYLANE_COMPILED.tasks.map((t) => <li key={t}>{t}</li>)}</ol>
    <table className="pl-table"><thead><tr><th>Capability</th><th>Exact quote from the post</th><th>Quote check</th></tr></thead>
      <tbody>{PAYLANE_COMPILED.matched.map((m) => <tr key={m.id}><td>{capTitle(m.id)}</td><td>“{m.phrases[0]}”</td>
        <td>{m.phrases.every((p) => text.includes(p)) ? <span className="os-state ok">✓ found in text</span> : <span className="os-state">not found</span>}</td></tr>)}</tbody></table>
    <p className="pl-fine">AI may propose a second opinion, but only existing graph ids are accepted — and every quote is checked against the employer’s words by code.</p>
    <a className="fx-btn ghost" href="#/demand?req=paylane">Run it live in the Work Compiler →</a>
  </div>
}
function Stage4({ checks }: { checks: ReturnType<typeof hardChecks> }) {
  return <div className="pl-two">
    <div><h3>{MODULES.length} modules · {STAGES.length - 1} stages + capstone</h3>
      <ol className="pl-modlist">{MODULES.map((m) => <li key={m.id}><a href={`#/paylane-module?m=${m.id}`}><b>M{m.n} · {m.title}</b>
        <span>{m.stage}{m.core ? '' : ' · extension'} · {m.caps.length ? m.caps.map(capTitle).join(', ') : 'supports the core'}</span></a></li>)}</ol></div>
    <div><h3>Ten hard checks · {checks.filter((c) => c.ok).length}/10 pass</h3>
      <ul className="pl-checks">{checks.map((c) => <li key={c.id} className={c.ok ? 'ok' : 'bad'}><b>{c.ok ? '✓' : '✗'} {c.label}</b><span>{c.detail}</span></li>)}</ul>
      <h3>Critic notes</h3><ul className="pl-notes">{criticNotes().map((n) => <li key={n}>{n}</li>)}</ul>
      <p className="pl-fine">Checks and critic notes are rules over the curriculum data — not a model.</p></div>
  </div>
}
function Stage5({ swarm }: { swarm: ReturnType<typeof resourceSwarm> }) {
  const clips = allClips()
  const kept = swarm.filter((x) => x.duplicateOf === undefined)
  return <div>
    <p><b>{swarm.length} readings → {kept.length} unique</b> after de-duplication · <b>{clips.length} bounded video clips</b> from {Object.keys(VIDEOS).length} channels · {kept.filter((x) => x.r.frame).length} readable in-page.</p>
    <table className="pl-table"><thead><tr><th>M</th><th>Resource</th><th>Source</th><th>Score</th><th>In-page</th></tr></thead>
      <tbody>{swarm.map((x, k) => <tr key={k} className={x.duplicateOf !== undefined ? 'dup' : ''}><td>{x.module}</td><td>{x.r.title}{x.duplicateOf !== undefined && <small> · duplicate of M{x.duplicateOf}</small>}</td>
        <td>{x.r.by}</td><td title={x.parts.map((p) => `${p.label}: ${p.pts}`).join('\n')}><b>{x.score}</b>/100</td><td>{x.r.frame ? 'yes' : 'notes + link'}</td></tr>)}</tbody></table>
    <h3>Clip boundaries</h3>
    <ul className="pl-list">{clips.map(({ c, module }, k) => <li key={k}><b>M{module} · {c.label}</b><span>{VIDEOS[c.videoId].channel} · {fmt(c.start)}–{c.end ? fmt(c.end) : 'end'}</span></li>)}</ul>
    <p className="pl-fine">Scored on the same deterministic 100-point rubric as the Source Scouts (keyword overlap, teaching signal, level, trusted publisher). Publication dates were not verified, so recency scores 0. Article bodies are never stored.</p>
  </div>
}
function Stage7() {
  return <ul className="pl-labs">
    <li><a href="#/codelab"><b>CodeLab</b><span>Fix a broken payments API from logs; hidden tests; learner code runs in the sandbox</span></a></li>
    <li><a href="#/ailab"><b>AI Pair</b><span>Brief a copilot without secrets, catch the patch that passes visible tests, prove it with a regression test</span></a></li>
    <li><a href="#/datalab"><b>DataLab</b><span>Reconcile a payout ledger</span></a></li>
    <li><a href="#/flux-pay"><b>Story lab · Charged Twice</b><span>Retries, a lost reply and the idempotency key</span></a></li>
    <li><a href="#/paylane-course?at=capstone"><b>Capstone</b><span>Build the reliable payment backend · 8 failure scenarios · 4 invariants</span></a></li>
  </ul>
}
function Stage9() {
  return <div>
    <p>Timed and watched (focus, full screen, paste). The assistant can only clarify wording and units — it never hints, and it never grades. The server issues and grades the task once.</p>
    <div className="pl-row"><a className="fx-cta in" href="#/paylane-exam?c=pay.idempotency">Start proctored test · Idempotent payments</a>
      <a className="fx-btn ghost" href="#/paylane-exam?c=pay.backoff">Retries with backoff</a><a className="fx-btn ghost" href="#/codelab">CodeLab unseen incident</a></div>
    <p className="pl-fine">Identity is never claimed as verified. Integrity notes are shown to the reviewer; they do not change the grade.</p>
  </div>
}

// ---------------------------------------------------------------- the course hub: #/paylane-course
export function PaylaneCourse() {
  const [progress, setProgress] = useProgress()
  const [gates] = useGates()
  const pp = usePassport()
  const isGoal = pp.s.goal === PAYLANE_GOAL
  const done = Object.keys(progress.studied).length
  useEffect(() => { if (routeParam('at') === 'capstone') document.getElementById('capstone')?.scrollIntoView() }, [])
  return <Shell tab="learn">
    <header className="pl-head"><div><p className="fx-kicker">Course · Backend &amp; Payments Engineering</p>
      <h1 className="sp-h1">Build a payment backend that never loses or doubles money</h1>
      <p className="fx-sub">Built from {PAYLANE_REQ.org}’s own words for the {PAYLANE_REQ.role} role. 12 modules, one evolving payment service, a capstone, and unseen proof.</p></div>
      <div className="pl-goalbox">{isGoal ? <><b>Your goal</b><span>{PAYLANE_REQ.role} · Paylane</span><a href={`#/exchange?target=${PAYLANE_OPP}`}>See my match →</a></>
        : <><b>Make this your goal?</b><span>Plan, Revise and Jobs will point at this role.</span><button className="fx-cta in" onClick={() => pp.setGoal(PAYLANE_GOAL)}>Set as my career goal</button></>}</div>
    </header>
    {(!gates.G2 || !gates.G3) && <p className="pl-banner" role="note">Preview: a mentor has not yet approved {!gates.G2 ? 'the curriculum (G2)' : ''}{!gates.G2 && !gates.G3 ? ' and ' : ''}{!gates.G3 ? 'its resources (G3)' : ''}. <a href="#/paylane?s=G2">Open the gates →</a></p>}
    <div className="pl-meter"><i style={{ width: `${(done / MODULES.length) * 100}%` }} /></div>
    <p className="pl-fine">{done} of {MODULES.length} modules studied · studying never awards a skill; unseen graded work does.</p>
    <VideoSlot moduleId="intro" title="Course introduction" />
    {STAGES.slice(0, -1).map((st) => <section key={st.stage} className="pl-stagegroup"><h2 className="sp-h2">{st.stage} <small>· modules {st.modules} · {st.outcome}</small></h2>
      <div className="pl-modgrid">{MODULES.filter((m) => m.stage === st.stage).map((m) => <ModuleCard key={m.id} m={m} studied={!!progress.studied[m.id]} />)}</div></section>)}
    <section id="capstone" className="pl-stagegroup"><h2 className="sp-h2">Capstone <small>· all modules · deliver a reliable payment backend</small></h2>
      <div className="pl-two"><div><h3>Mandatory failure scenarios</h3>
        <table className="pl-table"><tbody>{CAPSTONE.scenarios.map((x) => <tr key={x.s}><td>{x.s}</td><td>{x.expect}</td><td><a href={`#/paylane-module?m=m${String(x.module).padStart(2, '0')}`}>M{x.module}</a></td></tr>)}</tbody></table></div>
        <div><h3>Four invariants</h3><ol className="pl-notes">{CAPSTONE.invariants.map((i) => <li key={i.t}>{i.t}</li>)}</ol>
          <h3>Deliverables</h3><ul className="pl-notes">{CAPSTONE.deliverables.map((d) => <li key={d}>{d}</li>)}</ul>
          <label className="c2-field"><span>Your capstone repository (for mentor review)</span><input className="pl-input" placeholder="https://github.com/you/payment-backend" value={progress.repo ?? ''} onChange={(e) => setProgress({ ...progress, repo: e.target.value })} /></label>
          <p className="pl-fine">A repository link is practice for mentor review, not evidence. Proof comes from the unseen tests below.</p></div></div>
    </section>
    <section className="pl-stagegroup"><h2 className="sp-h2">Prove it</h2>
      <div className="pl-row"><a className="fx-cta in" href="#/paylane-exam?c=pay.idempotency">Proctored unseen test</a><a className="fx-btn ghost" href="#/codelab">CodeLab unseen incident</a><a className="fx-btn ghost" href="#/ailab">AI Pair</a><a className="fx-btn ghost" href="#/paylane-certificate">Certificate</a></div></section>
  </Shell>
}
function ModuleCard({ m, studied }: { m: Module; studied: boolean }) {
  return <a className={`pl-mod ${studied ? 'done' : ''}`} href={`#/paylane-module?m=${m.id}`}>
    <span className="pl-modn">M{m.n}</span><b>{m.title}</b><span>{m.purpose}</span>
    <small>{m.clips.length} clip{m.clips.length === 1 ? '' : 's'} · {m.readings.length} readings · ~{studyMinutes(m)} min{m.core ? '' : ' · extension'}{studied ? ' · ✓ studied' : ''}</small>
  </a>
}

// ---------------------------------------------------------------- one module's learn lanes: #/paylane-module?m=m07
type Lane = 'watch' | 'read' | 'explain' | 'practice' | 'check'
export function PaylaneModule() {
  const m = moduleById(routeParam('m')) ?? MODULES[0]
  const [progress, setProgress] = useProgress()
  const [lane, setLane] = useState<Lane>(() => (routeParam('lane') as Lane) ?? 'watch')
  const swarm = useMemo(() => resourceSwarm().filter((x) => x.module === m.n), [m.n])
  const recall = progress.recall[m.id] ?? {}
  const tasks = progress.tasks[m.id] ?? []
  const i = MODULES.indexOf(m)
  const answered = Object.keys(recall).length
  return <Shell tab="learn">
    <a className="sp-back" href="#/paylane-course">← Backend &amp; Payments course</a>
    <p className="fx-kicker">Module {m.n} of {MODULES.length} · {m.stage}{m.core ? '' : ' · extension'}</p>
    <h1 className="sp-h1">{m.title}</h1>
    <p className="fx-sub">{m.purpose}</p>
    {m.caps.length > 0 && <p className="pl-fine">Teaches toward: {m.caps.map(capTitle).join(', ')} — proven only by unseen graded work.</p>}
    <nav className="pl-lanes" role="tablist" aria-label="Learn lanes">{(['watch', 'read', 'explain', 'practice', 'check'] as Lane[]).map((l) =>
      <button key={l} role="tab" aria-selected={lane === l} onClick={() => setLane(l)}>{l[0].toUpperCase() + l.slice(1)}{l === 'check' && answered ? ` · ${answered}/${m.recall.length}` : ''}</button>)}</nav>
    <section className="pl-lane-body">
      {lane === 'watch' && <><VideoSlot moduleId={m.id} title={m.title} />
        {m.clips.length ? <ClipPlayer clips={m.clips} /> : <p className="os-muted">No external clip fits this module; read the sources and use the AI explainer.</p>}
        {m.lessons.length > 0 && <p className="pl-row">{m.lessons.map((l) => <a key={l.id} className="fx-btn ghost" href={`#/fl-lesson?id=${l.id}`}>Interactive motion lesson: {l.title} →</a>)}</p>}</>}
      {lane === 'read' && <div className="pl-reads">{m.readings.map((r, k) => <ReadingCard key={r.url + k} r={r} revisit={swarm[k]?.duplicateOf} />)}</div>}
      {lane === 'explain' && <div>
        <h3>Key ideas</h3><ul className="pl-notes">{m.concepts.map((c) => <li key={c}>{c}</li>)}</ul>
        <h3>Explain it back</h3><p>{m.checkpoint}</p>
        <textarea className="pl-input pl-area" rows={6} placeholder="In your own words…" value={progress.notes[m.id] ?? ''} onChange={(e) => setProgress({ ...progress, notes: { ...progress.notes, [m.id]: e.target.value } })} />
        <p className="pl-fine">Notes stay on this device. A mentor can read them only if you share them.</p></div>}
      {lane === 'practice' && <div>
        <h3>Practical task · add it to your payment service</h3>
        <ul className="pl-tasks">{m.task.map((t, k) => <li key={t}><label><input type="checkbox" checked={tasks.includes(k)} onChange={() => setProgress({ ...progress, tasks: { ...progress.tasks, [m.id]: tasks.includes(k) ? tasks.filter((x) => x !== k) : [...tasks, k] } })} /> {t}</label></li>)}</ul>
        <div className="pl-row">{m.lessons.map((l) => <a key={l.id} className="fx-btn ghost" href={`#/fl-lesson?id=${l.id}`}>Motion lesson: {l.title}</a>)}
          {m.lab && <a className="fx-cta in" href={m.lab.href}>{m.lab.label} →</a>}</div>
        <p className="pl-fine">Practice is never proof.</p></div>}
      {lane === 'check' && <div>
        {m.recall.map((q, k) => <RecallQ key={k} q={q} picked={recall[k]} pick={(o) => setProgress({ ...progress, recall: { ...progress.recall, [m.id]: { ...recall, [k]: o } } })} />)}
        <div className="pl-row">
          <button className="fx-cta in" disabled={answered < m.recall.length || !!progress.studied[m.id]} onClick={() => setProgress({ ...progress, studied: { ...progress.studied, [m.id]: Date.now() } })}>{progress.studied[m.id] ? '✓ Module studied' : 'Mark module studied'}</button>
          {m.lessons[0] && <a className="fx-btn ghost" href={`#/fl-lesson?id=${m.lessons[0].id}`}>Unlock its revision reels: finish the motion lesson</a>}
        </div>
        <p className="pl-fine">Recall checks are practice. They never award a skill.</p></div>}
    </section>
    <nav className="pl-row pl-stepper">{i > 0 ? <a className="fx-btn ghost" href={`#/paylane-module?m=${MODULES[i - 1].id}`}>← M{i}</a> : <span />}
      <a className="fx-btn ghost" href="#/paylane-course">All modules</a>
      {i < MODULES.length - 1 ? <a className="fx-cta in" href={`#/paylane-module?m=${MODULES[i + 1].id}`}>M{i + 2} →</a> : <a className="fx-cta in" href="#/paylane-exam?c=pay.idempotency">Proctored test →</a>}</nav>
  </Shell>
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
      {!earned.length && <p className="pl-banner">Nothing evidenced yet on this device. Pass the proctored test, a CodeLab incident or AI Pair first. <a href="#/paylane-exam?c=pay.idempotency">Start the test →</a>
        {' '}<button className="pl-linkbtn" onClick={() => setSample(!sample)}>{sample ? 'Hide sample layout' : 'Preview the layout (SAMPLE, not a credential)'}</button></p>}
      {earned.length > 0 && <div className="pl-row"><button className="fx-cta in" onClick={() => print()}>Download PDF</button><button className="fx-btn ghost" onClick={badge}>Download Open Badge 3.0 (.json)</button></div>}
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

