// FLUX Learn: the primary learning experience. A narrated, cinematic lesson you take part in:
// Teach (scenes + voice + karaoke captions) → Predict → Experiment (live sliders with a goal) → Explain (rule trace)
// → Test (checks with hints) → Train (fresh problems) → Project → Proof. Reels only revise what you learned here.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { routeParam } from '../../router'
import { fluxAliases } from '../../capx/platform/capabilityAliases'
import { useCanonicalEvidence } from '../../capx/platform/useCanonicalEvidence'
import { haptic, isMuted, setMuted, sfx } from '../fx'
import { useFlux } from '../store'
import { usePassport } from '../passportStore'
import { statusOf } from '../passport'
import { ROOFTOP, makeTask } from '../assess'
import { workOrder } from '../physics'
import { COURSE, LINES, near, type Lesson, type SceneSpec, type Step } from './course'
import { COURSES, bundleOfLesson, courseById, lessonOf, type CourseBundle } from './courses'
import { useCourse, type PayPolicy } from './courseStore'
import VO from './vo.json'
import { Hook, Pipe, Roof, StringScene, Thermo, TicketScene, Trace, Window, Glass, Vars } from './scenes'
import { Charge, LedgerScene, Paise, PayHook, PayTicket, Refund } from './payscenes'
import { SCENE as PAY_SCENE, backoffSchedule, process as payProcess, rupees as payRupees, toPaise, type Event as PayEvent } from '../payments'
import { LANGS, caption as trCaption, translatable, ui as trUi, useLang, type Lang } from './i18n'

/** The narration line ids a lesson uses, for translation checks. */
const lineIdsOf = (l: Lesson) => l.steps.flatMap((s) => s.kind === 'play' ? [s.line, s.success] : s.kind === 'say' || s.kind === 'predict' ? [s.line] : [])
import './learn.css'

const DUR = (VO as { durations: Record<string, number> }).durations
const routeCourse = () => courseById(routeParam('course'))
/** Each course's own cinematic story — the same ideas as one narrative, a fast alternative to the full lessons. */
const COURSE_STORY: Record<string, { route: string; title: string; mins: number; blurb: string }> = {
  'solar-101': { route: 'flux-solar', title: 'The Cold Morning Killer', mins: 8, blurb: 'The whole solar idea as one interactive story' },
  'pay-101': { route: 'flux-pay', title: 'Charged Twice', mins: 5, blurb: 'Retries and idempotency as one interactive story' },
}
/** English stays vo_<id>.m4a; a chosen language loads vo_<lang>_<id>.m4a and falls back to the timer if absent. */
const voSrc = (id: string, lang: Lang) => `/media/learn/vo_${lang === 'en' ? '' : lang + '_'}${id}.m4a`

function LangSwitch({ lang, onPick }: { lang: Lang; onPick: (l: Lang) => void }) {
  return <div className="ln-langs" role="group" aria-label="Narration language">
    {LANGS.map((l) => <button key={l.id} aria-pressed={lang === l.id} onClick={() => onPick(l.id)} lang={l.id} title={l.full}>{l.label}</button>)}
  </div>
}
/** QA only: localStorage 'learn:speed' speeds up muted narration timing (walkthrough scripts). */
const SPEED = Number(localStorage.getItem('learn:speed') ?? 1) || 1

// ---------------------------------------------------------------- narration: voice + karaoke progress
let bed: HTMLAudioElement | null = null
function music(on: boolean) {
  if (!on || isMuted()) { bed?.pause(); return }
  if (!bed) { bed = new Audio('/media/learn/bed.m4a'); bed.loop = true; bed.volume = 0.07 }
  void bed.play().catch(() => {})
}

/** Plays one narration line. Muted / blocked audio falls back to a timer of the line's real length, so captions still run. */
function useNarration(line: string | undefined, paused: boolean, onEnd: () => void, dur: Record<string, number> = DUR, lang: Lang = 'en') {
  const muted = isMuted()
  const [progress, setProgress] = useState(0)
  const [done, setDone] = useState(!line)
  const end = useRef(onEnd); end.current = onEnd
  const audio = useRef<HTMLAudioElement | null>(null)
  const clock = useRef({ t: 0, last: 0 })
  useEffect(() => {
    setProgress(0); setDone(!line); clock.current = { t: 0, last: 0 }
    if (!line) return
    const a = new Audio(voSrc(line, lang)); a.preload = 'auto'; audio.current = a
    // QA/recording hook: lets the demo recorder lay the real narration under a silent screen capture
    const log = (window as unknown as { __narr?: { id: string; at: number; end?: number }[] }).__narr
    const entry = { id: line, at: Date.now() } as { id: string; at: number; end?: number }
    log?.push(entry)
    return () => { a.pause(); audio.current = null; entry.end = Date.now() }
  }, [line, lang])
  useEffect(() => {
    if (!line || done) return
    const a = audio.current!
    const total = dur[line] ?? 5
    let usingAudio = !muted
    if (usingAudio && a.readyState && clock.current.t > 0) a.currentTime = clock.current.t
    if (!paused && usingAudio) void a.play().catch(() => { usingAudio = false })
    if (paused) a.pause()
    let id = 0
    clock.current.last = performance.now()
    const tick = (now: number) => {
      if (!paused) clock.current.t += ((now - clock.current.last) / 1000) * SPEED
      clock.current.last = now
      const t = usingAudio && !a.paused ? a.currentTime : clock.current.t
      if (usingAudio && !a.paused) clock.current.t = a.currentTime
      const p = Math.min(1, t / total)
      setProgress(p)
      if (p >= 1 || (usingAudio && a.ended)) { setDone(true); end.current(); return }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(id); a.pause() }
  }, [line, lang, muted, dur, paused, done])
  const replay = useCallback(() => { if (audio.current) audio.current.currentTime = 0; clock.current.t = 0; setDone(false); setProgress(0) }, [])
  return { progress, done, replay }
}

function Caption({ text, progress, timings, duration }: { text: string; progress: number; timings?: { w: string; t0: number; t1: number }[]; duration?: number }) {
  const words = text.split(' ')
  let cur = 0
  // Real per-word timings from ElevenLabs (vo.json "words") drive karaoke exactly; fall back to a length estimate.
  // Guarded: only when the timing word count matches the caption's, so spoken()-substituted lines stay on the estimate.
  if (timings && timings.length === words.length && duration) {
    const now = progress * duration
    cur = timings.reduce((acc, w, i) => (now >= w.t0 ? i : acc), 0)
  } else {
    const weights = words.map((w) => w.length + 2)
    const total = weights.reduce((a, b) => a + b, 0)
    let acc = 0
    for (let k = 0; k < words.length; k++) { acc += weights[k]; if (acc / total >= progress) { cur = k; break } cur = k }
  }
  // show a ~12-word window around the current word, like broadcast captions
  const start = Math.max(0, Math.floor(cur / 12) * 12), view = words.slice(start, start + 12)
  return <p className="ln-caption" aria-hidden="true">{view.map((w, k) => <span key={k + start} className={k + start === cur ? 'on' : k + start < cur ? 'past' : ''}>{w} </span>)}</p>
}

// ---------------------------------------------------------------- the stage
function Stage({ lesson, step, chapter, children, caption, progress, idx, timings, duration }: { lesson: Lesson; step: number; chapter: string; children: ReactNode; caption?: string; progress: number; idx: number; timings?: { w: string; t0: number; t1: number }[]; duration?: number }) {
  return <div className="ln-stage" style={{ ['--mood' as string]: lesson.mood }}>
    <div className="ln-bg" aria-hidden="true"><i className="ln-floor" /></div>
    <div className="ln-chip left"><i />{String(lesson.n).padStart(2, '0')} <b>{chapter}</b></div>
    <div className="ln-chip right">LESSON {lesson.n} · {lesson.title.toUpperCase()}</div>
    <div className="ln-scene" key={idx}>{children}</div>
    {caption && <Caption text={caption} progress={progress} timings={timings} duration={duration} />}
    <div className="ln-progress" aria-hidden="true">{lesson.steps.map((_, k) => <i key={k} className={k < step ? 'done' : k === step ? 'cur' : ''} style={k === step ? { ['--p' as string]: progress } : undefined} />)}</div>
  </div>
}

function SceneView({ view, live, progress }: { view: SceneSpec; live: Record<string, number>; progress: number }) {
  switch (view.scene) {
    case 'hook': return <Hook />
    case 'pipe': return <Pipe v={live.v ?? view.v ?? 0} i={live.i ?? view.i ?? 0} focus={view.focus} />
    case 'string': return <StringScene n={live.n ?? (view.grow ? Math.max(1, Math.ceil(progress * (view.n ?? 1))) : view.n ?? 1)} mode={view.mode ?? 'series'} />
    case 'thermo': return <Thermo t={live.t ?? view.t ?? 25} />
    case 'trace': return <Trace trace={view.trace} progress={progress} />
    case 'window': return <Window n={live.n ?? view.n ?? 8} moment={view.moment ?? 'both'} />
    case 'ticket': return <TicketScene step={live.g ?? -1} />
    case 'pay-hook': return <PayHook />
    case 'charge': return <Charge retries={live.retries ?? view.retries ?? 0} />
    case 'ledger': return <LedgerScene declined={live.declined ?? view.declined ?? 0} />
    case 'paise': return <Paise amount={view.amount} />
    case 'refund': return <Refund rupees={live.rupees ?? view.rupees ?? 0} />
    case 'pay-ticket': return <PayTicket />
    default: return null
  }
}

// ---------------------------------------------------------------- docks: what the learner does under the stage
function CheckDock({ q, answer, tol, unit, hint, explain, onDone, k }: { q: string; answer: number; tol: number; unit: string; hint: string; explain: string; onDone: (firstTry: boolean) => void; k: string }) {
  const [val, setVal] = useState('')
  const [tries, setTries] = useState(0)
  const [state, setState] = useState<'idle' | 'right' | 'wrong' | 'shown'>('idle')
  const submit = () => {
    if (!val.trim() || state === 'right' || state === 'shown') return
    const ok = near(val, answer, tol)
    setTries(tries + 1)
    setState(ok ? 'right' : 'wrong'); sfx(ok ? 'ding' : 'wrong', 0.4)
    if (ok) onDone(tries === 0)
  }
  return <div className="ln-dock" key={k}>
    <p className="ln-q">{q}</p>
    <form className="ln-answer" onSubmit={(e) => { e.preventDefault(); submit() }}>
      <input inputMode="decimal" value={val} onChange={(e) => { setVal(e.target.value); if (state === 'wrong') setState('idle') }} aria-label="Your answer" disabled={state === 'right' || state === 'shown'} autoFocus />
      <span className="ln-unit">{unit}</span>
      <button className="ln-btn" disabled={!val.trim() || state === 'right' || state === 'shown'}>Check</button>
    </form>
    {state === 'wrong' && <p className="ln-fb bad" role="status">Not yet. <b>Hint:</b> {hint} {tries >= 2 && <button className="ln-link" onClick={() => { setState('shown'); onDone(false) }}>Show me the answer</button>}</p>}
    {(state === 'right' || state === 'shown') && <p className={`ln-fb ${state === 'right' ? 'ok' : 'show'}`} role="status"><b>{state === 'right' ? (tries === 1 ? 'Correct, first try.' : 'Correct.') : 'Here it is:'}</b> {explain}</p>}
  </div>
}

function Train({ gen, count, concept, onDone, k, train }: { gen: string; count: number; concept: string; onDone: () => void; k: string; train: CourseBundle['train'] }) {
  const [seed] = useState(() => 1 + Math.floor(Math.random() * 1e6))
  const set = useMemo(() => train(gen, seed, count), [gen, seed, count]) // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0)
  const [first, setFirst] = useState<boolean[]>([])
  const [ready, setReady] = useState(false)
  const { grade } = useFlux()
  const course = useCourse()
  if (i >= set.length) return <div className="ln-dock"><p className="ln-q">Training set done: <b>{first.filter(Boolean).length}/{set.length}</b> right on the first try.</p>
    <p className="ln-muted">Each problem was new: different panel, city and numbers. Misses come back in your revision reels.</p></div>
  const pr = set[i]
  return <div className="ln-train">
    <div className="ln-train-head"><span className="ln-kick">Train · problem {i + 1} of {set.length}</span><span className="ln-dots">{set.map((_, j) => <i key={j} className={j < i ? (first[j] ? 'ok' : 'bad') : j === i ? 'cur' : ''} />)}</span></div>
    <CheckDock key={`${k}-${i}`} k={`${k}-${i}`} q={pr.q} answer={pr.answer} tol={pr.tol} unit={pr.unit} hint={pr.hint} explain={pr.explain}
      onDone={(ok) => { setFirst([...first, ok]); grade(concept, ok); course.check(`${k}:${i}`, ok); setReady(true) }} />
    {ready && <button className="ln-btn primary" onClick={() => { setReady(false); const n = i + 1; setI(n); if (n >= set.length) onDone() }}>{i + 1 < set.length ? 'Next problem →' : 'Finish training →'}</button>}
  </div>
}

/** Lesson 5: a real job ticket, scaffolded step by step. The trace fills as each step is right. */
function Guided({ onDone, onStep }: { onDone: () => void; onStep: (methodStep: number) => void }) {
  const { order: o, key } = useMemo(() => workOrder(2468), [])
  const steps = [
    { id: 't', q: `Coldest dawn on record in ${o.site.city}?`, answer: o.site.tMin, tol: 0, unit: '°C', hint: 'Read it off the site line of the ticket.', explain: `${o.site.tMin} °C: the worst case for the maximum.`, name: 'T_cold' },
    { id: 'voc', q: `Voc of one ${o.panel.name} at ${o.site.tMin} °C?`, answer: key.vocCold, tol: 0.15, unit: 'V', hint: `Voc × (1 + ${Math.abs(o.panel.betaVoc)}% × ${25 - o.site.tMin}).`, explain: `${o.panel.voc} × (1 + ${Math.abs(o.panel.betaVoc) / 100} × ${25 - o.site.tMin}) = ${key.vocCold} V`, name: 'Voc_cold' },
    { id: 'max', q: `Max panels per string on the ${o.inverter.vmax} V inverter?`, answer: key.max, tol: 0, unit: 'panels', hint: 'Divide, then round DOWN.', explain: `⌊${o.inverter.vmax} ÷ ${key.vocCold}⌋ = ${key.max}`, name: 'max' },
    { id: 'vmp', q: `Vmp at the hottest cell, ${o.site.tCellHot} °C?`, answer: key.vmpHot, tol: 0.15, unit: 'V', hint: `Vmp × (1 − ${Math.abs(o.panel.betaVmp)}% × ${o.site.tCellHot - 25}).`, explain: `${o.panel.vmp} × (1 − ${Math.abs(o.panel.betaVmp) / 100} × ${o.site.tCellHot - 25}) = ${key.vmpHot} V`, name: 'Vmp_hot' },
    { id: 'min', q: `Fewest panels to stay above ${o.inverter.mpptMin} V?`, answer: key.min, tol: 0, unit: 'panels', hint: 'Divide, then round UP.', explain: `⌈${o.inverter.mpptMin} ÷ ${key.vmpHot}⌉ = ${key.min}`, name: 'min' },
  ]
  const [i, setI] = useState(0)
  const [ok, setOk] = useState(false)
  const { grade } = useFlux()
  return <div className="ln-guided">
    <Glass title="Your working" className="ln-work">
      <Vars rows={steps.map((s, j) => ({ k: s.name, v: j < i || (j === i && ok) ? <b className="ln-num">{s.answer}<small> {s.unit}</small></b> : <span className="ln-muted">—</span>, hot: j === i }))} />
    </Glass>
    {i < steps.length && <>
      <CheckDock key={`g-${i}`} k={`g-${i}`} {...steps[i]} onDone={(first) => { setOk(true); grade(i < 3 ? 'maxstring' : 'minstring', first) }} />
      {ok && <button className="ln-btn primary" onClick={() => { setOk(false); const n = i + 1; setI(n); onStep([0, 0.5, 1, 2, 3, 4][n]); if (n >= steps.length) onDone() }}>{i + 1 < steps.length ? 'Next step →' : 'Ticket solved →'}</button>}
    </>}
  </div>
}

// ---------------------------------------------------------------- the lesson player
export function LessonPlayer() {
  const lesson = lessonOf(routeParam('id') ?? 'l1') ?? lessonOf('l1')!
  const bundle = bundleOfLesson(lesson.id)
  const LN = bundle.lines
  const [lang, setLang] = useLang()
  const course = useCourse()
  const { grade } = useFlux()
  const [idx, setIdx] = useState(0)
  const [live, setLive] = useState<Record<string, number>>({})
  const [paused, setPaused] = useState(false)
  const [muted, setMute] = useState(isMuted())
  const [stage, setStage] = useState<'main' | 'success' | 'ready'>('main') // play steps: main narration → goal → success line
  const [picked, setPicked] = useState<number | null>(null)
  const [complete, setComplete] = useState(false)
  const [celebrate, setCelebrate] = useState(false)
  const [resumed, setResumed] = useState(false)
  // Resume point: the furthest step reached, offered on re-entry to an unfinished lesson (a finished one replays from 0).
  const resumeTo = course.s.done[lesson.id] ? 0 : Math.min(course.s.at[lesson.id] ?? 0, lesson.steps.length - 1)
  const step: Step = lesson.steps[idx]
  const lineNow = step.kind === 'say' || step.kind === 'predict' ? step.line : step.kind === 'play' ? (stage === 'main' ? step.line : step.success) : undefined
  const next = useCallback(() => {
    const n = idx + 1
    course.reach(lesson.id, n)
    if (n >= lesson.steps.length) { course.finish(lesson.id); setComplete(true); sfx('powerup', 0.4); return }
    setIdx(n); setStage('main'); setPicked(null); setCelebrate(false)
    const nx = lesson.steps[n]
    if (nx.kind === 'play') setLive(Object.fromEntries(nx.control.kind === 'sliders' ? nx.control.sliders.map((s) => [s.id, s.start]) : []))
    else setLive({})
  }, [idx, lesson, course])
  /** Jump straight to a step (resume), initialising a play step's sliders. */
  const jumpTo = (n: number) => {
    setIdx(n); setStage('main'); setPicked(null); setCelebrate(false)
    const nx = lesson.steps[n]
    setLive(nx?.kind === 'play' && nx.control.kind === 'sliders' ? Object.fromEntries(nx.control.sliders.map((s) => [s.id, s.start])) : {})
  }
  const narr = useNarration(lineNow, paused, () => {
    if (step.kind === 'say') next()
    if (step.kind === 'play' && stage === 'success') setStage('ready')
  }, bundle.durations, lang)
  // Caption shows the chosen language where a translation exists, otherwise the English script.
  const capText = lineNow ? (trCaption(lang, lineNow) ?? LN[lineNow]) : undefined
  const translated = lang !== 'en' && !!(lineNow && trCaption(lang, lineNow))
  const offerLang = lesson.n === 1 || translatable(lineIdsOf(lesson)) // lesson 1 + any lesson with translations (e.g. solar l3)
  useEffect(() => { music(!muted && !complete); return () => music(false) }, [muted, complete])
  useEffect(() => { const on = () => setMute(isMuted()); addEventListener('flux:mute', on); return () => removeEventListener('flux:mute', on) }, [])
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('button, input, textarea, select, a, summary, [role="button"]'))) return
      e.preventDefault()
      setPaused(p => !p)
    }
    addEventListener('keydown', on); return () => removeEventListener('keydown', on)
  }, [])
  // goal reached in a play step → success narration
  const goalMet = step.kind === 'play' && step.control.kind === 'sliders' && bundle.goals[step.control.goal]?.(live)
  useEffect(() => { if (goalMet && stage === 'main') { setStage('success'); sfx('combo', 0.4) } }, [goalMet, stage])

  const chapter = [...lesson.steps.slice(0, idx + 1)].reverse().find((s) => s.kind === 'say' && s.chapter) as { chapter?: string } | undefined
  const view = step.view
  if (complete) return <LessonDone lesson={lesson} />
  return <div className="ln-root ln-player">
    <header className="ln-top">
      <a href={`#/fl-course?course=${bundle.id}`} className="ln-back" aria-label="Back to the course">←<span className="ln-back-full"> {bundle.course.title}</span></a>
      <div className="ln-tools">
        {offerLang && <LangSwitch lang={lang} onPick={setLang} />}
        <button onClick={() => setPaused(!paused)} aria-label={paused ? 'Play' : 'Pause'} aria-pressed={paused}>{paused ? '▶' : '❚❚'}</button>
        {lineNow && <button onClick={narr.replay} aria-label="Replay this line">↺</button>}
        <button onClick={() => setMuted(!muted)} aria-label={muted ? 'Sound on' : 'Mute'}>{muted ? '🔇' : '🔊'}</button>
      </div>
    </header>
    <h1 className="sr-only">Lesson {lesson.n}: {lesson.title}</h1>
    <Stage lesson={lesson} step={idx} idx={idx} chapter={chapter?.chapter ?? lesson.kicker} caption={capText} progress={lineNow ? narr.progress : 1}
      timings={lineNow && !translated ? bundle.words?.[lineNow] : undefined} duration={lineNow ? bundle.durations[lineNow] : undefined}>
      <SceneView view={view} live={live} progress={lineNow ? narr.progress : 1} />
    </Stage>
    {capText && <p className="sr-only" aria-live="polite" lang={translated ? lang : 'en'}>{capText}</p>}
    {celebrate && <div className="ln-celebrate" aria-hidden="true"><span>✓ Called it!</span>{Array.from({ length: 10 }, (_, i) => <i key={i} style={{ ['--d' as string]: `${i * 40}ms`, ['--x' as string]: `${(i - 5) * 16}px` }} />)}</div>}
    {offerLang && lang !== 'en' && !translated && lineNow && <p className="ln-muted ln-langnote" role="status">Showing English — this line's {LANGS.find((l) => l.id === lang)?.full} narration is coming.</p>}

    {resumeTo > 0 && !resumed && idx === 0 && <div className="ln-resume" role="status">
      <span>Pick up where you left off?</span>
      <button className="ln-btn primary" onClick={() => { setResumed(true); jumpTo(resumeTo) }}>Resume · step {resumeTo + 1}</button>
      <button className="ln-link" onClick={() => setResumed(true)}>Start over</button>
    </div>}

    <div className="ln-dockwrap">
      {step.kind === 'say' && <div className="ln-dock quiet"><span className="ln-muted">{paused ? 'Paused · press space or ▶' : 'Listening…'}</span><button className="ln-link" onClick={next}>Skip →</button></div>}
      {step.kind === 'predict' && <div className="ln-dock">
        <p className="ln-kick">Predict first</p><p className="ln-q">{step.q}</p>
        <div className="ln-opts">{step.options.map((o, k) => <button key={o.t} className={`ln-opt ${picked === null ? '' : o.ok ? 'ok' : picked === k ? 'bad' : 'dim'}`} disabled={picked !== null}
          onClick={() => { setPicked(k); sfx(o.ok ? 'combo' : 'wrong', 0.5); grade(lesson.concepts[0], !!o.ok); if (o.ok) { setCelebrate(true); haptic([20, 30, 40]) } }}>{o.t}</button>)}</div>
        {picked !== null && <><p className={`ln-fb ${step.options[picked].ok ? 'ok' : 'bad'}`} role="status">{step.options[picked].why}</p>
          <button className="ln-btn primary" onClick={next}>{step.options[picked].ok ? 'Continue →' : 'See why →'}</button></>}
      </div>}
      {step.kind === 'play' && <div className="ln-dock">
        <p className="ln-kick">{stage === 'main' ? 'Your turn' : 'Goal reached'}</p><p className="ln-q">{step.prompt}</p>
        {step.control.kind === 'sliders' && step.control.sliders.map((s) => <label key={s.id} className="ln-slider">
          <span>{s.label}</span>
          <input type="range" min={s.min} max={s.max} step={s.step} value={live[s.id] ?? s.start} disabled={stage !== 'main'}
            onChange={(e) => setLive({ ...live, [s.id]: +e.target.value })} aria-valuetext={`${live[s.id] ?? s.start} ${s.unit}`} />
          <b className="ln-num">{(live[s.id] ?? s.start).toFixed(s.step < 1 ? 1 : 0)}<small> {s.unit}</small></b>
        </label>)}
        {stage !== 'main' && <p className="ln-fb ok" role="status">✓ {LN[step.success]}</p>}
        {stage === 'ready' && <button className="ln-btn primary" onClick={next}>Continue →</button>}
        {stage === 'success' && <button className="ln-link" onClick={next}>Skip →</button>}
      </div>}
      {step.kind === 'check' && <div><CheckDock key={`${lesson.id}-${idx}`} k={`${lesson.id}-${idx}`} {...step} onDone={(ok) => { course.check(`${lesson.id}:${idx}`, ok); grade(step.concept, ok) }} />
        {course.s.checks[`${lesson.id}:${idx}`] !== undefined && <button className="ln-btn primary" onClick={next}>Continue →</button>}</div>}
      {step.kind === 'choice' && <div className="ln-dock">
        <p className="ln-kick">Test</p><p className="ln-q">{step.q}</p>
        <div className="ln-opts">{step.options.map((o, k) => <button key={o.t} className={`ln-opt ${picked === null ? '' : o.ok ? 'ok' : picked === k ? 'bad' : 'dim'}`} disabled={picked !== null && !!step.options[picked].ok}
          onClick={() => { setPicked(k); sfx(o.ok ? 'ding' : 'wrong', 0.4); course.check(`${lesson.id}:${idx}`, !!o.ok); grade(step.concept, !!o.ok) }}>{o.t}</button>)}</div>
        {picked !== null && <p className={`ln-fb ${step.options[picked].ok ? 'ok' : 'bad'}`} role="status">{step.options[picked].ok ? step.explain : 'Not that one. Try again.'}</p>}
        {picked !== null && step.options[picked].ok && <button className="ln-btn primary" onClick={next}>Continue →</button>}
      </div>}
      {step.kind === 'train' && <Train k={`${lesson.id}-${idx}`} gen={step.gen} count={step.count} concept={step.concept} train={bundle.train} onDone={() => setTimeout(next, 900)} />}
      {step.kind === 'guided' && <Guided onDone={next} onStep={(g) => setLive({ g })} />}
    </div>
  </div>
}

function LessonDone({ lesson }: { lesson: Lesson }) {
  const course = useCourse()
  const bundle = bundleOfLesson(lesson.id)
  const [lang, setLang] = useLang()
  const nextL = bundle.lessons.find((l) => l.n === lesson.n + 1)
  const checks = Object.entries(course.s.checks).filter(([k]) => k.startsWith(lesson.id + ':') || k.startsWith(lesson.id + '-'))
  const first = checks.filter(([, v]) => v).length
  const proofHref = bundle.hasProject ? '#/fl-project' : bundle.id === 'pay-101' ? '#/fl-project?course=pay-101' : '#/codelab'
  const proofLabel = bundle.hasProject ? 'Start the project →' : bundle.id === 'pay-101' ? 'Design capstone →' : 'Prove it in CodeLab →'
  return <div className="ln-root"><div className="ln-done" style={{ ['--mood' as string]: lesson.mood }}>
    <div className="ln-done-top"><p className="ln-kick">Lesson {lesson.n} {trUi(lang, 'complete')}</p><LangSwitch lang={lang} onPick={setLang} /></div>
    <h1>{lesson.title}</h1>
    {checks.length > 0 && <p className="ln-score"><b>{first}/{checks.length}</b> checks right on the first try</p>}
    <div className="ln-unlock"><b>{trUi(lang, 'unlocked')}</b><span>Short reels for {lesson.concepts.length > 1 ? 'these ideas' : 'this idea'} now come back on a 1 · 3 · 7 · 21-day schedule, so you keep it.</span></div>
    <div className="ln-row">
      {nextL ? <a className="ln-btn primary big" href={`#/fl-lesson?id=${nextL.id}`}>Lesson {nextL.n}: {nextL.title} →</a> : <a className="ln-btn primary big" href={proofHref}>{proofLabel}</a>}
      <a className="ln-btn" href={`#/fl-course?course=${bundle.id}`}>{trUi(lang, 'courseMap')}</a>
    </div>
    <p className="ln-muted">Lessons and checks never award a credential. Only graded unseen work goes on your Proof Passport.</p>
  </div></div>
}

// ---------------------------------------------------------------- the payments capstone (design, device-graded)
// Like solar's "design the roof": the learner designs the webhook handler's policy and it is graded deterministically
// by payments.ts. This is a design capstone (practice); the signed, unseen proof is CodeLab, which it links to.
const FRESH_POLICY: PayPolicy = { idempotent: false, creditCaptured: true, creditFailed: true, refuseOverBalance: false, backoffBase: 0 }
const payChecks = (p: PayPolicy) => {
  const once = toPaise(PAY_SCENE.payment)
  return [
    { id: 'idem', ok: p.idempotent, label: 'Idempotent on event id', detail: p.idempotent ? 'A retried delivery is credited once.' : `Without it, one tap + one retry charges ${payRupees(once * 2)}.` },
    { id: 'captured', ok: p.creditCaptured && !p.creditFailed, label: 'Only a capture is money', detail: p.creditCaptured && !p.creditFailed ? 'payment.captured credits; everything else is acknowledged.' : p.creditFailed ? 'A failed payment must never be credited.' : 'A captured payment must be credited.' },
    { id: 'refund', ok: p.refuseOverBalance, label: 'Refund ≤ balance (422 over)', detail: p.refuseOverBalance ? 'An over-refund is refused with 422.' : `A ${payRupees(toPaise(PAY_SCENE.overRefund))} refund on a ${payRupees(toPaise(PAY_SCENE.capture))} capture would go through.` },
    { id: 'backoff', ok: p.backoffBase >= 1, label: 'Retries back off (≥ 1 s, doubling)', detail: p.backoffBase >= 1 ? `Schedule: ${backoffSchedule(4, p.backoffBase).map((s) => s + 's').join(' · ')} … + jitter.` : 'Set a base delay of at least 1 s so retries spread out.' },
  ]
}

function PaymentsProject() {
  const course = useCourse()
  const saved = course.s.paymentsProject
  const [pol, setPol] = useState<PayPolicy>(saved?.policy ?? FRESH_POLICY)
  const [note, setNote] = useState(saved?.note ?? '')
  const [done, setDone] = useState(Boolean(saved?.policy))
  const checks = payChecks(pol)
  const passed = checks.every((c) => c.ok)
  // Illustrate the chosen policy on the charged-twice scenario, straight from payments.ts.
  const retry: PayEvent[] = [{ id: 'evt_1', type: 'payment.captured', orderId: 'ORD-1', amount: PAY_SCENE.payment }, { id: 'evt_1', type: 'payment.captured', orderId: 'ORD-1', amount: PAY_SCENE.payment }]
  const charged = payProcess(retry, { idempotent: pol.idempotent }).creditedPaise
  const submit = () => { setDone(true); course.savePaymentsProject({ recordId: 'pay-capstone', at: Date.now(), note: note.trim(), policy: pol }); sfx(passed ? 'powerup' : 'wrong', 0.5) }
  return <div className="ln-root ln-project">
    <header className="ln-top"><a href="#/fl-course?course=pay-101" className="ln-back">← Backend & Payments</a></header>
    <h1 className="sr-only">Capstone: design the webhook handler</h1>
    <div className="ln-dockwrap"><div className="ln-dock">
      <p className="ln-kick">Capstone · design the webhook handler <span className="ln-demo">DEMO</span></p>
      <h2 className="ln-q">A merchant's payment webhook handler. Set the four policies so money is never lost or doubled.</h2>
      <div className="pay-policy">
        <label className="pay-opt"><input type="checkbox" checked={pol.idempotent} disabled={done} onChange={(e) => setPol({ ...pol, idempotent: e.target.checked })} /> Dedupe retries by event id (idempotency key)</label>
        <label className="pay-opt"><input type="checkbox" checked={pol.creditCaptured} disabled={done} onChange={(e) => setPol({ ...pol, creditCaptured: e.target.checked })} /> Credit <b>payment.captured</b></label>
        <label className="pay-opt"><input type="checkbox" checked={pol.creditFailed} disabled={done} onChange={(e) => setPol({ ...pol, creditFailed: e.target.checked })} /> Credit <b>payment.failed</b> too</label>
        <label className="pay-opt"><input type="checkbox" checked={pol.refuseOverBalance} disabled={done} onChange={(e) => setPol({ ...pol, refuseOverBalance: e.target.checked })} /> Refuse a refund above the balance (HTTP 422)</label>
        <label className="ln-slider"><span>Retry backoff base</span><input type="range" min={0} max={4} step={1} value={pol.backoffBase} disabled={done} onChange={(e) => setPol({ ...pol, backoffBase: +e.target.value })} /><b className="ln-num">{pol.backoffBase} s</b></label>
      </div>
      <p className="ln-muted">On one tap + one lost-reply retry, your policy charges <b className={charged > toPaise(PAY_SCENE.payment) ? 'ln-num r' : 'ln-num g'}>{payRupees(charged)}</b>.</p>
      <ul className="ln-checks">{checks.map((c) => <li key={c.id} className={c.ok ? 'ok' : 'bad'}><b>{c.ok ? '✓' : '✗'}</b><span>{c.label}<small>{c.detail}</small></span></li>)}</ul>
      <label className="ln-note"><span>Explain your handler to the on-call engineer (kept for review)</span>
        <textarea rows={3} value={note} disabled={done} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Dedupe on event id so retries replay the saved result; credit only captures; refuse refunds above the balance with 422; back off 1·2·4·8 s with jitter." /></label>
      {!done ? <button className="ln-btn primary big" disabled={note.trim().length < 40} onClick={submit}>Submit design</button>
        : <div className={`ln-fb ${passed ? 'ok' : 'bad'}`} role="status"><b>{passed ? 'Every policy is correct.' : 'Some policies would lose or double money. Adjust and resubmit.'}</b> This is a design capstone (practice). The signed, unseen proof is CodeLab.
          <div className="ln-row"><a className="ln-btn primary" href="#/codelab">Prove it in CodeLab →</a>{!passed && <button className="ln-btn" onClick={() => setDone(false)}>Redesign</button>}</div></div>}
      {note.trim().length < 40 && !done && <p className="ln-muted">Write at least a sentence for the engineer ({40 - note.trim().length} more characters).</p>}
    </div></div>
  </div>
}

// ---------------------------------------------------------------- the project (solar design, or the payments capstone)
export function Project() {
  return routeParam('course') === 'pay-101' ? <PaymentsProject /> : <SolarProject />
}
function SolarProject() {
  const pp = usePassport()
  const course = useCourse()
  const saved = pp.s.records.find(r => r.id === course.s.project?.recordId && r.assessmentId === 'proj.rooftop')
  const [inv, setInv] = useState(Number(saved?.response.inv ?? -1))
  const [strings, setStrings] = useState(Number(saved?.response.strings ?? 1))
  const [per, setPer] = useState(Number(saved?.response.per ?? 14))
  const [note, setNote] = useState(saved?.note ?? '')
  const [rec, setRec] = useState<string | null>(saved?.id ?? null)
  const narr = useNarration(rec ? 'p_02' : 'p_01', false, () => {})
  const [muted] = useState(isMuted())
  useEffect(() => { music(!muted); return () => music(false) }, [muted])
  const lesson: Lesson = { id: 'proj', n: 6, title: 'Project · Sharma’s rooftop', kicker: 'Project', mood: '#FFD43B', minutes: 8, concepts: ['explain'], steps: [{ kind: 'say', line: 'p_01', view: { scene: 'roof' } }] }
  const task = makeTask('proj.rooftop', 1)
  const submit = () => {
    const r = pp.submit(task, { inv: String(inv), strings: String(strings), per: String(per) }, note.trim())
    course.saveProject({ recordId: r.id, at: r.at, note: note.trim() }); setRec(r.id); sfx('powerup', 0.5)
  }
  const passed = rec && pp.s.records.find((r) => r.id === rec)?.outcomes['solar.design']?.pass
  return <div className="ln-root ln-project">
    <header className="ln-top"><a href="#/fl-course" className="ln-back">← {COURSE.title}</a></header>
    <h1 className="sr-only">Project: {ROOFTOP.customer}’s rooftop</h1>
    <Stage lesson={lesson} step={0} idx={0} chapter="Design it yourself" caption={LINES[rec ? 'p_02' : 'p_01']} progress={narr.progress}>
      <Roof inv={Math.max(0, inv)} strings={strings} per={per} />
    </Stage>
    <div className="ln-dockwrap"><div className="ln-dock">
      <p className="ln-kick">Project · {ROOFTOP.customer} · {ROOFTOP.panels} panels · {ROOFTOP.city} <span className="ln-demo">DEMO</span></p>
      <div className="ln-invs">{ROOFTOP.inverters.map((I, k) => <button key={I.id} className={`ln-inv-card ${inv === k ? 'on' : ''}`} onClick={() => setInv(k)} aria-pressed={inv === k} disabled={!!rec}>
        <b>Inverter {I.id} · {I.name}</b><span>{I.acKw} kW · max {I.vmax} V · MPPT {I.mpptMin}–{I.mpptMax} V · {I.maxStrings} inputs</span></button>)}</div>
      <label className="ln-slider"><span>Strings</span><input type="range" min={1} max={3} step={1} value={strings} disabled={!!rec} onChange={(e) => setStrings(+e.target.value)} /><b className="ln-num">{strings}</b></label>
      <label className="ln-slider"><span>Panels per string</span><input type="range" min={1} max={16} step={1} value={per} disabled={!!rec} onChange={(e) => setPer(+e.target.value)} /><b className="ln-num">{per}</b></label>
      <label className="ln-note"><span>Explain your design to Mr. Sharma (kept for trainer review)</span>
        <textarea rows={3} value={note} disabled={!!rec} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Two strings of 7 keep the voltage safe on the coldest morning, and the 10 kW inverter is big enough for all 14 panels." /></label>
      {!rec ? <button className="ln-btn primary big" disabled={inv < 0 || note.trim().length < 40} onClick={submit}>Submit project</button>
        : <div className={`ln-fb ${passed ? 'ok' : 'bad'}`} role="status"><b>{passed ? 'Project passed every check.' : 'Saved, but some checks fail. Adjust and resubmit from the course map.'}</b> Saved to your Proof Passport as {rec}.
          <div className="ln-row"><a className="ln-btn primary" href={`#/sp-passport?r=${rec}`}>See it in my passport</a><a className="ln-btn" href="#/sp-assess?c=solar.cold-max&back=job-solar-apprentice">Prove string sizing alone →</a>
            {!passed && <button className="ln-btn" onClick={() => { setRec(null); course.saveProject(undefined) }}>Redesign</button>}</div></div>}
      {inv >= 0 && note.trim().length < 40 && !rec && <p className="ln-muted">Write at least a sentence for the customer ({40 - note.trim().length} more characters).</p>}
    </div></div>
  </div>
}

// ---------------------------------------------------------------- the course map (Learn home)
/** The step "pills" a lesson shows on its card, derived from its steps. */
const lessonPills = (l: Lesson) => ['Teach', l.steps.some((s) => s.kind === 'predict') ? 'Predict' : '', l.steps.some((s) => s.kind === 'play') ? 'Experiment' : '', l.steps.some((s) => s.kind === 'check' || s.kind === 'choice') ? 'Test' : '', l.steps.some((s) => s.kind === 'train') ? 'Train' : '', l.steps.some((s) => s.kind === 'guided') ? 'Job ticket' : ''].filter(Boolean)

export function CourseMap() {
  const bundle = routeCourse()
  const { lessons, hasProject } = bundle
  const course = useCourse()
  const pp = usePassport()
  const { s: fx, now } = useFlux()
  const done = lessons.filter((l) => course.s.done[l.id]).length
  const nextL = lessons.find((l) => !course.s.done[l.id])
  const canonical = useCanonicalEvidence()
  const st = (c: Parameters<typeof statusOf>[1]) => canonical.mode === 'legacy'
    ? statusOf(pp.s.records, c).state
    : canonical.summary?.provenCapabilityIds.includes(fluxAliases[c]) ? 'evidenced' : 'not_started'
  const due = Object.values(fx.memory.cards).filter((c) => now() >= c.dueAt).length
  const cn = COURSES.findIndex((c) => c.id === bundle.id) + 1
  const unlocked = (i: number) => i === 0 || !!course.s.done[lessons[i - 1].id]
  const ring = 2 * Math.PI * 34
  const others = COURSES.filter((c) => c.id !== bundle.id)
  const contHref = nextL ? `#/fl-lesson?id=${nextL.id}` : hasProject ? (course.s.project ? '#/sp-passport' : '#/fl-project') : '#/codelab'
  const contLabel = nextL ? (done ? `Continue · Lesson ${nextL.n}` : 'Start lesson 1') : hasProject ? (course.s.project ? 'See my passport' : 'Start the project') : 'Prove it in CodeLab'
  return <div className="ln-map">
    <a className="ln-back" href="#/home">← All careers</a>
    <section className="ln-hero">
      <div>
        <p className="ln-kick">FLUX Learn · course {cn || 1}</p>
        <h1>{bundle.course.title}</h1>
        <p className="ln-lead">{bundle.course.subtitle}. Narrated, hands-on lessons: you predict, experiment, get tested and train on fresh problems. {hasProject ? 'Then a real project, then proof.' : 'Then you prove it on an unseen incident in CodeLab.'}</p>
        <div className="ln-row">
          <a className="ln-btn primary big" href={contHref}>{contLabel} →</a>
          <a className="ln-btn" href="#/flux-reels">Revise{due ? ` · ${due} due` : ''}</a>
        </div>
      </div>
      <svg className="ln-ring" viewBox="0 0 80 80" role="img" aria-label={`${done} of ${lessons.length} lessons done`}>
        <circle cx="40" cy="40" r="34" className="bg" /><circle cx="40" cy="40" r="34" className="fg" strokeDasharray={`${(done / lessons.length) * ring} ${ring}`} transform="rotate(-90 40 40)" />
        <text x="40" y="44" textAnchor="middle">{done}/{lessons.length}</text></svg>
    </section>

    <ol className="ln-path">
      {lessons.map((l, i) => {
        const isDone = !!course.s.done[l.id], open = unlocked(i)
        return <li key={l.id} className={`ln-node ${isDone ? 'done' : open ? 'open' : 'locked'}`} style={{ ['--mood' as string]: l.mood }}>
          <span className="ln-dot">{isDone ? '✓' : l.n}</span>
          <a className="ln-card" href={open ? `#/fl-lesson?id=${l.id}` : undefined} aria-disabled={!open}>
            <span className="ln-kick">{l.kicker} · {l.minutes} min</span>
            <b>{l.title}</b>
            <span className="ln-pills">{lessonPills(l).map((p) => <i key={p}>{p}</i>)}</span>
            <em>{isDone ? 'Done · replay' : open ? 'Start' : 'Locked: finish the lesson before'}</em>
          </a>
        </li>
      })}
      {hasProject && <li className={`ln-node ${course.s.project ? 'done' : done === lessons.length ? 'open' : 'locked'} project`} style={{ ['--mood' as string]: '#FFD43B' }}>
        <span className="ln-dot">★</span>
        <a className="ln-card" href={done === lessons.length || course.s.project ? '#/fl-project' : undefined} aria-disabled={done < lessons.length && !course.s.project}>
          <span className="ln-kick">Project · 8 min</span><b>Design Mr. Sharma’s 14-panel rooftop</b>
          <span className="ln-pills"><i>Choose inverter</i><i>Design strings</i><i>Explain to customer</i></span>
          <em>{course.s.project ? 'Submitted · on your passport' : 'Goes on your Proof Passport'}</em>
        </a>
      </li>}
      {bundle.id === 'pay-101' && <li className={`ln-node ${course.s.paymentsProject ? 'done' : done === lessons.length ? 'open' : 'locked'} project`} style={{ ['--mood' as string]: '#5ce1ff' }}>
        <span className="ln-dot">★</span>
        <a className="ln-card" href={done === lessons.length || course.s.paymentsProject ? '#/fl-project?course=pay-101' : undefined} aria-disabled={done < lessons.length && !course.s.paymentsProject}>
          <span className="ln-kick">Capstone · design · 6 min</span><b>Design the webhook handler's policy</b>
          <span className="ln-pills"><i>Idempotency</i><i>Event types</i><i>Refund balance</i><i>Backoff</i></span>
          <em>{course.s.paymentsProject ? 'Submitted · practice design' : 'A design capstone (practice)'}</em>
        </a>
      </li>}
      {hasProject ? <li className="ln-node proof" style={{ ['--mood' as string]: '#16c47f' }}>
        <span className="ln-dot">◆</span>
        <div className="ln-card">
          <span className="ln-kick">Prove it alone · unseen tasks · graded by code</span><b>Earn evidence employers can inspect</b>
          <ul className="ln-proofs">
            {([['solar.series', 'Series & parallel check'], ['solar.cold-max', 'Unseen string work order'], ['solar.design', 'Rooftop project']] as const).map(([c, label]) =>
              <li key={c} className={st(c)}><a href={c === 'solar.design' ? '#/fl-project' : `#/sp-assess?c=${c}&back=job-solar-apprentice`}>{label}</a><span>{st(c) === 'evidenced' ? 'proven' : st(c) === 'failed' ? 'retake' : 'not yet'}</span></li>)}
          </ul>
          <a className="ln-link" href="#/sp-job?id=job-solar-apprentice">→ Solar installation apprentice (DEMO): see my match</a>
        </div>
      </li> : <li className="ln-node proof" style={{ ['--mood' as string]: '#16c47f' }}>
        <span className="ln-dot">◆</span>
        <div className="ln-card">
          <span className="ln-kick">Prove it alone · unseen tasks · graded by code</span><b>Earn evidence employers can inspect</b>
          <p className="ln-muted">Each proves a different skill, to its own standard — they are not interchangeable.</p>
          <ul className="ln-proofs">
            {([['pay.idempotency', 'Idempotency check · reasoning'], ['pay.backoff', 'Retry backoff check · reasoning']] as const).map(([c, label]) =>
              <li key={c} className={st(c)}><a href={`#/sp-assess?c=${c}&back=job-payments-support`}>{label}</a><span>{st(c) === 'evidenced' ? 'proven' : st(c) === 'failed' ? 'retake' : 'not yet'}</span></li>)}
            <li><a href="#/codelab">Unseen CodeLab repair · multi-file debugging</a><span>unseen · signed</span></li>
            <li><a href="#/ailab">AI Pair · catch the confident mistake · AI judgement</a><span>unseen · signed</span></li>
          </ul>
          <a className="ln-link" href="#/sp-job?id=job-payments-support">→ Junior Backend Engineer at Paylane (DEMO): see my match</a>
        </div>
      </li>}
    </ol>

    <section className="ln-more">
      <h2>More to learn</h2>
      {COURSE_STORY[bundle.id] && <p className="ln-muted">Same ideas, faster: prefer a story to the full {bundle.lessons.length} lessons?</p>}
      <div className="ln-more-grid">
        {COURSE_STORY[bundle.id] && <a href={`#/${COURSE_STORY[bundle.id].route}`} className="ln-more-card"><span className="ln-kick">Story · {COURSE_STORY[bundle.id].mins} min · same material</span><b>{COURSE_STORY[bundle.id].title}</b><small>{COURSE_STORY[bundle.id].blurb}</small></a>}
        {others.map((c) => <a key={c.id} href={`#/fl-course?course=${c.id}`} className="ln-more-card"><span className="ln-kick">Course · {c.lessons.length} lessons</span><b>{c.course.title}</b><small>{c.course.subtitle}</small></a>)}
        <a href="#/flux-ev" className="ln-more-card"><span className="ln-kick">Story · 6 min</span><b>The 9 PM Blackout</b><small>EV charger load and breakers</small></a>
      </div>
    </section>
  </div>
}

