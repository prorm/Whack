// The capability layer's screens: Career GPS, Demand Intelligence (organization seat), the Opportunity
// Exchange and the capability summary on the Proof Passport. Every organization and opportunity is DEMO.
import { useEffect, useMemo, useRef, useState } from 'react'
import { VoiceJD } from './VoiceJD'
import { demoActive, FILM_JD, filmMoment } from '../aarav'
import { verifyAudit } from '../audit'
import { useDelivery } from '../../Chrome'
import { newId } from '../../api'
import { capableRequest, errorText, useLocal, type ProofItem } from '../../capable/client'
import { routeParam } from '../../router'
import { blueprint, compileRequirement, diffBlueprint, fullText, simulationMatch, type Requirement } from '../compiler'
import { evidenceFrom, stateOf, type EvidenceMap } from '../evidence'
import { awardsFor } from '../awards'
import { CHANGE_PRESET, CLUSTERS, SEED_REQUIREMENTS, COMMITMENT, GOAL_CLUSTER, GOAL_OPPORTUNITY, addedByChange, coverage, opportunitiesFrom, type CoverState, type Opportunity } from '../market'
import { INTENTS, planPath, stallRadar, unlocks, type Intent, type StepState } from '../path'
import { CAP, DOMAIN_LABEL, LABS, closure } from '../taxonomy'
import { useEvidence, useOs, useReceipts } from '../store'
import { usePassport } from '../../flux/passportStore'
import { CapabilityGraph } from './CapabilityGraph'
import { GoalPanel } from '../../sp/Sp'

const DOMAIN_CLUSTER: Record<string, string> = { software: 'backend', cloud: 'cloud', data: 'ops', energy: 'energy', electrical: 'energy', operations: 'ops' }
/** Inferred default pathway from the learner's goal, then their evidenced domain; falls back to backend (the lead track). */
function defaultCluster(goal: string | undefined, ev: EvidenceMap): string | undefined {
  if (goal && GOAL_CLUSTER[goal]) return GOAL_CLUSTER[goal]
  const counts: Record<string, number> = {}
  for (const [id, e] of Object.entries(ev)) if (e.state === 'evidenced') { const c = DOMAIN_CLUSTER[CAP[id]?.domain]; if (c) counts[c] = (counts[c] ?? 0) + 1 }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0]
}

const STEP: Record<StepState, { label: string; cls: string }> = {
  proven: { label: 'Proven · skip', cls: 'ok' }, prove: { label: 'Prove directly', cls: 'go' }, learn: { label: 'Learn, then prove', cls: 'todo' },
  review: { label: 'Awaiting trainer review', cls: 'wait' }, in_person: { label: 'Supervised, in person', cls: 'wait' }, pending: { label: 'Assessment awaiting validation', cls: 'off' },
}
const COVER: Record<CoverState, { label: string; cls: string }> = {
  evidenced: { label: 'Evidence available', cls: 'ok' }, review: { label: 'Awaiting review', cls: 'wait' }, failed: { label: 'Retake', cls: 'bad' },
  missing: { label: 'Evidence missing', cls: 'todo' }, in_person: { label: 'Checked in person', cls: 'wait' }, pending: { label: 'No validated test yet', cls: 'off' },
}
const proveHref = (id: string) => {
  if (id.startsWith('ai-')) return id === 'ai-fault-triage' ? '#/ailab?track=trade' : '#/ailab'
  const p = CAP[id].proof
  return p.kind === 'codelab' ? '#/codelab' : p.kind === 'datalab' ? '#/datalab' : p.kind === 'arena' ? '#/capable' : p.kind === 'flux' && p.flux ? `#/sp-assess?c=${p.flux}` : null
}
const name = (id: string) => CAP[id]?.title ?? id
const organizationName = (label: string) => label.trim().replace(/\s*\(demo\)$/i, '')

// ---------------------------------------------------------------- Career GPS
export function Gps() {
  const os = useOs()
  const ev = useEvidence()
  const opps = useMemo(() => opportunitiesFrom(os.reqs), [os.reqs])
  const intent = (routeParam('intent') as Intent | null) ?? null
  const goal = usePassport().s.goal
  const [target, setTarget] = useState<string>(() => routeParam('target') ?? routeParam('cluster') ?? defaultCluster(goal, ev) ?? 'backend')
  const cluster = CLUSTERS.find((c) => c.id === target)
  const opp = opps.find((o) => o.id === target)
  const targets = cluster ? blueprint(os.reqs.filter((r) => r.cluster === cluster.id)).ordered : opp ? opp.requires : []
  const plan = planPath(targets, ev, new Set(os.s.declared))
  const baseline = planPath(targets, ev)
  const payments = opps.find(o => o.id === 'o-metro')
  const top = unlocks(opps, ev).slice(0, 5)
  const mine = Object.entries(ev).filter(([, e]) => e.state === 'evidenced').map(([id]) => id)
  // Capabilities an employer requirement change recently ADDED to this pathway — the "relearn only the delta".
  const deltaAdded = useMemo(() => {
    if (!cluster) return new Set<string>()
    const creqs = os.reqs.filter((r) => r.cluster === cluster.id)
    if (!creqs.some((r) => r.change)) return new Set<string>()
    return new Set(diffBlueprint(blueprint(creqs.map((r) => ({ ...r, change: undefined }))), blueprint(creqs)).added)
  }, [cluster, os.reqs])
  const deltaUnmet = [...deltaAdded].filter((id) => stateOf(ev, id) !== 'evidenced')

  return <div className="os">
    <header className="os-intro"><div>
      <h1>Where do you want to go?</h1>
      <p>Career GPS starts from what employers actually ask for and from what you have already proven. Nobody makes a capable person sit through a course they don’t need.</p>
    </div></header>
    <div className="os-intents" role="list">{INTENTS.map((i) => <a role="listitem" key={i.id} href={`#/gps?intent=${i.id}`} aria-current={intent === i.id ? 'true' : undefined} className="os-intent">
      <b>{i.title}</b><span>{i.detail}</span></a>)}</div>

    {intent === 'start' && <section className="os-panel">
      <h2>Most requested across {os.reqs.length} employers</h2>
      <ol className="os-rank">{Object.entries(blueprint(os.reqs).demand).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, n]) =>
        <li key={id}><b>{name(id)}</b><span>{n} employer{n === 1 ? '' : 's'}</span><i style={{ width: `${(n / os.reqs.length) * 100}%` }} /></li>)}</ol>
      <p className="os-muted">Each role family below shares a foundation. Pick one; the path keeps every capability you prove.</p>
      <div className="os-chips">{CLUSTERS.map((c) => <button key={c.id} className="os-pick" aria-pressed={target === c.id} onClick={() => setTarget(c.id)}>{c.title}</button>)}</div>
    </section>}

    {(intent === 'role' || intent === 'switch') && <section className="os-panel">
      <h2>{intent === 'role' ? 'Choose the role' : 'Choose where you are heading'}</h2>
      {intent === 'switch' && <p className="os-muted">You already have evidence for {mine.length} capabilit{mine.length === 1 ? 'y' : 'ies'}{mine.length ? `: ${mine.map(name).join(', ')}` : ''}. It carries into any path that needs it.</p>}
      <h3 className="os-group">Pathways <small>shared foundation across employers</small></h3>
      <div className="os-chips">
        {CLUSTERS.map((c) => <button key={c.id} className="os-pick" aria-pressed={target === c.id} onClick={() => setTarget(c.id)}>{c.title}</button>)}
      </div>
      <h3 className="os-group">Specific roles</h3>
      <div className="os-chips">
        {opps.filter((o) => ['Job', 'Internship', 'Apprenticeship'].includes(o.kind)).map((o) => <button key={o.id} className="os-pick" aria-pressed={target === o.id} onClick={() => setTarget(o.id)}>{o.title} · {o.org.replace(' (DEMO)', '')}</button>)}
      </div>
      <details className="os-more" open={opps.some((o) => target === o.id && !['Job', 'Internship', 'Apprenticeship'].includes(o.kind))}>
        <summary>Cohorts, paid projects and challenges</summary>
        <div className="os-chips">
          {opps.filter((o) => !['Job', 'Internship', 'Apprenticeship'].includes(o.kind)).map((o) => <button key={o.id} className="os-pick" aria-pressed={target === o.id} onClick={() => setTarget(o.id)}>{o.title} · {o.kind}</button>)}
        </div>
      </details>
    </section>}

    {intent === 'skills' && <section className="os-panel">
      <h2>Prove what you already know</h2>
      <p className="os-muted">Skip the lessons. Each of these is an unseen task graded by code; saying you know something never counts on its own.</p>
      <div className="os-direct">
        <a href="#/codelab" className="os-card"><b>CodeLab · unseen payment incident</b><span>Debugging, testing, incident response</span></a>
        <a href="#/datalab" className="os-card"><b>DataLab · unseen settlement</b><span>Spreadsheets, reconciliation, data cleaning</span></a>
        <a href="#/ailab" className="os-card"><b>AI Pair · catch the copilot</b><span>AI-assisted debugging, safe AI use</span></a>
        <a href="#/capable" className="os-card"><b>Practical Arena · unseen fault</b><span>Fault diagnosis, safe isolation (simulated)</span></a>
        <a href="#/sp-assess?c=pay.idempotency" className="os-card"><b>Duplicate-webhook check</b><span>Idempotent payment handling</span></a>
      </div>
    </section>}

    {intent === 'earn' && <section className="os-panel">
      <h2>Closest paid work</h2>
      <ul className="os-list">{[...opps].sort((a, b) => (b.kind === 'Paid project' ? 1 : 0) - (a.kind === 'Paid project' ? 1 : 0) || coverage(b, ev).covered / Math.max(1, coverage(b, ev).total) - coverage(a, ev).covered / Math.max(1, coverage(a, ev).total)).slice(0, 5).map((o) => {
        const c = coverage(o, ev)
        return <li key={o.id}><div><b>{o.title}</b><span>{o.org} · {o.pay}</span></div><span className="os-count">{c.covered} of {c.total}</span><button className="os-link" onClick={() => setTarget(o.id)}>Plan the gap</button></li>
      })}</ul>
    </section>}

    {targets.length > 0 && <section className="os-panel os-path" aria-labelledby="path-h">
      <div className="os-path-head">
        <div><h2 id="path-h">{cluster ? `Your path: ${cluster.title}` : `Your path to ${opp!.title}`}</h2>
          <p className="os-muted">{cluster ? `Shared foundation of ${os.reqs.filter((r) => r.cluster === cluster.id).length} employers, plus each one’s branch.` : `${opp!.org} · ${COMMITMENT[opp!.commitment].label}`}</p></div>
        <dl className="os-kpis"><div><dt>Already proven</dt><dd>{plan.proven} / {plan.total}</dd></div><div><dt>Time left</dt><dd>~{Math.round(plan.remainingHours)} h</dd></div></dl>
      </div>
      {deltaUnmet.length > 0 && <p className="os-delta-banner" role="status"><b>This role recently changed.</b> Newly required: {deltaUnmet.map(name).join(', ')}. Your proven skills still count — learn and prove only {deltaUnmet.length === 1 ? 'this' : 'these'}.</p>}
      {payments && <p><b>Stall Radar</b> · {stallRadar(payments, ev)}</p>}
      <p aria-live="polite">{plan.steps.filter(s => s.state === 'learn').length} lessons left · {plan.remainingHours} hours</p>
      <div className="os-time"><i style={{ width: (100 * plan.remainingHours / Math.max(1, baseline.remainingHours)) + '%' }} /></div>
      <ol className="os-steps">{plan.steps.map((s, i) => {
        const c = CAP[s.id]
        const prove = proveHref(s.id)
        const lab = LABS.find(l => l.id === c.lab)
        return <li key={s.id} className={`st-${STEP[s.state].cls}${deltaAdded.has(s.id) ? ' os-step-new' : ''}`}>
          <span className="os-n">{i + 1}</span>
          <div className="os-step-body">
            <b>{c.title}{deltaAdded.has(s.id) && <span className="os-newtag">NEW</span>}</b>
            <small>{DOMAIN_LABEL[c.domain]}{c.lab ? ` · ${c.lab}` : ''} · proof: {c.proof.label}</small>
            {(s.state === 'learn' || s.state === 'prove') && <label className="os-declare"><input type="checkbox" checked={s.state === 'prove'} onChange={e => os.declare(s.id, e.target.checked)} /> I already know this · {s.state === 'prove' ? 'going straight to proof' : 'skip the lesson'}</label>}
          </div>
          <span className={`os-state ${STEP[s.state].cls}`}>{STEP[s.state].label}</span>
          <span className="os-step-go">
            {lab?.route && <a href={lab.route}>Open {lab.id}</a>}
            {lab?.status === 'planned' && <small>{c.lab} · planned</small>}
            {s.state === 'learn' && c.learn && <a href={c.learn.href}>{c.learn.label} →</a>}
            {(s.state === 'prove' || s.state === 'learn') && prove && prove !== lab?.route && <a href={prove}>Prove it →</a>}
          </span>
        </li>
      })}</ol>
      {opp && <a href={`#/exchange?target=${opp.id}`}>See requirement coverage in Exchange</a>}
      <p className="os-fine">Steps marked “awaiting validation” have no tested assessment yet, so nothing can award them. They become provable when a lab task for them passes review.</p>
    </section>}

    {top.length > 0 && <section className="os-panel">
      <h2>What would unlock the most</h2>
      <ul className="os-list">{top.map((u) => <li key={u.id}><div><b>{name(u.id)}</b><span>{u.completes.length ? `Completes: ${u.completes.join(', ')}` : `Needed by ${u.opens} opportunit${u.opens === 1 ? 'y' : 'ies'}`}</span></div>
        <span className="os-count">{u.opens}</span>{proveHref(u.id) ? <a className="os-link" href={proveHref(u.id)!}>Prove it</a> : <span className="os-muted">awaiting validation</span>}</li>)}</ul>
    </section>}
  </div>
}

// ---------------------------------------------------------------- Demand Intelligence (organization seat)
const EXAMPLES = [
  { label: 'Backend · payments', text: 'Our junior backend developers should be capable of investigating failed payment transactions, identifying API errors, fixing bugs without introducing regressions and writing an incident report.' },
  { label: 'Data · operations', text: 'Reconcile weekly vendor settlements in spreadsheets, clean duplicate rows from exports and explain discrepancies to the finance team.' },
  { label: 'Trades · electrical', text: 'Trainees must diagnose wiring faults with a multimeter and isolate circuits safely before any repair.' },
  { label: 'Something new', text: 'A junior engineer should set up Terraform for staging, write Python scripts to rotate logs, and explain outages to stakeholders.' },
]

type AiProposal = { model: string; capabilities: { id: string; evidence: string }[]; tasks: string[]; unmapped: string[] }

export function Demand() {
  const os = useOs()
  const ev = useEvidence()
  const { online } = useDelivery()
  const demo = routeParam('demo') === 'pitch'
  const sharedProof = useReceipts().filter(({ token, receipt }) => token && receipt.record.passed)
  const graphEvidence = demo ? evidenceFrom(() => ({ state: 'not_started' }), sharedProof.map(({ receipt }) => receipt.record)) : ev
  const [published, setPublished] = useState('')
  const [org, setOrg] = useState('Your organization (DEMO)')
  const [role, setRole] = useState('Junior engineer')
  // The Aarav film always starts from its prepared JD (R resets it); pitch mode and normal use keep the draft on this device.
  const film = demoActive()
  const key = demo ? 'capable:os:pitch' : 'capable:os:draft'
  const [storedText, setStoredText] = useLocal(`${key}:description`, demo ? `${EXAMPLES[0].text} Use Git and a coding assistant. Follow data privacy rules.` : EXAMPLES[0].text)
  const [storedBaseline, setStoredBaseline] = useLocal(`${key}:baseline`, storedText)
  const [filmText, setFilmText] = useState(FILM_JD)
  const [filmBaseline, setFilmBaseline] = useState(FILM_JD)
  const text = film ? filmText : storedText
  const setText = film ? setFilmText : setStoredText
  const baseline = film ? filmBaseline : storedBaseline
  const setBaseline = film ? setFilmBaseline : setStoredBaseline
  const [listening, setListening] = useState(false)
  useEffect(() => {
    const selector = routeParam('seat') === 'employer' ? '#cand-h' : demoActive() && filmMoment() === 2 ? '#bp-h' : demoActive() && filmMoment() === 5 ? '.os-delta' : null
    if (!selector) return
    const frame = requestAnimationFrame(() => document.querySelector(selector)?.scrollIntoView({ block: 'center' }))
    return () => cancelAnimationFrame(frame)
  }, [])
  const [cluster, setCluster] = useState('backend')
  const [ai, setAi] = useState<AiProposal | null>(null)
  const [aiNote, setAiNote] = useState('')
  const [busy, setBusy] = useState(false)
  const draftVersion = useRef(0)
  const compiled = useMemo(() => compileRequirement(text), [text])
  const beforeDraft = useMemo(() => closure(compileRequirement(baseline).matched.map((match) => match.id)), [baseline])
  const draftGraph = closure(compiled.matched.map((match) => match.id))
  const removedDraft = beforeDraft.filter((id) => !draftGraph.includes(id))
  const sims = simulationMatch(compiled.matched.map((m) => m.id))
  const clusterReqs = os.reqs.filter((r) => r.cluster === cluster)
  const bp = blueprint(clusterReqs)
  const changed = clusterReqs.some((r) => r.change)
  const before = blueprint(clusterReqs.map((r) => ({ ...r, change: undefined })))
  const diff = diffBlueprint(before, bp)
  const all = blueprint(os.reqs)
  const orgCount = new Set(os.reqs.map((r) => r.orgId)).size
  const opps = opportunitiesFrom(os.reqs)
  const pending = Object.entries(all.demand).filter(([id]) => CAP[id].proof.kind === 'pending').sort((a, b) => b[1] - a[1])
  const similar = useMemo(() => {
    const sets = os.reqs.map((r) => ({ r, ids: new Set(compileRequirement(fullText(r)).matched.map((m) => m.id)) }))
    const out: { a: Requirement; b: Requirement; j: number }[] = []
    sets.forEach((x, i) => sets.slice(i + 1).forEach((y) => {
      const inter = [...x.ids].filter((id) => y.ids.has(id)).length, union = new Set([...x.ids, ...y.ids]).size
      if (union && inter / union >= 0.35) out.push({ a: x.r, b: y.r, j: inter / union })
    }))
    return out.sort((p, q) => q.j - p.j).slice(0, 4)
  }, [os.reqs])

  async function askAi() {
    const version = draftVersion.current
    setBusy(true); setAiNote(''); setAi(null)
    try {
      const proposal = await capableRequest<AiProposal>('compile', { text })
      if (version === draftVersion.current) setAi(proposal)
    } catch (e) {
      if (version === draftVersion.current) setAiNote(`${errorText(e)} The deterministic pathway is available below.`)
    } finally { setBusy(false) }
  }
  function edit(next: string) {
    draftVersion.current++
    setText(next); setAi(null); setAiNote('')
  }
  function publish() {
    const label = organizationName(org)
    const roleName = role.trim()
    if (!label || !roleName) return
    const existing = os.reqs.find((req) => organizationName(req.org).toLowerCase() === label.toLowerCase())
    const previous = os.s.added.find((req) => req.orgId === existing?.orgId && req.cluster === cluster && req.role.toLowerCase() === roleName.toLowerCase())
    const id = previous?.id ?? `r-${newId()}`
    setPublished('o-' + id)
    os.publish({ id, orgId: existing?.orgId ?? id, org: `${label} (DEMO)`, role: roleName, text, cluster, at: Date.now() })
  }
  const detMatched = new Set(compiled.matched.map((m) => m.id))
  // #/demand?req=paylane opens the Work Compiler on Paylane's own words (the demo role), with Paylane as the organization.
  const paylane = routeParam('req') === 'paylane'
  useEffect(() => {
    const r = paylane ? SEED_REQUIREMENTS.find((x) => x.id === 'r-paylane') : undefined
    if (!r) return
    setOrg(r.org.replace(' (DEMO)', '')); setRole(r.role); setCluster(r.cluster)
    draftVersion.current++
    setText(r.text); setBaseline(r.text); setAi(null); setAiNote('')
  }, [paylane]) // eslint-disable-line react-hooks/exhaustive-deps -- run once per arrival; setters are stable for this view

  return <div className="os">
    <header className="os-intro"><div>
      <h1>{demo ? 'Maya’s hiring console' : 'Describe the work. CAPABLE builds the pathway.'}</h1>
      <p>Paste a job description, an SOP or a problem your new hires must solve. The Work Compiler maps it to a shared capability graph, finds the prerequisites nobody wrote down, and shows which simulations can test it. Everything here runs on this device and is labelled DEMO.</p>
    </div></header>
    {paylane && <p className="os-delta-banner" role="note"><b>Paylane · {SEED_REQUIREMENTS.find((x) => x.id === 'r-paylane')?.role}.</b> Compiled from the employer’s own words. <a href="#/paylane?s=G1">Next: the employer confirms the requirements (G1) →</a></p>}
    {demo && <nav className="os-chips" aria-label="Demo views">
      <a className="c2-secondary" href="#/ailab?demo=pitch">Aarav’s incident workspace</a>
      <button className="c2-secondary" onClick={() => document.getElementById('maya-proof')?.scrollIntoView()}>Jump to proof matrix</button>
      <a className="c2-secondary" href="/verify">Verify a receipt</a>
    </nav>}

    <section className="os-compiler" aria-label="Work Compiler">
      <div className="os-compiler-in">
        <div className="os-two">
          <label className="c2-field"><span>Organization</span><input value={org} onChange={(e) => setOrg(e.target.value)} /></label>
          <label className="c2-field"><span>Role</span><input value={role} onChange={(e) => setRole(e.target.value)} /></label>
        </div>
        <label className="c2-field"><span>Pathway</span><select value={cluster} onChange={(e) => setCluster(e.target.value)}>
          {CLUSTERS.map((pathway) => <option key={pathway.id} value={pathway.id}>{pathway.title}</option>)}
        </select></label>
        <VoiceJD busy={setListening} onFinal={(value) => edit(value)} />
        <label className="c2-field"><span>What must this person be able to do?</span><textarea disabled={listening} rows={5} value={text} onChange={(e) => edit(e.target.value)} /></label>
        <div className="os-chips">{EXAMPLES.map((x) => <button key={x.label} className="os-pick" aria-pressed={text === x.text} onClick={() => { edit(x.text); setBaseline(x.text) }}>{x.label}</button>)}</div>
        <div className="c2-actions">
          <button className="c2-primary" disabled={listening || !compiled.matched.length || !organizationName(org) || !role.trim()} onClick={publish}>Publish to the demand graph</button>
          <button className="c2-secondary" disabled={listening || busy || !online || !text.trim() || text.length > 1500} onClick={() => void askAi()}>{busy ? 'Asking Gemini…' : 'Ask AI for a second opinion'}</button>
        </div>
        {published && <a className="os-open" href={`#/gps?intent=role&target=${published}`}>Open published role in Career GPS</a>}
        {aiNote && <p className="c2-small" role="status">{aiNote}</p>}
      </div>
      <div className="os-compiler-out" hidden={listening} aria-live="polite">
        <p className="os-fine">Compiled on this device · deterministic · {Object.keys(CAP).length} capabilities in the registry</p>
        <p><b>{compiled.tasks.length} tasks · {compiled.matched.length} capabilities · {compiled.implied.length} implied prerequisite{compiled.implied.length === 1 ? '' : 's'}</b></p>
        <h3>Tasks</h3>
        {compiled.tasks.length ? <ol className="os-tasks">{compiled.tasks.map((t) => <li key={t}>{t}</li>)}</ol> : <p className="os-muted">No task sentences yet. Describe what the person does.</p>}
        <h3>Capabilities</h3>
        <div className="os-chips">{compiled.matched.map((m) => <span key={m.id} className="os-cap" title={`Matched: ${m.phrases.join(', ')}`}><b>{name(m.id)}</b><small>“{m.phrases[0]}”</small></span>)}</div>
        {compiled.implied.length > 0 && <><h3>Prerequisites nobody wrote down</h3>
          <div className="os-chips">{compiled.implied.map((id) => <span key={id} className="os-cap implied"><b>{name(id)}</b></span>)}</div></>}
        {compiled.optional.length > 0 && <><h3>Optional · not required</h3>
          <div className="os-chips">{compiled.optional.map((m) => <span key={m.id} className="os-cap off"><b>{name(m.id)}</b><small>“{m.phrases[0]}”</small></span>)}</div></>}
        {compiled.excluded.length > 0 && <><h3>Excluded by your wording</h3>
          <div className="os-chips">{compiled.excluded.map((e) => <span key={e.id} className="os-cap off" title={`Cue: ${e.cue}`}><b>{name(e.id)}</b><small>“{e.cue}”</small></span>)}</div>
          {compiled.conflicts.length > 0 && <p className="os-muted" role="note">You excluded {compiled.conflicts.map(name).join(', ')}, but a required capability depends on {compiled.conflicts.length === 1 ? 'it' : 'them'}. It stays as a prerequisite; edit the description if that is wrong.</p>}</>}
        {compiled.unmapped.length > 0 && <><h3>Awaiting validation</h3>
          <p className="os-muted">Not in the graph yet. A reviewer adds them before anything can be learned or proven.</p>
          <div className="os-chips">{compiled.unmapped.map((u) => <span key={u} className="os-cap off">{u}</span>)}</div></>}
        <h3>Simulation registry</h3>
        <ul className="os-labs">{[...sims.byLab.entries()].map(([lab, ids]) => {
          const meta = LABS.find((l) => l.id === lab)!
          return <li key={lab} className={meta.status}><b>{lab}</b><span>{meta.status === 'live' ? 'Live' : 'Planned · proof awaiting validation'}</span><small>{ids.map(name).join(', ')}</small></li>
        })}{sims.unhosted.length > 0 && <li className="planned"><b>No environment yet</b><span>Awaiting validation</span><small>{sims.unhosted.map(name).join(', ')}</small></li>}</ul>
        {ai && <div className="os-ai"><h3>AI proposal · {ai.model} · awaiting human validation</h3>
          {ai.tasks.length > 0 && <ul>{ai.tasks.map((task, index) => <li key={index}>{task}</li>)}</ul>}
          <div className="os-chips">{ai.capabilities.map((c) => <span key={c.id} className={`os-cap ${detMatched.has(c.id) ? '' : 'ai'}`} title={c.evidence}><b>{name(c.id)}</b><small>{detMatched.has(c.id) ? 'agrees' : 'AI only'}</small></span>)}</div>
          {ai.unmapped.length > 0 && <p className="c2-small">AI also flagged: {ai.unmapped.join(', ')}</p>}
          <p className="c2-small">The AI may only choose capabilities that exist in the graph. Its picks never award evidence or change a pathway until a reviewer accepts them.</p></div>}
      </div>
    </section>

    <section className="os-panel" aria-labelledby="draft-graph">
      <div className="os-path-head"><div><h2 id="draft-graph">Live capability graph</h2>
        <p className="os-muted">Shows the prerequisites and changes for the current description.</p></div>
        <div className="c2-actions">
          <button className="c2-secondary" disabled={text === baseline} onClick={() => setBaseline(text)}>Use draft as baseline</button>
          <button className="c2-primary" disabled={draftGraph.includes('containers') && draftGraph.includes('ci-cd')}
            onClick={() => { setBaseline(text); edit(`${text.trimEnd()}\n${CHANGE_PRESET.text}`) }}>Add Docker + CI/CD</button>
        </div>
      </div>
      <CapabilityGraph ordered={draftGraph} before={beforeDraft} evidence={graphEvidence} />
      {removedDraft.length > 0 && <p className="os-fine">Removed from this requirement: {removedDraft.map(name).join(', ')}.</p>}
    </section>

    <section className="os-panel" aria-labelledby="bp-h">
      <div className="os-path-head"><div><h2 id="bp-h">One pathway from many employers</h2>
        <p className="os-muted">Requirements from different organizations, normalized into a shared foundation and each employer’s branch.</p></div>
        <div className="os-chips">{CLUSTERS.map((c) => <button key={c.id} className="os-pick" aria-pressed={cluster === c.id} onClick={() => setCluster(c.id)}>{c.title}</button>)}</div></div>
      <div className="os-bp">
        <div className="os-bp-col"><h3>Employers</h3>{clusterReqs.map((r) => <div key={r.id} className="os-req"><b>{r.org}</b><span>{r.role}</span><p>“{r.text}”{r.change && <ins> {r.change}</ins>}</p></div>)}</div>
        <div className="os-bp-col"><h3>Shared foundation · {bp.shared.length} capabilities</h3>
          <div className="os-chips">{bp.shared.map((id) => <span key={id} className={`os-cap ${diff.added.includes(id) ? 'new' : ''}`}><b>{name(id)}</b><small>{bp.demand[id]} employers</small></span>)}</div>
          {bp.foundations.length > 0 && <><h3>Prerequisites</h3><div className="os-chips">{bp.foundations.map((id) => <span key={id} className={`os-cap implied ${diff.added.includes(id) ? 'new' : ''}`}><b>{name(id)}</b></span>)}</div></>}
          <h3>Employer branches</h3>
          {bp.branches.map((b) => <div key={b.req.id} className="os-branch"><b>{b.req.org.replace(' (DEMO)', '')}</b>
            <div className="os-chips">{b.ids.length ? b.ids.map((id) => <span key={id} className={`os-cap ${diff.added.includes(id) ? 'new' : ''}`}>{name(id)}</span>) : <span className="os-muted">nothing beyond the foundation</span>}</div></div>)}
          <a className="c2-secondary os-open" href={`#/gps?intent=role&target=${cluster}`}>Open this pathway as a learner</a>
        </div>
      </div>
      {cluster === 'backend' && <div className="os-delta os-chips" aria-live="polite">
        {bp.ordered.filter(id => stateOf(ev, id) === 'evidenced' || diff.added.includes(id)).map(id =>
          <span key={id} data-capability={id} className={diff.added.includes(id) ? 'os-cap os-arrival' : 'os-cap os-proven'}>
            <b>{name(id)}</b><small>{diff.added.includes(id) ? 'Awaiting validation' : 'Proven'}</small></span>)}
      </div>}
      {cluster === 'backend' && <div className="os-change">
        {!changed ? <><div><b>The industry changes.</b><span>KiranaCart now needs interns to ship with Docker and CI/CD.</span></div>
          <button className="c2-primary" onClick={() => os.change(CHANGE_PRESET.reqId, CHANGE_PRESET.text)}>Apply KiranaCart’s new requirement</button></>
          : <><div><b>Requirement changed: +{diff.added.map(name).join(', +')}</b>
            <span>{bp.ordered.filter((id) => stateOf(graphEvidence, id) === 'evidenced').length} of {bp.ordered.length} capabilities have evidence.</span></div>
            <button className="c2-secondary" onClick={() => os.change(CHANGE_PRESET.reqId, null)}>Undo the change</button></>}
      </div>}
    </section>

    <section className="os-grid2">
      <div className="os-panel"><h2>Demand graph</h2>
        <p className="os-muted">{os.reqs.length} requirements from {orgCount} organizations.</p>
        <ol className="os-rank">{Object.entries(all.demand).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) =>
          <li key={id}><b>{name(id)}</b><span>{n}</span><i style={{ width: `${(n / orgCount) * 100}%` }} /></li>)}</ol>
      </div>
      <div className="os-panel"><h2>What the graph tells you</h2>
        <h3>Employers with near-identical needs</h3>
        <ul className="os-list">{similar.map((s) => <li key={s.a.id + s.b.id}><div><b>{s.a.org.replace(' (DEMO)', '')} ↔ {s.b.org.replace(' (DEMO)', '')}</b><span>{Math.round(s.j * 100)}% overlap in required capabilities</span></div></li>)}</ul>
        <h3>Demand with no validated test yet</h3>
        <p className="os-muted">{pending.slice(0, 5).map(([id, n]) => `${name(id)} (${n})`).join(' · ')}. Building InfraLab would make these provable.</p>
      </div>
    </section>

    {demo && <MayaProof ids={draftGraph} items={sharedProof} />}
    <Candidates opps={opps} ev={ev} />
  </div>
}

function MayaProof({ ids, items }: { ids: string[]; items: ProofItem[] }) {
  return <section className="os-panel" id="maya-proof" aria-labelledby="maya-heading">
    <h2 id="maya-heading">Aarav’s shared proof · DEMO</h2>
    {items.length === 0 && <p className="os-fine">Create a share link from <a href="#/capable-proof">Signed receipts</a> to show a verified work sample here.</p>}
    <ul className="os-rows">{ids.map((id) => {
      const match = items.find(({ receipt }) => receipt.record.passed && (receipt.record.awards ?? awardsFor(receipt.record)).includes(id))
      return <li key={id}><b>{name(id)}</b>{match ? <a className="os-link" href={`/verify?t=${match.token}`} target="_blank" rel="noreferrer">Inspect signed evidence</a>
        : <span className={`os-state ${CAP[id].proof.kind === 'pending' ? 'wait' : 'todo'}`}>{CAP[id].proof.kind === 'pending' ? 'Awaiting validation' : 'No shared receipt'}</span>}</li>
    })}</ul>
  </section>
}

export function Candidates({ opps, ev }: { opps: Opportunity[]; ev: EvidenceMap }) {
  const os = useOs()
  const [notice, setNotice] = useState('')
  const [valid, setValid] = useState<boolean | null>(null)
  useEffect(() => {
    let active = true
    verifyAudit(os.s.audit).then(ok => { if (active) setValid(ok) }, () => { if (active) setValid(false) })
    return () => { active = false }
  }, [os.s.audit])
  const sharedWith = opps.filter((o) => os.s.shared[o.id])
  return <section className="os-panel" aria-labelledby="cand-h">
    <h2 id="cand-h">Learners who shared evidence with you</h2>
    <p className="os-muted">DEMO · same device · nothing sent. A learner appears only after choosing to share from the Opportunity Exchange, and disappears when they revoke. No score, no ranking: the exact evidence per requirement.</p>
    {sharedWith.length === 0 ? <p className="os-empty">No learner has shared evidence yet. Open <a href="#/exchange">the learner’s Opportunity Exchange</a> and share with an opportunity.</p>
      : sharedWith.map((o) => {
        const c = coverage(o, ev)
        return <article key={o.id} className="os-cand"><header><b>{os.s.revealed[o.id] || 'Candidate 7F3A'}</b><span>for {o.title} · {o.org}</span><span className="os-count">{c.covered} of {c.total}</span></header>
          <ul className="os-rows">{c.rows.map((r) => <li key={r.id}><span>{name(r.id)}</span><span className={`os-state ${COVER[r.state].cls}`}>{COVER[r.state].label}</span><small>{ev[r.id]?.source ?? ''}</small></li>)}</ul>
          <div className="os-chips">{(['Shortlisted', 'Invited to practical'] as const).map(decision =>
            <button key={decision} className="os-pick" disabled={valid !== true} onClick={() => void os.decide(o.id, decision).then(() => setNotice('Decision recorded.'), e => setNotice(e.message))}>{decision === 'Shortlisted' ? 'Shortlist' : 'Invite to practical'}</button>)}</div>
          <p className="c2-small">Identity not verified. A signed receipt proves the assessment record, not who took it or how they will perform on the job.</p></article>
      })}
    <p role="status">{notice}</p>
    {os.s.audit.length > 0 && <details><summary>Decision history · {valid === null ? 'checking' : valid ? 'hash chain verified' : 'verification failed'}</summary>
      <ol>{os.s.audit.map(e => <li key={e.hash}>{new Date(e.at).toLocaleString()} · Candidate {e.candidate} · {opps.find(o => o.id === e.opportunity)?.title} · {e.decision}<small className="os-hash">{e.hash}</small></li>)}</ol></details>}
  </section>
}

// ---------------------------------------------------------------- Opportunity Exchange
const KINDS = ['All', 'Job', 'Internship', 'Apprenticeship', 'Paid project', 'Sponsored cohort', 'Hackathon']

export function Exchange() {
  const os = useOs()
  const ev = useEvidence()
  const [displayName, setDisplayName] = useState(demoActive() ? 'Aarav' : '')
  const [kind, setKind] = useState('All')
  const goal = usePassport().s.goal
  const opps = opportunitiesFrom(os.reqs).filter((o) => kind === 'All' || o.kind === kind)
  const focused = routeParam('target')
  const pinned = focused ?? GOAL_OPPORTUNITY[goal ?? '']
  const ratio = (o: Opportunity) => { const c = coverage(o, ev); return c.total ? c.covered / c.total : 0 }
  // Pin the focused/goal opportunity, then order by how close the learner is to meeting it — not an arbitrary order.
  const listings = [...opps].sort((a, b) => Number(b.id === pinned) - Number(a.id === pinned) || ratio(b) - ratio(a))
  return <div className="os">
    <header className="os-intro"><div>
      <h1>Opportunities, matched on what you have shown.</h1>
      <p>Each listing comes from the organization’s own description of the work. You see exactly which requirements your evidence covers and what is missing. There is no hidden score.</p>
    </div></header>
    <GoalPanel />
    <h2 className="os-listings-h">All opportunities{pinned && GOAL_OPPORTUNITY[goal ?? ''] === pinned ? ' · your goal’s listing first' : ' · closest to ready first'}</h2>
    <div className="os-chips os-filter">{KINDS.map((k) => <button key={k} className="os-pick" aria-pressed={kind === k} onClick={() => setKind(k)}>{k}</button>)}</div>
    <div className="os-opps">{listings.map((o) => {
      const c = coverage(o, ev)
      const next = closure(o.requires).find((id) => stateOf(ev, id) !== 'evidenced' && CAP[id].proof.kind !== 'pending' && CAP[id].proof.kind !== 'in_person')
      const shared = Boolean(os.s.shared[o.id])
      const req = os.reqs.find((x) => x.id === o.reqId)
      const added = new Set(req ? addedByChange(req) : [])
      return <article key={o.id} className="os-opp">
        <header><span className="os-muted">{o.org} · {o.place}</span><span className={`os-commit c-${o.commitment}`} title={COMMITMENT[o.commitment].detail}>{COMMITMENT[o.commitment].label}</span></header>
        <h2>{o.title}</h2>
        <p className="os-muted">{o.kind} · {o.pay}{o.supervised ? ' · supervised practical required' : ''}</p>
        <div className="os-meter" role="img" aria-label={`${c.covered} of ${c.total} requirements covered by evidence`}>
          {c.rows.filter((r) => r.state !== 'in_person').map((r) => <i key={r.id} className={r.state} />)}<span>{c.covered} of {c.total}</span></div>
        {added.size > 0 && <p className="os-delta-banner">{o.org.replace(' (DEMO)', '')} recently changed this role. New: {[...added].map(name).join(', ')}.</p>}
        <ul className="os-rows">{c.rows.map((r) => <li key={r.id}><span>{name(r.id)}{added.has(r.id) && <span className="os-newtag">NEW</span>}</span><span className={`os-state ${COVER[r.state].cls}`}>{COVER[r.state].label}</span><progress max={1} value={Number(r.state === 'evidenced')} aria-label={name(r.id) + ' evidence coverage'} /></li>)}</ul>
        <p className="os-fine">{COMMITMENT[o.commitment].detail}</p>
        <div className="c2-actions">
          {next && <a className="c2-primary" href={`#/gps?intent=role&target=${o.id}`}>Plan the gap · next: {name(next)}</a>}
          {!next && <a className="c2-primary" href={`#/gps?intent=role&target=${o.id}`}>Review your pathway</a>}
          <details><summary>Sharing and identity</summary>
          <label className="os-share"><input type="checkbox" checked={shared} onChange={(e) => os.share(o.id, e.target.checked)} /> {shared ? 'Sharing my evidence (tap to revoke)' : `Share my evidence with ${o.org.replace(/ \(DEMO.*\)/, '')}`}</label>
          {shared && <div><label>Display name <input value={displayName} maxLength={80} onChange={e => setDisplayName(e.target.value)} /></label>
            <button className="os-pick" disabled={!os.s.revealed[o.id] && !displayName.trim()} onClick={() => os.reveal(o.id, os.s.revealed[o.id] ? '' : displayName)}>{os.s.revealed[o.id] ? 'Hide my name' : 'Reveal my name'}</button>
            <a href="#/demand?seat=employer">View employer seat</a></div>}</details>
        </div>
      </article>
    })}</div>
    <p className="os-fine">Coverage counts evidenced requirements. It is not a hiring probability, a candidate ranking or a promise of employment. Every organization and listing here is DEMO; sharing stays on this device. <a href="#/sp-jobs">Goal-based solar & EV job board</a></p>
  </div>
}

// ---------------------------------------------------------------- Passport summary
export function CapabilitySummary() {
  const ev = useEvidence()
  const receipts = useReceipts()
  const evidenced = Object.entries(ev).filter(([, e]) => e.state === 'evidenced')
  const review = Object.entries(ev).filter(([, e]) => e.state === 'review')
  const passedReceipts = receipts.filter((r) => r.receipt.record.passed).length
  const domains = new Set(evidenced.map(([id]) => CAP[id].domain))
  return <section className="os-panel os-summary" aria-labelledby="cap-h">
    <h2 id="cap-h">Capability evidence</h2>
    <dl className="os-kpis wide"><div><dt>Capabilities evidenced</dt><dd>{evidenced.length}</dd></div><div><dt>Signed lab receipts passed</dt><dd>{passedReceipts}</dd></div>
      <div><dt>Domains</dt><dd>{domains.size}</dd></div><div><dt>Identity</dt><dd className="os-muted">Not verified</dd></div></dl>
    {evidenced.length + review.length === 0 ? <p className="os-muted">Nothing evidenced yet. Pass an unseen task in CodeLab, DataLab, the Practical Arena or a FLUX proof check.</p>
      : <ul className="os-rows">{[...evidenced, ...review].map(([id, e]) => <li key={id}><span><b>{name(id)}</b> <small>{DOMAIN_LABEL[CAP[id].domain]}</small></span>
        <span className={`os-state ${e.state === 'evidenced' ? 'ok' : 'wait'}`}>{e.state === 'evidenced' ? e.level : 'Awaiting trainer review'}</span><small>{e.source}</small></li>)}</ul>}
    <p className="os-fine">Evidence is portable: an employer that accepts the same assessment and version can reuse it. A signature proves the assessment record is authentic, not who took it or how they will perform on the job.</p>
  </section>
}
