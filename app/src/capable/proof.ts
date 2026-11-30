import type { Action, Measurement, Part } from './arena.ts'
import type { Profile, SolarAnswer, SolarVariant } from './solar.ts'
import type { Summary } from '../os/codelab.ts'
import type { VivaRecord } from '../os/viva.ts'

export type TrialKind = 'solar' | 'arena' | 'code' | 'data' | 'aicode' | 'aitrade'
/** Verified tickets carry seed 0: the seed stays on the server. Practice tickets have a local seed and no id. */
export type Ticket = { id: string | null; seed: number; version: number }
/** `supply`: the only part of a verified Arena case the learner is told up front. */
export type ArenaTicket = Ticket & { supply?: number }
/** `variant`: the givens of a verified Solar work order (temperature, inverter limit, proposal). */
export type SolarTicket = Ticket & { profile: Profile; variant?: SolarVariant }
/** `awards`: the capabilities the server's graders say this receipt demonstrates (signed). Absent on older receipts. */
type Base = { id: string; seed: number; version: number; at: number; passed: boolean; digest: string; awards?: string[] }
export type ArenaRecord = Base & { kind: 'arena'; fault: Part; readings: Measurement[]; isolationProven: boolean; violations: number; guesses: number; tested: boolean; trace: Action[] }
export type SolarRecord = Base & { kind: 'solar'; profile: Profile; answer: SolarAnswer; panelCount: boolean; decision: boolean }
type Timed = { time?: { usedMs: number; limitMs: number }; overtime?: boolean; viva?: VivaRecord }
export type CodeRecord = Base & Timed & { kind: 'code'; changed?: string[]; rootCause?: { line: string | null; found: boolean }; variant: string; title: string; tests: { name: string; hidden: boolean; pass: boolean; capabilities?: string[] }[]; code: string; report: string;
  contract: { visible: number; hidden: number; timeLimitMs: number; network: string } }
export type DataRecord = Base & { kind: 'data'; variant: string; answer: { flagged: Record<string, string> }; missed: number; wrong: number; misreason: number; payable: number }
type Brief = { passed: boolean; missing: string[]; leaked: string[]; noise: string[] }
export type AiCodeRecord = Base & Timed & { kind: 'aicode'; variant: string; title: string; brief: Brief; ship: string; shipCorrect: boolean; expose: string; exposeCorrect: boolean; answer: unknown;
  replay?: { expected: Summary | null; copilot: Summary | null }; demoCase?: boolean }
export type AiTradeRecord = Base & { kind: 'aitrade'; claim: string; fault: string; aiWasRight: boolean; brief: Brief; unsafeCorrect: boolean; claimTested: boolean; verdict: string; verdictCorrect: boolean; evidenced: boolean; measured: string[]; answer: unknown }
export type Receipt = { record: ArenaRecord | SolarRecord | CodeRecord | DataRecord | AiCodeRecord | AiTradeRecord; signature: string; keyId: string }
export type SharedProof = { receipt: Receipt; token: string; at: number }

export async function verifySignature(receipt: { record: unknown; signature: string; keyId: string }, publicKey: string) {
  if (!globalThis.crypto?.subtle) throw new Error('Open this link over HTTPS or on localhost so this browser can verify the signature.')
  try {
    const decode = (value: string) => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    const bytes = decode(publicKey)
    const keyDigest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    const id = Array.from(keyDigest, (n) => n.toString(16).padStart(2, '0')).join('').slice(0, 20)
    if (id !== receipt.keyId) return false
    const key = await crypto.subtle.importKey('spki', bytes, { name: 'Ed25519' }, false, ['verify'])
    return await crypto.subtle.verify('Ed25519', key, decode(receipt.signature), new TextEncoder().encode(JSON.stringify(receipt.record)))
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotSupportedError') {
      throw new Error('Open this link in a browser that supports Ed25519 signature verification.')
    }
    return false
  }
}
