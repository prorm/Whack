// The seven voiced 30-second payments reels (public/reels, from the CAPABLE X reel engine). Revision only: a cut is offered for a
// module the learner has already studied (or a FLUX concept already learned). Watching awards nothing; the end-card question is
// a local practice check that feeds the revision memory, never evidence. Every person and company in them is fictional.
import { useEffect, useState } from 'react'
import type React from 'react'
import './paylane.css'
import { routeParam } from '../router'
import { useProgress } from './state'

export interface Cut {
  id: string; title: string; src: string | null; poster: string | null; captions: string | null; durationSec: number | null; voice: string | null
  transfer: { question: string; options: string[]; answerIndex: number; explanation: string }
}
/** Which module a cut revises, and the FLUX memory concept its answer is graded into (if any). */
export const CUT_MAP: Record<string, { course: 'pay' | 'ml'; module: string; concept?: string; caps?: string[] }> = {
  'pay-01-cumulative-refunds': { course: 'pay', module: 'm09', concept: 'refund' },
  'pay-02-duplicate-retries-amount': { course: 'pay', module: 'm07', concept: 'idem' },
  'pay-03-capped-exponential-backoff': { course: 'pay', module: 'm08', concept: 'retry' },
  'pay-04-timeout-not-failure': { course: 'pay', module: 'm08', concept: 'ambiguous' },
  'pay-05-webhooks-lie': { course: 'pay', module: 'm06', concept: 'idem' },
  'pay-06-unique-constraint-twins': { course: 'pay', module: 'm07', concept: 'idem' },
  'pay-07-ai-pair-sabotage': { course: 'pay', module: 'm12' },
  // ML Intern (backup role): the fraud model at Paylane (DEMO). Module ids match the ML course when it is generated.
  'ml-01-accuracy-paradox': { course: 'ml', module: 'ml01', caps: ['imbalanced-classification', 'model-evaluation'] },
  'ml-02-data-leakage': { course: 'ml', module: 'ml02', caps: ['data-leakage'] },
  'ml-03-overfitting': { course: 'ml', module: 'ml03', caps: ['data-leakage', 'ml-fundamentals'] },
  'ml-04-precision-recall': { course: 'ml', module: 'ml04', caps: ['model-evaluation'] },
}

let pending: Promise<Cut[]> | null = null
const load = () => (pending ??= fetch('/reels/manifest.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : { reels: [] })).then((m: { reels: Cut[] }) => m.reels.filter((c) => c.src && CUT_MAP[c.id])).catch(() => []))
export function useCuts(course?: 'pay' | 'ml'): Cut[] {
  const [cuts, setCuts] = useState<Cut[]>([])
  useEffect(() => { let live = true; void load().then((c) => { if (live) setCuts(c) }); return () => { live = false } }, [])
  return course ? cuts.filter((c) => CUT_MAP[c.id].course === course) : cuts
}
const demoOn = () => { try { return routeParam('demo') != null || localStorage.getItem('capable:demo') === '1' } catch { return false } }
/** Revision only: unlocked once the learner has studied that module (everything is open in demo mode). */
export function useUnlocked() {
  const [progress] = useProgress()
  return (cut: Cut) => demoOn() || !!progress.studied[CUT_MAP[cut.id]?.module]
}

export function CutPlayer({ cut, autoPlay, paused, onAnswer, fill }: { cut: Cut; autoPlay?: boolean; paused?: boolean; onAnswer?: (ok: boolean) => void; fill?: boolean }) {
  const [ended, setEnded] = useState(false)
  const [choice, setChoice] = useState<number>()
  const [done, setDone] = useState(false)
  const [failed, setFailed] = useState(false)
  const [el, setEl] = useState<HTMLVideoElement | null>(null)
  useEffect(() => { if (!el) return; if (paused || !autoPlay) el.pause(); else void el.play().catch(() => {}) }, [el, autoPlay, paused])
  const t = cut.transfer
  if (failed) return <p className="pl-fine">This reel could not be played here. The interactive reels teach the same idea.</p>
  return <div className={`pl-cut ${fill ? 'fill' : ''}`}>
    <div className="pl-cut-frame">
      <video ref={setEl} controls playsInline preload="metadata" poster={cut.poster ?? undefined} src={cut.src ?? undefined} aria-label={cut.title}
        onError={() => setFailed(true)} onEnded={() => setEnded(true)}>
        {cut.captions && <track kind="captions" src={cut.captions} srcLang="en" label="English" default />}
      </video>
    </div>
    <div className="pl-cut-q">
      <p className="pl-fine"><b>{cut.title}</b> · {cut.durationSec ? `${Math.round(cut.durationSec)} s` : ''} · sarcastic, with beeps · PAYLANE DEMO{cut.voice === 'elevenlabs' ? ' · ElevenLabs voice' : ''}</p>
      {(ended || done || !fill) && <fieldset disabled={done}><legend>{ended ? 'The reel ended on this question.' : 'Pause and answer · fresh numbers'} {t.question}</legend>
        {t.options.map((o, k) => <label key={o}><input type="radio" name={`cut-${cut.id}`} checked={choice === k} onChange={() => setChoice(k)} /> {o}</label>)}
        {!done ? <button className="fx-cta in" disabled={choice === undefined} onClick={() => { setDone(true); onAnswer?.(choice === t.answerIndex) }}>Check my answer</button>
          : <p role="status" className={choice === t.answerIndex ? 'pl-ok' : 'pl-bad'}>{choice === t.answerIndex ? 'Correct. ' : `Not this time: ${t.options[t.answerIndex]}. `}{t.explanation} <small>Practice only — nothing is graded or awarded.</small></p>}
      </fieldset>}
    </div>
  </div>
}

/** Module shelf: the cuts that revise this module. Locked (and honest about it) until the module is studied. */
export function ModuleCuts({ moduleId }: { moduleId: string }) {
  const cuts = useCuts().filter((c) => CUT_MAP[c.id].module === moduleId)
  const unlocked = useUnlocked()
  const [open, setOpen] = useState<string | null>(null)
  if (!cuts.length) return null
  return <section className="pl-cuts" aria-label="Revision reels">
    <h3>Revision reels</h3>
    {cuts.map((c) => unlocked(c)
      ? <div key={c.id}>{open === c.id ? <CutPlayer cut={c} autoPlay /> : <button className="pl-cut-open" onClick={() => setOpen(c.id)}>
        {c.poster && <img src={c.poster} alt="" width="72" height="128" loading="lazy" />}<span><b>{c.title}</b><small>▶ {Math.round(c.durationSec ?? 30)} s reel · then a fresh-number question</small></span></button>}</div>
      : <p key={c.id} className="pl-fine">🔒 “{c.title}” — a {Math.round(c.durationSec ?? 30)}-second revision reel unlocks when you finish this module’s checks. Reels are for revising what you have already studied.</p>)}
  </section>
}

/** Revision reels for a generated course unit (any role): the cuts whose skills this unit teaches. Revision only. */
export function UnitReels({ capabilityIds, studied }: { capabilityIds: string[]; studied: boolean }) {
  const cuts = useCuts().filter((c) => CUT_MAP[c.id].caps?.some((id) => capabilityIds.includes(id)))
  const [open, setOpen] = useState<string | null>(null)
  if (!cuts.length) return null
  const vars = { '--line': '#8884', '--line-strong': '#8886', '--muted': '#667', '--text': 'inherit', '--panel': 'transparent', '--ok': '#1d7a46', '--danger': '#b3122f', '--volt': '#1d5c8a' } as React.CSSProperties
  return <div className="pl-cuts" style={vars} aria-label="Revision reels">
    <h4>Revision reels</h4>
    {cuts.map((c) => studied || demoOn()
      ? <div key={c.id}>{open === c.id ? <CutPlayer cut={c} autoPlay /> : <button className="pl-cut-open" onClick={() => setOpen(c.id)}>
        {c.poster && <img src={c.poster} alt="" width="72" height="128" loading="lazy" />}<span><b>{c.title}</b><small>▶ {Math.round(c.durationSec ?? 30)} s reel · then a fresh-number question</small></span></button>}</div>
      : <p key={c.id} className="pl-fine">🔒 “{c.title}” unlocks once you have studied this unit. Reels are for revising, and awards nothing.</p>)}
  </div>
}
