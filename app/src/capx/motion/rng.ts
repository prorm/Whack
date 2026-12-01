// Seeded, deterministic randomness for the reel engine: transfer items, Thompson sampling and propensity estimates.
// Nothing here touches Math.random, so every recommendation and every generated problem can be replayed from its seed.
import { sha256Hex } from './sha256.ts'

export type Rng = () => number

/** mulberry32 over a 32-bit seed. Returns floats in [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A stable 32-bit seed from any string (sha-256 prefix). */
export const seedOf = (text: string): number => parseInt(sha256Hex(text).slice(0, 8), 16) >>> 0
export const rngFor = (text: string): Rng => mulberry32(seedOf(text))

export function intBetween(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1))
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)]
}

/** Standard normal via Box-Muller. */
function normal(rng: Rng): number {
  let u = 0
  while (u === 0) u = rng()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng())
}

/** Gamma(shape, 1) via Marsaglia-Tsang; shape < 1 uses the boost identity. */
export function gamma(rng: Rng, shape: number): number {
  if (!(shape > 0)) throw new RangeError('Gamma shape must be positive.')
  if (shape < 1) return gamma(rng, shape + 1) * Math.pow(rng() || Number.MIN_VALUE, 1 / shape)
  const d = shape - 1 / 3
  const c = 1 / Math.sqrt(9 * d)
  for (;;) {
    let x: number
    let v: number
    do { x = normal(rng); v = 1 + c * x } while (v <= 0)
    v = v * v * v
    const u = rng()
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v
  }
}

/** Beta(alpha, beta) sample. */
export function betaSample(rng: Rng, alpha: number, beta: number): number {
  const x = gamma(rng, alpha)
  const y = gamma(rng, beta)
  return x / (x + y)
}

/** Wilson score interval for a binomial proportion (95% by default). Returns null when n = 0. */
export function wilson(successes: number, n: number, z = 1.96): { low: number; high: number; mean: number } | null {
  if (!Number.isSafeInteger(n) || n <= 0) return null
  const p = successes / n
  const denominator = 1 + (z * z) / n
  const centre = (p + (z * z) / (2 * n)) / denominator
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denominator
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half), mean: p }
}
