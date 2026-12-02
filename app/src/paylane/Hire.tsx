// Paylane hiring workspace (employer / mentor / reviewer seats, same device, DEMO). Six pages, each leading to the next:
// post the role → confirm requirements (G1) → curriculum (G2) → resources + reels (G3, G4) → assessment (G5) → candidates.
// The curriculum checks run against whatever the employer posted, so changing the post changes what is covered.
import { useMemo } from 'react'
import { routeParam } from '../router'
import { Shell } from '../sp/Sp'
import { compileRequirement } from '../os/compiler'
import { CHANGE_PRESET } from '../os/market'
import { useEvidence, useOs } from '../os/store'
import { CAP, closure } from '../os/taxonomy'
import { opportunitiesFrom } from '../os/market'
import { CapabilityGraph } from '../os/ui/CapabilityGraph'
import { Candidates } from '../os/ui/Os'
import { byId, type CompetencyId } from '../flux/skills'
import {
  MODULES, PAYLANE_CAPS, PAYLANE_REQ, STAGES, VIDEOS, aiVideoSrc, allClips, criticNotes, fmt, hardChecks, resourceSwarm,
} from './curriculum'
import { CUT_MAP, CutPlayer, useCuts } from './cuts'
import { HireLive, LiveCreate } from './HireLive'
import { Gate, useGates, usePost, type GateId } from './state'
import { usePassport } from '../flux/passportStore'
import { visibleTo } from '../flux/passport'
import './paylane.css'

const capTitle = (id: string) => CAP[id]?.title ?? id
type Step = 'post' | 'review' | 'curriculum' | 'resources' | 'assessment' | 'candidates'
const STEPS: { id: Step; label: string; gates: GateId[] }[] = [
  { id: 'post', label: '1 · Post the role', gates: [] },
  { id: 'review', label: '2 · Requirements', gates: ['G1'] },
  { id: 'curriculum', label: '3 · Curriculum', gates: ['G2'] },
  { id: 'resources', label: '4 · Resources & reels', gates: ['G3', 'G4'] },
  { id: 'assessment', label: '5 · Assessment', gates: ['G5'] },
  { id: 'candidates', label: '6 · Candidates', gates: [] },
]
const hireHref = (s: Step) => `#/paylane-hire?step=${s}`

export function PaylaneHire() {
  const step = (STEPS.find((s) => s.id === routeParam('step'))?.id ?? 'post') as Step
  const i = STEPS.findIndex((s) => s.id === step)
  const [gates, setGates] = useGates()
  const [post, setPost] = usePost({ text: PAYLANE_REQ.text, org: 'Paylane Fintech', role: PAYLANE_REQ.role })
  // Any post other than the curated Paylane one goes through the live pipeline: nothing below is prepared for it.
  const liveMode = post.text.trim() !== PAYLANE_REQ.text.trim()
  const compiled = useMemo(() => compileRequirement(post.text), [post.text])
  const caps = useMemo(() => closure(compiled.matched.map((m) => m.id)), [compiled])
  const original = PAYLANE_CAPS
  const added = caps.filter((c) => !original.includes(c))
  const removed = original.filter((c) => !caps.includes(c))
  const checks = useMemo(() => hardChecks(MODULES, caps), [caps])
  const swarm = useMemo(() => resourceSwarm(), [])
  const clips = useMemo(() => allClips(), [])
  const cuts = useCuts('pay')
  const ev = useEvidence()
  const os = useOs()
  const opp = opportunitiesFrom(os.reqs).filter((o) => o.id === 'o-paylane')
  const next = STEPS[i + 1]
  const done = (s: (typeof STEPS)[number]) => s.gates.length > 0 && s.gates.every((g) => gates[g])
  const text = post.text.toLowerCase()

  return <Shell tab="">
    <header className="pl-head"><div>
      <p className="fx-kicker">Employer seat · DEMO · same device · nothing is sent</p>
      <h1 className="sp-h1">Hiring workspace · {post.role}</h1>
      <p className="fx-sub">{post.org} describes the work. CAPABLE compiles it into skills, builds the course, and later shows you candidates who proved it.</p></div></header>
    <nav className="pl-steps" aria-label="Hiring steps">{STEPS.map((s) =>
      <a key={s.id} href={hireHref(s.id)} aria-current={s.id === step ? 'step' : undefined} className={done(s) ? 'done' : ''}>{s.label}{done(s) ? ' ✓' : ''}</a>)}</nav>

    <section className="pl-page" aria-live="polite">
      {step === 'post' && <>
        <h2 className="sp-h2">Describe what this person must be able to do</h2>
        <p className="os-muted">Plain words are fine. The Work Compiler reads them; nothing here is a form with fixed fields.</p>
        <div className="pl-two">
          <label className="c2-field"><span>Organization</span><input className="pl-input" value={post.org} onChange={(e) => setPost({ ...post, org: e.target.value })} /></label>
          <label className="c2-field"><span>Role</span><input className="pl-input" value={post.role} onChange={(e) => setPost({ ...post, role: e.target.value })} /></label>
        </div>
        <label className="c2-field"><span>The work</span><textarea className="pl-input pl-area" rows={6} value={post.text} onChange={(e) => setPost({ ...post, text: e.target.value })} /></label>
        <div className="pl-row">
          <button className="fx-btn ghost" onClick={() => setPost({ ...post, text: `${post.text.trimEnd()}\n${CHANGE_PRESET.text}` })} disabled={/ci\/cd/i.test(post.text)}>Add: Docker + CI/CD (a requirement change)</button>
          <button className="fx-btn ghost" onClick={() => setPost({ ...post, text: PAYLANE_REQ.text })} disabled={post.text === PAYLANE_REQ.text}>Restore the original post</button>
        </div>
        <div className="pl-live"><p><b>{compiled.tasks.length} tasks · {compiled.matched.length} skills · {compiled.implied.length} prerequisite{compiled.implied.length === 1 ? '' : 's'} nobody wrote down</b> — compiled on this device as you type.</p>
          <div className="os-chips">{compiled.matched.map((m) => <span key={m.id} className="os-cap"><b>{capTitle(m.id)}</b><small>“{m.phrases[0]}”</small></span>)}
            {compiled.implied.map((id) => <span key={id} className="os-cap implied"><b>{capTitle(id)}</b><small>implied</small></span>)}</div>
          {compiled.unmapped.length > 0 && <p className="pl-fine">Awaiting validation (not in the graph yet): {compiled.unmapped.join(', ')}</p>}</div>
        {liveMode && <LiveCreate post={post} />}
        {!liveMode && <div className="pl-live"><p><b>Hiring for a different role?</b> The live pipeline takes any job description through the real AI stages, finds resources on YouTube, and publishes a course after the mentor gates.</p>
          <div className="pl-row"><a className="fx-cta in" href="#/employer">Open the live pipeline</a><a className="fx-btn ghost" href="#/mentor">Mentor review</a><a className="fx-btn ghost" href="#/courses">Published courses</a></div>
          <p className="pl-fine">Needs the CAPX server with PostgreSQL. Sign in with a DEMO account. Everything it makes is labelled DEMO and AI only proposes; people approve.</p></div>}
      </>}

      {step === 'review' && liveMode && <HireLive step="review" />}
      {step === 'review' && !liveMode && <>
        <h2 className="sp-h2">Check what CAPABLE understood</h2>
        <p>{compiled.tasks.length} tasks. Every skill below is tied to an exact phrase in your post, and code checks that the phrase is really there.</p>
        <ol className="os-tasks">{compiled.tasks.map((t) => <li key={t}>{t}</li>)}</ol>
        <table className="pl-table"><thead><tr><th>Skill</th><th>Your words</th><th>Quote check</th></tr></thead>
          <tbody>{compiled.matched.map((m) => <tr key={m.id}><td>{capTitle(m.id)}</td><td>“{m.phrases[0]}”</td>
            <td>{m.phrases.every((p) => text.includes(p)) ? <span className="os-state ok">✓ found in your post</span> : <span className="os-state bad">not found</span>}</td></tr>)}</tbody></table>
        <h3>The map, with the prerequisites nobody wrote down</h3>
        <CapabilityGraph ordered={caps} before={original} evidence={ev} />
        <p className="pl-fine">{caps.filter((c) => CAP[c].proof.kind === 'pending').map(capTitle).join(' and ') || 'Every skill'} {caps.some((c) => CAP[c].proof.kind === 'pending') ? 'have no validated test yet: learners can study them, but CAPABLE cannot award them.' : 'has a validated test.'}</p>
        {(added.length > 0 || removed.length > 0) && <p className="os-delta-banner">Compared with the original post: {added.length > 0 && <>new — {added.map(capTitle).join(', ')}. </>}{removed.length > 0 && <>removed — {removed.map(capTitle).join(', ')}.</>} Learners keep every skill they already proved; only the new ones need learning.</p>}
        <Gate id="G1" gates={gates} setGates={setGates} />
      </>}

      {step === 'curriculum' && liveMode && <HireLive step="curriculum" />}
      {step === 'curriculum' && !liveMode && <div className="pl-two">
        <div><h2 className="sp-h2">{MODULES.length} modules from the requirements</h2>
          {STAGES.slice(0, -1).map((st) => <div key={st.stage}><h3>{st.stage} <small>· {st.outcome}</small></h3>
            <ol className="pl-modlist">{MODULES.filter((m) => m.stage === st.stage).map((m) => <li key={m.id}><a href={`#/paylane-module?m=${m.id}`}><b>M{m.n} · {m.title}</b>
              <span>{m.core ? '' : 'extension · '}{m.caps.length ? m.caps.map(capTitle).join(', ') : 'supports the core'}</span></a></li>)}</ol></div>)}</div>
        <div><h2 className="sp-h2">Ten hard checks · {checks.filter((c) => c.ok).length}/10 pass</h2>
          <ul className="pl-checks">{checks.map((c) => <li key={c.id} className={c.ok ? 'ok' : 'bad'}><b>{c.ok ? '✓' : '✗'} {c.label}</b><span>{c.detail}</span></li>)}</ul>
          <h3>Critic notes</h3><ul className="pl-notes">{criticNotes(caps).map((n) => <li key={n}>{n}</li>)}</ul>
          <p className="pl-fine">Rules over the curriculum data — not a model.</p>
          {checks.some((c) => !c.ok) && <p className="pl-banner">Your latest change adds skills no module teaches yet. They stay “awaiting validation” until a mentor adds them — learners are never shown them as ready.</p>}
          <Gate id="G2" gates={gates} setGates={setGates} /></div>
      </div>}

      {step === 'resources' && liveMode && <HireLive step="resources" />}
      {step === 'resources' && !liveMode && <>
        <h2 className="sp-h2">Resources the swarm found</h2>
        <p><b>{swarm.length} readings → {swarm.filter((x) => x.duplicateOf === undefined).length} unique</b> after de-duplication · <b>{clips.length} bounded clips</b> from {Object.keys(VIDEOS).length} channels. Hover a score for its breakdown.</p>
        <div className="pl-scroll"><table className="pl-table"><thead><tr><th>M</th><th>Resource</th><th>Creator</th><th>Score</th><th>In-page</th></tr></thead>
          <tbody>{swarm.map((x, k) => <tr key={k} className={x.duplicateOf !== undefined ? 'dup' : ''}><td>{x.module}</td>
            <td><a href={x.r.url} target="_blank" rel="noreferrer">{x.r.title}</a>{x.duplicateOf !== undefined && <small> · duplicate of M{x.duplicateOf}</small>}</td><td>{x.r.by}</td>
            <td title={x.parts.map((p) => `${p.label}: ${p.pts}`).join('\n')}><b>{x.score}</b>/100</td><td>{x.r.frame ? 'yes' : 'notes + link'}</td></tr>)}</tbody></table></div>
        <h3>Clip boundaries</h3>
        <ul className="pl-list">{clips.map(({ c, module }, k) => <li key={k}><b>M{module} · {c.label}</b><span>{VIDEOS[c.videoId].channel} · plays only {fmt(c.start)}–{c.end ? fmt(c.end) : 'end'}</span></li>)}</ul>
        <p className="pl-fine">Same deterministic 100-point rubric as the Source Scouts. Publication dates were not verified, so recency scores 0. Article bodies are never stored.</p>
        <Gate id="G3" gates={gates} setGates={setGates} />
        <h3>AI explainer videos · one per module</h3>
        <p>Each module opens with a narrated explainer built by CAPABLE's motion compiler: whitelisted scenes, and every number recomputed by code before it renders. Review each one, then approve below.</p>
        <div className="pl-cutgrid">{MODULES.map((m) => <details key={m.id}><summary><b>M{m.n} · {m.title}</b><small> · explainer</small></summary>
          <video src={aiVideoSrc(m.id)} poster={aiVideoSrc(m.id).replace(/\.mp4$/, '.jpg')} controls preload="none" playsInline style={{ width: '100%', borderRadius: '.6rem', marginTop: '.4rem' }}>
            <track kind="captions" src={aiVideoSrc(m.id).replace(/\.mp4$/, '.vtt')} srcLang="en" label="English" default /></video></details>)}</div>
        <h3>Revision reels</h3>
        <p>Reels only repeat concepts a learner has already studied, right before they are forgotten. They never award anything.</p>
        <ul className="pl-list"><li><b>Interactive reels · Charged twice, Webhooks, Refund balance</b><span>Predict → counterfactual payoff → fresh-number check · <a href="#/flux-reels">Open Revise</a></span></li>
          <li><b>Incident reel · the refund bug</b><span>Narrated, word-synced captions · <a href="#/incident-reel?v=refund">Open</a></span></li></ul>
        <h4>{cuts.length} voiced 30-second reels · review each, then approve</h4>
        <div className="pl-cutgrid">{cuts.map((c) => <details key={c.id}><summary><b>{c.title}</b><small> revises Module {Number(CUT_MAP[c.id].module.slice(1))}</small></summary><CutPlayer cut={c} /><p className="pl-fine">Answer: {c.transfer.options[c.transfer.answerIndex]}</p></details>)}</div>
        <Gate id="G4" gates={gates} setGates={setGates} />
      </>}

      {step === 'assessment' && liveMode && <HireLive step="assessment" />}
      {step === 'assessment' && !liveMode && <>
        <h2 className="sp-h2">The unseen test</h2>
        <p>Learners never see these tasks before the clock starts. The server issues a fresh variant, keeps the seed and answer key, and grades it once.</p>
        <ul className="pl-list">{(['pay.idempotency', 'pay.backoff'] as CompetencyId[]).map((c) => { const a = byId(c).assessment!; return <li key={c}><b>{byId(c).title} · {a.label} · v{a.version}</b><span>Seeded server item · graded by code · {a.minutes ?? 3} min</span></li> })}
          <li><b>CodeLab unseen incident</b><span>From the private exam vault; learner code runs only in the sandbox</span></li>
          <li><b>AI Pair verified trial</b><span>The trap patch passes every visible test and fails a hidden one</span></li></ul>
        <p className="pl-fine">Proctoring: timer, tab-switch, full-screen and paste notes shown to the reviewer — they never change the grade. The help assistant only clarifies wording and units. Identity is never claimed as verified.</p>
        <Gate id="G5" gates={gates} setGates={setGates} />
      </>}

      {step === 'candidates' && <>
        <h2 className="sp-h2">Candidates who proved it</h2>
        <p>A learner appears only after choosing to share evidence with this role, and disappears when they revoke. You see the exact evidence per requirement — no score, no ranking.</p>
        <PassportShares />
        <Candidates opps={opp} ev={ev} />
        <div className="pl-row"><a className="fx-btn ghost" href="#/sp-employer?job=job-payments-support">Practice-trial candidates (DEMO)</a><a className="fx-btn ghost" href="#/demand?req=paylane">Open the full Work Compiler</a></div>
        <p className="pl-fine">To see a real candidate here, switch to the learner side, pass a check, and share evidence from <a href="#/exchange?target=o-paylane">Jobs</a>.</p>
      </>}
    </section>

    <div className="pl-row pl-stepper">
      {i > 0 ? <a className="fx-btn ghost" href={hireHref(STEPS[i - 1].id)}>← {STEPS[i - 1].label.slice(4)}</a> : <a className="fx-btn ghost" href="#/home">← Back to Learn</a>}
      {next ? <a className="fx-cta in" href={hireHref(next.id)}>Continue: {next.label.slice(4)} →</a> : <a className="fx-cta in" href="#/paylane-course">See it as a learner →</a>}
    </div>
  </Shell>
}

/** Evidence the learner on this device shared with Paylane from Jobs (their Proof Passport). Same device, nothing sent. */
function PassportShares() {
  const pp = usePassport()
  const records = visibleTo('emp-paylane', pp.s.records, pp.s.shares)
  return <section className="os-panel" aria-labelledby="pp-cand-h">
    <h2 id="pp-cand-h">Shared from Jobs</h2>
    {records.length === 0 ? <p className="os-empty">No learner has shared evidence from Jobs yet.</p>
      : <article className="os-cand"><header><b>Learner on this device</b><span>shared {records.length} record{records.length > 1 ? 's' : ''} from their Proof Passport</span></header>
        <ul className="os-rows">{records.map((r) => { const pass = Object.values(r.outcomes).every((o) => o?.pass)
          return <li key={r.id}><span>{r.taskLabel} · v{r.version}</span><span className={`os-state ${pass ? 'ok' : 'todo'}`}>{pass ? 'Passed · graded on the server' : 'Not passed'}</span></li> })}</ul>
        <div className="pl-row"><a className="fx-cta in" href="#/sp-employer?job=job-payments-support">Inspect their exact answers →</a></div>
        <p className="c2-small">Identity not verified. The learner can revoke this at any time, and it disappears here.</p></article>}
  </section>
}
