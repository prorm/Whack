import { useState } from 'react'
import type { Api } from '../platform/contract'
import { LoadState, Message, useAction, useRemote } from './shared'

type Feedback = { correct: boolean; expectedIncrease: number; feedback: string[] }
type Incident = { samples: { time: number; total: number }[]; logs: { id: string; text: string }[]; latest: Feedback | null }
type Placement = { courseId: string; version: number; unitId: string }

export function BeaconPractice({ api, placement }: { api: Api; placement: Placement }) {
  const query = new URLSearchParams({ ...placement, version: String(placement.version) })
  const incident = useRemote<Incident>(api, '/learner/beacon-practice?' + query)
  const [answer, setAnswer] = useState('')
  const [eventId, setEventId] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID())
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const action = useAction()
  if (!incident.data) return <LoadState label="Loading the Beacon practice incident…" error={incident.error} retry={incident.reload} />
  const result = feedback ?? incident.data.latest
  return <section className="cx-stack">
    <h4>Investigate a counter drop</h4>
    <p>The checkout counter changed during a rollout. Calculate the reset-adjusted request count and identify the log that supports your diagnosis.</p>
    <table className="cx-beacon-samples"><caption>Checkout counter samples</caption>
      <thead><tr><th scope="col">Time (s)</th><th scope="col">Counter</th></tr></thead>
      <tbody>{incident.data.samples.map(({ time, total }) => <tr key={time}><td>{time}</td><td>{total}</td></tr>)}</tbody>
    </table>
    <form className="cx-stack" onSubmit={event => {
      event.preventDefault()
      void action.run(async () => {
        setFeedback(await api<Feedback>('/learner/beacon-practice', {
          method: 'POST', body: { ...placement, increase: Number(answer), logId: eventId, idempotencyKey },
        }))
        setIdempotencyKey(crypto.randomUUID())
      })
    }}>
      <label className="cx-field">Reset-adjusted count<input required type="number" min={0} max={10000} step={1} value={answer}
        onChange={event => { setAnswer(event.target.value); setIdempotencyKey(crypto.randomUUID()) }} /></label>
      <fieldset className="cx-fieldset"><legend>Which log event explains the drop?</legend>
        {incident.data.logs.map(log => <label className="cx-check" key={log.id}>
          <input type="radio" name={placement.unitId + '-log'} value={log.id} checked={eventId === log.id} required
            onChange={() => { setEventId(log.id); setIdempotencyKey(crypto.randomUUID()) }} /><span>{log.text}</span>
        </label>)}
      </fieldset>
      <button className="cx-button cx-primary" type="submit" disabled={action.busy || !answer || !eventId}>Check practice</button>
    </form>
    {result && <Message>{result.correct ? 'Practice check passed.' : 'Review the reset and log evidence.'}{' '}
      {result.feedback.join(' ')} Expected count: {result.expectedIncrease}. This practice does not issue evidence.</Message>}
    {action.error && <Message error>{action.error}</Message>}
  </section>
}
