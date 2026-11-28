import { useEffect, useRef, useState } from 'react'

import { capableRequest, voiceWav } from '../../capable/client'

const endpoint = import.meta.env.VITE_JD_TRANSCRIBE_URL
async function transcribe(blob: Blob, language: string, signal: AbortSignal) {
  if (!endpoint) {
    // ElevenLabs Scribe takes the original recording at full length; if it is unavailable, retry as a 16 kHz WAV for Gemini.
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let binary = ''
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      signal.throwIfAborted()
      return await capableRequest<{ transcript: string; text?: string }>('transcribe', { audio: btoa(binary), mime: blob.type || 'audio/webm', language })
    } catch (error) {
      if (signal.aborted) throw error
      const media = await voiceWav(blob)
      signal.throwIfAborted()
      return capableRequest<{ transcript: string; text?: string }>('transcribe', { media, language })
    }
  }
  const form = new FormData()
  const ext = blob.type.includes('mp4') ? 'mp4' : blob.type.includes('ogg') ? 'ogg' : 'webm'
  form.append('audio', blob, 'job.' + ext)
  form.append('language', language)
  const response = await fetch(endpoint, { method: 'POST', body: form, signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]) })
  if (!response.ok) throw Error('Transcription failed')
  return response.json()
}

export function VoiceJD({ onFinal, busy }: { onFinal: (text: string) => void; busy: (value: boolean) => void }) {
  const [phase, setPhase] = useState('idle')
  const [language, setLanguage] = useState('en-IN')
  const [words, setWords] = useState('')
  const [note, setNote] = useState('')
  const controller = useRef<AbortController | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const release = () => { stream.current?.getTracks().forEach(track => track.stop()); stream.current = null }
  useEffect(() => () => { controller.current?.abort(); release() }, [])
  async function start() {
    const request = new AbortController()
    controller.current = request
    setWords(''); setNote(''); setPhase('opening'); busy(true)
    function finish(message = '') {
      if (request.signal.aborted) return
      release(); setPhase('idle'); busy(false); setNote(message)
    }
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      if (request.signal.aborted) { mic.getTracks().forEach(track => track.stop()); return }
      stream.current = mic
      const recording = new MediaRecorder(mic)
      recorder.current = recording
      const chunks: Blob[] = []
      recording.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
      recording.onerror = () => { finish('Recording failed. Try again or paste the description.'); request.abort() }
      recording.onstop = async () => {
        release()
        if (request.signal.aborted) return
        setPhase('transcribing')
        try {
          const blob = new Blob(chunks, { type: recording.mimeType || chunks[0]?.type })
          const data = await transcribe(blob, language, request.signal)
          const transcript = data.transcript ?? data.text
          if (typeof transcript !== 'string' || !transcript.trim()) throw Error()
          const tokens = transcript.trim().split(/\s+/u)
          let visible = ''
          for (const word of tokens) {
            if (request.signal.aborted) return
            visible += (visible ? ' ' : '') + word
            setWords(visible)
            await new Promise(resolve => setTimeout(resolve, Math.min(85, 4000 / tokens.length)))
          }
          if (!request.signal.aborted) { onFinal(visible); finish('Transcript compiled.') }
        } catch { finish('Transcription unavailable. Retry or paste your description below.') }
      }
      recording.start(); setPhase('recording')
      const timeout = window.setTimeout(() => { if (recording.state === 'recording') recording.stop() }, 60000)
      recording.addEventListener('stop', () => clearTimeout(timeout), { once: true })
    } catch { finish('Microphone unavailable. Check microphone access or paste your description below.') }
  }
  return <div className="os-voice">
    <label className="c2-field os-voice-lang"><span>Spoken language</span><select value={language} disabled={phase !== 'idle'} onChange={e => setLanguage(e.target.value)}>
      <option value="en-IN">English</option><option value="hi-IN">हिन्दी</option><option value="kn-IN">ಕನ್ನಡ</option></select></label>
    <button type="button" className="c2-secondary" disabled={phase === 'opening' || phase === 'transcribing'}
      onClick={() => phase === 'recording' ? recorder.current?.stop() : void start()}>
      {phase === 'recording' ? 'Stop and compile' : phase === 'opening' ? 'Opening microphone…' : phase === 'transcribing' ? 'Transcribing…' : '🎙 Say your job description'}</button>
    <small>{endpoint ? 'Audio goes to the configured speech endpoint (up to 60 seconds) when recording ends.' : 'Speak for up to a minute. CAPABLE transcribes it with ElevenLabs when you stop; nothing is kept.'}</small>
    {words && <blockquote>{words}</blockquote>}<span role="status">{note}</span>
  </div>
}