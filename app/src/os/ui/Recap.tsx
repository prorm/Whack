import { useEffect, useRef, useState } from 'react'
import { capableRequest, errorText, useLocal } from '../../capable/client'
import { DAY } from '../../flux/memory'
import { routeParam } from '../../router'
import { SCENARIO_LABEL, SCENARIOS, exposes, trapCode, type ScenarioId } from '../aipair'
import type { VariantId } from '../codelab'
import { RECAPS, RECAP_LANGUAGES, type Narration, type RecapLanguage } from '../recap'
import { RECAP_KEY, type RecapEntry } from '../recapStore'
import { recall } from '../recall'
import preparedRefundAudio from '../media/refund-briefing.mp3'

const LOCALES = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' }
const PREPARED_CAPTIONS = [
  [0, 'Aarav asks his copilot to fix a production bug. The patch passes every test he can see, and quietly breaks refunds.'],
  [6.83, "First, the brief. Give it the logs, the code, the photo. Never the keys. Never a customer's data."],
  [13.04, 'Our rule is simple. AI teaches and explains. Code verifies what can be measured. Humans judge what needs judgement.'],
  [20.85, 'Brief it. Catch it. Prove it. AI fluency, graded by code, on a signed receipt, for software and the trades.'],
] as const

export function Recap() {
  const [items, setItems] = useLocal<RecapEntry[]>(RECAP_KEY, [])
  const requested = routeParam('v') ?? ''
  const demo = routeParam('demo') === 'pitch'
  const variant = (Object.hasOwn(RECAPS, requested) ? requested : items[0]?.variant ?? 'refund') as VariantId
  const [lang, setLang] = useState<RecapLanguage>('en')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [voice, setVoice] = useState<Narration | null>(null)
  const [prepared, setPrepared] = useState(false)
  const [clock, setClock] = useState(0)
  const [line, setLine] = useState(0)
  const [result, setResult] = useState<boolean | null>(null)
  const [viewedAt, setViewedAt] = useState(Date.now)
  const audio = useRef<HTMLAudioElement>(null)
  const generation = useRef(0)
  const lines = RECAPS[variant][lang]
  const card = items.find((item) => item.variant === variant)?.card
  const canPlayPrepared = variant === 'refund' && lang === 'en'

  useEffect(() => () => { generation.current++; window.speechSynthesis?.cancel() }, [])

  function changeLanguage(next: RecapLanguage) {
    generation.current++
    audio.current?.pause()
    window.speechSynthesis?.cancel()
    setLang(next); setVoice(null); setPrepared(false); setClock(0); setLine(0); setBusy(false); setNotice('')
  }

  async function narrate() {
    const request = ++generation.current
    setBusy(true); setNotice('')
    try {
      const next = await capableRequest<Narration & { cached: boolean }>('narration', { variant, lang })
      if (request !== generation.current) return
      setVoice(next); setClock(0); setNotice(next.cached ? 'ElevenLabs narration from cache.' : 'ElevenLabs narration ready.')
    } catch (error) {
      if (request !== generation.current) return
      setNotice(errorText(error))
      if (canPlayPrepared) { setPrepared(true); setClock(0) }
      else deviceVoice()
    } finally { if (request === generation.current) setBusy(false) }
  }

  function deviceVoice() {
    const synth = window.speechSynthesis
    if (!synth) return
    synth.cancel()
    const matching = synth.getVoices().find((entry) => entry.lang.toLowerCase().split('-')[0] === lang)
    if (!matching && lang !== 'en') return
    const request = generation.current
    lines.forEach((text, index) => {
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = LOCALES[lang]
      if (matching) utterance.voice = matching
      utterance.onstart = () => { if (request === generation.current) setLine(index) }
      synth.speak(utterance)
    })
  }

  function answer(id: ScenarioId) {
    if (result !== null) return
    const correct = exposes(trapCode(variant), id, 4271)
    setResult(correct)
    const now = Date.now()
    setViewedAt(now)
    // An early replay can teach the concept without moving a scheduled review sooner.
    if (card && now < card.dueAt && correct) return
    setItems((current) => {
      const previous = current.find((item) => item.variant === variant)?.card
      return [{ variant, card: recall(previous, correct, now) }, ...current.filter((item) => item.variant !== variant)]
    })
  }

  const wordIndex = voice ? Math.max(0, voice.words.findLastIndex((word) => word.start <= clock)) : 0
  const captionStart = Math.floor(wordIndex / 7) * 7
  const preparedCaption = PREPARED_CAPTIONS.findLast(([start]) => start <= clock)?.[1]
  return <div className="os">
    <header className="os-intro"><div><h1>Review the copilot’s mistake</h1><p>Replay the missed rule, then pick the regression check you would keep.</p></div></header>
    {items.length > 1 && <nav className="os-chips" aria-label="Saved incident reels">
      {items.map(({ variant: id }) => <a className="c2-secondary" key={id} href={`#/incident-reel?v=${id}`}>{id}</a>)}
    </nav>}
    <section className="os-panel incident-reel" aria-label="Incident reel">
      <label className="c2-field"><span>Narration and captions</span>
        <select value={lang} onChange={(event) => changeLanguage(event.target.value as RecapLanguage)}>
          {Object.entries(RECAP_LANGUAGES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <div className="incident-caption" lang={lang}>
        {voice ? voice.words.slice(captionStart, captionStart + 7).map((word, index) =>
          <span key={captionStart + index} className={captionStart + index === wordIndex ? 'spoken' : ''}>{word.text} </span>)
          : prepared ? <p key={preparedCaption}>{preparedCaption}</p> : <p key={line}>{lines[line]}</p>}
      </div>
      {(voice || prepared) && <audio ref={audio} src={voice ? `data:audio/mpeg;base64,${voice.audio}` : preparedRefundAudio} controls autoPlay
        onTimeUpdate={(event) => setClock(event.currentTarget.currentTime)} onError={() => { setVoice(null); setPrepared(false); setNotice('Audio playback failed. The transcript is available below.') }} />}
      <div className="c2-actions">
        {!voice && <button className="c2-primary" disabled={busy} onClick={() => void narrate()}>{busy ? 'Preparing narration…' : 'Play ElevenLabs narration'}</button>}
        {canPlayPrepared && !prepared && <button className="c2-secondary" disabled={busy} onClick={() => { setVoice(null); setPrepared(true); setClock(0); setNotice('Prepared English briefing.') }}>Play prepared briefing</button>}
        {!voice && !prepared && !canPlayPrepared && <button className="c2-secondary" disabled={busy} onClick={deviceVoice}>Use device voice</button>}
      </div>
      {notice && <p role="status" className="c2-small">{notice}</p>}
      <details><summary>Read the transcript</summary><ol lang={lang}>{lines.map((text, index) =>
        <li key={text}><button className="os-link" onClick={() => setLine(index)}>{text}</button></li>)}</ol></details>
    </section>
    <section className="os-panel">
      <h2>Which check would catch it?</h2>
      <div className="ai-opts">{SCENARIOS.map((id) => <button key={id} className="os-pick" disabled={result !== null} onClick={() => answer(id)}>{SCENARIO_LABEL[id]}</button>)}</div>
      {result !== null && <p role="status" className={result ? 'os-good' : 'os-bad'}>{result ? 'That check catches the regression.' : 'That check leaves the regression undetected.'}</p>}
      <p className="c2-small">{card && card.dueAt > viewedAt ? `Next review in ${Math.ceil((card.dueAt - viewedAt) / DAY)} day(s).` : 'Ready to review.'} FSRS adjusts the interval after each scheduled recall.</p>
      <a className="c2-secondary" href={demo ? '#/ailab?demo=pitch' : '#/ailab'}>Return to AI Pair</a>
    </section>
  </div>
}
