// The hiring workspace for ANY job post, driven by the real CAPX pipeline (through the demo bridge). Nothing here is hardcoded to
// payments: the requirements, curriculum, resources and assessment draft all come from the post. Each gate is a real gate
// decision recorded in the pipeline; the person clicking is the DEMO employer / mentor on this device.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useEvidence } from '../os/store'
import { CAP } from '../os/taxonomy'
import { CapabilityGraph } from '../os/ui/CapabilityGraph'
import { demo, pipelineUp, setLiveRole, useLiveRole, type LiveRole } from './live'
import type { Post } from './state'

const capTitle = (id: string) => CAP[id]?.title ?? id
const demoName = (org: string) => (/\(DEMO\)/i.test(org) ? org : `${org} (DEMO)`)
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.')

interface Req { id: string; alias: string; label?: string; quote: string; status: string; priority: string; capabilityId: string | null; reason?: string }
interface RoleDto { id: string; version: number; status: string; title: string; companyName: string; requirements: Req[]; capabilityIds: string[]; tasks?: string[] }
interface GateDto { id: string; kind: string; status: string; version: number; applicable?: boolean; summary?: string; reviewPayload: Record<string, any> } // eslint-disable-line @typescript-eslint/no-explicit-any
interface Evaluation { resourceId: string; points: number; rationale: string[]; resource?: { title?: string; creatorName?: string; canonicalUrl?: string; minutes?: number; media?: { videoId?: string } } }
interface Job { id: string; roleId: string; status: string; version: number; stage: string }

const useRole = (live: LiveRole | null) => {
  const [role, setRole] = useState<RoleDto | null>(null)
  const [err, setErr] = useState('')
  const reload = useCallback(async () => {
    if (!live) return
    try { setRole(await demo<RoleDto>('employer', 'GET', `/employer/roles/${live.id}`)); setErr('') } catch (e) { setErr(msg(e)) }
  }, [live])
  useEffect(() => { void reload() }, [reload])
  return { role, err, reload }
}
const gatesOf = async (roleId: string) => ((await demo<{ items: GateDto[] }>('admin', 'GET', '/admin/gates?limit=100')).items).filter((g) => g.id.startsWith(`${roleId}:`))
const jobOf = async (roleId: string) => ((await demo<{ items: Job[] }>('admin', 'GET', '/admin/pipelines?limit=50')).items).find((j) => j.roleId === roleId)
const pipeId = (roleId: string) => encodeURIComponent(`pipeline:${roleId}:1`)

function Status({ busy, error, note }: { busy?: string; error?: string; note?: string }) {
  return <>{busy && <p role="status" className="pl-busy">⏳ {busy}</p>}{error && <p role="alert" className="pl-bad">{error}</p>}{note && <p className="pl-fine">{note}</p>}</>
}
function NeedRole({ children }: { children?: ReactNode }) {
  return <p className="pl-banner">{children ?? <>Create the role first. <a href="#/paylane-hire?step=post">Go to “Post the role” →</a></>}</p>
}

// ---------------------------------------------------------------- 1. post
export function LiveCreate({ post }: { post: Post }) {
  const live = useLiveRole()
  const [up, setUp] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { void pipelineUp().then(setUp) }, [])
  const same = live && live.sourceText.trim() === post.text.trim()
  const create = async () => {
    setBusy(true); setError('')
    try {
      const role = await demo<RoleDto>('employer', 'POST', '/employer/roles', { title: post.role.trim(), companyName: demoName(post.org.trim()), sourceText: post.text })
      setLiveRole({ id: role.id, version: role.version, sourceText: post.text, title: role.title, org: role.companyName })
      location.hash = '#/paylane-hire?step=review'
    } catch (e) { setError(msg(e)) } finally { setBusy(false) }
  }
  return <div className="pl-live">
    <p><b>A new role.</b> Nothing below is prepared: the live pipeline reads this post, writes the curriculum with AI, finds resources on YouTube and article sites, and publishes a course once the review gates pass. You watch each stage happen.</p>
    {up === false && <p className="pl-banner" role="alert">The live pipeline isn’t running. Start it with <code>npm run demo:live --prefix app</code> (docs/DEMO_PAYLANE.md → Any role, live), then reload.</p>}
    <div className="pl-row">
      <button className="fx-cta in" disabled={busy || up === false || !post.text.trim() || !post.role.trim() || !post.org.trim()} onClick={() => void create()}>{busy ? 'Compiling…' : same ? 'Create a new role from this post' : 'Compile with the live pipeline'}</button>
      {same && <a className="fx-btn ghost" href="#/paylane-hire?step=review">Continue with the role you created →</a>}
    </div>
    {live && !same && <p className="pl-fine">You changed the post since you created “{live.title}”. Create a new role to use the new text.</p>}
    <Status error={error} />
  </div>
}

// ---------------------------------------------------------------- 2–5
export function HireLive({ step }: { step: 'review' | 'curriculum' | 'resources' | 'assessment' }) {
  const live = useLiveRole()
  const { role, err, reload } = useRole(live)
  if (!live) return <NeedRole />
  if (err) return <NeedRole>{err} <a href="#/paylane-hire?step=post">Create the role again →</a></NeedRole>
  if (!role) return <p role="status" className="os-muted">Loading the role…</p>
  return <>
    {step === 'review' && <Review role={role} reload={reload} />}
    {step === 'curriculum' && <Curriculum role={role} />}
    {step === 'resources' && <Resources role={role} />}
    {step === 'assessment' && <Assessment role={role} />}
  </>
}

function Review({ role, reload }: { role: RoleDto; reload: () => Promise<void> }) {
  const ev = useEvidence()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const confirmed = role.status !== 'draft'
  const mapped = role.requirements.filter((r) => r.status === 'mapped')
  const waiting = role.requirements.filter((r) => r.status !== 'mapped')
  const confirm = async () => {
    setBusy(true); setError('')
    try { await demo('employer', 'POST', `/employer/roles/${role.id}/confirm`, { expectedVersion: role.version }); await reload() } catch (e) { setError(msg(e)) } finally { setBusy(false) }
  }
  return <>
    <h2 className="sp-h2">Check what CAPABLE understood · {role.title}</h2>
    <p>{mapped.length} of {role.requirements.length} requirements map to skills in the shared graph. Each one is tied to an exact phrase from your post.</p>
    <table className="pl-table"><thead><tr><th>Requirement</th><th>Your words</th><th>Becomes</th><th>Priority</th></tr></thead>
      <tbody>{role.requirements.map((r) => <tr key={r.id}><td>{r.label ?? r.alias}</td><td>“{r.quote.length > 110 ? r.quote.slice(0, 110) + '…' : r.quote}”</td>
        <td>{r.capabilityId ? <span className="os-state ok">{capTitle(r.capabilityId)}</span> : <span className="os-state wait" title={r.reason}>awaiting validation</span>}</td><td>{r.priority}</td></tr>)}</tbody></table>
    {waiting.length > 0 && <p className="pl-fine">Awaiting validation: {waiting.map((w) => w.label ?? w.alias).join(', ')}. The graph has no skill for these yet. A reviewer adds one before anything can be learned or proven; AI never invents it.</p>}
    <h3>The map, with the prerequisites nobody wrote down</h3>
    <CapabilityGraph ordered={role.capabilityIds} before={role.capabilityIds} evidence={ev} />
    <p className="pl-fine">{role.capabilityIds.filter((c) => CAP[c]?.proof.kind === 'pending').map(capTitle).join(', ') || 'Every skill'} {role.capabilityIds.some((c) => CAP[c]?.proof.kind === 'pending') ? 'have no validated test yet: learners can study them, but CAPABLE cannot award them.' : 'has a validated test.'}</p>
    <div className={`pl-gate ${confirmed ? 'ok' : ''}`}><div><b>G1 · Employer (DEMO)</b><span>Confirms the compiled requirements and the capability map</span></div>
      {confirmed ? <p className="pl-fine">✓ Confirmed. The pipeline can now build the curriculum.</p> : <button className="fx-cta in" disabled={busy || !mapped.length} onClick={() => void confirm()}>{busy ? 'Confirming…' : 'Confirm these requirements (G1)'}</button>}
      <Status error={error} note="A real gate in the pipeline, recorded for the DEMO employer on this device." /></div>
  </>
}

function Curriculum({ role }: { role: RoleDto }) {
  const [gates, setGates] = useState<GateDto[]>([])
  const [log, setLog] = useState<string[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [critic, setCritic] = useState<{ verdict?: string; findings?: { text?: string; message?: string }[] } | null>(null)
  const [spent, setSpent] = useState('')
  const refresh = useCallback(async () => {
    try {
      const g = await gatesOf(role.id); setGates(g)
      if (g.length) {
        const st = await demo<{ items: { stage: string; output?: { output?: { verdict?: string; findings?: unknown[] } }[] }[] }>('admin', 'GET', `/admin/pipelines/${pipeId(role.id)}/stages`)
        const a3 = st.items.find((x) => x.stage === 'A3')?.output?.[0]?.output
        if (a3) setCritic(a3 as never)
      }
    } catch (e) { setError(msg(e)) }
  }, [role.id])
  useEffect(() => { void refresh() }, [refresh])
  const g2 = gates.find((g) => g.kind === 'G2')
  const modules = (g2?.reviewPayload.modules ?? []) as { id: string; title: string; level: string; units: { id: string; title: string; objectives?: string[] }[] }[]
  const say = (t: string) => setLog((l) => [...l, t])
  async function generate() {
    setError(''); setLog([])
    try {
      setBusy('Queueing the pipeline…')
      let job = await jobOf(role.id)
      if (!job) { await demo('employer', 'POST', `/employer/roles/${role.id}/generate`, { expectedVersion: role.version }); job = await jobOf(role.id) }
      if (job && ['queued', 'failed', 'running'].includes(job.status)) { setBusy('Compiling the curriculum outline…'); await demo('admin', 'POST', `/admin/pipelines/${pipeId(role.id)}/action`, { action: 'run', expectedVersion: job.version }); say('Outline stage done') }
      for (let i = 1; i <= 5; i++) {
        setBusy(`Writing the curriculum with Gemini (attempt ${i})… this takes a minute or two`)
        if (i > 1) await demo('admin', 'POST', `/admin/pipelines/${pipeId(role.id)}/ai-stages/reset`, { stage: 'A2' })
        const r = await demo<{ outcomes: { stage: string; status: string }[] }>('admin', 'POST', `/admin/pipelines/${pipeId(role.id)}/ai-stages`, {})
        say(`Attempt ${i}: ${r.outcomes.map((o) => `${o.stage} ${o.status}`).join(' · ')}`)
        if (r.outcomes.find((o) => o.stage === 'A2')?.status === 'succeeded') break
        say('A check rejected the draft (for example a missing citation or a too-short explanation). Retrying; parts that passed are kept.')
      }
      const b = await demo<{ todayCommittedMicrodollars?: number }>('admin', 'GET', '/admin/budget')
      setSpent(`AI spend today: $${((b.todayCommittedMicrodollars ?? 0) / 1e6).toFixed(2)} (capped by the budget ledger)`)
      await refresh()
    } catch (e) { setError(msg(e)) } finally { setBusy('') }
  }
  async function approve() {
    if (!g2) return
    setBusy('Recording the mentor’s decision…'); setError('')
    try { await demo('admin', 'POST', `/admin/gates/${encodeURIComponent(g2.id)}/decision`, { expectedVersion: g2.version, decision: 'approved', comment: 'Approved in the hiring workspace (DEMO mentor).', acceptedAi: [{ stage: 'A2', index: 0 }] }); await refresh() }
    catch (e) { setError(msg(e)) } finally { setBusy('') }
  }
  if (role.status === 'draft') return <NeedRole>Confirm the requirements first. <a href="#/paylane-hire?step=review">Requirements →</a></NeedRole>
  return <>
    <h2 className="sp-h2">The curriculum for {role.title}</h2>
    {!g2 && <><p>Gemini will draft modules, units, worked examples and recall questions from the requirements. Code then checks every draft (measurable objectives, no unverifiable citations, no credentials in examples). Nothing is shown to learners until a mentor approves it.</p>
      <button className="fx-cta in" disabled={!!busy} onClick={() => void generate()}>{busy ? 'Working…' : 'Generate the curriculum (live AI)'}</button></>}
    <Status busy={busy} error={error} note={spent} />
    {log.length > 0 && <ul className="pl-notes">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>}
    {g2 && <div className="pl-two">
      <div><h3>{modules.reduce((a, m) => a + m.units.length, 0)} units in {modules.length} modules</h3>
        {modules.map((m) => <div key={m.id}><h4>{m.title} <small className="pl-credit">· {m.level}</small></h4>
          <ol className="pl-modlist">{m.units.map((u) => <li key={u.id}><a><b>{u.title}</b><span>{(u.objectives ?? [])[0] ?? ''}</span></a></li>)}</ol></div>)}</div>
      <div><h3>Review</h3>
        <ul className="pl-checks"><li className="ok"><b>✓ Every draft passed the validators</b><span>Measurable objectives, verifiable citations, no credential-like values</span></li>
          <li className={critic?.verdict === 'ready_for_human_review' ? 'ok' : 'bad'}><b>{critic?.verdict === 'ready_for_human_review' ? '✓' : '·'} AI critic: {critic?.verdict?.replace(/_/g, ' ') ?? 'pending'}</b><span>{critic?.findings?.length ? `${critic.findings.length} finding(s) for the mentor` : 'No findings. Advisory only; the mentor decides.'}</span></li>
          <li className="ok"><b>✓ Skills with no validated test are study-only</b><span>{role.capabilityIds.filter((c) => CAP[c]?.proof.kind === 'pending').length} of {role.capabilityIds.length} here</span></li></ul>
        <div className={`pl-gate ${g2.status === 'approved' ? 'ok' : ''}`}><div><b>G2 · Mentor (DEMO)</b><span>Approves the curriculum outline written by AI</span></div>
          {g2.status === 'approved' ? <p className="pl-fine">✓ Approved. Resources can now be chosen.</p> : <button className="fx-cta in" disabled={!!busy} onClick={() => void approve()}>Approve the curriculum (G2)</button>}</div></div></div>}
  </>
}

function Resources({ role }: { role: RoleDto }) {
  const [gates, setGates] = useState<GateDto[]>([])
  const [evals, setEvals] = useState<Record<string, Evaluation[]>>({})
  const [picks, setPicks] = useState<Record<string, string | null>>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [report, setReport] = useState('')
  const course = `course-${role.id}`
  const g2 = gates.find((g) => g.kind === 'G2'), g3 = gates.find((g) => g.kind === 'G3')
  const units = ((g2?.reviewPayload.modules ?? []) as { units: { id: string; title: string }[] }[]).flatMap((m) => m.units).filter((u) => !u.id.endsWith('-unit-capstone'))
  const load = useCallback(async () => {
    try {
      const g = await gatesOf(role.id); setGates(g)
      const gm = g.find((x) => x.kind === 'G2')
      const us = ((gm?.reviewPayload.modules ?? []) as { units: { id: string }[] }[]).flatMap((m) => m.units).filter((u) => !u.id.endsWith('-unit-capstone'))
      const next: Record<string, Evaluation[]> = {}
      for (const u of us) next[u.id] = (await demo<{ items: Evaluation[] }>('admin', 'GET', `/admin/resources/evaluations?courseId=${course}&courseVersion=1&unitId=${encodeURIComponent(u.id)}`)).items.sort((a, b) => b.points - a.points)
      setEvals(next)
      setPicks((p) => Object.fromEntries(us.map((u) => [u.id, u.id in p ? p[u.id] : next[u.id][0]?.resourceId ?? null])))
    } catch (e) { setError(msg(e)) }
  }, [role.id, course])
  useEffect(() => { void load() }, [load])
  async function discover() {
    setError('')
    try {
      const tally: Record<string, { status: string; count: number }> = {}
      for (let i = 0; i < units.length; i++) {
        setBusy(`Searching YouTube and article sources… ${i + 1} of ${units.length}: ${units[i].title}`)
        const r = await demo<{ sources?: { source: string; status: string; metadataCount?: number }[] }>('admin', 'POST', '/admin/resources/discover', { courseId: course, unitId: units[i].id, courseVersion: 1 })
        for (const x of r.sources ?? []) tally[x.source] = { status: x.status, count: (tally[x.source]?.count ?? 0) + (x.metadataCount ?? 0) }
      }
      setReport(Object.entries(tally).map(([k, v]) => `${k}: ${v.count} found${v.status === 'ok' ? '' : ` (${v.status.replace(/_/g, ' ')})`}`).join(' · '))
      await load()
    } catch (e) { setError(msg(e)) } finally { setBusy('') }
  }
  async function approve() {
    if (!g3) return
    setError('')
    try {
      for (const u of units) {
        const resourceId = picks[u.id]
        if (!resourceId) continue
        setBusy(`Placing the mentor’s choice for ${u.title}…`)
        const gv = (await gatesOf(role.id)).find((x) => x.kind === 'G3')!.version
        await demo('admin', 'POST', '/admin/resources/select', { courseId: course, courseVersion: 1, unitId: u.id, resourceId, expectedVersion: gv })
      }
      setBusy('Recording the mentor’s decision…')
      const fresh = (await gatesOf(role.id)).find((x) => x.kind === 'G3')!
      await demo('admin', 'POST', `/admin/gates/${encodeURIComponent(fresh.id)}/decision`, { expectedVersion: fresh.version, decision: 'approved', comment: 'Resources chosen in the hiring workspace (DEMO mentor).' })
      await load()
    } catch (e) { setError(msg(e)) } finally { setBusy('') }
  }
  if (!g2) return <NeedRole>Generate and approve the curriculum first. <a href="#/paylane-hire?step=curriculum">Curriculum →</a></NeedRole>
  const found = units.some((u) => (evals[u.id] ?? []).length)
  const searched = found || !!report
  return <>
    <h2 className="sp-h2">Resources for each unit</h2>
    <p>The Source Scouts search YouTube, DEV, Hashnode and freeCodeCamp from each unit’s own skill, then score every candidate on a deterministic 100-point rubric. The scorer can’t judge everything (for instance it cannot tell which programming language a video uses), so the mentor chooses.</p>
    {!found && <button className="fx-cta in" disabled={!!busy || g2.status !== 'approved'} onClick={() => void discover()}>{busy ? 'Searching…' : report ? 'Search again' : 'Find resources (live)'}</button>}
    {report && <p className="pl-fine">Source Scouts: {report}.{!found && ' Nothing came back, so units keep their written lessons and no video. Sources marked “network disabled” are switched off in this server’s configuration (CAPX_SOURCES_LIVE).'}</p>}
    {g2.status !== 'approved' && <p className="pl-fine">Approve G2 first.</p>}
    <Status busy={busy} error={error} />
    {found && units.map((u) => <fieldset key={u.id} className="pl-pick" disabled={g3?.status === 'approved'}><legend>{u.title}</legend>
      {(evals[u.id] ?? []).map((e) => <label key={e.resourceId}><input type="radio" name={u.id} checked={picks[u.id] === e.resourceId} onChange={() => setPicks({ ...picks, [u.id]: e.resourceId })} />
        <span><b>{e.resource?.title ?? e.resourceId}</b> <small>{e.resource?.creatorName} · <b title={e.rationale.join('\n')}>{e.points}/100</b></small></span></label>)}
      <label><input type="radio" name={u.id} checked={picks[u.id] === null} onChange={() => setPicks({ ...picks, [u.id]: null })} /> <span>None of these — leave this unit without a video</span></label></fieldset>)}
    {searched && <div className={`pl-gate ${g3?.status === 'approved' ? 'ok' : ''}`}><div><b>G3 · Mentor (DEMO)</b><span>Approves the chosen resources. Only these appear to learners, with the creator credited.</span></div>
      {g3?.status === 'approved' ? <p className="pl-fine">✓ Approved and placed in the course.</p> : <button className="fx-cta in" disabled={!!busy || !g3} onClick={() => void approve()}>{found ? 'Approve these resources (G3)' : 'Approve without external resources (G3)'}</button>}</div>}
  </>
}

function Assessment({ role }: { role: RoleDto }) {
  const [gates, setGates] = useState<GateDto[]>([])
  const [job, setJob] = useState<Job | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(async () => { try { setGates(await gatesOf(role.id)); setJob((await jobOf(role.id)) ?? null) } catch (e) { setError(msg(e)) } }, [role.id])
  useEffect(() => { void load() }, [load])
  const g3 = gates.find((g) => g.kind === 'G3'), g4 = gates.find((g) => g.kind === 'G4'), g5 = gates.find((g) => g.kind === 'G5')
  const media = (g4?.reviewPayload.resources ?? []) as { id: string; title?: string; lane?: string }[]
  const g4Open = !!g4 && g4.applicable !== false && g4.status !== 'approved'
  async function approveG4() {
    if (!g4) return
    setBusy(true); setError('')
    try { await demo('admin', 'POST', `/admin/gates/${encodeURIComponent(g4.id)}/decision`, { expectedVersion: g4.version, decision: 'approved', comment: 'Media reviewed in the hiring workspace (DEMO mentor).' }); await load() } catch (e) { setError(msg(e)) } finally { setBusy(false) }
  }
  const draft = g5?.reviewPayload.aiProposals?.A10?.items?.[0]?.output?.family as { title?: string; scenario?: string; rubric?: { criterion: string; evidence: string }[]; failureModes?: string[] } | undefined
  const published = job?.status === 'published'
  async function publish() {
    if (!job) return
    setBusy(true); setError('')
    try { await demo('admin', 'POST', `/admin/pipelines/${pipeId(role.id)}/action`, { action: 'publish', expectedVersion: job.version }); await load() } catch (e) { setError(msg(e)) } finally { setBusy(false) }
  }
  return <>
    <h2 className="sp-h2">Assessment and publishing</h2>
    {draft ? <div className="pl-live"><p><b>AI-drafted assessment family:</b> {draft.title}</p><p>{draft.scenario}</p>
      <ul className="pl-notes">{(draft.rubric ?? []).map((r) => <li key={r.criterion}><b>{r.criterion}:</b> {r.evidence}</li>)}</ul>
      <p className="pl-fine">A draft only. It is never registered as a test: that needs an expert, oracle tests and an independent review (G5). So these skills stay <b>study only</b>, and the certificate will not list them as evidenced.</p></div>
      : <p className="os-muted">No assessment draft was produced.</p>}
    {g4 && g4.applicable !== false ? <div className={`pl-gate ${g4.status === 'approved' ? 'ok' : ''}`}><div><b>G4 · Mentor (DEMO)</b><span>Reviews explainer media attached to this course</span></div>
      {media.length > 0 ? <ul className="pl-notes">{media.map((m) => <li key={m.id}>{m.title ?? m.id} <small className="pl-credit">· {m.lane}</small></li>)}</ul> : <p className="pl-fine">No media attached.</p>}
      {g4.status === 'approved' ? <p className="pl-fine">✓ Approved.</p> : <button className="fx-cta in" disabled={busy} onClick={() => void approveG4()}>Approve the media (G4)</button>}</div>
      : <p className="pl-fine">Explainer media (G4): none applies to this role. Motion lessons need a deterministic simulator, which this subject doesn’t have yet.</p>}
    <div className={`pl-gate ${published ? 'ok' : ''}`}><div><b>Publish the course</b><span>Makes the approved course visible to learners</span></div>
      {published ? <p className="pl-fine">✓ Published.</p> : <button className="fx-cta in" disabled={busy || g3?.status !== 'approved' || g4Open} onClick={() => void publish()}>{busy ? 'Publishing…' : 'Publish the course'}</button>}
      {!published && g3?.status !== 'approved' && <p className="pl-fine">Approve the resources (G3) first.</p>}{!published && g4Open && <p className="pl-fine">Approve the media (G4) first.</p>}<Status error={error} /></div>
    {published && <div className="pl-row"><a className="fx-cta in" href={`#/paylane-course?role=${role.id}`}>Open it as a learner →</a></div>}
  </>
}
