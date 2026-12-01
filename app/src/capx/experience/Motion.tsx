// Interactive Educational Motion lessons. The same validated MotionLessonSpec and the same trusted Remotion scene
// components that render the MP4 play here through @remotion/player, but the web layer adds what a video file cannot:
// the player pauses at each prediction, the learner commits an answer, gets feedback, can change the simulator inputs
// and watch the visuals recompute, then resumes. Predictions are practice: nothing here grades, awards or schedules.
import { Player, type PlayerRef } from '@remotion/player'
import { MotionLesson } from '@motion/MotionLesson'
import { useEffect, useMemo, useRef, useState } from 'react'
import { buildLesson, duplicateChargeExplainer, LESSON_IDS, refundInvariantExplainer, type LessonId } from '../motion/lessons'
import { formatPaise } from '../motion/simulate'
import { contentHash, dimensions, durationInFrames, predictionPauses, resolveText, transcript, validateLesson, type MotionLessonSpec } from '../motion/spec'
import type { ReviewedMotionArtifact } from '../platform/contract'
import { PublishedAiProvenance } from './AiReview'
import { ActionLink, Badge, Message, PageHeading, Panel } from './shared'

type Status = { items: { id: string; rendered: boolean; specHash: string; durationSeconds: number | null }[] }
const isLesson = (value: string | undefined): value is LessonId => !!value && (LESSON_IDS as string[]).includes(value)
const prefersReduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

function useMediaStatus() {
  const [status, setStatus] = useState<Status | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    void fetch('/media/capx/motion/status', { signal: controller.signal, cache: 'no-store' }).then((response) => response.ok ? response.json() : null)
      .then((value) => { if (!controller.signal.aborted) setStatus(value) }).catch(() => {})
    return () => controller.abort()
  }, [])
  return status
}

type Pause = ReturnType<typeof predictionPauses>[number]
export function LessonPlayer({ spec, compact, autoPlay, onPrediction }: { spec: MotionLessonSpec; compact?: boolean; autoPlay?: boolean; onPrediction?: (correct: boolean) => void }) {
  const player = useRef<PlayerRef>(null)
  const [pending, setPending] = useState<Pause | null>(null)
  const [choice, setChoice] = useState<number | null>(null)
  const answered = useRef(new Set<string>())
  const [reduced, setReduced] = useState(prefersReduced)
  const [captions, setCaptions] = useState(true)
  const pauses = useMemo(() => predictionPauses(spec), [spec])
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
      const due = pauses.find((pause) => !answered.current.has(pause.sceneId) && detail.frame >= pause.frame - 2 && detail.frame <= pause.frame + 6)
      if (due) {
        ref.pause()
        ref.seekTo(due.frame)
        setChoice(null)
        setPending(due)
      }
    }
    ref.addEventListener('frameupdate', onFrame)
    return () => ref.removeEventListener('frameupdate', onFrame)
  }, [pauses])
  function resume() {
    if (!pending) return
    answered.current.add(pending.sceneId)
    setPending(null)
    player.current?.seekTo(pending.frame + 1)
    player.current?.play()
    stage.current?.focus({ preventScroll: true })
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
          <input type="radio" name={`predict-${spec.id}-${pending.sceneId}`} onChange={() => { setChoice(index); onPrediction?.(index === pending.answerIndex) }} />
          <span>{resolveText(text, facts)}</span></label>)}
      </fieldset>
      {choice !== null && <>
        <Message error={choice !== pending.answerIndex}>{choice === pending.answerIndex ? 'Correct. ' : 'Not quite. '}{resolveText(pending.explanation, facts)}</Message>
        <button className="cx-button cx-primary" onClick={resume} autoFocus>Resume the lesson</button>
      </>}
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

function PublishedMotionPlayer({ spec, courseVersion, autoPlay }: { spec: MotionLessonSpec; courseVersion: number; autoPlay?: boolean }) {
  const [render, setRender] = useState<{ rendered: boolean; durationSeconds: number | null }>()
  const [failed, setFailed] = useState(false)
  const id = encodeURIComponent(spec.id)
  const path = `/media/capx/reviewed-motion/${encodeURIComponent(spec.binding.courseId)}/${courseVersion}/${id}/${contentHash(spec)}`
  useEffect(() => {
    const controller = new AbortController()
    void fetch(`${path}.json`, { signal: controller.signal, cache: 'no-store' }).then((response) => response.ok ? response.json() : null).then((value) => {
      if (!controller.signal.aborted && value && typeof value.rendered === 'boolean') setRender(value)
    }).catch(() => {})
    return () => controller.abort()
  }, [path])
  return <>
    <LessonPlayer spec={spec} compact={spec.aspect === '9:16'} autoPlay={autoPlay} />
    {render?.rendered && !failed && <details><summary>Play the matching video</summary>
      <video controls preload="metadata" src={`${path}.mp4`} onError={() => setFailed(true)}>
        <track kind="captions" src={`${path}.vtt`} srcLang="en" label="English" default />
      </video></details>}
    {failed && <Message>The matching video could not load. Continue in the interactive lesson.</Message>}
    <details><summary>Accessible transcript</summary><pre className="cx-transcript">{transcript(spec)}</pre></details>
  </>
}

export function PublishedMotion({ artifact, courseVersion }: { artifact: ReviewedMotionArtifact; courseVersion: number }) {
  const [open, setOpen] = useState(false)
  const spec = useMemo(() => reviewedSpec(artifact), [artifact])
  if (!spec || spec.kind !== 'explainer') return null
  return <section className="cx-reviewed-motion">
    <h4>{spec.title}</h4>
    <p>{spec.summary}</p>
    <div className="cx-tags"><Badge tone="good">Human-approved lesson</Badge><Badge>{Math.round(durationInFrames(spec) / spec.fps)} seconds</Badge></div>
    {open ? <PublishedMotionPlayer key={`${courseVersion}-${artifact.contentHash}`} spec={spec} courseVersion={courseVersion} /> :
      <button type="button" className="cx-button cx-primary" onClick={() => setOpen(true)}>Open interactive lesson</button>}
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
  return <>
    <PageHeading section={`${spec.kind === 'explainer' ? 'Explainer' : 'Revision reel'} · ${spec.binding.unitId.split('-unit-').pop()} · DEMO course`} title={spec.title}>{spec.summary}</PageHeading>
    {!checked?.ok ? <Message error>This lesson failed validation and cannot play: {checked?.errors.slice(0, 3).join(' ')}</Message> : <>
      <LessonPlayer key={contentHash(spec)} spec={spec} />
      {lesson in defaults && <Panel title="Change the scenario">
        <Inputs id={lesson} value={value} setValue={setValue} />
        <p>The simulator recomputes every figure, caption and ledger state. Watch the same scenes change.</p>
        <div className="cx-tags">{Object.entries(spec.facts[Object.keys(spec.facts)[0]]).filter(([, item]) => typeof item === 'string').slice(0, 5)
          .map(([key, item]) => <Badge key={key}>{key}: {String(item)}</Badge>)}</div>
      </Panel>}
      <Panel title="Rendered video and transcript" className="cx-motion-media">
        {canonical ? <video controls preload="metadata" poster={`/media/capx/motion/${lesson}.jpg`} src={`/media/capx/motion/${lesson}.mp4`}>
          <track kind="captions" src={`/media/capx/motion/${lesson}.vtt`} srcLang="en" label="English" default />
        </video> : <p>{value !== defaults[lesson] ? 'You changed the scenario, so only the interactive version matches it.' : 'No rendered MP4 matching this lesson version is available on this server. The interactive player above renders the same spec.'}</p>}
        <details><summary>Accessible transcript</summary><pre className="cx-transcript">{transcript(spec)}</pre></details>
        <p className="cx-note">Spec {spec.id} v{spec.version} · hash {contentHash(spec).slice(0, 12)} · {spec.provenance.origin} · narration: {spec.narration.mode}</p>
      </Panel>
    </>}
  </>
}

/** Scrollable revision reels, only for concepts the learner has already met. Watching or predicting awards nothing. */
export function RevisionReels({ learnedConcepts, reviewed = [] }: {
  learnedConcepts: string[]; reviewed?: { artifact: ReviewedMotionArtifact; courseVersion: number }[]
}) {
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
      {open === spec.id ? <LessonPlayer spec={spec} compact autoPlay /> : <button className="cx-button cx-secondary" onClick={() => setOpen(spec.id)}>Play reel · {Math.round(durationInFrames(spec) / spec.fps)} s</button>}
      <p>{spec.summary}</p>
    </article>)}
  </div>
}
