// Player for the pre-rendered viral payments cuts, plus the end-card practice question.
// Revision only: watching sends nothing to the server and the answer check is local practice.
import { useEffect, useState } from 'react'
import type { ToneLevel } from '../motion/tone'
import { checkPractice, cutsForConcept, loadViralManifest, toneAllows, type ViralCut, type ViralManifest } from '../motion/viralCuts'
import { Badge, Message } from './shared'

export function useViralManifest() {
  const [manifest, setManifest] = useState<ViralManifest | null>()
  useEffect(() => { let live = true; void loadViralManifest().then((data) => { if (live) setManifest(data) }); return () => { live = false } }, [])
  return manifest
}

const VOICE_LABEL: Record<string, string> = { elevenlabs: 'ElevenLabs voice', edge: 'Dry-run voice', sapi: 'Dry-run voice', placeholder: 'Placeholder audio', estimate: 'Silent preview' }

export function ViralCutPlayer({ cut, autoPlay, showAnswerKey }: { cut: ViralCut; autoPlay?: boolean; showAnswerKey?: boolean }) {
  const [failed, setFailed] = useState(false)
  const [ended, setEnded] = useState(false)
  if (!cut.src || failed) {
    return <Message>{cut.src ? 'This cut could not be played here.' : 'This cut has not been rendered yet.'} The interactive reel teaches the same idea.</Message>
  }
  return <div className="cx-viral-cut">
    <div className="cx-viral-frame">
      <video controls playsInline autoPlay={autoPlay} preload="metadata" poster={cut.poster ?? undefined} src={cut.src}
        aria-label={cut.title} onError={() => setFailed(true)} onEnded={() => setEnded(true)}>
        {cut.captions && <track kind="captions" src={cut.captions} srcLang="en" label="English" default />}
      </video>
    </div>
    <div className="cx-tags">
      <Badge>{cut.durationSec ? `${Math.round(cut.durationSec)} s` : 'Cut'}</Badge>
      <Badge tone="warn">Sarcastic · beeped</Badge>
      {cut.voice && <Badge tone={cut.voice === 'elevenlabs' ? 'neutral' : 'warn'}>{VOICE_LABEL[cut.voice] ?? cut.voice}</Badge>}
      <Badge>PAYLANE DEMO</Badge>
    </div>
    <PracticeQuestion cut={cut} prompt={ended ? 'The reel ended on this question.' : undefined} showAnswerKey={showAnswerKey} />
    <a className="cx-button cx-secondary" href={`#/reel-studio?reel=${cut.id}`}>Didn't get a part? Ask the reel studio</a>
  </div>
}

function PracticeQuestion({ cut, prompt, showAnswerKey }: { cut: ViralCut; prompt?: string; showAnswerKey?: boolean }) {
  const [choice, setChoice] = useState<number>()
  const [result, setResult] = useState<ReturnType<typeof checkPractice>>()
  return <div className="cx-transfer">
    <h4>Pause and answer · fresh numbers</h4>
    {prompt && <p className="cx-note">{prompt}</p>}
    <fieldset className="cx-fieldset" disabled={!!result}><legend>{cut.transfer.question}</legend>
      {cut.transfer.options.map((option, index) => <label className="cx-check" key={option}>
        <input type="radio" name={`viral-${cut.id}`} checked={choice === index} onChange={() => setChoice(index)} /><span>{option}</span></label>)}
    </fieldset>
    {result
      ? <Message error={!result.correct}>{result.correct ? 'Correct. ' : `Not this time: ${result.correctOption}. `}{result.explanation} Practice only: nothing is graded or awarded.</Message>
      : <button className="cx-button cx-primary" disabled={choice === undefined} onClick={() => choice !== undefined && setResult(checkPractice(cut, choice))}>Check my answer</button>}
    {showAnswerKey && <p className="cx-note">Answer key: {cut.transfer.options[cut.transfer.answerIndex]}</p>}
  </div>
}

/** Feed slot: the 30-second cut for a concept the recommender already chose, if the learner's tone allows it. */
export function ViralCutsForConcept({ conceptId, toneMax }: { conceptId: string; toneMax: ToneLevel }) {
  const manifest = useViralManifest()
  const [open, setOpen] = useState<string | null>(null)
  const cuts = cutsForConcept(manifest, conceptId)
  if (!cuts.length) return null
  const allowed = cuts.filter((cut) => toneAllows(cut, toneMax))
  if (!allowed.length) return <p className="cx-note">A sarcastic 30-second cut of this idea exists. Choose the Sarcastic tone in reel style to see it.</p>
  const current = allowed.find((cut) => cut.id === open)
  return <div className="cx-viral-cuts">
    <div className="cx-actions">
      {allowed.map((cut, index) => <button key={cut.id} className={`cx-button ${index === 0 ? 'cx-primary' : 'cx-secondary'}`} aria-pressed={open === cut.id}
        onClick={() => setOpen(open === cut.id ? null : cut.id)}>
        {index === 0 ? `Play the ${cut.durationSec ? `${Math.round(cut.durationSec)} s ` : ''}cut` : cut.title}{!cut.src ? ' (not rendered yet)' : ''}
      </button>)}
    </div>
    {current && <ViralCutPlayer key={current.id} cut={current} autoPlay />}
  </div>
}

/** Reviewer view: every cut, including the ones no registry concept serves yet. */
export function ViralCutsReview() {
  const manifest = useViralManifest()
  const [open, setOpen] = useState<string | null>(null)
  if (manifest === undefined) return <Message>Loading the viral cuts…</Message>
  if (!manifest) return <Message>No viral cuts manifest yet. Run npm run viral:render in remotion/.</Message>
  return <>
    <p className="cx-note">{manifest.note} Learners see a cut only in the recommended feed, for a concept they have already studied, at the Sarcastic tone or above.</p>
    <div className="cx-grid cx-cards">
      {manifest.reels.map((cut) => <section key={cut.id} className="cx-panel">
        <h2>{cut.title}</h2>
        <div className="cx-tags">
          <Badge>{cut.course === 'ml' ? 'ML course' : 'Payments course'}</Badge><Badge>{cut.id}</Badge><Badge>{cut.style}</Badge><Badge tone="warn">tone {cut.toneLevel}</Badge>
          {cut.registryConcept ? <Badge tone="info">feeds {cut.registryConcept}</Badge> : <Badge tone="warn">Reviewer only: no registry concept yet</Badge>}
          {cut.src ? <Badge tone="good">Rendered{cut.bytes ? ` · ${(cut.bytes / 1e6).toFixed(1)} MB` : ''}</Badge> : <Badge tone="danger">Not rendered</Badge>}
        </div>
        <p className="cx-note">Misconceptions: {cut.misconceptions.join(', ')}{cut.registryMisconceptions.length ? ` (registry: ${cut.registryMisconceptions.join(', ')})` : ''}</p>
        {open === cut.id ? <ViralCutPlayer cut={cut} showAnswerKey />
          : <button className="cx-button cx-secondary" onClick={() => setOpen(cut.id)}>Review this cut</button>}
      </section>)}
    </div>
  </>
}
