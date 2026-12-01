import { cacheExpiry, errorRatio, sampledCounter } from '../../../app/src/capx/motion/observability.ts'

const sample = sampledCounter([{ time: 0, total: 90 }, { time: 10, total: 110 }, { time: 20, total: 5 }, { time: 30, total: 25 }])
const percent = (value) => (value * 100).toLocaleString('en-US', { maximumFractionDigits: 3 }) + '%'
const deadline = cacheExpiry(10, 30, 40)

export const beaconContent = {
  'obs-prom-rate': {
    objectives: ['Calculate a sampled request rate across a counter reset and use a rollout log to corroborate the reset.'],
    explanation: 'Compare successive observations of a cumulative counter. A decrease can indicate a reset. Under a reset-to-zero assumption, add the first observed value after the reset. Use logs to distinguish a restart from a label change or instrumentation fault. Compare samples from the same instance and label set throughout the window.',
    workedExample: `At ten-second intervals the readings are 90, 110, 5 and 25. The reset-adjusted increase is ${sample.increase} over ${sample.elapsed} seconds, or ${sample.rate} requests per second. This estimate uses the sampled span without extrapolating to range boundaries.`,
    misconception: 'Subtract the first counter value from the last across the restart.',
    recall: 'What is the reset-adjusted increase for 90, 110, 5 and 25? Enter the count only.',
    expected: String(sample.increase), reason: 'Check the restart event, then add the increase within each process lifetime.',
    task: 'Explain the rollout to the next on-call engineer with a counter calculation and the matching restart event.',
  },
  'obs-grafana-panels': {
    objectives: ['Calculate an error ratio for a Grafana panel using aligned route and time filters.'],
    explanation: 'Use error counts and request counts from the same route and time window. Combine counts before dividing across routes. With zero requests, the error ratio is undefined, so show no data. Averaging individual route percentages would weight a quiet route as heavily as a busy one.',
    workedExample: `Checkout observed 6 errors over 120 requests. Search observed 3 over 600. Checkout alone is ${percent(errorRatio(6, 120))}. Add the errors and requests before dividing. The combined ratio is ${percent(errorRatio(9, 720))}.`,
    misconception: 'Average the error percentages for different routes.',
    recall: 'How many requests are in the combined example? Enter the count only.',
    expected: '720', reason: 'Add both route counts with aligned intervals, then divide errors by total requests.',
    task: 'Review a combined error panel and identify which route you would investigate first.',
  },
  'obs-cache-ttl-lru': {
    objectives: ['Predict whether a cache read hits or expires, and which live entry LRU would evict.'],
    explanation: 'TTL sets a freshness deadline at write time. A read at the deadline misses. LRU chooses a live entry to remove when the cache needs room. Reading an entry can update its recency without extending that deadline. First remove expired entries and check freshness, then inspect the remaining access order if capacity is still full.',
    workedExample: `An entry written at 10 seconds has a 30-second TTL. It expires at ${deadline.expiresAt} seconds, so a read at the boundary misses. In a separate two-entry cache, reading A makes B the next live entry evicted by an insert.`,
    misconception: 'Every successful read renews the original expiry deadline.',
    recall: 'At what time in seconds does the example entry expire? Enter the time only.',
    expected: String(deadline.expiresAt), reason: 'Check expiry against the write time and TTL, then use access order for capacity eviction.',
    task: 'Write a regression check for the exact expiry deadline and a separate check for eviction order.',
  },
}
