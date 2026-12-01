import { lazy, Suspense, useEffect, useState } from 'react'
import { newId } from '../../api'
import type { Api, CourseDTO, ReviewedMotionArtifact } from '../platform/contract'
import { ActionLink, Badge, LoadState, Message, PageHeading, Panel, stamp, useAction, useRemote } from './shared'
import { CONCEPTS } from '../motion/concepts'

const RevisionReels = lazy(() => import('./Motion').then((module) => ({ default: module.RevisionReels })))
const ReelFeed = lazy(() => import('./ReelFeed').then((module) => ({ default: module.ReelFeed })))
// Review topics the reel engine covers. Their due cards appear inside the recommended feed, not twice.
const REEL_TOPICS = new Set(Object.values(CONCEPTS).map((concept) => concept.reviewTopic))

interface Card { id: string; conceptId?: string; title: string; question: string; options: string[]; expectedVersion: number; dueAt: string }
interface Settings { desiredRetention: number; dailyLimit: number }
interface Queue { items: Card[]; settings: Settings; reviewedToday: number; workload: { date: string; count: number }[]; algorithm: string; learnedConcepts?: string[] }
interface Feedback { correct: boolean; dueAt: string; explanation: string }
const ratings = ['Again', 'Hard', 'Good', 'Easy']

function useEnrolledReels(api: Api, enabled: boolean) {
  const enrollment = useRemote<{ items: { courseId: string; version: number }[] }>(api, enabled ? '/learner/enrollments' : null)
  const requests = enrollment.data?.items.map(({ courseId, version }) => `/courses/${encodeURIComponent(courseId)}?version=${version}`).join('\n') ?? ''
  const [loaded, setLoaded] = useState<{ requests: string; items: { artifact: ReviewedMotionArtifact; courseVersion: number }[] }>()
  useEffect(() => {
    if (!requests) return
    const controller = new AbortController()
    void Promise.allSettled(requests.split('\n').map((path) => api<CourseDTO>(path, { signal: controller.signal }))).then((courses) => {
      if (controller.signal.aborted) return
      const items = courses.flatMap((course) => course.status === 'fulfilled'
        ? course.value.modules.flatMap((module) => module.units.flatMap((unit) =>
          (unit.reviewedAi?.motion ?? []).map((artifact) => ({ artifact, courseVersion: course.value.version })))) : [])
      setLoaded({ requests, items: [...new Map(items.map((item) => [item.artifact.provenance.artifactHash, item])).values()] })
    })
    return () => controller.abort()
  }, [api, requests])
  return loaded?.requests === requests ? loaded.items : []
}

function ReviewCard({ card, api, next }: { card: Card; api: Api; next: () => void }) {
  const [answer, setAnswer] = useState<number>()
  const [rated, setRated] = useState<Feedback>()
  const [eventId] = useState(newId)
  const action = useAction()
  function rate(rating: string) {
    void action.run(async () => {
      setRated(await api<Feedback>(`/learner/reviews/${card.id}/rate`, { method: 'POST', body: {
        eventId, rating, option: answer, expectedVersion: card.expectedVersion,
      } }))
    })
  }
  return <Panel title={card.title} className="cx-revision-card">
    <Badge tone="info">Due {stamp(card.dueAt)}</Badge>
    <fieldset className="cx-fieldset" disabled={action.busy || !!rated}><legend>{card.question}</legend>
      {card.options.map((option, index) => <label className="cx-check" key={option}>
        <input type="radio" name={card.id} checked={answer === index} onChange={() => setAnswer(index)} /><span>{option}</span></label>)}
    </fieldset>
    {action.error && <Message error>{action.error}</Message>}
    {rated ? <><Message error={!rated.correct}>{rated.correct ? 'Correct. ' : 'Review this again. '}{rated.explanation}</Message>
      <p>Next review {stamp(rated.dueAt)}.</p><button className="cx-button cx-primary" onClick={next}>Continue revising</button></>
      : <><p>After you choose an answer, rate how hard it was to recall.</p>
        <div className="cx-actions">{ratings.map((rating) => <button className="cx-button cx-secondary" key={rating}
          disabled={answer === undefined || action.busy} onClick={() => rate(rating)}>{rating}</button>)}</div></>}
  </Panel>
}

function Preferences({ api, current, saved }: { api: Api; current: Settings; saved: () => void }) {
  const [retention, setRetention] = useState(current.desiredRetention)
  const [limit, setLimit] = useState(current.dailyLimit)
  const action = useAction()
  return <form className="cx-form" onSubmit={(e) => { e.preventDefault(); void action.run(async () => {
    await api('/learner/reviews/settings', { method: 'POST', body: { desiredRetention: retention, dailyLimit: limit } })
    saved()
  }) }}>
    <label>Desired retention<input type="number" min=".8" max=".95" step=".01" value={retention} onChange={(e) => setRetention(Number(e.target.value))} /></label>
    <label>Daily review limit<input type="number" min="10" max="15" step="1" value={limit} onChange={(e) => setLimit(Number(e.target.value))} /></label>
    {action.error && <Message error>{action.error}</Message>}
    <button className="cx-button cx-secondary" disabled={action.busy}>Save revision preferences</button>
  </form>
}

export function Revision({ api }: { api: Api }) {
  const queue = useRemote<Queue>(api, '/learner/reviews')
  const data = queue.data
  const [feedCardIds, setFeedCardIds] = useState<string[]>()
  const textCards = data?.items.filter((card) => feedCardIds ? !feedCardIds.includes(card.id) : !REEL_TOPICS.has(card.conceptId ?? '')) ?? []
  const reviewed = useEnrolledReels(api, Boolean(data?.learnedConcepts?.length))
  return <>
    <PageHeading title="Revise what you missed">Short questions revisit the concepts you missed in practice or assessment.</PageHeading>
    {!data ? <LoadState error={queue.error} retry={queue.reload} label="Loading scheduled reviews…" /> : <>
      <Panel title="Revision schedule">
        <div className="cx-tags"><Badge>{data.algorithm}</Badge><Badge>{data.reviewedToday}/{data.settings.dailyLimit} reviewed today</Badge></div>
        <p>The retention setting guides the scheduler. The workload shows cards currently due on each day.</p>
        <details><summary>Review preferences and upcoming workload</summary>
          <Preferences key={JSON.stringify(data.settings)} api={api} current={data.settings} saved={queue.reload} />
          {data.workload.length > 0 && <dl className="cx-data">{data.workload.map(({ date, count }) => <div key={date}><dt>{date}</dt><dd>{count} cards</dd></div>)}</dl>}
        </details>
      </Panel>
      <Panel title="Recommended for you">
        <p>Short reels picked for the exact mistakes you made and the concepts that are due. Each says why it was chosen. Watching never changes your schedule; your recall rating does.</p>
        <Suspense fallback={<Message>Loading the reel feed…</Message>}><ReelFeed api={api} onReviewed={queue.reload} onCardsShown={setFeedCardIds}
          settingsKey={JSON.stringify(data.settings)} /></Suspense>
      </Panel>
      {textCards.length > 0 ? <div className="cx-revision-feed" tabIndex={0} aria-label="Scrollable revision cards">
        {textCards.map((card) => <ReviewCard api={api} card={card} key={`${card.id}:${card.expectedVersion}`} next={queue.reload} />)}
      </div> : <Panel title="No other cards due"><ActionLink href="#/flux-reels" secondary>Open FLUX revision reels</ActionLink></Panel>}
      <Panel title="Reel library">
        <p>Revisit a concept you have already practised. To update the schedule, answer a due recall question and rate your recall.</p>
        <Suspense fallback={<Message>Loading reels…</Message>}><RevisionReels learnedConcepts={data.learnedConcepts ?? []} reviewed={reviewed} /></Suspense>
      </Panel>
    </>}
  </>
}
