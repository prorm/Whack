import { useState, type ReactNode } from 'react'
import type { Api } from '../platform/contract'
import { Badge, LoadState, Message, Panel, stamp, useAction, useRemote } from './shared'

interface Placement { courseId: string; version: number; unitId: string; resourceId: string }
interface Question {
  id: string; author: string; own: boolean; body: string; anchorSecond: number | null
  answers: { id: string; author: string; own: boolean; body: string; accepted: boolean }[]
}
interface ResourceCommunity {
  sampleSize: number; difficultyFit: number; helpfulEstimate: number; voteEligible: boolean
  ownVote: { helpful: boolean; difficulty: string } | null
  visibility: 'visible' | 'hidden' | 'pending_review'
  questions: Question[]
}
const root = '/learner/community'

function QuestionCard({ item, api, reload }: { item: Question; api: Api; reload: () => void }) {
  const [answer, setAnswer] = useState('')
  const action = useAction()
  function mutate(path: string, body?: object, method = 'POST') {
    void action.run(async () => { await api(path, { method, body }); setAnswer(''); reload() })
  }
  return <article className="cx-community-question">
    <div className="cx-row"><strong>{item.author}</strong>{item.anchorSecond !== null && <Badge>{item.anchorSecond} s</Badge>}
      {item.own && <button className="cx-button cx-secondary cx-small" disabled={action.busy}
        onClick={() => mutate(`${root}/questions/${item.id}`, undefined, 'DELETE')}>Withdraw question</button>}</div>
    <p>{item.body}</p>
    <ul className="cx-list">{item.answers.map((reply) => <li key={reply.id}>
      <span><strong>{reply.author}</strong><small>{reply.body}</small></span>
      <div className="cx-actions">{reply.accepted ? <Badge tone="good">Accepted</Badge> : item.own && <button className="cx-button cx-secondary cx-small"
        disabled={action.busy} onClick={() => mutate(`${root}/questions/${item.id}/accept`, { answerId: reply.id })}>Accept answer</button>}
        {reply.own && <button className="cx-button cx-secondary cx-small" disabled={action.busy}
          onClick={() => mutate(`${root}/answers/${reply.id}`, undefined, 'DELETE')}>Withdraw answer</button>}</div>
    </li>)}</ul>
    <form className="cx-form" onSubmit={(event) => { event.preventDefault(); mutate(`${root}/questions/${item.id}/answers`, { body: answer }) }}>
      <label>Reply<textarea value={answer} minLength={5} maxLength={1200} onChange={(event) => setAnswer(event.target.value)} /></label>
      <button className="cx-button cx-secondary cx-small" disabled={answer.trim().length < 5 || action.busy}>Reply to question</button>
    </form>
    {action.error && <Message error>{action.error}</Message>}
  </article>
}

export function CommunityResource({ api, placement, enrolled, children }: { api: Api; placement: Placement; enrolled: boolean; children: ReactNode }) {
  const query = new URLSearchParams({ ...placement, version: String(placement.version) })
  const status = useRemote<ResourceCommunity>(api, `${root}/resources?${query}`)
  const data = status.data
  const [helpful, setHelpful] = useState('yes')
  const [difficulty, setDifficulty] = useState('fits')
  const [reason, setReason] = useState('incorrect')
  const [question, setQuestion] = useState('')
  const [anchor, setAnchor] = useState('')
  const [saved, setSaved] = useState('')
  const action = useAction()
  function post(path: string, values: object, message: string) {
    void action.run(async () => {
      await api(`${root}/${path}`, { method: 'POST', body: { ...placement, ...values } })
      if (path === 'questions') { setQuestion(''); setAnchor('') }
      setSaved(message)
      status.reload()
    })
  }
  if (!data) return <LoadState error={status.error} retry={status.reload} label="Checking resource status…" />
  return <div>
    {data.visibility === 'visible' ? children : <Message error>
      {data.visibility === 'pending_review' ? 'This resource is held for mentor review.' : 'A mentor hid this resource.'}
    </Message>}
    {(data.sampleSize > 0 || enrolled) && <details className="cx-community"><summary>Resource discussion and feedback</summary>
      {data.sampleSize > 0 && <p>{Math.round(100 * data.helpfulEstimate)}% helpful estimate · {data.sampleSize} votes · {data.difficultyFit} rated the difficulty a fit</p>}
      {enrolled && <>
        {data.voteEligible ? <form className="cx-form" onSubmit={(event) => { event.preventDefault(); post('vote', { helpful: helpful === 'yes', difficulty }, 'Feedback saved.') }}>
          <label>Did this resource help?<select value={helpful} onChange={(event) => setHelpful(event.target.value)}><option value="yes">Yes</option><option value="no">No</option></select></label>
          <label>Difficulty<select value={difficulty} onChange={(event) => setDifficulty(event.target.value)}>
            <option value="fits">Fits this unit</option><option value="too_easy">Too easy</option><option value="too_hard">Too hard</option></select></label>
          <button className="cx-button cx-secondary" disabled={action.busy}>{data.ownVote ? 'Update feedback' : 'Save feedback'}</button>
        </form> : <p>Open this resource and attempt its unit checkpoint to leave feedback.</p>}
        <form className="cx-form" onSubmit={(event) => { event.preventDefault(); post('flag', { reason }, 'Flag sent to the moderation queue.') }}>
          <label>Flag reason<select value={reason} onChange={(event) => setReason(event.target.value)}>
            <option value="incorrect">Incorrect explanation</option><option value="broken">Broken resource</option><option value="unsafe">Unsafe guidance</option>
            <option value="attribution">Attribution issue</option></select></label>
          <button className="cx-button cx-secondary" disabled={action.busy}>Flag resource</button>
        </form>
        {data.questions.map((item) => <QuestionCard key={item.id} item={item} api={api} reload={status.reload} />)}
        <form className="cx-form" onSubmit={(event) => { event.preventDefault(); post('questions', {
          body: question, anchorSecond: anchor ? Number(anchor) : null,
        }, 'Question posted.') }}>
          <label>Question about this resource<textarea value={question} maxLength={1200} onChange={(event) => setQuestion(event.target.value)} /></label>
          <label>Timestamp in seconds (optional)<input type="number" min={0} value={anchor} onChange={(event) => setAnchor(event.target.value)} /></label>
          <button className="cx-button cx-secondary" disabled={question.trim().length < 5 || action.busy}>Post question</button>
        </form>
        <button className="cx-button cx-secondary cx-small" disabled={action.busy} onClick={() => void action.run(async () => {
          const content = await api(`${root}/export`)
          const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }))
          const link = document.createElement('a')
          link.href = url; link.download = 'capable-community-posts.json'; link.click()
          window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        })}>Export my posts</button>
      </>}
      {action.error && <Message error>{action.error}</Message>}{saved && <Message>{saved}</Message>}
    </details>}
  </div>
}

export function CommunityModeration({ api }: { api: Api }) {
  const queue = useRemote<{ flags: (Placement & { total: number })[]; questions: { id: string; body: string; at: string }[] }>(api, '/mentor/community')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const action = useAction()
  if (!queue.data) return <LoadState error={queue.error} retry={queue.reload} label="Loading assigned community items…" />
  return <div className="cx-grid cx-workspace">
    <Panel title="Resources awaiting moderation">
      {!queue.data.flags.length && <p>No assigned resource flags meet the review threshold.</p>}
      <ul className="cx-list">{queue.data.flags.map((flag) => <li key={`${flag.courseId}:${flag.version}:${flag.resourceId}`}>
        <span>{flag.resourceId}<small>{flag.total} distinct flags</small></span>
        <div className="cx-actions">{['restored', 'hidden'].map((decision) => <button className="cx-button cx-secondary" key={decision} disabled={action.busy}
          onClick={() => void action.run(async () => { await api('/mentor/community/flags/decision', { method: 'POST', body: { ...flag, decision } }); queue.reload() })}>
          {decision === 'restored' ? 'Restore resource' : 'Keep hidden'}</button>)}</div>
      </li>)}</ul>
      {action.error && <Message error>{action.error}</Message>}
    </Panel>
    <Panel title="Unanswered questions over 48 hours">
      {!queue.data.questions.length && <p>No assigned questions match this filter.</p>}
      {queue.data.questions.map((item) => <form className="cx-form" key={item.id} onSubmit={(event) => { event.preventDefault(); void action.run(async () => {
        await api(`${root}/questions/${item.id}/answers`, { method: 'POST', body: { body: drafts[item.id] } })
        queue.reload()
      }) }}>
        <blockquote className="cx-quote">{item.body}<small>{stamp(item.at)}</small></blockquote>
        <label>Mentor reply<textarea value={drafts[item.id] ?? ''} onChange={(event) => setDrafts({ ...drafts, [item.id]: event.target.value })} /></label>
        <button className="cx-button cx-primary" disabled={action.busy || (drafts[item.id]?.trim().length ?? 0) < 5}>Reply as mentor</button>
      </form>)}
    </Panel>
  </div>
}
