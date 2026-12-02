// The seven voiced 30-second payments reels (public/reels, from the CAPABLE X reel engine). Revision only: a cut is offered for a
// module the learner has already studied (or a FLUX concept already learned). Watching awards nothing; the end-card question is
// a local practice check that feeds the revision memory, never evidence. Every person and company in them is fictional.
import { useCallback, useEffect, useRef, useState } from 'react'
import type React from 'react'
import './paylane.css'
import { routeParam } from '../router'
import { useProgress } from './state'
import { haptic, sfx } from '../flux/fx'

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

/** Every reel ends on a 3.5 s question card baked into the video (CARD_SECONDS in the reel engine's timeline). */
const CARD_SECONDS = 3.5

export function CutPlayer({ cut, autoPlay, paused, onAnswer, fill }: { cut: Cut; autoPlay?: boolean; paused?: boolean; onAnswer?: (ok: boolean) => void; fill?: boolean }) {
  const [ended, setEnded] = useState(false)
  const [choice, setChoice] = useState<number>()
  const [done, setDone] = useState(false)
  const [failed, setFailed] = useState(false)
  const [el, setEl] = useState<HTMLVideoElement | null>(null)
  // The in-video question: when playback reaches the baked end card, the reel freezes there and the card becomes tappable.
  const [open, setOpen] = useState(false)
  const asked = useRef(false)
  const openRef = useRef(false)
  const vid = useRef<HTMLVideoElement | null>(null)
  const bind = useCallback((v: HTMLVideoElement | null) => { vid.current = v; setEl(v) }, [])
  const show = (on: boolean) => { openRef.current = on; setOpen(on) }
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (!el) return; if (paused || !autoPlay) el.pause(); else if (!openRef.current) void el.play().catch(() => {}) }, [el, autoPlay, paused])
  useEffect(() => { if (open && !done) first.current?.focus({ preventScroll: true }) }, [open, done])
  const t = cut.transfer
  if (failed) return <p className="pl-fine">This reel could not be played here. The interactive reels teach the same idea.</p>
  const freeze = () => {
    if (!el || asked.current) return
    const total = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : cut.durationSec ?? 0
    if (!total || el.currentTime < total - CARD_SECONDS) return
    asked.current = true
    if (done) return // already answered below the reel: let it play out
    el.pause(); show(true); sfx('zap', 0.4); haptic(40)
  }
  const answer = (k: number) => {
    if (done) return
    const ok = k === t.answerIndex
    setChoice(k); setDone(true)
    sfx(ok ? 'ding' : 'wrong', 0.6); haptic(ok ? [20, 30, 40] : [90, 40, 90])
    onAnswer?.(ok)
  }
  const rewatch = () => { const v = vid.current; if (!v) return; show(false); setEnded(false); asked.current = done; v.currentTime = 0; void v.play().catch(() => {}) }
  const next = () => { const slot = el?.closest('.fx-reel-slot')?.nextElementSibling; slot?.scrollIntoView({ behavior: 'smooth' }) }
  const ok = choice === t.answerIndex
  return <div className={`pl-cut ${fill ? 'fill' : ''}`}>
    <div className="pl-cut-frame">
      <video ref={bind} controls={!open} playsInline preload="metadata" poster={cut.poster ?? undefined} src={cut.src ?? undefined} aria-label={cut.title}
        onError={() => setFailed(true)} onTimeUpdate={freeze} onEnded={() => { setEnded(true); show(true) }}>
        {cut.captions && <track kind="captions" src={cut.captions} srcLang="en" label="English" default />}
      </video>
      {open && <div className={`pl-cut-quiz ${done ? (ok ? 'is-ok' : 'is-bad') : ''}`} role="group" aria-label={`Question: ${t.question}`}>
        <div className="pl-quiz-card">
          <span className="pl-quiz-pill">{done ? (ok ? '✓ Nailed it' : '✗ Not this time') : '⏸ Your call · fresh numbers'}</span>
          <p className="pl-quiz-q">{t.question}</p>
          <div className="pl-quiz-opts">
            {t.options.map((o, k) => <button key={o} ref={k === 0 ? first : undefined} disabled={done} onClick={() => answer(k)}
              className={done ? (k === t.answerIndex ? 'right' : k === choice ? 'wrong' : 'dim') : ''}>
              <span className="pl-quiz-key">{String.fromCharCode(65 + k)}</span><span>{o}</span></button>)}
          </div>
          {done && <p role="status" className="pl-quiz-why">{t.explanation}</p>}
          <div className="pl-quiz-foot">
            <button className="pl-quiz-link" onClick={rewatch}>↺ Rewatch</button>
            {done && fill && <button className="pl-quiz-link strong" onClick={next}>Next ↑</button>}
          </div>
          <small className="pl-quiz-fine">Practice only — nothing is graded or awarded.</small>
        </div>
      </div>}
    </div>
    <div className="pl-cut-q">
      <p className="pl-fine"><b>{cut.title}</b> · {cut.durationSec ? `${Math.round(cut.durationSec)} s` : ''} · sarcastic, with beeps · PAYLANE DEMO{cut.voice === 'elevenlabs' ? ' · ElevenLabs voice' : ''}</p>
      {!fill && <fieldset disabled={done}><legend>{ended ? 'The reel ended on this question.' : 'Pause and answer · fresh numbers'} {t.question}</legend>
        {t.options.map((o, k) => <label key={o}><input type="radio" name={`cut-${cut.id}`} checked={choice === k} onChange={() => setChoice(k)} /> {o}</label>)}
        {!done ? <button className="fx-cta in" disabled={choice === undefined} onClick={() => answer(choice!)}>Check my answer</button>
          : <p role="status" className={ok ? 'pl-ok' : 'pl-bad'}>{ok ? 'Correct. ' : `Not this time: ${t.options[t.answerIndex]}. `}{t.explanation} <small>Practice only — nothing is graded or awarded.</small></p>}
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

/** Revise, before anything is unlocked: the reels the course has, each saying which module unlocks it. Watching nothing here. */
export function LockedCuts({ cuts }: { cuts: Cut[] }) {
  if (!cuts.length) return null
  return <div className="pl-locked" aria-label="Reels you will unlock">
    {cuts.map((c) => { const m = CUT_MAP[c.id].module; return <a key={c.id} href={`#/paylane-module?m=${m}`} className="pl-locked-item">
      {c.poster && <img src={c.poster} alt="" width="54" height="96" loading="lazy" />}
      <span><b>{c.title}</b><small>🔒 Unlocks when you finish Module {Number(m.slice(1))} →</small></span></a> })}
  </div>
}
