import { useState } from 'react'
import type { Api, RoleDTO } from '../platform/contract'
import { ActionLink, Badge, LoadState, Message, PageHeading, Panel, paymentsTest, useAction, useRemote } from './shared'

interface WorkplaceState {
  roleId: string
  companyName: string
  demo: boolean
  stage: 'assigned' | 'investigate' | 'test' | 'fix' | 'review' | 'done'
  version: number
  profile: RoleDTO['workProfile']
  activity: { pin?: string; test?: { correctStatus: number; copilotStatus: number; exposes: boolean }; guard?: string; regressionPassed?: boolean; report?: string }
  ticket: {
    id: string; title: string
    logs: { id: string; text: string; channel: string }[]
    context: { id: string; label: string; detail: string }[]
    code: { trap: string; fixed: string; guard: { captured: string; balance: string } }
    visible: { label: string; status: number; copilotPassed: boolean; referencePassed: boolean }[]
  }
}

const steps = [['assigned', 'Accept ticket'], ['investigate', 'Find the cause'], ['test', 'Write a test'], ['fix', 'Fix the guard'], ['review', 'Submit PR'], ['done', 'Day 1 complete']]

export function Workplace({ api, roleId }: { api: Api; roleId: string }) {
  const loaded = useRemote<WorkplaceState>(api, `/workplace/${roleId}`)
  const [updated, setUpdated] = useState<WorkplaceState>()
  const state = updated ?? loaded.data
  const action = useAction()
  const [context, setContext] = useState<string[]>([])
  const [brief, setBrief] = useState('')
  const [report, setReport] = useState('')
  const [channel, setChannel] = useState('all')
  const [guard, setGuard] = useState('captured')
  const [capture, setCapture] = useState('')
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const [expected, setExpected] = useState('422')
  if (!state) return <><PageHeading title="Workplace" /><LoadState error={loaded.error} retry={loaded.reload} label="Loading the ticket…" /></>
  const { ticket, profile } = state
  function act(name: string, values: object = {}) {
    return action.run(async () => {
      const next = await api<WorkplaceState>(`/workplace/${roleId}/actions`, { method: 'POST', body: { action: name, expectedVersion: state!.version, ...values } })
      setUpdated(next)
    })
  }
  const position = steps.findIndex(([id]) => id === state.stage)
  return <>
    <PageHeading section={`${state.companyName} · Week 1 simulation`} title={ticket.title}>Day 1 · {ticket.id}</PageHeading>
    <ol className="cx-steps" aria-label="Ticket progress">
      {steps.map(([id, text], index) => <li key={id} aria-current={index === position ? 'step' : undefined}>
        <span>{index < position ? '✓' : index + 1}</span>{text}</li>)}
    </ol>
    {action.error && <Message error>{action.error}</Message>}
    <div className="cx-grid cx-workspace">
      <div className="cx-stack">
        <Panel title="Inbox">
          <Badge tone="info">Scripted teammate</Badge>
          <p>Finance found an order whose refunds exceeded the amount collected. Find the faulty comparison, test a correction, and leave a short PR report.</p>
          <div className="cx-tags">{profile.stack.map((entry) => <Badge key={entry}>{entry}</Badge>)}</div>
        </Panel>
        <Panel title="Service map">
          <div className="cx-tags">{['all', 'webhook', 'ledger', 'refunds', 'alerts'].map((id) => <button key={id}
            className="cx-button cx-secondary cx-small" aria-pressed={channel === id} onClick={() => setChannel(id)}>{id === 'all' ? 'All logs' : id}</button>)}</div>
          <ul className="cx-logs">
            {ticket.logs.filter((line) => channel === 'all' || line.channel === channel).map((line) => <li key={line.id}>
              <code>{line.text}</code>{state.stage === 'investigate' && <button className="cx-button cx-secondary cx-small"
                aria-pressed={state.activity.pin === line.id} disabled={action.busy} onClick={() => void act('pin', { lineId: line.id })}>
                {state.activity.pin === line.id ? 'Pinned' : `Pin ${line.channel} line`}</button>}
            </li>)}
          </ul>
        </Panel>
      </div>
      <div className="cx-stack">
        {state.stage === 'assigned' && <Panel title="Your assignment"><p>{profile.invariants[0]}</p>
          <button className="cx-button cx-primary" disabled={action.busy} onClick={() => void act('accept')}>Accept ticket</button></Panel>}
        {state.stage === 'investigate' && <Panel title="Brief the scripted assistant">
          <p>Pin the faulty log line and send the context needed to reproduce it.</p>
          <fieldset className="cx-fieldset"><legend>Files and records to include</legend>
            {ticket.context.map((item) => <label className="cx-check" key={item.id}>
              <input type="checkbox" checked={context.includes(item.id)} onChange={(e) => setContext(e.target.checked ? [...context, item.id] : context.filter((id) => id !== item.id))} />
              <span>{item.label}<small>{item.detail}</small></span></label>)}
          </fieldset>
          <form className="cx-form" onSubmit={(e) => { e.preventDefault(); void act('brief', { contextIds: context, brief }) }}>
            <label>What should the assistant check?<textarea required maxLength={600} value={brief} onChange={(e) => setBrief(e.target.value)} /></label>
            <button className="cx-button cx-primary" disabled={action.busy}>Send safe brief</button>
          </form>
        </Panel>}
        {position >= 2 && <Panel title="payments.js" className="cx-code-panel">
          <div className="cx-tags"><Badge tone="info">Scripted suggestion</Badge><Badge>Practice fixture</Badge></div>
          <details><summary>Read the suggested handler</summary><pre><code>{ticket.code.trap}</code></pre></details>
          <ul className="cx-list">{ticket.visible.map((test) => <li key={test.label}>{test.label}<Badge tone={test.copilotPassed ? 'good' : 'danger'}>{test.copilotPassed ? 'Visible check passed' : 'Visible check failed'}</Badge></li>)}</ul>
        </Panel>}
        {state.stage === 'test' && <Panel title="Write a regression test">
          <p>Enter a capture and two refunds in paise. Predict the status of the second refund, then run both versions.</p>
          <form className="cx-form" onSubmit={(e) => { e.preventDefault(); void act('test', {
            capturePaise: Number(capture), firstRefundPaise: Number(first), secondRefundPaise: Number(second), expectedStatus: Number(expected),
          }) }}>
            {([['Captured amount in paise', capture, setCapture], ['First refund in paise', first, setFirst],
              ['Second refund in paise', second, setSecond]] as const).map(([label, value, set]) => <label key={label}>{label}
              <input type="number" min={1} max={1000000} required value={value} onChange={(e) => set(e.target.value)} /></label>)}
            <label>Expected status<select value={expected} onChange={(e) => setExpected(e.target.value)}><option value="422">422 · Refused</option><option value="200">200 · Accepted</option></select></label>
            <button className="cx-button cx-primary" disabled={action.busy}>Run regression test</button>
          </form>
        </Panel>}
        {state.activity.test && <Message error={!state.activity.test.exposes}>
          Scripted suggestion: HTTP {state.activity.test.copilotStatus}. Correct handler: HTTP {state.activity.test.correctStatus}.
          {state.activity.test.exposes ? ' Your test exposed the defect.' : ' Change the scenario or expected status to distinguish the handlers.'}
        </Message>}
        {state.stage === 'fix' && <Panel title="Edit the refund guard">
          <form className="cx-form" onSubmit={(e) => { e.preventDefault(); void act('fix', { guard }) }}>
            <label>Refund guard<select aria-label="Refund guard" value={guard} onChange={(e) => setGuard(e.target.value)}>
              <option value="captured">{ticket.code.guard.captured}</option><option value="balance">{ticket.code.guard.balance}</option>
            </select></label>
            {state.activity.regressionPassed === false && <Message error>The guard failed your regression test.</Message>}
            <button className="cx-button cx-primary" disabled={action.busy}>Apply guard and retest</button>
          </form>
        </Panel>}
        {state.stage === 'review' && <Panel title="Prepare the practice PR">
          <pre><code>{`- ${ticket.code.guard.captured}\n+ ${ticket.code.guard.balance}`}</code></pre>
          <form className="cx-form" onSubmit={(e) => { e.preventDefault(); void act('report', { report }) }}>
            <label>Root cause, regression evidence, and prevention<textarea required minLength={40} maxLength={1200}
              value={report} onChange={(e) => setReport(e.target.value)} /></label>
            <button className="cx-button cx-primary" disabled={action.busy}>Submit practice PR</button>
          </form>
        </Panel>}
        {state.stage === 'done' && <Panel title="Day 1 ticket completed">
          <p>Your practice report is saved. Take the unseen assessment to demonstrate the skills you practised.</p>
          <ActionLink href={`#/test/${paymentsTest}`}>Open unseen assessment</ActionLink>
        </Panel>}
      </div>
    </div>
  </>
}
