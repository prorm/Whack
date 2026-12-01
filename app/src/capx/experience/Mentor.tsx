import { useState } from 'react'
import type { Api, GateDTO } from '../platform/contract'
import { AiGateReview, type AiSelection } from './AiReview'
import { Badge, LoadState, Message, PageHeading, Panel, stamp, useAction, useRemote } from './shared'
import { CommunityModeration } from './Community'
import { TopicClipStudio } from './TopicClips'
import { BeaconAssignmentQueue } from './BeaconAssignment'

interface Report {
  id: string
  digest: string
  expectedVersion: number
  learnerName: string
  report: string
  issuedAt: string
  criteria: { id: string; label: string }[]
  capabilityIds: string[]
  viva: { transcript: string; digest: string } | null
  outcomes: { id: string; passed: boolean }[]
}

function ReviewForm({ api, record, onSaved }: { api: Api; record: Report; onSaved: () => void }) {
  const [checklist, setChecklist] = useState<Record<string, boolean>>({})
  const [comment, setComment] = useState('')
  const action = useAction()
  const canApprove = record.criteria.every(({ id }) => checklist[id])
  function decide(decision: string) {
    void action.run(async () => {
      await api(`/mentor/reports/${record.id}/decision`, { method: 'POST', body: {
        expectedVersion: record.expectedVersion, digest: record.digest, checklist, comment, decision,
      } })
      onSaved()
    })
  }
  return <Panel title={record.learnerName}>
    <div className="cx-tags"><Badge tone="good">System assessed</Badge><Badge tone="warn">Review pending</Badge></div>
    <p>Submitted {stamp(record.issuedAt)}</p>
    <h3>Practice incident report</h3>
    <blockquote className="cx-quote">{record.report}</blockquote>
    <h3>Unseen assessment</h3>
    <ul className="cx-list">{record.outcomes.map((item) => <li key={item.id}>{item.id}
      <Badge tone={item.passed ? 'good' : 'warn'}>{item.passed ? 'Passed' : 'Review needed'}</Badge></li>)}</ul>
    {record.viva && <details><summary>Viva explanation</summary><blockquote className="cx-quote">{record.viva.transcript}</blockquote></details>}
    <details><summary>Attempt digest</summary><pre>{record.digest}</pre></details>
    <fieldset className="cx-fieldset"><legend>Review rubric</legend>
      {record.criteria.map(({ id, label }) => <label className="cx-check" key={id}><input type="checkbox" checked={!!checklist[id]}
        onChange={(e) => setChecklist({ ...checklist, [id]: e.target.checked })} /><span>{label}</span></label>)}
    </fieldset>
    <label className="cx-field">Feedback<textarea value={comment} maxLength={1200} onChange={(e) => setComment(e.target.value)} /></label>
    {action.error && <Message error>{action.error}</Message>}
    <div className="cx-actions">
      <button className="cx-button cx-primary" disabled={!canApprove || action.busy} onClick={() => decide('approved')}>Approve and sign review</button>
      <button className="cx-button cx-secondary" disabled={!comment.trim() || action.busy} onClick={() => decide('changes_requested')}>Request changes</button>
      <button className="cx-button cx-secondary" disabled={!comment.trim() || action.busy} onClick={() => decide('rejected')}>Reject review</button>
    </div>
  </Panel>
}

function reviewRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((row): row is Record<string, unknown> => row !== null && typeof row === 'object' && !Array.isArray(row)) : []
}
const reviewText = (value: unknown) => typeof value === 'string' ? value : ''

function GateMaterials({ gate }: { gate: GateDTO }) {
  const data = gate.reviewPayload as Record<string, unknown> | null
  const modules = reviewRecords(data?.modules)
  const resources = reviewRecords(data?.resources)
  const checkpoints = reviewRecords(data?.checkpoints)
  const references = reviewRecords(data?.references)
  const assignment = data?.assignment as { title: string; rubric: string[] } | undefined
  if (!modules.length && !resources.length && !checkpoints.length && !references.length) return null
  return <details className="cx-gate-baseline">
    <summary>Review materials</summary>
    {modules.map((module, index) => <section key={index}>
      <h4>{reviewText(module.title)}</h4>
      <ul className="cx-ai-lines">{reviewRecords(module.units).map((unit, index) => <li key={index}>
        <strong>{reviewText(unit.title)}</strong>{typeof unit.effortMinutes === 'number' && ` · ${unit.effortMinutes} min`}
        {Array.isArray(unit.objectives) && <ul className="cx-ai-lines">{unit.objectives.map((objective, index) => <li key={index}>{reviewText(objective)}</li>)}</ul>}
      </li>)}</ul>
    </section>)}
    {resources.length > 0 && <section><h4>Resource attribution</h4>
      <ul className="cx-ai-lines">{resources.map((resource, index) => <li key={index}>
        <strong>{reviewText(resource.title)}</strong><p>{[reviewText(resource.creatorName), reviewText(resource.provenance)].filter(Boolean).join(' · ')}</p>
      </li>)}</ul>
    </section>}
    {checkpoints.length > 0 && <section><h4>Recall prompts</h4>
      <ul className="cx-ai-lines">{checkpoints.flatMap((checkpoint, group) => reviewRecords(checkpoint.items).map((item, index) => <li key={`${group}-${index}`}>{reviewText(item.prompt)}</li>))}</ul>
    </section>}
    {references.length > 0 && <section><h4>Approved assessment references</h4>
      <ul className="cx-ai-lines">{references.map((reference, index) => <li key={index}>{reviewText(reference.blueprintId ?? reference.assessmentId)} · v{String(reference.version ?? reference.assessmentVersion ?? '')}</li>)}</ul>
    </section>}
    {assignment && <section><h4>{assignment.title}</h4><ul>{assignment.rubric.map(item => <li key={item}>{item}</li>)}</ul></section>}
  </details>
}

function GateDecision({ api, gate, onSaved, onChanged }: { api: Api; gate: GateDTO; onSaved: () => void; onChanged: () => void }) {
  const action = useAction()
  const [comment, setComment] = useState('')
  const [acceptedAi, setAcceptedAi] = useState<AiSelection[]>([])
  function decide(decision: string) {
    void action.run(async () => {
      await api(`/mentor/gates/${encodeURIComponent(gate.id)}/decision`, { method: 'POST', body: {
        decision, expectedVersion: gate.version, comment: comment.trim(),
        ...(decision === 'approved' && acceptedAi.length ? { acceptedAi } : {}),
      } })
      onSaved()
    })
  }
  return <section className="cx-gate-inspector" aria-label="Selected publication gate">
    <div className="cx-tags"><Badge tone="info">{gate.kind}</Badge><Badge>Review version {gate.version}</Badge>
      {gate.roleVersion && <Badge>Role version {gate.roleVersion}</Badge>}</div>
    <h3>{gate.title}</h3>
    <p>{gate.summary}</p>
    <GateMaterials gate={gate} />
    {gate.kind === 'G3' && gate.roleVersion && <TopicClipStudio api={api} payload={gate.reviewPayload}
      courseVersion={gate.roleVersion} gateVersion={gate.version} onChanged={onChanged} />}
    <AiGateReview payload={gate.reviewPayload} selections={acceptedAi} setSelections={setAcceptedAi} disabled={action.busy} />
    <label className="cx-field">Decision notes<textarea maxLength={800} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
    {action.error && <Message error>{action.error}</Message>}
    <div className="cx-actions">{(['approved', 'changes_requested', 'rejected'] as const).map((decision) =>
      <button type="button" className={`cx-button ${decision === 'approved' ? 'cx-primary' : 'cx-secondary'}`} key={decision} disabled={action.busy || !comment.trim()}
        onClick={() => decide(decision)}>{decision.replaceAll('_', ' ')}</button>)}</div>
  </section>
}

function Gates({ api }: { api: Api }) {
  const loaded = useRemote<{ items: GateDTO[] }>(api, '/mentor/gates')
  const [selected, setSelected] = useState('')
  const [saved, setSaved] = useState(false)
  const gate = loaded.data?.items.find(({ id }) => id === selected)
  if (!loaded.data) return <LoadState error={loaded.error} retry={loaded.reload} label="Loading publication gates…" />
  if (!loaded.data.items.length) return <Panel title="No publication gates assigned">
    {saved && <Message>Review decision recorded.</Message>}<p>New assignments will appear here.</p>
  </Panel>
  return <Panel title="Assigned publication gates">
    {saved && <Message>Review decision recorded.</Message>}
    <label className="cx-field">Select a gate<select value={selected} onChange={(e) => { setSelected(e.target.value); setSaved(false) }}><option value="">Select a gate</option>
      {loaded.data.items.map((item) => <option key={item.id} value={item.id}>{item.kind} · {item.title}</option>)}</select></label>
    {gate && <GateDecision key={gate.id} api={api} gate={gate} onChanged={loaded.reload}
      onSaved={() => { setSelected(''); setSaved(true); loaded.reload() }} />}
  </Panel>
}

export function Mentor({ api }: { api: Api }) {
  const queue = useRemote<{ items: Report[] }>(api, '/mentor/queue')
  const [tab, setTab] = useState<'reports' | 'gates' | 'assignments' | 'community'>('reports')
  const [selected, setSelected] = useState('')
  const [message, setMessage] = useState('')
  const reports = queue.data?.items ?? []
  const active = reports.find(({ id }) => id === selected) ?? reports[0]
  return <>
    <PageHeading title="Review queue">Review an assessed attempt, a course proposal or a community report.</PageHeading>
    <div className="cx-actions cx-mentor-tabs" role="group" aria-label="Mentor view">
      <button className="cx-button cx-secondary" aria-pressed={tab === 'reports'} onClick={() => setTab('reports')}>Incident reports</button>
      <button className="cx-button cx-secondary" aria-pressed={tab === 'gates'} onClick={() => setTab('gates')}>Publication gates</button>
      <button className="cx-button cx-secondary" aria-pressed={tab === 'assignments'} onClick={() => setTab('assignments')}>Assignments</button>
      <button className="cx-button cx-secondary" aria-pressed={tab === 'community'} onClick={() => setTab('community')}>Community moderation</button>
    </div>
    {tab === 'gates' ? <Gates api={api} /> : tab === 'assignments' ? <BeaconAssignmentQueue api={api} />
      : tab === 'community' ? <CommunityModeration api={api} /> : <>
      {message && <Message>{message}</Message>}
      {!queue.data ? <LoadState error={queue.error} retry={queue.reload} label="Loading assigned reports…" /> : <div className={`cx-grid${active ? ' cx-workspace' : ''}`}>
        <Panel title="Assigned reports">
          {!reports.length ? <p>No passing reports are awaiting your review.</p> : <ul className="cx-nav-list">
            {reports.map((record) => <li key={record.id}><button className="cx-button cx-secondary" aria-pressed={active?.id === record.id}
              onClick={() => setSelected(record.id)}>{record.learnerName}<small>{stamp(record.issuedAt)}</small></button></li>)}
          </ul>}
        </Panel>
        {active && <ReviewForm key={`${active.id}:${active.expectedVersion}`} api={api} record={active}
          onSaved={() => { setSelected(''); setMessage('Decision saved to the learner’s evidence.'); queue.reload() }} />}
      </div>}
    </>}
  </>
}
