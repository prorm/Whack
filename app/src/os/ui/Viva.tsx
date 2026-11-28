// The viva panel: explain your call aloud (ElevenLabs Scribe transcribes on the server) or type it.
// Code checks two facts from this trial's seed. It never changes the grade; a human reviews the transcript.
import { useEffect, useRef, useState } from 'react'
import { capableRequest, errorText } from '../../capable/client'
import { VIVA_PROMPTS, VIVA_SECONDS, VIVA_TEXT_LIMIT, formatDuration, type VivaFact, type VivaRecord } from '../viva'

export type VivaResult = { transcript: string; source: 'voice' | 'typed'; language: string | null; facts: VivaFact[]; named: number; total: number; attempts: number; maxAttempts: number }
const MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
const LANGS = [['', 'Any language'], ['en', 'English'], ['hi', 'हिन्दी'], ['kn', 'ಕನ್ನಡ']] as const

async function toBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let out = ''
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(out)
}
const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

function Facts({ facts, named, total }: { facts: VivaFact[]; named: number; total: number }) {
  return <ul className="viva-facts" aria-label={`${named} of ${total} facts named`}>
    {facts.map((f) => <li key={f.id} className={f.named ? 'pass' : 'fail'}><span className="os-badge">{f.named ? 'Named' : 'Not yet'}</span>{f.label}</li>)}
  </ul>
}

export function VivaPanel({ trialId, mode, result, onResult, disabled }: {
  trialId: string; mode: 'trap' | 'bug'; result: VivaResult | null; onResult: (r: VivaResult) => void; disabled?: boolean
}) {
  const [phase, setPhase] = useState<'idle' | 'recording' | 'sending'>('idle')
  const [seconds, setSeconds] = useState(0)
  const [typing, setTyping] = useState(!canRecord())
  const [text, setText] = useState('')
  const [lang, setLang] = useState('')
  const [notice, setNotice] = useState('')
  const [asking, setAsking] = useState(false)
  const recorder = useRef<MediaRecorder | null>(null)
  const meter = useRef<HTMLSpanElement>(null)
  const stopAll = useRef<() => void>(() => {})
  useEffect(() => () => stopAll.current(), [])
  const spent = result ? result.attempts >= result.maxAttempts : false
  const locked = disabled || spent || phase !== 'idle'

  // The examiner voice reads a fixed, authored question (ElevenLabs, cached on the server). It never improvises or scores.
  async function ask() {
    const language = (lang || 'en') as 'en' | 'hi' | 'kn'
    setAsking(true)
    try {
      const voice = await capableRequest<{ audio: string }>('narration', { prompt: mode, lang: language })
      const player = new Audio(`data:audio/mpeg;base64,${voice.audio}`)
      player.onended = () => setAsking(false)
      await player.play()
    } catch {
      const synth = window.speechSynthesis
      if (!synth) { setAsking(false); return }
      const line = new SpeechSynthesisUtterance(VIVA_PROMPTS[mode][language])
      line.lang = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' }[language]
      line.onend = () => setAsking(false)
      synth.speak(line)
    }
  }

  async function send(body: Record<string, unknown>) {
    setPhase('sending'); setNotice('')
    try { onResult(await capableRequest<VivaResult>('viva', { id: trialId, ...body })) }
    catch (e) { setNotice(errorText(e)); if (!canRecord() || /type/i.test(errorText(e))) setTyping(true) }
    finally { setPhase('idle') }
  }

  async function record() {
    setNotice('')
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) }
    catch { setNotice('The microphone is blocked. Allow it in the browser, or type your answer.'); setTyping(true); return }
    const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32_000 } : undefined)
    const chunks: Blob[] = []
    const audio = new AudioContext()
    const analyser = audio.createAnalyser()
    analyser.fftSize = 256
    audio.createMediaStreamSource(stream).connect(analyser)
    const level = new Uint8Array(analyser.frequencyBinCount)
    let frame = 0
    const draw = () => {
      analyser.getByteFrequencyData(level)
      const peak = level.reduce((m, v) => Math.max(m, v), 0) / 255
      meter.current?.style.setProperty('--level', peak.toFixed(2))
      frame = requestAnimationFrame(draw)
    }
    draw()
    const started = performance.now()
    const tick = setInterval(() => {
      const s = Math.floor((performance.now() - started) / 1000)
      setSeconds(s)
      if (s >= VIVA_SECONDS && rec.state === 'recording') rec.stop()
    }, 250)
    stopAll.current = () => {
      clearInterval(tick); cancelAnimationFrame(frame)
      stream.getTracks().forEach((t) => t.stop()); void audio.close().catch(() => {})
      if (rec.state === 'recording') rec.stop()
    }
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    rec.onstop = async () => {
      stopAll.current(); stopAll.current = () => {}
      recorder.current = null
      const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' })
      if (blob.size < 800) { setPhase('idle'); setNotice('Nothing was recorded. Try again, a little closer to the microphone.'); return }
      await send({ audio: await toBase64(blob), mime: blob.type, ...(lang ? { language: lang } : {}) })
    }
    recorder.current = rec
    rec.start(1000)
    setSeconds(0); setPhase('recording')
  }

  return <section className="os-panel viva" aria-labelledby={`viva-${trialId}`}>
    <div className="viva-head">
      <div><h3 id={`viva-${trialId}`}>Explain your call · viva</h3>
        <p className="os-muted">{mode === 'trap'
          ? 'In up to 45 seconds: which order in the log is this about, and what rule does the copilot’s patch break?'
          : 'In up to 45 seconds: which order in the log is this about, and what rule did the bug break?'}</p></div>
      <span className="os-tag">Optional · does not change the grade</span>
    </div>
    {!typing ? <div className="viva-rec">
      {phase === 'recording'
        ? <button className="viva-mic on" onClick={() => recorder.current?.stop()} aria-label={`Stop recording, ${seconds} of ${VIVA_SECONDS} seconds`}>
          <span ref={meter} className="viva-level" aria-hidden="true" /><b>Stop</b><small>{seconds}s / {VIVA_SECONDS}s</small></button>
        : <button className="viva-mic" disabled={locked} onClick={() => void record()}>
          <span className="viva-level" aria-hidden="true" /><b>{phase === 'sending' ? 'Transcribing…' : result ? 'Record again' : 'Record'}</b><small>{phase === 'sending' ? 'ElevenLabs Scribe' : `${VIVA_SECONDS} s max`}</small></button>}
      <label className="c2-field viva-lang"><span>Language</span><select value={lang} disabled={phase !== 'idle'} onChange={(e) => setLang(e.target.value)}>
        {LANGS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <button className="os-link" disabled={phase !== 'idle'} onClick={() => setTyping(true)}>Type instead</button>
      <button className="os-link" disabled={asking || phase === 'recording'} onClick={() => void ask()} title="A fixed question read by an AI voice. It does not score anything.">{asking ? 'Examiner speaking…' : 'Hear the examiner (AI voice)'}</button>
    </div> : <form className="viva-type" onSubmit={(e) => { e.preventDefault(); void send({ text }) }}>
      <label className="c2-field"><span>Your explanation</span>
        <textarea rows={3} maxLength={VIVA_TEXT_LIMIT} value={text} disabled={locked} onChange={(e) => setText(e.target.value)} /></label>
      <div className="c2-actions">
        <button className="c2-secondary" type="submit" disabled={locked || text.trim().length < 3}>{phase === 'sending' ? 'Checking…' : 'Check my explanation'}</button>
        {canRecord() && <button type="button" className="os-link" disabled={phase !== 'idle'} onClick={() => setTyping(false)}>Use the microphone</button>}
      </div>
    </form>}
    {notice && <p className="c2-notice" role="status">{notice}</p>}
    {result && <div className="viva-result" aria-live="polite">
      <blockquote lang={result.language?.slice(0, 2) || undefined}>“{result.transcript}”</blockquote>
      <Facts facts={result.facts} named={result.named} total={result.total} />
      <p className="os-fine">{result.source === 'voice' ? 'Transcribed by ElevenLabs Scribe.' : 'Typed.'} Checked by code against this trial’s facts. Attempt {result.attempts} of {result.maxAttempts}. The last attempt is signed into the receipt when you submit.</p>
    </div>}
  </section>
}

/** How a signed viva reads on a receipt. */
export function VivaSummary({ viva }: { viva: VivaRecord }) {
  return <div className="viva-summary">
    <dl className="c2-specs">
      <div><dt>Viva</dt><dd>{viva.named}/{viva.total} facts named · {viva.source === 'voice' ? 'spoken' : 'typed'}</dd></div>
      <div><dt>Trainer review</dt><dd>Pending (DEMO)</dd></div>
    </dl>
    <details><summary>Read the signed transcript</summary>
      <blockquote lang={viva.language?.slice(0, 2) || undefined}>“{viva.transcript}”</blockquote>
      <Facts facts={viva.facts} named={viva.named} total={viva.total} />
      <p className="os-fine">SHA-256 {viva.sha256.slice(0, 16)}… · {viva.model ? `transcribed by ${viva.model}` : 'typed by the learner'} · checked by code, never by a model</p>
    </details>
  </div>
}

/** A countdown for time-boxed trials. */
export function TrialClock({ issuedAt, limitMs, stopped }: { issuedAt: number; limitMs: number; stopped?: boolean }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (stopped) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [stopped])
  const left = Math.max(0, issuedAt + limitMs - now)
  return <span className={`os-tag viva-clock ${left < 120_000 ? 'low' : ''}`} role="timer" aria-label={left ? `${formatDuration(left)} left` : 'Time is up'}>
    {left ? `${formatDuration(left)} left` : 'Time is up · the receipt will record it'}</span>
}
