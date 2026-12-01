// Reel review for mentors and administrators: the human gates of the reel engine.
//   H2  blinded benchmark: pick the best three model-drafted scripts before writers and critic scores are revealed.
//   H1/H3  exact-artifact decisions on reel variants (authored golden reels and promoted model drafts).
//   Layer C  learner outcomes with n and intervals (no learner-level data).
// Every decision here is recorded against the signed-in reviewer. Nothing is approved automatically.
import { useMemo, useState } from 'react'
import { contentHash, durationInFrames, type MotionLessonSpec } from '../motion/spec'
import type { Api } from '../platform/contract'
import { LessonPlayer, MotionVideo } from './Motion'
import { Badge, LoadState, Message, PageHeading, Panel, useAction, useRemote } from './shared'
import { ViralCutsReview } from './ViralCut'

interface Script { title: string; summary: string; seconds: number; scenes: { sceneId: string; component: string; seconds: number; shows: string; camera: string; onScreen: string[]; captions: string[] }[] }
interface Candidate { id: string; label: string; title: string; format: string; toneLevel: number; status: string; errors: string[]; script: Script | null; spec: MotionLessonSpec | null
  revealed?: { writer: string; model: string; promptVersion: string; critic: { total: number; scores: Record<string, number>; verdict: string; issues: { sceneId: string; problem: string; fix: string; severity: string }[] } | null; criticModel: string; repairs: number; usage: { inputTokens?: number; outputTokens?: number; estimatedMicrodollars?: number }; fallback: string | null } }
interface Benchmark { run: { id: string; mode: string; createdAt: string; finished: boolean } | null; voted: boolean; candidates: Candidate[]; vote: { selected: string[]; ratings: Record<string, number> } | null }
interface VariantRow { artifactHash: string; lessonId: string; familyId: string; conceptId: string; misconceptionId: string; format: string; toneLevel: number; origin: string; model: string | null
  status: string; spec: MotionLessonSpec; checks: string[]; previewReady: boolean; narrated: boolean; editorialScore: number | null
  reviews: { decision: string; reason: string; actor_kind: string; decided_at: string }[] }
interface TransferOutcome { n: number; correct: number; interval: { low: number; high: number } | null; insufficient: boolean }
interface Outcome { artifactHash: string; lessonId: string; format: string; status: string; impressions: number; completed: number; predicted: number; predictedCorrect: number; recalls: number
  transfer: TransferOutcome; delayedTransfer: TransferOutcome; correctPerMinute: number | null }

export function ReelStudio({ api }: { api: Api }) {
  const [tab, setTab] = useState<'h2' | 'variants' | 'outcomes' | 'viral'>('h2')
  return <>
    <PageHeading section="Reel engine · human gates" title="Reel review">
      Choose and approve the reels learners see. Model scores are advice; your decision is recorded against your account and the exact artifact.
    </PageHeading>
    <div className="cx-actions" role="tablist" aria-label="Reel review sections">
      {([['h2', 'H2 · Blinded scripts'], ['variants', 'H1 / H3 · Reel variants'], ['outcomes', 'Layer C · Outcomes'], ['viral', 'Viral cuts']] as const).map(([id, label]) =>
        <button key={id} role="tab" aria-selected={tab === id} className={`cx-button ${tab === id ? 'cx-primary' : 'cx-secondary'}`} onClick={() => setTab(id)}>{label}</button>)}
    </div>
    {tab === 'h2' ? <BlindBenchmark api={api} /> : tab === 'variants' ? <Variants api={api} /> : tab === 'viral' ? <ViralCutsReview /> : <Outcomes api={api} />}
  </>
}

function ScriptView({ script }: { script: Script }) {
  return <ol className="cx-script">
    {script.scenes.map((scene) => <li key={scene.sceneId}>
      <p><strong>{scene.component}</strong> · {scene.seconds}s{scene.camera !== 'none' ? ` · camera ${scene.camera}` : ''}</p>
      <p className="cx-note">{scene.shows}</p>
      {scene.onScreen.length > 0 && <ul>{scene.onScreen.map((line, i) => <li key={i}>{line}</li>)}</ul>}
      {scene.captions.length > 0 && <p><em>Captions:</em> {scene.captions.join(' / ')}</p>}
    </li>)}
  </ol>
}

function BlindBenchmark({ api }: { api: Api }) {
  const remote = useRemote<Benchmark>(api, '/mentor/reels/benchmark')
  const [selected, setSelected] = useState<string[]>([])
  const [ratings, setRatings] = useState<Record<string, number>>({})
  const [preview, setPreview] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const action = useAction()
  const data = remote.data
  if (!data) return <LoadState error={remote.error} retry={remote.reload} label="Loading the benchmark…" />
  if (!data.run) return <Message>No benchmark run yet. Run the reel factory first.</Message>
  const toggle = (id: string) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : current.length < 3 ? [...current, id] : current)
  return <>
    <Panel title={`Run ${data.run.id}`}>
      <div className="cx-tags"><Badge tone={data.run.mode === 'live' ? 'info' : 'warn'}>{data.run.mode === 'live' ? 'Live model drafts' : 'Synthetic fixture drafts'}</Badge>
        <Badge>{data.candidates.length} scripts · same fact packs</Badge>{data.voted && <Badge tone="good">Your selection is recorded</Badge>}</div>
      <p>{data.voted ? 'Writers, models and critic scores are now revealed below.' : 'Scripts are shuffled and anonymous. Writers, models and critic scores stay hidden until you submit. Rate any script from 1 to 5 and select exactly three to render.'}</p>
    </Panel>
    <div className="cx-grid cx-cards cx-bench">
      {data.candidates.map((candidate) => <Panel key={candidate.id} title={`${candidate.label} · ${candidate.title} · ${candidate.format}`}>
        <div className="cx-tags">{candidate.status === 'valid' ? <Badge tone="good">Passed deterministic checks</Badge> : <Badge tone="danger">Rejected: {candidate.status}</Badge>}
          <Badge>tone {candidate.toneLevel}</Badge>{candidate.script && <Badge>{candidate.script.seconds}s</Badge>}</div>
        {candidate.status !== 'valid' && <Message error>{candidate.errors.join(' ')}</Message>}
        {candidate.script && <><h4>{candidate.script.title}</h4><p>{candidate.script.summary}</p>
          <details><summary>Read the script</summary><ScriptView script={candidate.script} /></details></>}
        {candidate.spec && (preview === candidate.id ? <LessonPlayer spec={candidate.spec} compact />
          : <button className="cx-button cx-secondary" onClick={() => setPreview(candidate.id)}>Preview in the trusted player</button>)}
        {!data.voted && candidate.status === 'valid' && <div className="cx-row">
          <label>Rating <select value={ratings[candidate.id] ?? ''} onChange={(event) => setRatings({ ...ratings, [candidate.id]: Number(event.target.value) })}>
            <option value="">–</option>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          <label className="cx-check"><input type="checkbox" checked={selected.includes(candidate.id)} onChange={() => toggle(candidate.id)} /><span>Select for rendering</span></label>
        </div>}
        {data.vote && <p>{data.vote.selected.includes(candidate.id) ? <Badge tone="good">You selected this</Badge> : null} {data.vote.ratings[candidate.id] ? `Your rating ${data.vote.ratings[candidate.id]}/5` : ''}</p>}
        {candidate.revealed && <div className="cx-reveal">
          <p><strong>Writer</strong> {candidate.revealed.writer} · {candidate.revealed.model} · {candidate.revealed.promptVersion} · repairs {candidate.revealed.repairs}</p>
          {candidate.revealed.critic ? <><p><strong>Critic ({candidate.revealed.criticModel}, advisory)</strong> {candidate.revealed.critic.total}/100 — {candidate.revealed.critic.verdict}</p>
            <ul>{candidate.revealed.critic.issues.map((issue, i) => <li key={i}>[{issue.severity}] {issue.sceneId}: {issue.problem} Fix: {issue.fix}</li>)}</ul></> : <p>No critic score.</p>}
          {candidate.revealed.fallback && <p className="cx-note">Fallback: {candidate.revealed.fallback}</p>}
        </div>}
      </Panel>)}
    </div>
    {!data.voted && <Panel title="Submit your selection">
      <label>Notes for the writers (optional)<textarea value={note} maxLength={2000} onChange={(event) => setNote(event.target.value)} /></label>
      {action.error && <Message error>{action.error}</Message>}
      <button className="cx-button cx-primary" disabled={selected.length !== 3 || action.busy} onClick={() => void action.run(async () => {
        await api('/mentor/reels/benchmark/vote', { method: 'POST', body: { runId: data.run!.id, selected, ratings, note } })
        remote.reload()
      })}>Record my three ({selected.length}/3)</button>
    </Panel>}
  </>
}

function Variants({ api }: { api: Api }) {
  const remote = useRemote<{ items: VariantRow[] }>(api, '/mentor/reels/variants')
  if (!remote.data) return <LoadState error={remote.error} retry={remote.reload} label="Loading reel variants…" />
  return <div className="cx-grid cx-cards">{remote.data.items.map((row) => <VariantCard key={row.artifactHash} api={api} row={row} reload={remote.reload} />)}</div>
}

function VariantCard({ api, row, reload }: { api: Api; row: VariantRow; reload: () => void }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [editorialOverride, setEditorialOverride] = useState(false)
  const belowEditorialThreshold = row.editorialScore !== null && row.editorialScore < 80
  const action = useAction()
  const hashOk = useMemo(() => contentHash(row.spec) === row.artifactHash, [row])
  const decide = (decision: string) => action.run(async () => {
    await api(`/mentor/reels/variants/${row.artifactHash}/decision`, { method: 'POST', body: { decision, reason, editorialOverride } })
    setReason('')
    reload()
  })
  return <Panel title={`${row.spec.title} · ${row.format}`}>
    <div className="cx-tags">
      <Badge tone={row.status === 'approved' ? 'good' : row.status === 'pending_review' ? 'warn' : 'neutral'}>{row.status.replace('_', ' ')}</Badge>
      <Badge>{row.origin === 'authored' ? 'Authored' : `Model draft · ${row.model}`}</Badge><Badge>tone {row.toneLevel}</Badge>
      <Badge>{Math.round(durationInFrames(row.spec) / row.spec.fps)}s</Badge><Badge tone={hashOk ? 'neutral' : 'danger'}>hash {row.artifactHash.slice(0, 12)}</Badge>
    </div>
    <p>{row.spec.summary}</p>
    <p className="cx-note">{row.conceptId} · {row.misconceptionId}</p>
    {row.checks.length ? <Message error>Fails checks: {row.checks.slice(0, 4).join(' ')}</Message> : <Message>Passes the validator, fact pack, family and tone checks.</Message>}
    {open ? <LessonPlayer spec={row.spec} compact /> : <button className="cx-button cx-secondary" onClick={() => setOpen(true)}>Watch every scene and branch</button>}
    {row.previewReady && <details><summary>{row.narrated ? 'Watch narrated render' : 'Watch rendered preview'}</summary>
      <MotionVideo path={`/media/capx/reels/review/${row.artifactHash}`} title={row.spec.title} />
    </details>}
    {row.origin === 'model-draft' && !row.previewReady && <Message>Run Layer A on the rendered preview to enable H3 approval.</Message>}
    {belowEditorialThreshold && row.status !== 'approved' && <label className="cx-check">
      <input type="checkbox" checked={editorialOverride} onChange={(event) => setEditorialOverride(event.target.checked)} />
      <span>I’m making an editorial exception for this {row.editorialScore}/100 score. I’ll explain why below.</span>
    </label>}
    {row.reviews.length > 0 && <ul className="cx-note">{row.reviews.map((review, i) => <li key={i}>{review.decision} ({review.actor_kind === 'rehearsal' ? 'scripted rehearsal, not a human decision' : 'human'}) — {review.reason}</li>)}</ul>}
    <label>Reason for your decision<textarea value={reason} maxLength={belowEditorialThreshold ? 965 : 1000} onChange={(event) => setReason(event.target.value)} placeholder="What you watched and why (at least 10 characters)" /></label>
    {action.error && <Message error>{action.error}</Message>}
    <div className="cx-actions">
      <button className="cx-button cx-primary" disabled={action.busy || reason.trim().length < 10 || row.checks.length > 0
        || row.status === 'approved' || (row.origin === 'model-draft' && !row.previewReady) || (belowEditorialThreshold && !editorialOverride)} onClick={() => void decide('approved')}>Approve this exact reel</button>
      <button className="cx-button cx-secondary" disabled={action.busy || reason.trim().length < 10} onClick={() => void decide('changes_requested')}>Request changes</button>
      <button className="cx-button cx-secondary" disabled={action.busy || reason.trim().length < 10 || row.status === 'retired'} onClick={() => void decide('retired')}>Retire</button>
    </div>
  </Panel>
}

function Outcomes({ api }: { api: Api }) {
  const remote = useRemote<{ policyVersion: string; minN: number; items: Outcome[] }>(api, '/admin/reels/outcomes')
  if (!remote.data) return <LoadState error={remote.error} retry={remote.reload} label="Loading outcomes…" />
  const pct = (value: number) => `${Math.round(value * 100)}%`
  function transferSummary(result: TransferOutcome) {
    const interval = result.interval ? ` · ${pct(result.interval.low)}–${pct(result.interval.high)}` : ''
    return `${result.correct}/${result.n}${interval}${result.insufficient ? ' · insufficient data' : ''}`
  }
  return <Panel title="Learner outcomes per variant">
    <p>Learning is measured by a fresh-number transfer problem answered after the reel, not by watch time. Below n = {remote.data.minN} the result is marked insufficient. Delayed retention needs real elapsed time and is never estimated.</p>
    <div className="cx-table-wrap"><table className="cx-table">
      <thead><tr><th>Reel</th><th>Status</th><th>Shown</th><th>Finished</th><th>Predicted right</th><th>Recall linked</th><th>Immediate (95% Wilson)</th><th>Next day (95% Wilson)</th><th>Correct per minute</th></tr></thead>
      <tbody>{remote.data.items.map((row) => <tr key={row.artifactHash}>
        <td>{row.lessonId} <span className="cx-note">({row.format})</span></td><td>{row.status}</td><td>{row.impressions}</td><td>{row.completed}</td>
        <td>{row.predictedCorrect}/{row.predicted}</td><td>{row.recalls}</td>
        <td>{transferSummary(row.transfer)}</td>
        <td>{transferSummary(row.delayedTransfer)}</td>
        <td>{row.correctPerMinute ?? '—'}</td>
      </tr>)}</tbody>
    </table></div>
    <p className="cx-note">Policy {remote.data.policyVersion}. Aggregates only; no learner-level data is shown.</p>
  </Panel>
}

export default ReelStudio
