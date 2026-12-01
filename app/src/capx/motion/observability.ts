export type CounterSample = { time: number; total: number }

function numberIn(value: number, minimum: number, maximum: number, label: string) {
  if (!Number.isFinite(value) || value < minimum || value > maximum) throw new RangeError(label)
}

/** Sample-to-sample estimate. A reset contributes the first measured value of the new counter. */
export function sampledCounter(samples: CounterSample[]) {
  if (!Array.isArray(samples) || samples.length < 2 || samples.length > 120) throw new RangeError('Use 2–120 counter samples.')
  let increase = 0
  let resets = 0
  for (const [index, sample] of samples.entries()) {
    numberIn(sample?.time, 0, Number.MAX_SAFE_INTEGER, 'Invalid sample time.')
    numberIn(sample?.total, 0, 1_000_000_000_000, 'Use nonnegative counter totals.')
    if (!index) continue
    const previous = samples[index - 1]
    if (sample.time <= previous.time) throw new RangeError('Counter samples must be in strict time order.')
    if (sample.total < previous.total) {
      resets++
      increase += sample.total
    } else increase += sample.total - previous.total
  }
  const elapsed = samples.at(-1)!.time - samples[0].time
  const rate = increase / elapsed
  if (!Number.isFinite(rate)) throw new RangeError('The sampled rate is out of range.')
  return { increase, resets, elapsed, rate }
}

export function errorRatio(errors: number, requests: number) {
  numberIn(requests, 0, Number.MAX_SAFE_INTEGER, 'Invalid request count.')
  numberIn(errors, 0, requests, 'Errors cannot exceed requests.')
  if (!Number.isSafeInteger(errors) || !Number.isSafeInteger(requests)) throw new RangeError('Use whole counts.')
  return requests ? errors / requests : null
}

export function errorBudgetMinutes(target: number, periodMinutes: number) {
  numberIn(target, 0, 1, 'Use a target between zero and one.')
  numberIn(periodMinutes, 1, 525_600, 'Use a period between one minute and one year.')
  return (1 - target) * periodMinutes
}

export function cartesianCardinality(labelSizes: number[]) {
  if (!Array.isArray(labelSizes) || labelSizes.length > 12) throw new RangeError('Use up to 12 label dimensions.')
  let result = 1
  for (const count of labelSizes) {
    if (!Number.isSafeInteger(count) || count < 0 || count > 1_000_000) throw new RangeError('Invalid label size.')
    result *= count
    if (!Number.isSafeInteger(result)) throw new RangeError('Cardinality exceeds the supported bound.')
  }
  return result
}

export function cacheExpiry(writtenAt: number, ttl: number, now: number) {
  numberIn(writtenAt, 0, 1_000_000_000_000, 'Invalid write time.')
  numberIn(ttl, 0, 86_400_000, 'Invalid TTL.')
  numberIn(now, writtenAt, 1_000_000_000_000, 'Invalid read time.')
  const expiresAt = writtenAt + ttl
  return { expiresAt, hit: now < expiresAt }
}

export type LruStep = { kind: 'read' | 'write'; key: string; time: number; ttl?: number }
export function simulateLru(capacity: number, steps: LruStep[]) {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50 || !Array.isArray(steps) || steps.length > 100) {
    throw new RangeError('Use capacity 1–50 and up to 100 operations.')
  }
  const entries = new Map<string, number>()
  let previous = 0
  const outcomes = steps.map(step => {
    if (!step || !['read', 'write'].includes(step.kind) || typeof step.key !== 'string' || !step.key || step.key.length > 40) {
      throw new RangeError('Invalid cache operation.')
    }
    numberIn(step.time, previous, 1_000_000_000_000, 'Cache operations must be in time order.')
    previous = step.time
    for (const [key, expiry] of entries) if (expiry <= step.time) entries.delete(key)
    const expiry = entries.get(step.key)
    let evicted: string | null = null
    if (step.kind === 'write') {
      const result = cacheExpiry(step.time, step.ttl ?? NaN, step.time)
      entries.delete(step.key)
      if (result.hit && entries.size === capacity) {
        evicted = entries.keys().next().value!
        entries.delete(evicted)
      }
      if (result.hit) entries.set(step.key, result.expiresAt)
    } else if (expiry !== undefined) {
      entries.delete(step.key)
      entries.set(step.key, expiry)
    }
    return { hit: step.kind === 'read' && expiry !== undefined, evicted, order: [...entries.keys()] }
  })
  return outcomes
}

/** Linear interpolation within finite cumulative buckets. No estimate above the final bound. */
export function estimateQuantile(q: number, buckets: { bound: number; cumulative: number }[]) {
  numberIn(q, 0, 1, 'Invalid quantile.')
  if (!Array.isArray(buckets) || !buckets.length || buckets.length > 100) throw new RangeError('Use 1–100 histogram buckets.')
  let left = { bound: 0, cumulative: 0 }
  for (const bucket of buckets) {
    if (!bucket || !Number.isFinite(bucket.bound) || bucket.bound <= left.bound ||
        !Number.isSafeInteger(bucket.cumulative) || bucket.cumulative < left.cumulative) throw new RangeError('Invalid cumulative buckets.')
    left = bucket
  }
  if (!left.cumulative) return null
  const rank = q * left.cumulative
  left = { bound: 0, cumulative: 0 }
  for (const bucket of buckets) {
    if (bucket.cumulative > left.cumulative && rank <= bucket.cumulative) {
      return left.bound + (bucket.bound - left.bound) * ((rank - left.cumulative) / (bucket.cumulative - left.cumulative))
    }
    left = bucket
  }
  return null
}
