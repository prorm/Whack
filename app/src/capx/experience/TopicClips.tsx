import { useState } from 'react'
import type { Api, ResourceDTO } from '../platform/contract'
import { Message, useAction } from './shared'

type Placement = { courseId: string; courseVersion: number; unitId: string }
type ClipMedia = NonNullable<ResourceDTO['media']>
type Candidate = { resource: ResourceDTO & { media: ClipMedia }; points: number; rationale: { basis: string; terms: string[] } }
type TutorialUnit = { id: string; title: string; objectiveIds: string[]; objectives: string[] }

function clock(milliseconds = 0) {
  const seconds = Math.floor(milliseconds / 1000)
  const fraction = milliseconds % 1000
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + (fraction ? '.' + String(fraction).padStart(3, '0') : '')
}

function clipPath(context: Placement, resourceId: string, format: 'source' | 'video' | 'captions') {
  const query = new URLSearchParams({ ...context, courseVersion: String(context.courseVersion) })
  const audience = format === 'source' ? 'review' : 'learner'
  return `/api/capx/v1/${audience}/topic-clips/${encodeURIComponent(resourceId)}/${format}?${query}`
}

export function TopicClipPlayer({ resource, placement, enrolled, onPlay }: {
  resource: ResourceDTO; placement: Placement; enrolled: boolean; onPlay: () => void
}) {
  const [failed, setFailed] = useState(false)
  const media = resource.media
  if (media?.kind !== 'topic-clip' || media.startMs === undefined || media.endMs === undefined) return null
  return <div className="cx-stack">
    <p>Topic Clip · {clock(media.startMs)}–{clock(media.endMs)} · {clock(media.endMs - media.startMs)}</p>
    <p>From <cite>{media.sourceTitle}</cite> by {resource.creatorName}.</p>
    {!enrolled ? <Message>Enroll in this edition to play the reviewed clip.</Message>
      : failed ? <Message>The clip is unavailable. Try the Read or Practice lane.</Message>
        : <video controls playsInline preload="metadata" aria-label={resource.title}
          src={clipPath(placement, resource.id, 'video')} onPlay={onPlay} onError={() => setFailed(true)}>
          {media.hasCaptions && <track default kind="captions" srcLang={resource.language} label="English captions"
            src={clipPath(placement, resource.id, 'captions')} />}
        </video>}
  </div>
}

function ClipPreview({ candidate, placement }: { candidate: Candidate; placement: Placement }) {
  const [error, setError] = useState(false)
  const { id, title, media } = candidate.resource
  const start = (media.startMs ?? 0) / 1000
  const end = (media.endMs ?? 0) / 1000
  return error ? <Message error>This tutorial preview is no longer available.</Message>
    : <video aria-label={`Preview ${title}`} controls playsInline preload="metadata"
      src={clipPath(placement, id, 'source')} onError={() => setError(true)}
      onLoadedMetadata={({ currentTarget }) => { currentTarget.currentTime = start }}
      onTimeUpdate={({ currentTarget }) => {
        if (currentTarget.currentTime >= end && currentTarget.currentTime < end + 0.5) currentTarget.pause()
      }} />
}

function TrimControls({ media, busy, adjust }: { media: ClipMedia; busy: boolean; adjust: (startMs: number, endMs: number) => void }) {
  const [start, setStart] = useState(String((media.startMs ?? 0) / 1000))
  const [end, setEnd] = useState(String((media.endMs ?? 0) / 1000))
  return <details>
    <summary>Adjust the clip boundaries</summary>
    <form className="cx-stack" onSubmit={event => { event.preventDefault(); adjust(Math.round(Number(start) * 1000), Math.round(Number(end) * 1000)) }}>
      <label className="cx-field">Start in seconds<input required type="number" min={0} step="0.001" value={start}
        onChange={event => setStart(event.target.value)} /></label>
      <label className="cx-field">End in seconds<input required type="number" min={0} step="0.001" value={end}
        onChange={event => setEnd(event.target.value)} /></label>
      <button type="submit" className="cx-button cx-secondary" disabled={busy}>Preview adjusted boundaries</button>
    </form>
  </details>
}

export function TopicClipStudio({ api, payload, courseVersion, gateVersion, onChanged }: {
  api: Api; payload: unknown; courseVersion: number; gateVersion: number; onChanged: () => void
}) {
  const review = payload as { courseId?: string; units?: TutorialUnit[] } | null
  const units = review?.units?.filter(unit => unit.objectiveIds?.length) ?? []
  const [unitChoice, setUnitChoice] = useState('')
  const [objectiveChoice, setObjectiveChoice] = useState('')
  const [items, setItems] = useState<Candidate[] | null>(null)
  const [candidateId, setCandidateId] = useState('')
  const [reason, setReason] = useState('')
  const [selected, setSelected] = useState('')
  const [searchedVersion, setSearchedVersion] = useState(gateVersion)
  const [objectiveText, setObjectiveText] = useState('')
  const action = useAction()
  const unit = units.find(item => item.id === unitChoice) ?? units[0]
  if (!review?.courseId || !unit) return null
  const objectiveId = unit.objectiveIds.includes(objectiveChoice) ? objectiveChoice : unit.objectiveIds[0]
  const placement = { courseId: review.courseId, courseVersion, unitId: unit.id }
  const preview = items?.find(item => item.resource.id === candidateId)

  function reset() {
    setItems(null)
    setCandidateId('')
    setReason('')
    setSelected('')
    setObjectiveText('')
  }
  function search() {
    reset()
    void action.run(async () => {
      const result = await api<{ items: Candidate[]; gateVersion: number; objectiveText: string }>('/review/topic-clips/search', {
        method: 'POST', body: { ...placement, objectiveId },
      })
      setItems(result.items)
      setSearchedVersion(result.gateVersion)
      setObjectiveText(result.objectiveText)
    })
  }
  function select(id: string) {
    void action.run(async () => {
      await api('/review/topic-clips/select', { method: 'POST',
        body: { ...placement, objectiveId, resourceId: id, expectedVersion: searchedVersion, reason: reason.trim() } })
      setSelected(id)
      onChanged()
    })
  }
  function adjust(startMs: number, endMs: number) {
    if (!preview) return
    void action.run(async () => {
      const candidate = await api<Candidate>('/review/topic-clips/adjust', { method: 'POST',
        body: { ...placement, objectiveId, resourceId: preview.resource.id, startMs, endMs } })
      setItems(previous => [candidate, ...(previous ?? []).filter(item => item.resource.id !== candidate.resource.id)])
      setCandidateId(candidate.resource.id)
      setReason('')
    })
  }

  return <details className="cx-gate-baseline cx-topic-studio">
    <summary>Topic Clip Studio</summary>
    <label className="cx-field">Learning unit<select value={unit.id} disabled={action.busy}
      onChange={event => { setUnitChoice(event.target.value); setObjectiveChoice(''); reset() }}>
      {units.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
    </select></label>
    <label className="cx-field">Learning objective<select value={objectiveId} disabled={action.busy}
      onChange={event => { setObjectiveChoice(event.target.value); reset() }}>
      {unit.objectiveIds.map((id, index) => <option key={id} value={id}>{unit.objectives[index]}</option>)}
    </select></label>
    <button type="button" className="cx-button cx-secondary" onClick={search} disabled={action.busy}>Find topic clips</button>
    {objectiveText && <p>{objectiveText}</p>}
    {items?.length === 0 && <Message>No timed chapter matches this objective closely enough.</Message>}
    {!!items?.length && <ul className="cx-topic-candidates">
      {items.map(({ resource, points, rationale }) => <li key={resource.id}>
        <strong>{resource.title}</strong>
        <p>{clock(resource.media.startMs)}–{clock(resource.media.endMs)} of {clock(resource.media.sourceDurationMs)}
          {' · '}{resource.media.sourceTitle} · {points} match points</p>
        {Boolean(resource.media.sourceDurationMs) && <div className="cx-topic-timeline" aria-hidden="true"><span style={{
          left: `${100 * (resource.media.startMs ?? 0) / resource.media.sourceDurationMs!}%`,
          width: `${100 * ((resource.media.endMs ?? 0) - (resource.media.startMs ?? 0)) / resource.media.sourceDurationMs!}%`,
        }} /></div>}
        <p>{rationale.basis}.{rationale.terms.length > 0 && ` Matched ${rationale.terms.join(', ')}.`}</p>
        <button type="button" className="cx-button cx-secondary" aria-pressed={preview?.resource.id === resource.id}
          onClick={() => { setCandidateId(resource.id); setReason('') }}>Preview {resource.title}</button>
      </li>)}
    </ul>}
    {preview && <section className="cx-resource cx-stack">
      <h4>{preview.resource.title}</h4>
      <ClipPreview key={'video-' + preview.resource.id} candidate={preview} placement={placement} />
      <TrimControls key={'trim-' + preview.resource.id} media={preview.resource.media} busy={action.busy} adjust={adjust} />
      <label className="cx-field">Why this clip fits the objective<textarea rows={3} maxLength={800} value={reason}
        onChange={event => setReason(event.target.value)} placeholder="Describe the explanation you viewed and where it begins and ends." /></label>
      <button type="button" className="cx-button cx-primary" disabled={action.busy || reason.trim().length < 12 || selected === preview.resource.id}
        onClick={() => select(preview.resource.id)}>Select clip for G3</button>
    </section>}
    {action.busy && <Message>Working with the tutorial source…</Message>}
    {selected && <Message>Clip selected. Review the updated gate before approval.</Message>}
    {action.error && <Message error>{action.error}</Message>}
  </details>
}
