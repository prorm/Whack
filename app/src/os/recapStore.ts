import type { VariantId } from './codelab'
import { recall, type RecallCard } from './recall'
import { DAY } from '../flux/memory'

export const RECAP_KEY = 'capable:ai:recaps'
export type RecapEntry = { variant: VariantId; card: RecallCard }
export const readRecaps = (): RecapEntry[] => {
  try { return JSON.parse(localStorage.getItem(RECAP_KEY) ?? '[]') } catch { return [] }
}
export function saveRecap(variant: VariantId, correct: boolean) {
  const items = readRecaps()
  if (items.some((item) => item.variant === variant)) return
  const now = Date.now()
  const card = { ...recall(undefined, correct, now), dueAt: now + DAY }
  try { localStorage.setItem(RECAP_KEY, JSON.stringify([{ variant, card }, ...items])) } catch { /* Revision is still available from its incident link. */ }
}
