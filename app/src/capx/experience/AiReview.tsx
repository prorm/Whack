import { lazy, Suspense } from 'react'
import type { ReviewedAiProvenance } from '../platform/contract'
import { Badge, Message, stamp } from './shared'

const InlineMotionPreview = lazy(() => import('./Motion').then((module) => ({ default: module.InlineMotionPreview })))
export type AiSelection = { stage: ReviewedAiProvenance['stage']; index: number }
type Fields = Record<string, unknown>

function fields(value: unknown): Fields | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Fields : undefined
}

function records(value: unknown): Fields[] {
  return Array.isArray(value) ? value.flatMap((row) => {
    const value = fields(row)
    return value ? [value] : []
  }) : []
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

const stageNames: Record<string, string> = {
  A2: 'Curriculum outline', A3: 'Curriculum critique', A6: 'Resource evaluation', A8: 'Recall checkpoint',
  A9: 'Motion lesson', A9_AUTHORED: 'Authored motion lessons', A10: 'Assessment draft',
}
const promote = (stage: string): stage is AiSelection['stage'] => stage === 'A2' || stage === 'A8' || stage === 'A9' || stage === 'A9_AUTHORED'
const titleFor = (row: Fields) => text(row.title) || text(row.unitId)

function GeneratedMode({ mode }: { mode: string }) {
  switch (mode) {
    case 'live': return <Badge tone="info">Live model</Badge>
    case 'cache': case 'cached': case 'cached-live': case 'live-cache': return <Badge tone="info">Cached live model</Badge>
    case 'fixture': case 'fixture-cache': case 'fixture_cached': return <Badge tone="warn">Synthetic fixture</Badge>
    case 'deterministic': return <Badge>Deterministic fallback</Badge>
    case 'authored': return <Badge>Authored</Badge>
    default: return <Badge>{mode.replaceAll('_', ' ') || 'Mode unavailable'}</Badge>
  }
}

export function PublishedAiProvenance({ value, label }: { value: ReviewedAiProvenance; label: string }) {
  if (value.approval !== 'human_approved') return null
  return <details className="cx-ai-provenance">
    <summary>{label} provenance</summary>
    <div className="cx-tags"><Badge tone="good">Human-approved</Badge><GeneratedMode mode={value.mode} /></div>
    <dl className="cx-ai-fields">
      {value.model && <div><dt>Model</dt><dd>{value.model}</dd></div>}
      {value.promptVersion && <div><dt>Prompt</dt><dd>{value.promptVersion}</dd></div>}
      {value.generatedAt && <div><dt>Generated</dt><dd>{stamp(value.generatedAt)}</dd></div>}
      {Number.isFinite(value.latencyMs) && <div><dt>Invocation latency</dt><dd>{value.latencyMs} ms</dd></div>}
      {Number.isFinite(value.reservedMicrodollars) && <div><dt>Reserved</dt><dd>${(value.reservedMicrodollars! / 1_000_000).toFixed(6)} USD</dd></div>}
      <div><dt>Artifact hash</dt><dd><code>{value.artifactHash}</code></dd></div>
    </dl>
  </details>
}

function Outline({ output, unitTitles }: { output: Fields; unitTitles: Map<string, string> }) {
  const units = records(output.units)
  const capstone = fields(output.capstone)
  const strategy = fields(output.strategy)
  const minutes = units.reduce((sum, unit) => sum + (typeof unit.effortMinutes === 'number' ? unit.effortMinutes : 0), 0)
  return <>
    {strategy && <div className="cx-ai-plan">
      <h5>Curriculum strategy</h5>
      <p>{text(strategy.summary)}</p>
      {records(strategy.modules).length > 0 && <ol className="cx-ai-lines">{records(strategy.modules).map((module, index) => <li key={index}>
        <strong>{text(module.title)}</strong> · {text(module.purpose)}
        <span className="cx-note"> ({(Array.isArray(module.unitIds) ? module.unitIds.map((id) => unitTitles.get(text(id)) ?? text(id)) : []).join(', ')})</span>
      </li>)}</ol>}
      {Array.isArray(strategy.foundationalConcepts) && strategy.foundationalConcepts.length > 0 && <><h5>Foundational concepts</h5>
        <ul className="cx-ai-lines">{strategy.foundationalConcepts.map((item, index) => <li key={index}>{text(item)}</li>)}</ul></>}
    </div>}
    {text(output.rationale) && <p><strong>Pedagogical rationale</strong> {text(output.rationale)}</p>}
    {units.length > 0 && <p className="cx-note">{units.length} units · {minutes} min of planned learning. Identifiers, evidence links and order are bound by the server.</p>}
    {units.map((unit, index) => {
      const lesson = fields(unit.lesson)
      return <details key={index} className="cx-ai-unit">
        <summary>{unitTitles.get(text(unit.unitId)) ?? (titleFor(unit) || 'Proposed unit')}{typeof unit.effortMinutes === 'number' ? ` · ${unit.effortMinutes} min` : ''}</summary>
        <h5>Objectives</h5>
        <ul className="cx-ai-lines">{records(unit.objectives).map((objective, index) => <li key={index}>{text(objective.text)}
          {text(objective.evidence) && <span className="cx-note"> · {text(objective.evidence) === 'learning-only' ? 'learning only' : 'linked to ' + text(objective.evidence).replace('assessment:', '')}</span>}</li>)}</ul>
        {lesson && text(lesson.workplaceContext) && <p><strong>At work</strong> {text(lesson.workplaceContext)}</p>}
        {lesson && text(lesson.explanation) && <><h5>Explanation</h5><p className="cx-prose">{text(lesson.explanation)}</p></>}
        {lesson && text(lesson.workedExample) && <><h5>Worked example</h5><p className="cx-prose">{text(lesson.workedExample)}</p></>}
        {records(unit.misconceptions).length > 0 && <><h5>Common misconceptions</h5><ul className="cx-ai-lines">
          {records(unit.misconceptions).map((item, index) => <li key={index}>{text(item.text)}{text(item.correction) && <> <em>Correction:</em> {text(item.correction)}</>}
            <span className="cx-note"> <code>{text(item.id)}</code></span></li>)}</ul></>}
        {lesson && records(lesson.predictionQuestions).length > 0 && <><h5>Prediction questions</h5><ol className="cx-ai-lines">
          {records(lesson.predictionQuestions).map((question, index) => {
            const choices = Array.isArray(question.choices) ? question.choices.map(text) : []
            return <li key={index}><strong>{text(question.prompt)}</strong>
              <ul className="cx-ai-lines">{choices.map((choice, i) => <li key={i}>{choice}{i === question.answerIndex ? ' ✓' : ''}</li>)}</ul>
              {text(question.explanation) && <p>{text(question.explanation)}</p>}</li>
          })}</ol></>}
        {text(unit.applicationTask) && <p><strong>Work task</strong> {text(unit.applicationTask)}</p>}
        {lesson && Array.isArray(lesson.successCriteria) && lesson.successCriteria.length > 0 && <><h5>Success criteria</h5>
          <ul className="cx-ai-lines">{lesson.successCriteria.map((item, index) => <li key={index}>{text(item)}</li>)}</ul></>}
        {lesson && Array.isArray(lesson.resourceSearchConcepts) && lesson.resourceSearchConcepts.length > 0 && <p className="cx-note">Resource search concepts: {lesson.resourceSearchConcepts.map(text).join(' · ')}</p>}
      </details>
    })}
    {capstone && text(capstone.brief) && <><h5>Capstone · {text(capstone.title)}</h5><p>{text(capstone.brief)}</p>
      {Array.isArray(capstone.successCriteria) && <ul className="cx-ai-lines">{capstone.successCriteria.map((item, index) => <li key={index}>{text(item)}</li>)}</ul>}</>}
  </>
}

function OutlineParts({ parts }: { parts: Fields[] }) {
  if (!parts.length) return null
  return <details className="cx-ai-provenance"><summary>Generation parts ({parts.length})</summary>
    <ul className="cx-ai-lines">{parts.map((part, index) => <li key={index}>
      <strong>{text(part.kind) === 'plan' ? 'A2.1 plan' : 'A2.2 units ' + (Array.isArray(part.refs) ? part.refs.join(', ') : '')}</strong>
      {' · '}{text(part.status)}{part.reused ? ' · reused from an earlier run' : ''}{text(part.model) && ' · ' + text(part.model)}
      {typeof part.latencyMs === 'number' && part.latencyMs > 0 ? ` · ${(part.latencyMs / 1000).toFixed(1)} s` : ''}
      {typeof part.reservedMicrodollars === 'number' && part.reservedMicrodollars > 0 ? ` · reserved $${(part.reservedMicrodollars / 1_000_000).toFixed(4)}` : ''}
      {text(part.reason) && <span className="cx-note"> · {text(part.reason)}</span>}
    </li>)}</ul></details>
}

function CheckpointProposal({ output, unitTitles }: { output: Fields; unitTitles: Map<string, string> }) {
  const items = records(output.items)
  const unit = text(items[0]?.unitId)
  return <>
    {unit && <p><strong>Learning unit</strong> {unitTitles.get(unit) ?? unit}</p>}
    <ol className="cx-ai-lines">{items.map((item, index) => {
      const choices = Array.isArray(item.choices) ? item.choices.map(text) : []
      const correct = typeof item.answerIndex === 'number' ? choices[item.answerIndex] : undefined
      return <li key={index}>
        <strong>{text(item.prompt)}</strong>
        {choices.length > 0 && <ul className="cx-ai-lines">{choices.map((choice, i) => <li key={i}>{choice}</li>)}</ul>}
        {correct && <p><strong>Practice answer</strong> {correct}</p>}
        {text(item.feedback) && <p>{text(item.feedback)}</p>}
      </li>
    })}</ol>
  </>
}

function Advisory({ output }: { output: Fields }) {
  const lines = records(output.findings).map((item) => [text(item.severity), text(item.finding), text(item.suggestion ?? item.recommendation)].filter(Boolean).join(' · '))
  const summary = text(output.rationale) || text(output.brief) || text(output.summary)
  const family = fields(output.family)
  return <>{summary && <p>{summary}</p>}{lines.length > 0 && <ul className="cx-ai-lines">{lines.map((line, index) => <li key={index}>{line}</li>)}</ul>}
    {family && <>
      <h5>{text(family.title)}</h5><p>{text(family.scenario)}</p>
      <p>{text(family.referenceBehavior)}</p>
      <ul className="cx-ai-lines">{records(family.rubric).map((item, index) => <li key={index}>{text(item.criterion)} · {text(item.evidence)}</li>)}</ul>
    </>}
  </>
}

export function AiGateReview({ payload, selections = [], setSelections, disabled = false }: {
  payload: unknown; selections?: AiSelection[]; setSelections?: (selections: AiSelection[]) => void; disabled?: boolean
}) {
  const review = fields(payload)
  const outputs = fields(review?.aiProposals)
  if (!outputs) return null
  const previouslyAccepted = records(review?.acceptedAi)
  const units = [...records(review?.units), ...records(review?.modules).flatMap((module) => records(module.units))]
  const unitTitles = new Map(units.map((unit) => [text(unit.id), text(unit.title)]))
  const stages = Object.entries(outputs).flatMap(([stage, value]) => {
    const output = fields(value)
    return output ? [{ stage, output }] : []
  })
  if (!stages.length) return null
  return <section className="cx-ai-review" aria-label="Proposed review materials">
    <h4>{stages.every(({ stage }) => stage !== 'A9_AUTHORED') ? 'AI-proposed materials' : 'Materials for review'}</h4>
    {setSelections && <p>Open each proposal and select the artifacts to publish with this version.</p>}
    {stages.map(({ stage, output }) => <div className="cx-ai-stage" key={stage}>
      <div className="cx-tags"><strong>{stageNames[stage] ?? stage}</strong><GeneratedMode mode={text(output.mode)} />
        {!promote(stage) && <Badge>Advisory</Badge>}</div>
      {Array.isArray(output.items) && output.items.map((proposal, index) => {
        const item = fields(proposal)
        if (!item) return null
        const spec = fields(item.spec)
        const content = fields(item.output)
        const provenance = fields(spec?.provenance)
        const mode = text(item.mode) || text(output.mode)
        const accepted = previouslyAccepted.find((selection) => selection.stage === stage && selection.index === index)
        const picked = selections.some((choice) => choice.stage === stage && choice.index === index)
        const promotable = promote(stage) && item.status === 'succeeded' && (stage.startsWith('A9') ? Boolean(spec) : Boolean(content))
        const name = text(spec?.title) || (stage === 'A8' ? unitTitles.get(text(records(content?.items)[0]?.unitId)) : '') || `${stageNames[stage] ?? stage} proposal ${index + 1}`
        return <details className="cx-ai-artifact" key={index}>
          <summary>{name}{accepted ? ' · accepted' : picked ? ' · selected' : ''}</summary>
          <div className="cx-tags"><GeneratedMode mode={mode} />
            <Badge tone={accepted ? 'good' : item.status === 'succeeded' ? 'info' : 'warn'}>{accepted ? 'Human accepted' : item.status === 'succeeded' ? 'Validation passed' : text(item.status).replaceAll('_', ' ')}</Badge>
            {!accepted && promotable && <Badge tone="warn">Unreviewed proposal</Badge>}
          </div>
          {(text(item.model) || text(output.model) || text(provenance?.model)) && <p><strong>Model</strong> {text(item.model) || text(output.model) || text(provenance?.model)}</p>}
          {(text(item.promptVersion) || text(output.promptVersion) || text(provenance?.promptVersion)) && <p><strong>Prompt</strong> {text(item.promptVersion) || text(output.promptVersion) || text(provenance?.promptVersion)}</p>}
          {text(item.reason) && <p>{text(item.reason)}</p>}
          {Array.isArray(item.errors) && item.errors.length > 0 && <ul className="cx-ai-lines">{item.errors.map((error, index) => <li key={index}>{text(error)}</li>)}</ul>}
          {stage === 'A2' && content && <Outline output={content} unitTitles={unitTitles} />}
          {stage === 'A2' && <OutlineParts parts={records(item.parts)} />}
          {stage === 'A8' && content && <CheckpointProposal output={content} unitTitles={unitTitles} />}
          {!promote(stage) && content && <Advisory output={content} />}
          {spec && <Suspense fallback={<Message>Loading the trusted preview…</Message>}><InlineMotionPreview candidate={spec} /></Suspense>}
          {promotable && setSelections && <label className="cx-check">
            <input type="checkbox" checked={picked} disabled={disabled} onChange={(event) => setSelections(event.target.checked
              ? [...selections, { stage, index }] : selections.filter((choice) => choice.stage !== stage || choice.index !== index))} />
            <span>Include this artifact if I approve the gate</span>
          </label>}
          {accepted && text(accepted.artifactHash) && <p className="cx-note">Artifact <code>{text(accepted.artifactHash)}</code></p>}
        </details>
      })}
    </div>)}
  </section>
}
