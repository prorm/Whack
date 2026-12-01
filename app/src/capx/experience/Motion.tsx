// Interactive Educational Motion lessons. The same validated MotionLessonSpec and the same trusted Remotion scene
// components that render the MP4 play here through @remotion/player, but the web layer adds what a video file cannot:
// the player pauses at each prediction, the learner commits an answer, gets feedback, can change the simulator inputs
// and watch the visuals recompute, then resumes. Predictions are practice: nothing here grades, awards or schedules.
import { Player, type PlayerRef } from '@remotion/player'
import { MotionLesson } from '@motion/MotionLesson'
import { useEffect, useMemo, useRef, useState } from 'react'
import { buildLesson, duplicateChargeExplainer, LESSON_IDS, refundInvariantExplainer, type LessonId } from '../motion/lessons'
import { formatPaise } from '../motion/simulate'
import { contentHash, dimensions, durationInFrames, predictionPauses, resolveText, sceneStarts, transcript, validateLesson, type MotionLessonSpec } from '../motion/spec'
import type { ReviewedMotionArtifact } from '../platform/contract'
import { PublishedAiProvenance } from './AiReview'
import { ActionLink, Badge, errorText, Message, PageHeading, Panel } from './shared'

type Render = { rendered: boolean; durationSeconds: number | null; narration?: 'elevenlabs-aligned' | null }
type Status = { items: (Render & { id: string; specHash: string })[] }
const isLesson = (value: string | undefined): value is LessonId => !!value && (LESSON_IDS as string[]).includes(value)
const prefersReduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

function useMediaStatus() {
  const [status, setStatus] = useState<Status | null>()
  useEffect(() => {
    const controller = new AbortController()
    void fetch('/media/capx/motion/status', { signal: controller.signal, cache: 'no-store' }).then((response) => response.ok ? response.json() : null)
      .then((value) => { if (!controller.signal.aborted) setStatus(value) })
      .catch(() => { if (!controller.signal.aborted) setStatus(null) })
    return () => controller.abort()
  }, [])
  return status
}

type Pause = ReturnType<typeof predictionPauses>[number]
type ChoiceResult = { choice: number; correct: boolean; branchScene: string | null }
export function LessonPlayer({ spec, compact, autoPlay, onPrediction, onChoice, onWatch }: {
  spec: MotionLessonSpec; compact?: boolean; autoPlay?: boolean; onPrediction?: (correct: boolean) => void
  /** Reel engine: report the chosen answer; the server binds correctness and the counterfactual branch. */
  onChoice?: (choice: number) => Promise<ChoiceResult>
  /** Reel engine telemetry only (frames watched, finished). Never scheduling or evidence. */
  onWatch?: (event: { watchMs: number; ended: boolean }) => void
}) {
  const player = useRef<PlayerRef>(null)
  const [pending, setPending] = useState<Pause | null>(null)
  const [choice, setChoice] = useState<number | null>(null)
  const [bound, setBound] = useState<ChoiceResult | null>(null)
  const [choiceError, setChoiceError] = useState('')
  const pausedFor = useRef<string | null>(null)
  const answered = useRef(new Set<string>())
  const [reduced, setReduced] = useState(prefersReduced)
  const [captions, setCaptions] = useState(true)
  const pauses = useMemo(() => predictionPauses(spec), [spec])
  const onWatchRef = useRef(onWatch)
  const playback = useRef({ lastFrame: -1, lastTime: 0, watchMs: 0 })
  useEffect(() => { onWatchRef.current = onWatch }, [onWatch])
  const panel = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!pending) return
    panel.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })
    panel.current?.querySelector('input')?.focus({ preventScroll: true })
  }, [pending, reduced])
  const { width, height } = dimensions(spec.aspect)
  useEffect(() => {
    const ref = player.current
    if (!ref) return
    const onFrame = ({ detail }: { detail: { frame: number } }) => {
      if (onWatchRef.current) {
        const current = playback.current
        const now = performance.now()
        const delta = now - current.lastTime
        if (ref.isPlaying() && current.lastFrame >= 0 && detail.frame > current.lastFrame && delta < 500) {
          const elapsedFrames = (detail.frame - current.lastFrame) * 1000 / spec.fps
          current.watchMs += Math.min(delta, elapsedFrames)
        }
        current.lastFrame = detail.frame
        current.lastTime = now
        if (ref.isPlaying()) onWatchRef.current({ watchMs: Math.round(current.watchMs), ended: false })
      }
      if (pausedFor.current) return
      const due = pauses.find((pause) => !answered.current.has(pause.sceneId) && detail.frame >= pause.frame - 2 && (onChoice || detail.frame <= pause.frame + 6))
      if (due) {
        pausedFor.current = due.sceneId
        ref.pause()
        ref.seekTo(due.frame)
        setChoice(null)
        setBound(null)
        setChoiceError('')
        setPending(due)
      }
    }
    const onEnded = () => onWatchRef.current?.({ watchMs: Math.round(playback.current.watchMs), ended: true })
    ref.addEventListener('frameupdate', onFrame)
    ref.addEventListener('ended', onEnded)
    return () => { ref.removeEventListener('frameupdate', onFrame); ref.removeEventListener('ended', onEnded) }
  }, [onChoice, pauses, spec])
  async function choose(index: number) {
    if (!pending) return
    setChoice(index)
    setBound(null)
    setChoiceError('')
    onPrediction?.(index === pending.answerIndex)
    if (onChoice) {
      try {
        const result = await onChoice(index)
        setChoice(result.choice)
        setBound(result)
      } catch (failure) {
        setChoiceError(errorText(failure))
      }
    }
  }
  function resume() {
    if (!pending) return
    answered.current.add(pending.sceneId)
    pausedFor.current = null
    setPending(null)
    const branch = bound?.branchScene ?? (!onChoice && pending.branches?.find((entry) => entry.choice === choice)?.scene)
    const branchIndex = branch ? spec.scenes.findIndex((scene) => scene.id === branch) : -1
    player.current?.seekTo(branchIndex >= 0 ? sceneStarts(spec)[branchIndex] : pending.frame + 1)
    player.current?.play()
    stage.current?.focus({ preventScroll: true })
    if (onChoice) stage.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })
  }
  const facts = spec.facts
  return <div className={compact ? 'cx-motion cx-motion-compact' : 'cx-motion'}>
    <div className="cx-motion-stage" ref={stage} tabIndex={-1} role="region" aria-label="Lesson player" style={{ aspectRatio: `${width} / ${height}` }}>
      <Player ref={player} component={MotionLesson} inputProps={{ spec, interactive: true, reducedMotion: reduced, showCaptions: captions }}
        durationInFrames={durationInFrames(spec)} fps={spec.fps} compositionWidth={width} compositionHeight={height} initialFrame={autoPlay ? 0 : 20}
        style={{ width: '100%', height: '100%' }} controls={!pending} clickToPlay={!pending} acknowledgeRemotionLicense
        renderPoster={() => null} initiallyMuted autoPlay={autoPlay} />
    </div>
    <div className="cx-row cx-motion-tools">
      <label className="cx-check"><input type="checkbox" checked={captions} onChange={(event) => setCaptions(event.target.checked)} /><span>Captions</span></label>
      <label className="cx-check"><input type="checkbox" checked={reduced} onChange={(event) => setReduced(event.target.checked)} /><span>Reduced motion</span></label>
      <Badge>Interactive · captions and transcript</Badge>
    </div>
    {pending && <section ref={panel} className="cx-motion-predict" aria-live="polite" aria-label="Prediction">
      <h3>Predict before the reveal</h3>
      <p>{resolveText(pending.question, facts)}</p>
      <fieldset className="cx-fieldset" disabled={choice !== null}>
        <legend>Choose one answer</legend>
        {pending.choices.map((text, index) => <label className="cx-check" key={text}>
          <input type="radio" name={`predict-${spec.id}-${pending.sceneId}`} checked={choice === index} onChange={() => void choose(index)} />
          <span>{resolveText(text, facts)}</span></label>)}
      </fieldset>
      {choice !== null && onChoice && !bound && (choiceError
        ? <Message error>{choiceError} <button className="cx-button cx-secondary" onClick={() => void choose(choice)}>Retry prediction</button></Message>
        : <Message>Saving your prediction…</Message>)}
      {choice !== null && (!onChoice || bound) && (() => {
        const correct = bound ? bound.correct : choice === pending.answerIndex
        if (!pending.branches?.length) return <>
          <Message error={!correct}>{correct ? 'Correct. ' : 'Not quite. '}{resolveText(pending.explanation, facts)}</Message>
          <button className="cx-button cx-primary" onClick={resume} autoFocus>Resume the lesson</button>
        </>
        // Counterfactual payoff: no red cross. The next scene runs the chosen answer through the simulator.
        return <>
          <Message>{correct
            ? `Correct. ${resolveText(pending.choices[pending.answerIndex], facts)}. Next, see what happens with the other answer.`
            : `You chose “${resolveText(pending.choices[choice], facts)}”. Let’s run that answer through the simulator and see what breaks, then replay the correct one.`}</Message>
          <button className="cx-button cx-primary" onClick={resume} autoFocus>{correct ? 'Play the what-if' : 'Run my answer'}</button>
        </>
      })()}
      <p className="cx-note">Predictions are practice. They never grade, award or change your revision schedule.</p>
    </section>}
  </div>
}

function Inputs({ id, value, setValue }: { id: LessonId; value: number; setValue: (value: number) => void }) {
  if (id === 'explainer-duplicate-charge') return <label className="cx-range">Deliveries of the same event: <strong>{value}</strong>
    <input type="range" min={1} max={6} step={1} value={value} onChange={(event) => setValue(Number(event.target.value))} /></label>
  if (id === 'explainer-refund-invariant') return <label className="cx-range">Second refund request: <strong>{formatPaise(value)}</strong>
    <input type="range" min={10_000} max={60_000} step={5_000} value={value} onChange={(event) => setValue(Number(event.target.value))} /></label>
  return null
}

function buildWith(id: LessonId, value: number): MotionLessonSpec {
  if (id === 'explainer-duplicate-charge') return duplicateChargeExplainer({ deliveries: value })
  if (id === 'explainer-refund-invariant') return refundInvariantExplainer({ refunds: [20_000, value] })
  return buildLesson(id)
}

/** Preview of an A9 draft spec from the admin pipeline. It renders only if it passes the same validator, and it is labelled. */
export function InlineMotionPreview({ candidate }: { candidate: unknown }) {
  const [open, setOpen] = useState(false)
  const checked = useMemo(() => validateLesson(candidate), [candidate])
  if (!checked.ok) return <Message error>The trusted renderer refused this draft. {checked.errors.slice(0, 3).join(' ')}</Message>
  const spec = candidate as MotionLessonSpec
  return <div className="cx-motion-draft-inline">
    <p>{spec.summary}</p>
    <div className="cx-tags"><Badge>{spec.aspect} · {Math.round(durationInFrames(spec) / spec.fps)} seconds</Badge>
      <Badge tone="warn">Review preview</Badge></div>
    {open ? <>
      <LessonPlayer spec={spec} compact={spec.aspect === '9:16'} autoPlay />
      <details><summary>Accessible transcript</summary><pre className="cx-transcript">{transcript(spec)}</pre></details>
    </> : <button type="button" className="cx-button cx-secondary" onClick={() => setOpen(true)}>Load trusted player</button>}
  </div>
}

function DraftPreview() {
  const draft = useMemo(() => {
    try { return JSON.parse(sessionStorage.getItem('capx:motion-draft') ?? 'null') as unknown } catch { return null }
  }, [])
  const checked = useMemo(() => validateLesson(draft), [draft])
  if (!draft) return <><PageHeading title="No motion draft selected" /><Message>Open a draft from Administration › Pipeline › AI stages.</Message></>
  if (!checked.ok) return <><PageHeading title="Draft rejected" /><Message error>The trusted renderer refused this draft: {checked.errors.slice(0, 5).join(' ')}</Message></>
  const spec = draft as MotionLessonSpec
  const fixture = spec.provenance.model?.startsWith('fixture:')
  return <>
    <PageHeading section={`Unreviewed ${fixture ? 'synthetic fixture' : 'model'} draft · ${spec.provenance.promptVersion ?? ''}`} title={spec.title}>{spec.summary}</PageHeading>
    <Message>{fixture ? 'This draft came from the labelled synthetic fixture transport, not a model.' : `Drafted by ${spec.provenance.model}.`} It passed the spec validator and plays through the trusted components. A mentor reviews it at G4 before any learner sees it.</Message>
    <LessonPlayer spec={spec} compact={spec.aspect === '9:16'} />
    <details><summary>Accessible transcript</summary><pre className="cx-transcript">{transcript(spec)}</pre></details>
  </>
}

export default function MotionLessonPage({ id, canReviewDraft = false }: { id?: string; canReviewDraft?: boolean }) {
  if (id === 'draft') return canReviewDraft ? <DraftPreview /> : <Message error>This draft preview requires a reviewer account.</Message>
  return <LessonPage id={id} />
}

/** Only the exact, approved course artifact can enter the learner player. */
function reviewedSpec(artifact: ReviewedMotionArtifact): MotionLessonSpec | null {
  if (artifact.provenance.approval !== 'human_approved' || !validateLesson(artifact.spec).ok) return null
  const spec = artifact.spec as MotionLessonSpec
  return spec.provenance.reviewStatus === 'approved' && artifact.contentHash === contentHash(spec) ? spec : null
}

function reviewedMediaPath(spec: MotionLessonSpec, courseVersion: number) {
  return `/media/capx/reviewed-motion/${encodeURIComponent(spec.binding.courseId)}/${courseVersion}/${encodeURIComponent(spec.id)}/${contentHash(spec)}`
}

function useReviewedRender(path: string | null) {
  const [render, setRender] = useState<{ path: string; result: Render | null }>()
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    void fetch(`${path}.json`, { signal: controller.signal, cache: 'no-store' }).then((response) => response.ok ? response.json() : null).then((value) => {
      if (!controller.signal.aborted) setRender({ path, result: value && typeof value.rendered === 'boolean' ? value : null })
    }).catch(() => { if (!controller.signal.aborted) setRender({ path, result: null }) })
    return () => controller.abort()
  }, [path])
  return render?.path === path ? render?.result : undefined
}

export function MotionVideo({ path, title, poster, autoPlay, onError }: {
  path: string; title: string; poster?: string; autoPlay?: boolean; onError?: () => void
}) {
  return <div className="cx-motion-media">
    <video controls playsInline autoPlay={autoPlay} preload="metadata" aria-label={title}
      poster={poster} src={`${path}.mp4`} onError={onError}>
      <track kind="captions" src={`${path}.vtt`} srcLang="en" label="English" default />
    </video>
  </div>
}

type PlaybackMode = 'interactive' | 'video'
function MotionPlayback({ spec, path, render, initialMode, autoPlay }: {
  spec: MotionLessonSpec; path: string; render?: Render | null; initialMode?: PlaybackMode; autoPlay?: boolean
}) {
  const [selected, setSelected] = useState<PlaybackMode | undefined>(initialMode)
  const [failed, setFailed] = useState(false)
  const available = render?.rendered && !failed
  const narrated = available && render.narration === 'elevenlabs-aligned'
  const mode = available ? selected ?? (narrated ? 'video' : 'interactive') : 'interactive'
  if (render === undefined && !selected && autoPlay) return <Message>Loading playback options…</Message>
  return <>
    {available && <div className="cx-actions" role="group" aria-label="Playback mode">
      <button type="button" className="cx-button cx-secondary" aria-pressed={mode === 'video'} onClick={() => setSelected('video')}>
        {narrated ? 'Watch with narration' : 'Watch captioned video'}
      </button>
      <button type="button" className="cx-button cx-secondary" aria-pressed={mode === 'interactive'} onClick={() => setSelected('interactive')}>
        {spec.kind === 'revision-reel' ? 'Open interactive reel' : 'Try the interactive lesson'}
      </button>
    </div>}
    {mode === 'video' ? <MotionVideo path={path} title={spec.title} autoPlay={autoPlay || selected === 'video'} onError={() => setFailed(true)} />
      : <LessonPlayer spec={spec} compact={spec.aspect === '9:16'} autoPlay={autoPlay} />}
    {failed && <Message>The matching video could not load. Continue in the interactive lesson.</Message>}
    <details><summary>Accessible transcript</summary><pre className="cx-transcript">{transcript(spec)}</pre></details>
  </>
}

function PublishedMotionPlayer({ spec, courseVersion, autoPlay }: { spec: MotionLessonSpec; courseVersion: number; autoPlay?: boolean }) {
  const path = reviewedMediaPath(spec, courseVersion)
  const render = useReviewedRender(path)
  return <MotionPlayback spec={spec} path={path} render={render} autoPlay={autoPlay} />
}

export function PublishedMotion({ artifact, courseVersion }: { artifact: ReviewedMotionArtifact; courseVersion: number }) {
  const [open, setOpen] = useState<PlaybackMode | null>(null)
  const spec = useMemo(() => reviewedSpec(artifact), [artifact])
  const path = spec ? reviewedMediaPath(spec, courseVersion) : null
  const render = useReviewedRender(path)
  if (!spec || spec.kind !== 'explainer') return null
  return <section className="cx-reviewed-motion">
    <h4>{spec.title}</h4>
    <p>{spec.summary}</p>
    <div className="cx-tags"><Badge tone="good">Human-approved lesson</Badge><Badge>{Math.round(durationInFrames(spec) / spec.fps)} seconds</Badge></div>
    {open ? <MotionPlayback key={`${courseVersion}-${artifact.contentHash}`} spec={spec} path={path!} render={render} initialMode={open} /> :
      <div className="cx-actions">
        {render?.narration === 'elevenlabs-aligned' && <button type="button" className="cx-button cx-primary" onClick={() => setOpen('video')}>Watch with narration</button>}
        <button type="button" className="cx-button cx-secondary" onClick={() => setOpen('interactive')}>Open interactive lesson</button>
      </div>}
    <PublishedAiProvenance value={artifact.provenance} label="Motion lesson" />
  </section>
}

function LessonPage({ id }: { id?: string }) {
  const status = useMediaStatus()
  const defaults: Record<string, number> = { 'explainer-duplicate-charge': 3, 'explainer-refund-invariant': 50_000 }
  const [value, setValue] = useState(defaults[id ?? ''] ?? 0)
  const lesson = isLesson(id) ? id : null
  const spec = useMemo(() => lesson ? buildWith(lesson, value) : null, [lesson, value])
  const checked = useMemo(() => spec ? validateLesson(spec) : null, [spec])
  if (!lesson || !spec) {
    return <><PageHeading section="Educational Motion Compiler" title="Motion lessons">
      Short explainers and revision reels compiled from validated lesson specs. Every number comes from a deterministic simulator.
    </PageHeading>
    <div className="cx-grid cx-cards">{LESSON_IDS.map((item) => {
      const built = buildLesson(item)
      const render = status?.items.find((entry) => entry.id === item)
      return <Panel key={item} title={built.title}>
        <div className="cx-tags"><Badge>{built.kind === 'explainer' ? 'Explainer · 16:9' : 'Revision reel · 9:16'}</Badge>
          <Badge tone={render?.rendered ? 'good' : undefined}>{render?.rendered ? `MP4 rendered · ${Math.round(render.durationSeconds ?? 0)} s` : 'Interactive only on this server'}</Badge></div>
        <p>{built.summary}</p>
        <ActionLink href={`#/motion/${item}`}>Open lesson</ActionLink>
      </Panel>
    })}</div></>
  }
  const render = status?.items.find((entry) => entry.id === lesson)
  const canonical = render?.rendered && render.specHash === contentHash(spec)
  const media = <Panel title={render?.narration ? 'Narrated video and transcript' : 'Rendered video and transcript'} className="cx-motion-media">
    {canonical ? <MotionVideo path={`/media/capx/motion/${lesson}`} title={spec.title} poster={`/media/capx/motion/${lesson}.jpg`} />
      : <p>{value !== defaults[lesson] ? 'You changed the scenario, so only the interactive version matches it.' : 'No rendered MP4 matching this lesson version is available on this server. The interactive player above renders the same spec.'}</p>}
    <details><summary>Accessible transcript</summary><pre className="cx-transcript">{transcript(spec)}</pre></details>
    <p className="cx-note">Spec {spec.id} v{spec.version} · hash {contentHash(spec).slice(0, 12)} · {spec.provenance.origin} · {canonical && render?.narration ? 'ElevenLabs narration' : 'Captions'}</p>
  </Panel>
  const voiceFirst = canonical && render?.narration === 'elevenlabs-aligned'
  return <>
    <PageHeading section={`${spec.kind === 'explainer' ? 'Explainer' : 'Revision reel'} · ${spec.binding.unitId.split('-unit-').pop()} · DEMO course`} title={spec.title}>{spec.summary}</PageHeading>
    {!checked?.ok ? <Message error>This lesson failed validation and cannot play: {checked?.errors.slice(0, 3).join(' ')}</Message> : <>
      {voiceFirst && media}
      <LessonPlayer key={contentHash(spec)} spec={spec} />
      {lesson in defaults && <Panel title="Change the scenario">
        <Inputs id={lesson} value={value} setValue={setValue} />
        <p>The simulator recomputes every figure, caption and ledger state. Watch the same scenes change.</p>
        <div className="cx-tags">{Object.entries(spec.facts[Object.keys(spec.facts)[0]]).filter(([, item]) => typeof item === 'string').slice(0, 5)
          .map(([key, item]) => <Badge key={key}>{key}: {String(item)}</Badge>)}</div>
      </Panel>}
      {!voiceFirst && media}
    </>}
  </>
}

/** Scrollable revision reels, only for concepts the learner has already met. Watching or predicting awards nothing. */
export function RevisionReels({ learnedConcepts, reviewed = [] }: {
  learnedConcepts: string[]; reviewed?: { artifact: ReviewedMotionArtifact; courseVersion: number }[]
}) {
  const status = useMediaStatus()
  const reels = LESSON_IDS.map((id) => buildLesson(id)).filter((spec) => spec.kind === 'revision-reel' && spec.reviewTopic && learnedConcepts.includes(spec.reviewTopic))
  const published = reviewed.flatMap(({ artifact, courseVersion }) => {
    const spec = reviewedSpec(artifact)
    return spec?.kind === 'revision-reel' && spec.reviewTopic && learnedConcepts.includes(spec.reviewTopic) ? [{ artifact, spec, courseVersion }] : []
  })
  const [open, setOpen] = useState<string | null>(null)
  if (!reels.length && !published.length) return <p>Reels appear here for concepts you have already practised and missed.</p>
  return <div className="cx-reel-feed" tabIndex={0} aria-label="Revision reels">
    {published.map(({ artifact, spec, courseVersion }) => <article key={artifact.provenance.artifactHash} className="cx-reel-item">
      <h3>{spec.title}</h3>
      {open === artifact.provenance.artifactHash ? <PublishedMotionPlayer spec={spec} courseVersion={courseVersion} autoPlay /> :
        <button className="cx-button cx-secondary" onClick={() => setOpen(artifact.provenance.artifactHash)}>Play reel · {Math.round(durationInFrames(spec) / spec.fps)} s</button>}
      <p>{spec.summary}</p>
      <PublishedAiProvenance value={artifact.provenance} label="Revision reel" />
    </article>)}
    {reels.map((spec) => <article key={spec.id} className="cx-reel-item">
      <h3>{spec.title}</h3>
      {open === spec.id ? <MotionPlayback key={spec.id} spec={spec} path={`/media/capx/motion/${spec.id}`}
        render={status === undefined ? undefined : status?.items.find(item => item.id === spec.id && item.specHash === contentHash(spec)) ?? null} autoPlay />
        : <button className="cx-button cx-secondary" onClick={() => setOpen(spec.id)}>Play reel · {Math.round(durationInFrames(spec) / spec.fps)} s</button>}
      <p>{spec.summary}</p>
    </article>)}
  </div>
}
