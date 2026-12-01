// Recommended revision feed (reel engine). The server picks the concept and the approved variant and stores why; this
// page shows that reason, plays the reel interactively, binds the prediction on the server, then offers the explicit
// recall rating (the only thing that reaches FSRS) and a fresh-number transfer problem. Watching awards nothing.
import { useCallback, useEffect, useRef, useState } from 'react'
import { newId } from '../../api'
import { durationInFrames, transcript, type MotionLessonSpec } from '../motion/spec'
import { TONE_LEVELS, type ToneLevel } from '../motion/tone'
import type { Api } from '../platform/contract'
import { LessonPlayer, MotionVideo } from './Motion'
import { ViralCutsForConcept } from './ViralCut'
import { Badge, Message, Panel, errorText, stamp, useAction, useRemote } from './shared'

interface Card { id: string; title: string; question: string; options: string[]; expectedVersion: number; dueAt: string }
interface Variant { artifactHash: string; lessonId: string; format: 'clean' | 'roast' | 'pov'; toneLevel: ToneLevel; origin: string; approvalKind: 'human' | 'rehearsal' | null; narrated: boolean; spec: MotionLessonSpec; reason: string
  breakdown: Record<string, number>; propensity: number; arm: string; filtered: { artifactHash: string; reason: string }[] }
interface Item { impressionId: string; kind: 'reel' | 'text-card'; conceptId: string; title: string; due: boolean; extra: boolean; reason: string
  conceptBreakdown: Record<string, number>; policyVersion: string; card: Card | null; variant: Variant | null
  progress: { predicted: boolean; predictionCorrect: boolean | null; recallLinked: boolean; completed: boolean; transferIssued: boolean } }
interface Session { sessionKey: string; items: Item[]; policyVersion: string; empty: string | null }
interface Prefs { toneMax: ToneLevel; preferredFormat: 'any' | 'clean' | 'roast' | 'pov'; experimentConsent: boolean; profanityOptIn: boolean; version: number }

const FORMAT_LABEL = { clean: 'Clean', roast: 'Roast', pov: 'POV story' }
const ratings = ['Again', 'Hard', 'Good', 'Easy']
const sessionStore = 'capx:reel-session'

function useSession(api: Api, settingsKey: string) {
  const [state, setState] = useState<{ data?: Session; error?: string; loading: boolean }>({ loading: true })
  const request = useRef(0)
  const active = useRef<{ key: string; includeExtras: boolean } | null>(null)
  const previousSettings = useRef(settingsKey)
  const load = useCallback(async (options: { fresh?: boolean; includeExtras?: boolean } = {}) => {
    const id = ++request.current
    setState((current) => ({ ...current, loading: true, error: undefined }))
    if (!active.current || options.fresh) {
      let saved = null
      try { saved = sessionStorage.getItem(sessionStore) } catch { /* Storage is optional. */ }
      const key = !options.fresh && saved ? saved : `feed-${newId()}`
      active.current = { key, includeExtras: Boolean(options.includeExtras) }
      try { sessionStorage.setItem(sessionStore, key) } catch { /* Storage is optional. */ }
    }
    const { key, includeExtras } = active.current
    try {
      const data = await api<Session>('/learner/reels/session', { method: 'POST', body: { sessionKey: key, includeExtras } })
      if (id === request.current) setState({ loading: false, data })
    } catch (error) {
      if (id === request.current) setState({ loading: false, error: errorText(error) })
    }
  }, [api])
  useEffect(() => {
    const changed = previousSettings.current !== settingsKey
    previousSettings.current = settingsKey
    void load({ fresh: changed })
  }, [load, settingsKey])
  return { ...state, load }
}

export function ReelFeed({ api, onReviewed, onCardsShown, settingsKey }: { api: Api; onReviewed?: () => void; onCardsShown: (ids: string[]) => void; settingsKey: string }) {
  const session = useSession(api, settingsKey)
  const followUps = useRemote<{ items: { impressionId: string; title: string }[] }>(api, '/learner/reels/follow-ups')
  const [prefs, setPrefs] = useState<Prefs>()
  const preferences = useAction()
  function loadPrefs() { return api<Prefs>('/learner/reels/prefs').then(setPrefs) }
  useEffect(() => { void loadPrefs().catch(() => {}) }, [api])
  useEffect(() => {
    if (session.data || session.error) onCardsShown(session.data?.items.flatMap(item => item.card ? [item.card.id] : []) ?? [])
  }, [onCardsShown, session.data, session.error])
  async function savePrefs(next: Omit<Prefs, 'version'>) {
    if (!prefs) return
    setPrefs(await api<Prefs>('/learner/reels/prefs', { method: 'POST', body: { ...next, expectedVersion: prefs.version } }))
    await session.load({ fresh: true })
  }
  return <section className="cx-reel-engine" aria-label="Recommended revision reels">
    {prefs && <ReelPreferences key={prefs.version} prefs={prefs} save={savePrefs} />}
    {preferences.error && <Message error>{preferences.error} <button className="cx-button cx-secondary" onClick={() => void preferences.run(loadPrefs)}>Reload preferences</button></Message>}
    {session.loading && !session.data ? <Message>Choosing your revision reels…</Message>
      : session.error ? <Message error>{session.error} <button className="cx-button cx-secondary" onClick={() => void session.load()}>Retry</button></Message>
        : session.data && <>
          {session.data.items.length === 0 && <Panel title="No recommended reels"><p>{session.data.empty}</p>
            <div className="cx-actions">
              <button className="cx-button cx-secondary" disabled={session.loading} onClick={() => void session.load({ fresh: true })}>Refresh recommendations</button>
              <button className="cx-button cx-secondary" disabled={session.loading} onClick={() => void session.load({ fresh: true, includeExtras: true })}>Choose extra practice</button>
            </div></Panel>}
          <div className="cx-reel-feed" aria-label="Recommended reels" aria-busy={session.loading}>
            {session.data.items.map((item) => <FeedItem key={item.impressionId} api={api} item={item}
              changingPrefs={preferences.busy || session.loading} toneMax={prefs?.toneMax ?? 0}
              lessSpicy={prefs ? () => void preferences.run(() => savePrefs({ ...prefs, toneMax: Math.max(0, prefs.toneMax - 1) as ToneLevel, profanityOptIn: false })) : undefined}
              cleanVersion={prefs ? () => void preferences.run(() => savePrefs({ ...prefs, toneMax: 0, preferredFormat: 'clean', profanityOptIn: false })) : undefined}
              onReviewed={onReviewed} />)}
          </div>
          {session.data.items.length > 0 && <div className="cx-actions">
            <button className="cx-button cx-secondary" disabled={session.loading} onClick={() => void session.load({ fresh: true, includeExtras: true })}>Add extra practice</button>
          </div>}
        </>}
    {!!followUps.data?.items.length && <Panel title="Next-day practice">
      {followUps.data.items.map(({ impressionId, title }) => <TransferCheck key={impressionId} api={api} impressionId={impressionId} followUp={title} />)}
    </Panel>}
  </section>
}

function ReelPreferences({ prefs, save }: { prefs: Prefs; save: (next: Omit<Prefs, 'version'>) => Promise<void> }) {
  const [draft, setDraft] = useState(prefs)
  const action = useAction()
  return <details className="cx-panel cx-reel-prefs">
    <summary>Reel style and experiments · {['Clean', 'Sarcastic', 'Spicy'][prefs.toneMax]}{prefs.preferredFormat !== 'any' ? ` · prefers ${FORMAT_LABEL[prefs.preferredFormat]}` : ''}</summary>
    <form className="cx-form" onSubmit={(event) => { event.preventDefault(); void action.run(() => save(draft)) }}>
      <fieldset className="cx-fieldset"><legend>Tone</legend>
        {([0, 1, 2] as ToneLevel[]).map((level) => <label className="cx-check" key={level}>
          <input type="radio" name="reel-tone" checked={draft.toneMax === level} onChange={() => setDraft({ ...draft, toneMax: level, profanityOptIn: level === 2 ? draft.profanityOptIn : false })} />
          <span>{TONE_LEVELS[level]}</span></label>)}
        {draft.toneMax === 2 && <label className="cx-check"><input type="checkbox" checked={draft.profanityOptIn} onChange={(event) => setDraft({ ...draft, profanityOptIn: event.target.checked })} />
          <span>I am an adult and I opt in to mild swearing in reels. I can switch this off at any time.</span></label>}
      </fieldset>
      <label>Preferred style
        <select value={draft.preferredFormat} onChange={(event) => setDraft({ ...draft, preferredFormat: event.target.value as Prefs['preferredFormat'] })}>
          <option value="any">No preference</option><option value="clean">Clean</option><option value="roast">Roast (comedy)</option><option value="pov">POV story</option>
        </select></label>
      <label className="cx-check"><input type="checkbox" checked={draft.experimentConsent} onChange={(event) => setDraft({ ...draft, experimentConsent: event.target.checked })} />
        <span>Help improve reels. Sometimes show me another eligible style at random and record how I do on the follow-up problem. My review schedule stays separate.</span></label>
      {action.error && <Message error>{action.error}</Message>}
      <button className="cx-button cx-secondary" disabled={action.busy || (draft.toneMax === 2 && !draft.profanityOptIn)}>Save reel preferences</button>
    </form>
  </details>
}

function WhyThisReel({ item }: { item: Item }) {
  const concept = item.conceptBreakdown
  const variant = item.variant
  return <details className="cx-why-reel">
    <summary>Why this reel</summary>
    <p>{item.reason}</p>
    {variant && <p>{variant.reason}</p>}
    <dl className="cx-data">
      <div><dt>Due</dt><dd>{concept.due}</dd></div><div><dt>Recent mistake</dt><dd>{concept.misconception}</dd></div>
      <div><dt>Role relevance</dt><dd>{concept.role}</dd></div><div><dt>Recently seen</dt><dd>{concept.seen}</dd></div>
      <div><dt>Concept priority</dt><dd>{concept.priority}</dd></div>
      {variant && <>
        <div><dt>Misconception match</dt><dd>{variant.breakdown.misconceptionMatch}</dd></div><div><dt>Learning gain estimate</dt><dd>{variant.breakdown.gain}</dd></div>
        <div><dt>Tone fit</dt><dd>{variant.breakdown.toneFit}</dd></div><div><dt>Novelty</dt><dd>{variant.breakdown.novelty}</dd></div>
        <div><dt>Editorial prior</dt><dd>{variant.breakdown.editorialPrior}</dd></div><div><dt>Variant score</dt><dd>{variant.breakdown.score}</dd></div>
        <div><dt>Selection chance</dt><dd>{Math.round(variant.propensity * 100)}% ({variant.arm})</dd></div>
      </>}
    </dl>
    {variant && variant.filtered.length > 0 && <p className="cx-note">Other versions were filtered for {Array.from(new Set(variant.filtered.map((entry) => entry.reason))).join(', ')}.</p>}
    <p className="cx-note">Scores use your review schedule, mistakes and settings. The learning gain estimate includes an editorial starting point.</p>
  </details>
}

function FeedItem({ api, item, changingPrefs, toneMax, lessSpicy, cleanVersion, onReviewed }: {
  api: Api; item: Item; changingPrefs: boolean; toneMax: ToneLevel; lessSpicy?: () => void; cleanVersion?: () => void; onReviewed?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [watched, setWatched] = useState(item.progress.completed)
  const [completionError, setCompletionError] = useState('')
  const completionWatchMs = useRef(0)
  const lastSent = useRef(0)
  const onChoice = useCallback((choice: number) =>
    api<{ choice: number; correct: boolean; branchScene: string | null }>(`/learner/reels/impressions/${item.impressionId}/prediction`, { method: 'POST', body: { choice } }),
  [api, item.impressionId])
  const fps = item.variant?.spec.fps ?? 30
  const finalFrame = item.variant ? durationInFrames(item.variant.spec) - 1 : 0
  const onWatch = useCallback(({ watchMs, ended }: { watchMs: number; ended: boolean }) => {
    const now = Date.now()
    if (!ended && now - lastSent.current < 5_000) return
    lastSent.current = now
    if (ended) { completionWatchMs.current = watchMs; setCompletionError('') }
    void api(`/learner/reels/impressions/${item.impressionId}/progress`, { method: 'POST', body: { watchMs, completed: ended } })
      .then(() => { if (ended) setWatched(true) })
      .catch((failure) => { if (ended) setCompletionError(errorText(failure)) })
  }, [api, item.impressionId])
  const spicy = item.variant && item.variant.toneLevel > 0
  return <article className="cx-reel-item cx-reel-recommended" data-concept={item.conceptId}>
    <header className="cx-reel-head">
      <h3>{item.title}</h3>
      <div className="cx-tags">
        {item.due && <Badge tone="info">Due for review</Badge>}{item.extra && <Badge>Extra practice</Badge>}
        {item.variant ? <><Badge>{FORMAT_LABEL[item.variant.format]}</Badge><Badge tone={item.variant.origin === 'authored' ? 'neutral' : 'warn'}>{item.variant.origin === 'authored' ? 'Authored' : 'Model-drafted'}</Badge>
          {item.variant.approvalKind === 'rehearsal' && <Badge tone="warn">Scripted rehearsal approval</Badge>}
          {item.variant.approvalKind === 'human' && <Badge tone="good">Human-approved</Badge>}</>
          : !item.progress.recallLinked && <Badge>Text recall</Badge>}
      </div>
    </header>
    <WhyThisReel item={item} />
    {item.variant && <>
      {open ? <LessonPlayer spec={item.variant.spec} compact autoPlay onChoice={onChoice} onWatch={onWatch} />
        : <div><button className="cx-button cx-primary" onClick={() => setOpen(true)}>Play reel · {Math.round((finalFrame + 1) / fps)} s</button></div>}
      {item.variant.narrated && <details><summary>Watch with narration</summary>
        <MotionVideo path={`/media/capx/reels/play/${item.impressionId}`} title={item.variant.spec.title} />
        <p className="cx-note">Open the interactive reel to answer the prediction.</p>
      </details>}
      <ViralCutsForConcept conceptId={item.conceptId} toneMax={toneMax} />
      <details className="cx-reel-transcript"><summary>Transcript</summary><pre>{transcript(item.variant.spec)}</pre></details>
      {spicy && <div className="cx-actions">
        {spicy && lessSpicy && <button className="cx-button cx-secondary" disabled={changingPrefs} onClick={lessSpicy}>Less spicy</button>}
        {cleanVersion && item.variant.format !== 'clean' && <button className="cx-button cx-secondary" disabled={changingPrefs} onClick={cleanVersion}>Show me a clean version</button>}
      </div>}
      {completionError && <Message error>{completionError} <button className="cx-button cx-secondary" onClick={() => onWatch({ watchMs: completionWatchMs.current, ended: true })}>Save completion again</button></Message>}
    </>}
    {item.card && (item.kind === 'text-card' || watched || item.progress.recallLinked) &&
      <RecallCard api={api} card={item.card} impressionId={item.impressionId} linked={item.progress.recallLinked} onReviewed={onReviewed} />}
    {item.variant && watched && <TransferCheck api={api} impressionId={item.impressionId} />}
  </article>
}

function RecallCard({ api, card, impressionId, linked, onReviewed }: { api: Api; card: Card; impressionId: string; linked: boolean; onReviewed?: () => void }) {
  const [answer, setAnswer] = useState<number>()
  const [rated, setRated] = useState<{ correct: boolean; dueAt: string; explanation: string }>()
  const action = useAction()
  function rate(rating: string) {
    void action.run(async () => {
      const result = await api<{ correct: boolean; dueAt: string; explanation: string }>(`/learner/reviews/${card.id}/rate`, {
        method: 'POST', body: { eventId: impressionId, reelImpressionId: impressionId, rating, option: answer, expectedVersion: card.expectedVersion },
      })
      setRated(result)
      onReviewed?.()
    })
  }
  if (linked && !rated) return <Message>Your recall rating is saved.</Message>
  return <div className="cx-recall-card">
    <h4>Recall: {card.title}</h4>
    <fieldset className="cx-fieldset" disabled={action.busy || !!rated}><legend>{card.question}</legend>
      {card.options.map((option, index) => <label className="cx-check" key={option}>
        <input type="radio" name={`recall-${card.id}`} checked={answer === index} onChange={() => setAnswer(index)} /><span>{option}</span></label>)}
    </fieldset>
    {action.error && <Message error>{action.error}</Message>}
    {rated ? <><Message error={!rated.correct}>{rated.correct ? 'Correct. ' : 'Review this again. '}{rated.explanation}</Message><p>Next review {stamp(rated.dueAt)}.</p></>
      : <><p>Choose an answer, then rate how hard it was to recall. This is the only step that updates your revision schedule.</p>
        <div className="cx-actions">{ratings.map((rating) => <button className="cx-button cx-secondary" key={rating} disabled={answer === undefined || action.busy} onClick={() => rate(rating)}>{rating}</button>)}</div></>}
  </div>
}

function TransferCheck({ api, impressionId, followUp }: { api: Api; impressionId: string; followUp?: string }) {
  type Result = { choice: number; correct: boolean; correctOption: string; explanation: string }
  const [item, setItem] = useState<{ id: string; question: string; options: string[] }>()
  const [result, setResult] = useState<Result | null>()
  const [choice, setChoice] = useState<number>()
  const action = useAction()
  const load = () => action.run(async () => {
    const data = await api<NonNullable<typeof item> & { result: Result | null }>(`/learner/reels/impressions/${impressionId}/transfer`, {
      method: 'POST', body: { delayed: Boolean(followUp) },
    })
    setItem(data)
    setResult(data.result)
    setChoice(data.result?.choice)
  })
  const answer = () => action.run(async () => {
    if (!item || choice === undefined) return
    setResult(await api(`/learner/reels/transfer/${item.id}/answer`, { method: 'POST', body: { choice } }))
  })
  if (!item) return <div className="cx-transfer"><button className="cx-button cx-secondary" disabled={action.busy} onClick={() => void load()}>
    {followUp ? `Try a follow-up on ${followUp}` : 'Try a fresh problem (new numbers)'}</button>
    {action.error && <Message error>{action.error}</Message>}</div>
  return <div className="cx-transfer">
    <h4>{followUp ? `Follow-up · ${followUp}` : 'Fresh problem · new numbers'}</h4>
    <fieldset className="cx-fieldset" disabled={!!result || action.busy}><legend>{item.question}</legend>
      {item.options.map((option, index) => <label className="cx-check" key={option}>
        <input type="radio" name={`transfer-${item.id}`} checked={choice === index} onChange={() => setChoice(index)} /><span>{option}</span></label>)}
    </fieldset>
    {result ? <Message error={!result.correct}>{result.correct ? 'Correct. ' : `Not this time: ${result.correctOption}. `}{result.explanation} Practice only: nothing is graded or awarded.</Message>
      : <button className="cx-button cx-primary" disabled={choice === undefined || action.busy} onClick={() => void answer()}>Check my answer</button>}
    {action.error && <Message error>{action.error}</Message>}
  </div>
}
