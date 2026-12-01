import { useState } from 'react'
import { newId } from '../../api'
import type { Api, UnitDTO } from '../platform/contract'
import { Badge, LoadState, Message, useAction, useRemote } from './shared'

interface Placement { courseId: string; version: number; unitId: string }
type Confidence = 'not_sure' | 'probably' | 'sure'
type Answer = { optionId?: string; text?: string; confidence?: Confidence }
interface Checkpoint {
  id: string
  passPercent: number
  items: { id: string; question: string; options: { id: string; label: string }[] }[]
  reflections?: string[]
}
interface Result {
  passed: boolean
  correct: number
  total: number
  items: { id: string; correct: boolean; feedback?: string }[]
}
const queryOf = (placement: Placement) => new URLSearchParams({ ...placement, version: String(placement.version) })

function UnitCheckpoint({ api, id, placement, onProgress }: { api: Api; id: string; placement: Placement; onProgress: () => void }) {
  const checkpoint = useRemote<Checkpoint>(api, `/learner/checkpoints/${id}?${queryOf(placement)}`)
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [result, setResult] = useState<Result>()
  const [key, setKey] = useState(newId)
  const action = useAction()
  if (!checkpoint.data) return <LoadState error={checkpoint.error} retry={checkpoint.reload} label="Loading the checkpoint…" />
  const { items, passPercent } = checkpoint.data
  const edit = (id: string, change: Answer) => setAnswers({ ...answers, [id]: { ...answers[id], ...change } })
  return <section className="cx-resource">
    <h4>Recall checkpoint</h4>
    <p>Answer without looking at the notes. A passing practice score is {passPercent}%.</p>
    <form className="cx-form" onSubmit={(e) => {
      e.preventDefault()
      void action.run(async () => {
        setResult(await api<Result>(`/learner/checkpoints/${id}/attempts`, {
          method: 'POST', body: { ...placement, answers, idempotencyKey: key },
        }))
        onProgress()
      })
    }}>
      {items.map((item) => <fieldset className="cx-fieldset" key={item.id} disabled={action.busy || !!result}>
        <legend>{item.question}</legend>
        {item.options.length ? item.options.map((option) => <label className="cx-check" key={option.id}><input type="radio" name={`${id}-${item.id}`}
          checked={answers[item.id]?.optionId === option.id} onChange={() => edit(item.id, { optionId: option.id })} /><span>{option.label}</span></label>)
          : <label>Your short answer<input maxLength={200} value={answers[item.id]?.text ?? ''} onChange={(e) => edit(item.id, { text: e.target.value })} /></label>}
        <label className="cx-field">How sure are you?<select value={answers[item.id]?.confidence ?? ''}
          onChange={(e) => edit(item.id, { confidence: e.target.value as Confidence })}>
          <option value="">Select confidence</option><option value="not_sure">Not sure</option><option value="probably">Probably</option><option value="sure">Sure</option>
        </select></label>
      </fieldset>)}
      {action.error && <Message error>{action.error}</Message>}
      {!result ? <button className="cx-button cx-primary" disabled={action.busy || !items.every((item) => (answers[item.id]?.optionId || answers[item.id]?.text?.trim()) && answers[item.id]?.confidence)}>
        Check recall</button> : <>
        <div className="cx-tags"><Badge tone={result.passed ? 'good' : 'warn'}>{result.correct}/{result.total} correct</Badge><Badge>Practice</Badge></div>
        <ul>{result.items.map((item) => <li key={item.id}>{item.feedback ?? (item.correct ? 'Correct.' : 'Review this concept.')}</li>)}</ul>
        {!!checkpoint.data.reflections?.length && <details><summary>Review on your own</summary>
          <ul>{checkpoint.data.reflections.map((prompt) => <li key={prompt}>{prompt}</li>)}</ul></details>}
        {!result.passed && <div className="cx-actions"><a href="#/reels">Open revision</a>
          <button className="cx-button cx-secondary" type="button" onClick={() => { setAnswers({}); setResult(undefined); setKey(newId()) }}>Retry checkpoint</button></div>}
      </>}
    </form>
  </section>
}

function UnitNote({ api, placement, title }: { api: Api; placement: Placement; title: string }) {
  const note = useRemote<{ note: string; version: number }>(api, `/learner/notes?${queryOf(placement)}`)
  const [editing, setEditing] = useState<string>()
  const [saved, setSaved] = useState(false)
  const action = useAction()
  const value = editing ?? note.data?.note ?? ''
  function exportNote() {
    const url = URL.createObjectURL(new Blob([`# ${title}\n\n${value}\n`], { type: 'text/markdown;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'capable-study-note.md'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <section className="cx-resource">
    <form className="cx-form" onSubmit={(e) => {
      e.preventDefault()
      void action.run(async () => {
        await api('/learner/notes', { method: 'POST', body: { ...placement, note: value, expectedVersion: note.data?.version ?? 0 } })
        setSaved(true)
        note.reload()
      })
    }}>
      <label>Private study note<textarea disabled={note.pending && !note.data} maxLength={8000} value={value}
        onChange={(e) => { setSaved(false); setEditing(e.target.value) }} /></label>
      {note.error && <Message error>{note.error}</Message>}{action.error && <Message error>{action.error}</Message>}
      {saved && <Message>Note saved.</Message>}
      <div className="cx-actions"><button className="cx-button cx-primary" disabled={action.busy || note.pending || !!note.error}>Save note</button>
        <button className="cx-button cx-secondary" type="button" disabled={!value.trim()} onClick={exportNote}>Export Markdown</button></div>
    </form>
  </section>
}

export function StudyTools({ api, unit, placement, onProgress }: { api: Api; unit: UnitDTO; placement: Placement; onProgress: () => void }) {
  const [view, setView] = useState<'notes' | 'checkpoint' | null>(null)
  return <div className="cx-stack">
    <div className="cx-actions">
      {unit.checkpointId && <button className="cx-button cx-secondary" aria-expanded={view === 'checkpoint'}
        onClick={() => setView(view === 'checkpoint' ? null : 'checkpoint')}>Recall checkpoint</button>}
      <button className="cx-button cx-secondary" aria-expanded={view === 'notes'}
        onClick={() => setView(view === 'notes' ? null : 'notes')}>Study notes</button>
    </div>
    {view === 'checkpoint' && unit.checkpointId && <UnitCheckpoint api={api} id={unit.checkpointId} placement={placement} onProgress={onProgress} />}
    {view === 'notes' && <UnitNote api={api} placement={placement} title={unit.title} />}
  </div>
}
