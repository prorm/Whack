import { useEffect, useRef, useState } from 'react'
import { newId } from '../../api'
import type { Api, ReceiptDTO } from '../platform/contract'
import { ActionLink, Badge, LoadState, Message, PageHeading, Panel, paylane, useAction, useRemote } from './shared'
import { VoiceTranscript } from './VoiceTranscript'

interface Blueprint {
  id: string
  title: string
  version: number
  estimatedMinutes: number
  passRule: string
  roleId?: string
  items: { id: string; title: string; difficulty: string; estimatedMinutes: number; publicRubric: string[] }[]
}

interface Item {
  id: string
  title: string
  difficulty: string
  story: string
  givens: { label: string; value: string }[]
  asks: { id: string; label: string; unit: string }[]
}
interface Trial { id: string; version: number; issuedAt: string; expiresAt: string; items: Item[]; draftAnswers?: Answers; draftRevision?: number }
interface Result {
  receipt: ReceiptDTO
  outcomes: { id: string; passed: boolean; misconceptions: string[] }[]
  overtime: boolean
}
type Answers = Record<string, Record<string, string>>

function restore(key: string): { answers: Answers; submitKey: string } {
  try {
    const saved = sessionStorage.getItem(key)
    if (saved) return JSON.parse(saved)
  } catch { /* Browser storage can be unavailable. */ }
  return { answers: {}, submitKey: newId() }
}

function Exam({ api, trial, onResult }: { api: Api; trial: Trial; onResult: (result: Result) => void }) {
  const storage = `capx:exam:${trial.id}`
  const [draft, setDraft] = useState(() => {
    const local = restore(storage)
    return (trial.draftRevision ?? 0) > 0 ? { ...local, answers: trial.draftAnswers ?? {} } : local
  })
  const revision = useRef(trial.draftRevision ?? 0)
  const lastSaved = useRef(JSON.stringify(trial.draftAnswers ?? {}))
  const savingDraft = useRef(false)
  const [draftMessage, setDraftMessage] = useState('')
  const [viva, setViva] = useState('')
  const [spoken, setSpoken] = useState<{ text: string; transcriptionId: string }>()
  const [transcriptNote, setTranscriptNote] = useState('')
  const [savedViva, setSavedViva] = useState(false)
  const [now, setNow] = useState(Date.now)
  const action = useAction()
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.ceil((new Date(trial.expiresAt).getTime() - now) / 1000))
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  const edit = (item: string, id: string, value: string) => {
    const next = { ...draft, answers: { ...draft.answers, [item]: { ...draft.answers[item], [id]: value } } }
    setDraft(next)
    try { sessionStorage.setItem(storage, JSON.stringify(next)) } catch { /* Draft remains available in this page. */ }
  }
  async function autosave() {
    const sent = JSON.stringify(draft.answers)
    if (!seconds || savingDraft.current || sent === lastSaved.current) return
    savingDraft.current = true
    try {
      const saved = await api<{ revision: number }>(`/trials/${trial.id}/draft`, { method: 'POST',
        body: { expectedRevision: revision.current, answers: draft.answers } })
      revision.current = saved.revision
      lastSaved.current = sent
      setDraftMessage('Draft saved.')
    } catch (error) {
      setDraftMessage(error instanceof Error ? error.message : 'The draft could not be saved. Try saving again.')
    } finally {
      savingDraft.current = false
    }
  }
  function submit() {
    void action.run(async () => {
      const result = await api<Result>(`/trials/${trial.id}/submit`, { method: 'POST', body: { answers: draft.answers, idempotencyKey: draft.submitKey } })
      try { sessionStorage.removeItem(storage) } catch { /* Best effort for unavailable storage. */ }
      onResult(result)
    })
  }
  return <form className="cx-stack" onSubmit={(e) => { e.preventDefault(); submit() }}>
    <div className="cx-exam-clock"><Badge tone={seconds ? 'info' : 'danger'}>{seconds ? 'Exam in progress' : 'Time expired'}</Badge>
      <strong aria-label="Time remaining">{clock}</strong></div>
    {trial.items.map((item, index) => <Panel key={item.id} title={`${index + 1}. ${item.title}`}>
      <Badge>{item.difficulty}</Badge><p>{item.story}</p>
      <dl className="cx-data">{item.givens.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <div className="cx-form">{item.asks.map((ask) => <label key={ask.id}>{ask.label} ({ask.unit})<input inputMode="decimal" required maxLength={32}
        value={draft.answers[item.id]?.[ask.id] ?? ''} onBlur={() => void autosave()} onChange={(e) => edit(item.id, ask.id, e.target.value)} /></label>)}</div>
    </Panel>)}
    <Panel title="Optional viva">
      <p>In your own words, explain the rule you applied and why it protects the result.</p>
      <VoiceTranscript api={api} path={`/trials/${encodeURIComponent(trial.id)}/viva/transcribe`} useLabel="Use this explanation" disabled={!seconds || action.busy}
        onUse={result => {
          setViva(result.text.slice(0, 600))
          setSpoken(result.text.length <= 600 ? result : undefined)
          setTranscriptNote(result.text.length <= 600 ? 'Review the transcript before saving.' : 'Review the shortened transcript below. It will be saved as typed text.')
          setSavedViva(false)
        }} />
      {transcriptNote && <Message>{transcriptNote}</Message>}
      <label className="cx-field">Viva explanation<textarea aria-label="Viva explanation" value={viva} maxLength={600} onChange={(e) => {
        setViva(e.target.value)
        setSpoken(undefined)
        setTranscriptNote('')
        setSavedViva(false)
      }} /></label>
      <button type="button" className="cx-button cx-secondary" disabled={action.busy || !viva.trim() || !seconds}
        onClick={() => void action.run(async () => {
          await api(`/trials/${trial.id}/viva`, { method: 'POST', body: { text: viva, ...(spoken?.text === viva ? { transcriptionId: spoken.transcriptionId } : {}) } })
          setSavedViva(true)
        })}>
        Save viva
      </button>
      {savedViva && <Message>Explanation saved for review.</Message>}
    </Panel>
    {action.error && <Message error>{action.error}</Message>}
    <details><summary>Assessment reference</summary><p>Use the unit printed with each question. Enter a number without a unit symbol. The clock continues if you reload.</p></details>
    {draftMessage && <Message>{draftMessage}</Message>}
    <button className="cx-button cx-secondary" type="button" disabled={!seconds} onClick={() => void autosave()}>Save draft</button>
    <button className="cx-button cx-primary" disabled={action.busy}>Submit for server grading</button>
  </form>
}

export function Assessment({ api, id }: { api: Api; id: string }) {
  const metadata = useRemote<Blueprint>(api, `/assessments/blueprints/${id}`)
  const active = useRemote<Trial | null>(api, `/trials/active/${id}`)
  const [confirmed, setConfirmed] = useState(false)
  const [issued, setIssued] = useState<Trial>()
  const [result, setResult] = useState<Result>()
  const action = useAction()
  const plan = metadata.data
  if (!plan) return <><PageHeading title="Unseen assessment" /><LoadState error={metadata.error} retry={metadata.reload} label="Loading exam rules…" /></>
  const live = issued ?? active.data
  return <>
    <PageHeading section={`Unseen assessment · Version ${plan.version}`} title={plan.title}>{plan.passRule}</PageHeading>
    {result ? <Panel title={result.receipt.passed ? 'Assessment passed' : result.overtime ? 'Time expired' : 'Assessment incomplete'}>
      {result.outcomes.map((item) => <p key={item.id}>{plan.items.find(({ id }) => id === item.id)?.title ?? item.id}{' '}
        <Badge tone={item.passed ? 'good' : 'warn'}>{item.passed ? 'Item passed' : 'Review needed'}</Badge></p>)}
      {result.receipt.passed ? <><p>{result.receipt.capabilityIds.join(' · ')}</p>
        <p>{result.receipt.reviewStatus === 'pending' ? 'Your report and evidence are queued for your assigned mentor.' : 'Your system-assessed receipt is ready.'}</p>
        <ActionLink href="#/passport">Open Proof Passport</ActionLink></> : <>
        <p>Review the concepts, then request a fresh attempt.</p>
        <div className="cx-actions"><ActionLink href="#/reels" secondary>Review concepts</ActionLink>
          <button className="cx-button cx-primary" onClick={() => { setResult(undefined); setIssued(undefined); setConfirmed(false); active.reload() }}>Try again</button></div>
      </>}
    </Panel> : live && !active.pending ? <Exam key={live.id} api={api} trial={live} onResult={setResult} /> : <Panel title="Before you start">
      <div className="cx-tags"><Badge>{plan.estimatedMinutes} minutes</Badge><Badge>{plan.items.length} items</Badge><Badge>Numeric responses</Badge></div>
      <ul className="cx-list">{plan.items.map((item) => <li key={item.id}><span>{item.title}<small>{item.publicRubric.join(' ')}</small></span>
        <Badge>{item.difficulty}</Badge></li>)}</ul>
      <p>The timer starts when you confirm. Stay signed in on this browser to resume after a reload.</p>
      {plan.roleId && <p>Complete <a href={`#/workplace/${plan.roleId || paylane}`}>the Day 1 ticket</a> before starting.</p>}
      <label className="cx-check"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>I’m ready to start the timed assessment.</span></label>
      {action.error && <Message error>{action.error}</Message>}
      <button className="cx-button cx-primary" disabled={!confirmed || action.busy || active.pending} onClick={() => void action.run(async () => {
        setIssued(await api<Trial>('/trials/start', { method: 'POST', body: { blueprintId: id, confirmed: true } }))
      })}>Start exam</button>
    </Panel>}
  </>
}
