import { useState } from 'react'
import type { Api, GateDTO } from '../platform/contract'
import { Badge, LoadState, Message, PageHeading, Panel, stamp, useAction, useRemote } from './shared'
import { CommunityModeration } from './Community'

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
    {record.viva && <details><summary>Typed viva</summary><blockquote className="cx-quote">{record.viva.transcript}</blockquote></details>}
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

function Gates({ api }: { api: Api }) {
  const loaded = useRemote<{ items: GateDTO[] }>(api, '/mentor/gates')
  const action = useAction()
  const [comment, setComment] = useState('')
  const [selected, setSelected] = useState('')
  const gate = loaded.data?.items.find(({ id }) => id === selected)
  function decide(decision: string) {
    if (!gate) return
    void action.run(async () => {
      await api(`/mentor/gates/${gate.id}/decision`, { method: 'POST', body: { decision, expectedVersion: gate.version, comment } })
      setSelected(''); setComment(''); loaded.reload()
    })
  }
  if (!loaded.data) return <LoadState error={loaded.error} retry={loaded.reload} label="Loading publication gates…" />
  if (!loaded.data.items.length) return <Panel title="No publication gates assigned"><p>New assignments will appear here.</p></Panel>
  return <Panel title="Assigned publication gates">
    <label className="cx-field">Select a gate<select value={selected} onChange={(e) => setSelected(e.target.value)}><option value="">Select a gate</option>
      {loaded.data.items.map((item) => <option key={item.id} value={item.id}>{item.kind} · {item.title}</option>)}</select></label>
    {gate && <><p>{gate.summary}</p><label className="cx-field">Decision notes<textarea value={comment} onChange={(e) => setComment(e.target.value)} /></label>
      {action.error && <Message error>{action.error}</Message>}
      <details><summary>Review materials</summary><pre>{JSON.stringify(gate.reviewPayload, null, 2)}</pre></details>
      <div className="cx-actions">{(['approved', 'changes_requested', 'rejected'] as const).map((decision) =>
        <button className="cx-button cx-secondary" key={decision} disabled={action.busy || !comment.trim()}
          onClick={() => decide(decision)}>{decision.replaceAll('_', ' ')}</button>)}</div></>}
  </Panel>
}

export function Mentor({ api }: { api: Api }) {
  const queue = useRemote<{ items: Report[] }>(api, '/mentor/queue')
  const [tab, setTab] = useState<'reports' | 'gates' | 'community'>('reports')
  const [selected, setSelected] = useState('')
  const [message, setMessage] = useState('')
  const reports = queue.data?.items ?? []
  const active = reports.find(({ id }) => id === selected) ?? reports[0]
  return <>
    <PageHeading section="Mentor dashboard" title="Review queue">Review the attempt and rubric before attesting to the learner’s work.</PageHeading>
    <div className="cx-actions" role="group" aria-label="Mentor view">
      <button className="cx-button cx-secondary" aria-pressed={tab === 'reports'} onClick={() => setTab('reports')}>Incident reports</button>
      <button className="cx-button cx-secondary" aria-pressed={tab === 'gates'} onClick={() => setTab('gates')}>Publication gates</button>
      <button className="cx-button cx-secondary" aria-pressed={tab === 'community'} onClick={() => setTab('community')}>Community moderation</button>
    </div>
    {tab === 'gates' ? <Gates api={api} /> : tab === 'community' ? <CommunityModeration api={api} /> : <>
      {message && <Message>{message}</Message>}
      {!queue.data ? <LoadState error={queue.error} retry={queue.reload} label="Loading assigned reports…" /> : <div className="cx-grid cx-workspace">
        <Panel title="Assigned reports">
          {!reports.length ? <p>No passing reports are awaiting your review.</p> : <ul className="cx-nav-list">
            {reports.map((record) => <li key={record.id}><button className="cx-button cx-secondary" aria-pressed={active?.id === record.id}
              onClick={() => setSelected(record.id)}>{record.learnerName}<small>{stamp(record.issuedAt)}</small></button></li>)}
          </ul>}
        </Panel>
        {active && <ReviewForm key={active.id} api={api} record={active}
          onSaved={() => { setSelected(''); setMessage('Decision saved to the learner’s evidence.'); queue.reload() }} />}
      </div>}
    </>}
  </>
}
