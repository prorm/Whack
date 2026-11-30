import { useEffect, useRef, useState } from 'react'
import { arenaWorkOrderFor, isWorkOrderLanguage, WORK_ORDER_LANGUAGES, type WorkOrderLanguage } from './arenaWorkOrder'

function BriefAudio({ src, language }: { src: string; language: WorkOrderLanguage }) {
  const player = useRef<HTMLAudioElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const audio = player.current
    return () => { audio?.pause() }
  }, [])

  if (failed) return <p className="c2-small" role="status">Audio could not load. Read the work order below.</p>
  return <audio ref={player} controls preload="none" src={src} lang={language}
    aria-label={`Play or replay work order in ${WORK_ORDER_LANGUAGES[language].label}`} onError={() => setFailed(true)} />
}

export function ArenaBrief({ voltage, version, trialId }: { voltage: number; version: number; trialId: string }) {
  const [language, setLanguage] = useState<WorkOrderLanguage>('en')
  const order = arenaWorkOrderFor(voltage, version, language)
  return <section className="cap-state c2-arena-brief" aria-labelledby="arena-brief-heading">
    <h2 id="arena-brief-heading">Work order</h2>
    <label className="c2-field">
      <span>Work order language</span>
      <select value={language} onChange={(event) => {
        const value = event.currentTarget.value
        if (isWorkOrderLanguage(value)) setLanguage(value)
      }}>
        {Object.entries(WORK_ORDER_LANGUAGES).map(([code, { label }]) => <option key={code} value={code} lang={code}>{label}</option>)}
      </select>
    </label>
    {order ? <>
      {order.src ? <BriefAudio key={`${trialId}:${order.key}:${order.src}`} src={order.src} language={language} />
        : <p className="c2-small" role="status">No recording is available for this work order in the selected language. Read the work order below.</p>}
      <p lang={language}>{order.transcript}</p>
    </> : <p role="status">This work-order version has no narration or translated transcript. Follow the workbench instructions for this simulation.</p>}
  </section>
}
