import { supplyFor } from './arena.ts'
import authored from './arenaWorkOrderText.json' with { type: 'json' }
import clips from './arenaWorkOrderClips.json' with { type: 'json' }

export const WORK_ORDER_LANGUAGES = authored.languages
export type WorkOrderLanguage = keyof typeof WORK_ORDER_LANGUAGES
type Clip = { transcript: string; file: string }

export function isWorkOrderLanguage(value: string): value is WorkOrderLanguage {
  return Object.hasOwn(WORK_ORDER_LANGUAGES, value)
}

export function arenaWorkOrder(seed: number, version: number, language: WorkOrderLanguage, manifest: Record<string, Clip> = clips) {
  if (!Number.isSafeInteger(seed) || seed < 1 || seed > 0xffffffff) return null
  return arenaWorkOrderFor(supplyFor(seed), version, language, manifest)
}

/** The work order for a supply voltage. Verified trials only know the voltage: the seed stays on the server. */
export function arenaWorkOrderFor(voltage: number, version: number, language: WorkOrderLanguage, manifest: Record<string, Clip> = clips) {
  if (!Number.isSafeInteger(voltage) || voltage < 225 || voltage > 236 || version !== authored.arenaVersion) return null
  const transcript = WORK_ORDER_LANGUAGES[language].template.replace('{voltage}', String(voltage))
  const key = `v${version}/${language}/${voltage}`
  const clip = manifest[key]
  const src = clip?.transcript === transcript && /^[a-f0-9]{64}\.mp3$/.test(clip.file)
    ? `/media/tradelab/${clip.file}` : null
  return { transcript, key, voltage, src }
}
