// Reel studio (#/reel-studio): pick a reel and a part of it, ask to explain or change it. The server's agent drafts a
// new reel in the same engine, code checks it (cues, tone, real names, layout, arithmetic) before it is shown, the
// voice is generated, and the draft plays here at once in a Remotion <Player>. Rendering an MP4 is optional.
// Drafts are labelled AI DRAFT · NOT REVIEWED; the end-card question is practice and nothing is awarded.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Player } from '@remotion/player'
import { ViralReel } from '@viral/engine/ViralReelComposition'
import { buildTimeline } from '@viral/engine/timeline'
import type { ReelData, ViralReelSpec } from '@viral/types'
import { loadViralManifest, type ViralCut, type ViralManifest } from '../motion/viralCuts'
import { Badge, Message } from './shared'
import './workspace.css'

interface Part { index: number; start: number; end: number; mood: string; text: string }
interface Stage { name: string; ms: number; done: boolean }
interface Job {
  id: string; status: 'queued' | 'drafting' | 'voicing' | 'ready' | 'failed'; baseId: string; part: number | null; mode: 'explain' | 'change'; request: string
  error: string | null; elapsedMs: number; readyMs: number | null; stages: Stage[]; usd: number; voiceNote: string | null
  attempts: { ms: number; inputTokens: number; outputTokens: number; cacheRead: number; usd: number }[]; repairs: string[][]
  spec: ViralReelSpec | null; data: ReelData | null
  render: { status: 'rendering' | 'done' | 'failed'; progress: number; ms: number | null; bundleMs: number | null; elapsedMs: number; url: string | null; bytes?: number; error?: string } | null
}
interface Status { enabled: boolean; model: string; effort: string; voice: string; busy: boolean }

const EXAMPLES = {
  explain: ['I did not get this part. Explain it slowly with a different example.', 'Why is that number the answer? Show the arithmetic step by step.'],
  change: ['Change the amounts to ₹1,200 captured and ₹450 already refunded.', 'Make the narrator explain it calmly instead of Ravi shouting.'],
}
const STAGE_LABEL: Record<string, string> = { drafting: 'Drafting the storyboard (model) + code checks', voicing: 'Voicing, beeps, SFX and lip-sync' }
const secs = (ms: number | null | undefined) => (ms == null ? '–' : `${(ms / 1000).toFixed(1)} s`)
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status}).`)
  return body as T
}

export default function ViralStudioPage() {
  const [manifest, setManifest] = useState<ViralManifest | null>()
  const [status, setStatus] = useState<Status | null>()
  const initial = new URLSearchParams(location.hash.split('?')[1] ?? '').get('reel')
  const [reelId, setReelId] = useState<string | null>(initial)
  useEffect(() => { void loadViralManifest().then(setManifest) }, [])
  useEffect(() => { call<Status>('/api/viral-studio/status').then(setStatus, () => setStatus(null)) }, [])
  const reels = manifest?.reels ?? []
  const cut = reels.find((r) => r.id === reelId) ?? reels[0]
  return <div className="cx-root"><main className="cx-content vs-page">
    <header className="vs-head">
      <p className="vs-kicker">CAPABLE · Reel studio</p>
      <h1>Ask a reel to explain itself</h1>
      <p className="vs-lede">Pick a reel and the part you want. Ask for a slower explanation or a change. A model drafts a new reel in the same 3D engine, code checks every cue, word and number before you see it, and it plays here straight away.</p>
      <div className="cx-tags">
        <Badge tone="warn">Drafts are AI-written and not reviewed</Badge><Badge>Practice only · nothing is awarded</Badge><Badge>PAYLANE DEMO</Badge>
        {status && <Badge tone="info">{status.model} · effort {status.effort} · voice: {status.voice}</Badge>}
      </div>
    </header>
    {manifest === undefined ? <Message>Loading reels…</Message> : !reels.length ? <Message error>No reels manifest. Run npm run viral:render in remotion/.</Message> : <>
      <nav className="vs-reels" aria-label="Reels">
        {reels.map((r) => <button key={r.id} className={`vs-reel ${r.id === cut?.id ? 'vs-on' : ''}`} aria-pressed={r.id === cut?.id} onClick={() => setReelId(r.id)}>
          <span className="vs-reel-course">{r.course === 'ml' ? 'ML' : 'Payments'}</span>{r.title}</button>)}
      </nav>
      {cut && <Studio key={cut.id} cut={cut} enabled={Boolean(status?.enabled)} />}
    </>}
  </main></div>
}

function Studio({ cut, enabled }: { cut: ViralCut; enabled: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  const [parts, setParts] = useState<Part[]>()
  const [part, setPart] = useState<number | null>(null)
  const [mode, setMode] = useState<'explain' | 'change'>('explain')
  const [text, setText] = useState('')
  const [jobs, setJobs] = useState<Job[]>([])
  const [error, setError] = useState('')
  useEffect(() => { call<{ parts: Part[] }>(`/api/viral-studio/reels/${cut.id}`).then((r) => setParts(r.parts), (e: Error) => setError(e.message)) }, [cut.id])
  const pick = (p: Part | null) => {
    setPart(p ? p.index : null)
    if (p && video.current) { video.current.currentTime = p.start; void video.current.play().catch(() => {}) }
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    try {
      const { id } = await call<{ id: string }>('/api/viral-studio/jobs', { method: 'POST', body: JSON.stringify({ baseId: cut.id, part, mode, request: text }) })
      setJobs((list) => [{ id } as Job, ...list])
    } catch (e) { setError((e as Error).message) }
  }
  return <section className="vs-grid">
    <div className="vs-original">
      <h2>{cut.title}</h2>
      {cut.src ? <div className="vs-frame"><video ref={video} src={cut.src} poster={cut.poster ?? undefined} controls playsInline preload="metadata">
        {cut.captions && <track kind="captions" src={cut.captions} srcLang="en" label="English" default />}</video></div>
        : <Message>This reel has not been rendered yet.</Message>}
    </div>
    <div className="vs-ask">
      <form className="cx-panel vs-form" onSubmit={submit}>
        <fieldset className="vs-modes"><legend>What do you want?</legend>
          {(['explain', 'change'] as const).map((m) => <label key={m} className={`vs-mode ${mode === m ? 'vs-on' : ''}`}>
            <input type="radio" name="vs-mode" checked={mode === m} onChange={() => setMode(m)} />{m === 'explain' ? 'Explain a part' : 'Change a part'}</label>)}
        </fieldset>
        <fieldset className="vs-parts"><legend>Which part? Click one to jump the video there.</legend>
          <button type="button" className={`vs-part ${part === null ? 'vs-on' : ''}`} onClick={() => pick(null)}><b>Whole reel</b></button>
          {parts?.map((p) => <button type="button" key={p.index} className={`vs-part ${part === p.index ? 'vs-on' : ''}`} onClick={() => pick(p)}>
            <b>{clock(p.start)}–{clock(p.end)}</b> {p.text}</button>)}
        </fieldset>
        <label className="vs-label" htmlFor="vs-request">Your question or change</label>
        <textarea id="vs-request" className="vs-text" rows={3} maxLength={400} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={EXAMPLES[mode][0]} />
        <div className="vs-examples">{EXAMPLES[mode].map((ex) => <button type="button" key={ex} className="vs-example" onClick={() => setText(ex)}>{ex}</button>)}</div>
        {!enabled && <Message error>The reel studio needs the local server with ANTHROPIC_API_KEY set.</Message>}
        {error && <Message error>{error}</Message>}
        <button className="cx-button cx-primary" disabled={!enabled || !text.trim()}>{mode === 'explain' ? 'Make an explainer reel' : 'Make the changed reel'}</button>
      </form>
      {jobs.map((job) => <JobView key={job.id} id={job.id} parts={parts ?? []} />)}
    </div>
  </section>
}

function JobView({ id, parts }: { id: string; parts: Part[] }) {
  const [job, setJob] = useState<Job>()
  const [failure, setFailure] = useState('')
  useEffect(() => {
    let live = true
    const tick = async () => {
      try {
        const next = await call<Job>(`/api/viral-studio/jobs/${id}`)
        if (!live) return
        setJob(next)
        const busy = next.status === 'queued' || next.status === 'drafting' || next.status === 'voicing' || next.render?.status === 'rendering'
        if (busy) setTimeout(tick, 700)
      } catch (e) { if (live) setFailure((e as Error).message) }
    }
    void tick()
    return () => { live = false }
  }, [id])
  const [rendering, setRendering] = useState(false)
  async function render() {
    setRendering(true)
    try {
      setJob(await call<Job>(`/api/viral-studio/jobs/${id}/render`, { method: 'POST', body: '{}' }))
      const poll = async () => {
        const next = await call<Job>(`/api/viral-studio/jobs/${id}`)
        setJob(next)
        if (next.render?.status === 'rendering') setTimeout(poll, 1000)
      }
      setTimeout(poll, 1000)
    } catch (e) { setFailure((e as Error).message) } finally { setRendering(false) }
  }
  if (failure) return <Message error>{failure}</Message>
  if (!job) return <Message>Starting…</Message>
  const asked = job.part === null ? 'the whole reel' : `part ${clock(parts[job.part]?.start ?? 0)}–${clock(parts[job.part]?.end ?? 0)}`
  return <article className="cx-panel vs-job" aria-live="polite">
    <header className="vs-job-head">
      <h3>{job.mode === 'explain' ? 'Explainer' : 'Changed reel'} · {asked}</h3>
      <span className="vs-elapsed">{job.status === 'ready' ? `ready in ${secs(job.readyMs)}` : job.status === 'failed' ? 'failed' : `${secs(job.elapsedMs)}…`}</span>
    </header>
    <p className="vs-quote">“{job.request}”</p>
    <ol className="vs-stages">
      {job.stages.map((s) => <li key={s.name} className={s.done ? 'vs-done' : 'vs-run'}><span>{STAGE_LABEL[s.name] ?? s.name}</span><b>{secs(s.ms)}</b></li>)}
      {job.status === 'ready' && <li className="vs-done"><span>Preview ready in the browser (no render needed)</span><b>{secs(job.readyMs)}</b></li>}
    </ol>
    {job.attempts.length > 0 && <p className="cx-note">Model calls: {job.attempts.map((a, i) => `#${i + 1} ${secs(a.ms)} · ${a.inputTokens + a.cacheRead} in / ${a.outputTokens} out`).join(' · ')}{job.repairs.length ? ` · ${job.repairs.length} repair round(s) after failed checks` : ''} · cost ${job.usd.toFixed(3)} USD</p>}
    {job.repairs.map((errors, i) => <details key={i} className="vs-repair"><summary>Checks sent back for repair (round {i + 1})</summary><ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul></details>)}
    {job.voiceNote && <p className="cx-note">{job.voiceNote}</p>}
    {job.error && <Message error>{job.error}</Message>}
    {job.status === 'ready' && job.spec && job.data && <Draft job={job} spec={job.spec} data={job.data} render={render} rendering={rendering} />}
  </article>
}

function Draft({ job, spec, data, render, rendering }: { job: Job; spec: ViralReelSpec; data: ReelData; render: () => void; rendering: boolean }) {
  const frames = useMemo(() => buildTimeline(spec, data.words, data.meta.speechEndSec).durationInFrames, [spec, data])
  const [choice, setChoice] = useState<number>()
  const [checked, setChecked] = useState(false)
  const draft = spec.draft
  const r = job.render
  return <div className="vs-draft">
    <div className="vs-frame vs-player">
      <Player component={ViralReel} inputProps={{ reelId: spec.id, spec, data, assetBase: '/viral-assets' }} durationInFrames={frames} fps={30}
        compositionWidth={1080} compositionHeight={1920} style={{ width: '100%', height: '100%' }} controls acknowledgeRemotionLicense autoPlay />
    </div>
    <div className="vs-draft-info">
      <div className="cx-tags"><Badge tone="warn">AI draft · not reviewed</Badge><Badge>{(frames / 30).toFixed(1)} s</Badge><Badge>{data.meta.mode === 'elevenlabs' ? 'ElevenLabs voice' : 'Dry-run voice'}</Badge>{draft && <Badge>{draft.model}</Badge>}</div>
      {draft?.notes && <p>{draft.notes}</p>}
      {draft && draft.checks.length > 0 && <details open><summary>Numbers the reel relies on</summary>
        <ul className="vs-checks">{draft.checks.map((c) => <li key={c} className={c.startsWith('✓') ? 'vs-ok' : ''}>{c.startsWith('✓') ? <><b>✓ checked by code</b> {c.slice(2)}</> : c}</li>)}</ul></details>}
      <details><summary>Script</summary><ol className="vs-script">{spec.lines.map((l, i) => <li key={i}><b>{l.speaker}</b> {l.text.replace(/\[\[BEEP:[^\]]+\]\]/g, '[BLEEP]').replace(/\[\[SAY:([^|\]]+)\|[^\]]+\]\]/g, '$1').replace(/`/g, '')}</li>)}</ol></details>
      <div className="cx-transfer">
        <h4>Pause and answer · fresh numbers</h4>
        <fieldset className="cx-fieldset" disabled={checked}><legend>{spec.transfer.question}</legend>
          {spec.transfer.options.map((o, i) => <label className="cx-check" key={o}><input type="radio" name={`vs-${spec.id}`} checked={choice === i} onChange={() => setChoice(i)} /><span>{o}</span></label>)}
        </fieldset>
        {checked ? <Message error={choice !== spec.transfer.answerIndex}>{choice === spec.transfer.answerIndex ? 'Correct. ' : `Not this time: ${spec.transfer.options[spec.transfer.answerIndex]}. `}{spec.transfer.explanation} Practice only.</Message>
          : <button className="cx-button cx-secondary" disabled={choice === undefined} onClick={() => setChecked(true)}>Check my answer</button>}
      </div>
      <div className="vs-render">
        {!r && <button className="cx-button cx-secondary" disabled={rendering} onClick={render}>Render an MP4 to share</button>}
        {r?.status === 'rendering' && <><div className="vs-bar"><i style={{ width: `${Math.round(r.progress * 100)}%` }} /></div>
          <p className="cx-note">Rendering {Math.round(r.progress * 100)}% · {secs(r.elapsedMs)}{r.bundleMs != null ? ` (bundle ${secs(r.bundleMs)})` : ' (bundling the engine…)'}</p></>}
        {r?.status === 'failed' && <Message error>Render failed: {r.error}</Message>}
        {r?.status === 'done' && r.url && <><p className="cx-note">MP4 rendered in {secs(r.ms)} (bundle {secs(r.bundleMs)}) · {((r.bytes ?? 0) / 1e6).toFixed(1)} MB</p>
          <div className="vs-frame"><video src={r.url} controls playsInline /></div><a className="cx-button cx-secondary" href={r.url} download>Download MP4</a></>}
      </div>
    </div>
  </div>
}
