import { useEffect, useRef, useState } from 'react'
import { voiceWav } from '../../capable/client'
import type { Api } from '../platform/contract'
import { errorText, Message, useRemote } from './shared'

type Transcript = { text: string; transcriptionId: string }
type Capture = { recorder: MediaRecorder; stream: MediaStream; timer: number; keep: boolean }
type Phase = 'idle' | 'asking' | 'recording' | 'transcribing'

function stopCapture(capture: Capture | undefined, keep: boolean) {
  if (!capture) return
  window.clearTimeout(capture.timer)
  capture.keep = keep
  if (capture.recorder.state !== 'inactive') capture.recorder.stop()
  capture.stream.getTracks().forEach(track => track.stop())
}

export function VoiceTranscript({ api, path, orgId, useLabel, onUse, disabled = false, className = '' }: {
  api: Api; path: string; orgId?: string; useLabel: string; onUse: (result: Transcript) => void; disabled?: boolean; className?: string
}) {
  const available = useRemote<{ available: boolean }>(api, '/voice/status')
  const [consent, setConsent] = useState(false)
  const [phase, setPhase] = useState<Phase>('idle')
  const [audio, setAudio] = useState<Blob>()
  const [transcript, setTranscript] = useState<Transcript>()
  const [error, setError] = useState('')
  const capture = useRef<Capture>(undefined)
  const revision = useRef(0)
  const request = useRef<AbortController>(undefined)
  useEffect(() => () => {
    revision.current++
    stopCapture(capture.current, false)
    request.current?.abort()
  }, [])

  function clear() {
    revision.current++
    request.current?.abort()
    stopCapture(capture.current, false)
    capture.current = undefined
    setPhase('idle')
    setAudio(undefined)
    setTranscript(undefined)
    setError('')
  }

  async function record() {
    if (!consent || disabled || !available.data?.available) return
    clear()
    const next = ++revision.current
    setPhase('asking')
    let opened: MediaStream | undefined
    try {
      opened = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
      if (revision.current !== next) {
        opened.getTracks().forEach(track => track.stop())
        return
      }
      const recorder = new MediaRecorder(opened)
      const parts: Blob[] = []
      const stream = opened
      recorder.addEventListener('dataavailable', event => { if (event.data.size) parts.push(event.data) })
      recorder.addEventListener('stop', () => {
        if (revision.current !== next) return
        const kept = capture.current?.keep
        stream.getTracks().forEach(track => track.stop())
        capture.current = undefined
        setPhase('idle')
        if (kept && parts.length) setAudio(new Blob(parts, { type: recorder.mimeType }))
        else if (kept) setError('The microphone did not capture audio. Try once more or type your response.')
      }, { once: true })
      recorder.addEventListener('error', () => {
        if (revision.current !== next) return
        clear()
        setError('Recording stopped unexpectedly. You can type your response.')
      }, { once: true })
      recorder.start()
      capture.current = { recorder, stream, keep: false, timer: window.setTimeout(() => stopCapture(capture.current, true), 15_000) }
      setPhase('recording')
    } catch (reason) {
      opened?.getTracks().forEach(track => track.stop())
      if (revision.current !== next) return
      setPhase('idle')
      setError(reason instanceof DOMException && reason.name === 'NotAllowedError'
        ? 'Microphone access was declined. You can type your response.'
        : 'The microphone did not start. Check the selected input or type your response.')
    }
  }

  async function transcribe() {
    if (!audio || !consent || disabled || !available.data?.available) return
    const controller = new AbortController()
    request.current = controller
    setError('')
    setPhase('transcribing')
    try {
      const media = await voiceWav(audio)
      if (controller.signal.aborted) return
      const result = await api<Transcript>(path, {
        method: 'POST', body: { consent: true, language: 'en', media, ...(orgId ? { orgId } : {}) }, signal: controller.signal,
      })
      if (!controller.signal.aborted) {
        setAudio(undefined)
        if (result.text.trim()) setTranscript(result)
        else setError('The provider returned no speech. Record again or type your response.')
      }
    } catch (reason) {
      if (!controller.signal.aborted) setError(errorText(reason))
    } finally {
      if (!controller.signal.aborted) setPhase('idle')
    }
  }

  if (!available.data?.available || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return null
  return <details className={`cx-voice-note ${className}`} onToggle={event => { if (!event.currentTarget.open) { clear(); setConsent(false) } }}>
    <summary>Record a short English voice note</summary>
    <p>Transcription sends up to 15 seconds of audio to ElevenLabs. Avoid private material. CAPABLE stores the transcript and does not keep your recording.</p>
    <label className="cx-check"><input type="checkbox" checked={consent} disabled={phase !== 'idle' || disabled} onChange={event => {
      setConsent(event.target.checked)
      if (!event.target.checked) clear()
    }} /><span>I consent to ElevenLabs transcribing this recording.</span></label>
    <div className="cx-actions">
      {phase === 'idle' && !audio && !transcript && <button type="button" className="cx-button cx-secondary" disabled={!consent || disabled} onClick={() => void record()}>Start recording</button>}
      {phase === 'asking' && <Message>Waiting for microphone permission…</Message>}
      {phase === 'recording' && <>
        <span role="status" className="cx-badge cx-badge-danger">Microphone recording</span>
        <button type="button" className="cx-button cx-secondary" onClick={() => stopCapture(capture.current, true)}>Stop recording</button>
      </>}
      {audio && phase === 'idle' && <button type="button" className="cx-button cx-primary" disabled={!consent || disabled} onClick={() => void transcribe()}>Transcribe recording</button>}
      {phase === 'transcribing' && <Message>Transcribing recording…</Message>}
      {(phase !== 'idle' || audio || transcript) && <button type="button" className="cx-button cx-secondary" onClick={() => {
        clear()
        setConsent(false)
      }}>{transcript ? 'Discard transcript' : 'Cancel voice note'}</button>}
    </div>
    {error && <Message error>{error}</Message>}
    {transcript && <div className="cx-voice-result"><h4>Transcript preview</h4><p>{transcript.text}</p>
      <button type="button" className="cx-button cx-primary" disabled={disabled} onClick={() => { onUse(transcript); clear(); setConsent(false) }}>{useLabel}</button>
    </div>}
  </details>
}
