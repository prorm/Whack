import { useState } from 'react'
import type { Api } from '../platform/contract'
import { LoadState, Message, Panel, useAction, useRemote } from './shared'

type FieldType = 'text' | 'number' | 'select' | 'checkbox' | 'url'
type Field = { id: string; label: string; max: number; type?: FieldType; options?: string[] }
type Template = { title: string; fields: Field[]; rubric: string[] }
type Answer = string | number | boolean
type Revision = { id: string; learnerName?: string; revision: number; document: Record<string, Answer>; hash: string; template?: Template
  status: 'submitted' | 'passed' | 'changes_requested'; feedback: string | null }
type Placement = { courseId: string; version: number; unitId: string }

function AssignmentField({ field, value, readOnly, onChange }: { field: Field; value: Answer; readOnly: boolean; onChange: (value: Answer) => void }) {
  if (field.type === 'checkbox') return <label className="cx-check">
    <input type="checkbox" checked={value === true} disabled={readOnly} onChange={event => onChange(event.target.checked)} />
    <span>{field.label}</span>
  </label>
  return <label className="cx-field">{field.label}
    {field.type === 'select' ? <select required value={String(value)} disabled={readOnly} onChange={event => onChange(event.target.value)}>
      <option value="">Choose an option</option>
      {field.options?.map(option => <option key={option} value={option}>{option}</option>)}
    </select> : field.type === 'number' || field.type === 'url'
      ? <input type={field.type} required step={field.type === 'number' ? 'any' : undefined} value={String(value)} readOnly={readOnly}
        maxLength={field.max} onChange={event => onChange(field.type === 'number' && event.target.value !== '' ? Number(event.target.value) : event.target.value)} />
      : <textarea value={String(value)} onChange={event => onChange(event.target.value)}
        required minLength={12} maxLength={field.max} readOnly={readOnly} rows={3} />}
  </label>
}

export function BeaconAssignment({ api, placement }: { api: Api; placement: Placement }) {
  const path = '/learner/beacon-assignment'
  const query = new URLSearchParams({ ...placement, version: String(placement.version) })
  const loaded = useRemote<{ template: Template; latest: Revision | null }>(api, path + '?' + query)
  const action = useAction()
  const [changes, setChanges] = useState<Record<string, Answer>>({})
  if (!loaded.data) return <LoadState label="Loading the assignment…" error={loaded.error} retry={loaded.reload} />
  const { template, latest } = loaded.data
  const editable = !latest || latest.status === 'changes_requested'
  return <section className="cx-stack">
    <h4>{template.title}</h4>
    <ul>{template.rubric.map(item => <li key={item}>{item}</li>)}</ul>
    {latest && <Message>Revision {latest.revision} · {latest.status === 'passed' ? 'Accepted'
      : latest.status === 'submitted' ? 'Awaiting mentor review' : 'Changes requested'}. {latest.feedback}</Message>}
    <form className="cx-stack" onSubmit={event => {
      event.preventDefault()
      const document = Object.fromEntries(template.fields.map(field => [field.id,
        changes[field.id] ?? latest?.document[field.id] ?? (field.type === 'checkbox' ? false : '')]))
      void action.run(async () => {
        await api(path, { method: 'POST', body: { ...placement, revision: latest?.revision ?? 0, document } })
        loaded.reload()
      })
    }}>
      {template.fields.map(field => <AssignmentField key={field.id} field={field} readOnly={!editable}
        value={(editable ? changes[field.id] : undefined) ?? latest?.document[field.id] ?? ''}
        onChange={value => setChanges({ ...changes, [field.id]: value })} />)}
      {editable && <button className="cx-button cx-primary" disabled={action.busy} type="submit">Submit for mentor review</button>}
    </form>
    {action.error && <Message error>{action.error}</Message>}
  </section>
}

function AssignmentReview({ api, template, item, reload }: { api: Api; template: Template; item: Revision; reload: () => void }) {
  const [feedback, setFeedback] = useState('')
  const action = useAction()
  function decide(decision: string) {
    void action.run(async () => {
      await api(`/mentor/beacon-assignments/${item.id}/review`, { method: 'POST',
        body: { revision: item.revision, hash: item.hash, decision, feedback } })
      reload()
    })
  }
  return <Panel title={item.learnerName ?? 'Assignment submission'}>
    <p>Revision {item.revision}</p>
    <dl>{template.fields.map(field => <div key={field.id}><dt>{field.label}</dt><dd>{String(item.document[field.id] ?? '')}</dd></div>)}</dl>
    <h4>Review criteria</h4>
    <ul>{template.rubric.map(item => <li key={item}>{item}</li>)}</ul>
    <label className="cx-field">Feedback<textarea required maxLength={1200} rows={3} value={feedback}
      onChange={event => setFeedback(event.target.value)} /></label>
    <div className="cx-actions">
      <button className="cx-button cx-primary" disabled={action.busy || feedback.trim().length < 12} onClick={() => decide('passed')}>Accept revision</button>
      <button className="cx-button cx-secondary" disabled={action.busy || feedback.trim().length < 12} onClick={() => decide('changes_requested')}>Request assignment changes</button>
    </div>
    {action.error && <Message error>{action.error}</Message>}
  </Panel>
}

export function BeaconAssignmentQueue({ api }: { api: Api }) {
  const queue = useRemote<{ template: Template; items: Revision[] }>(api, '/mentor/beacon-assignments')
  if (!queue.data) return <LoadState label="Loading assignments…" error={queue.error} retry={queue.reload} />
  if (!queue.data.items.length) return <Panel title="No assignments awaiting review"><p>Assigned submissions appear here.</p></Panel>
  return <div className="cx-stack">{queue.data.items.map(item =>
    <AssignmentReview key={item.id} api={api} template={item.template ?? queue.data!.template} item={item} reload={queue.reload} />)}</div>
}

export function AssignmentBuilder({ api, template, courseId, courseVersion, gateVersion, onChanged }: {
  api: Api; template: Template; courseId: string; courseVersion: number; gateVersion: number; onChanged: () => void
}) {
  const [title, setTitle] = useState(template.title)
  const [items, setItems] = useState(() => template.fields.map(field => ({ ...field, type: field.type ?? 'text' })))
  const [rubric, setRubric] = useState(template.rubric.join('\n'))
  const [saved, setSaved] = useState(false)
  const action = useAction()
  function change(index: number, value: Partial<Field>) {
    setItems(items.map((field, current) => current === index ? { ...field, ...value } : field))
    setSaved(false)
  }
  function move(index: number, step: number) {
    const next = [...items]
    const [item] = next.splice(index, 1)
    next.splice(index + step, 0, item)
    setItems(next)
    setSaved(false)
  }
  return <details className="cx-gate-baseline">
    <summary>Assignment builder</summary>
    <form className="cx-stack" onSubmit={event => {
      event.preventDefault()
      void action.run(async () => {
        await api('/admin/beacon-assignment/stage', { method: 'POST', body: { courseId, courseVersion, expectedVersion: gateVersion,
          template: { title, fields: items, rubric: rubric.split('\n').map(item => item.trim()).filter(Boolean) } } })
        setSaved(true)
        onChanged()
      })
    }}>
      <label className="cx-field">Assignment title<input value={title} required maxLength={100} onChange={event => {
        setTitle(event.target.value); setSaved(false)
      }} /></label>
      {items.map((field, index) => <fieldset className="cx-fieldset" key={field.id}>
        <legend>{field.label || 'New field'}</legend>
        <label className="cx-field">Field label<input required maxLength={100} value={field.label}
          onChange={event => change(index, { label: event.target.value })} /></label>
        <label className="cx-field">Response type<select value={field.type} onChange={event => change(index, { type: event.target.value as FieldType })}>
          {([['text', 'Text'], ['number', 'Number'], ['select', 'Select'], ['checkbox', 'Checkbox'], ['url', 'HTTPS link']] as const)
            .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {field.type === 'select' && <label className="cx-field">Options, one per line<textarea required
          value={field.options?.join('\n') ?? ''} onChange={event => change(index, { options: event.target.value.split('\n') })} /></label>}
        <div className="cx-actions">
          <button className="cx-button cx-secondary" type="button" disabled={index === 0} onClick={() => move(index, -1)}>Move up</button>
          <button className="cx-button cx-secondary" type="button" disabled={index === items.length - 1} onClick={() => move(index, 1)}>Move down</button>
          <button className="cx-button cx-secondary" type="button" disabled={items.length === 1}
            onClick={() => { setItems(items.filter((_field, current) => current !== index)); setSaved(false) }}>Remove field</button>
        </div>
      </fieldset>)}
      <button className="cx-button cx-secondary" type="button" disabled={items.length >= 10}
        onClick={() => { setItems([...items, { id: crypto.randomUUID(), label: '', type: 'text', max: 1400 }]); setSaved(false) }}>Add field</button>
      <label className="cx-field">Review criteria, one per line<textarea required value={rubric} onChange={event => {
        setRubric(event.target.value); setSaved(false)
      }} /></label>
      <details><summary>Learner preview</summary>
        <p>{title}</p>
        {items.map(field => <AssignmentField key={field.id} field={field} value="" readOnly onChange={() => {}} />)}
      </details>
      <button className="cx-button cx-primary" type="submit" disabled={action.busy || saved}>Stage assignment for G3</button>
      {saved && <Message>Assignment staged for review.</Message>}
      {action.error && <Message error>{action.error}</Message>}
    </form>
  </details>
}
