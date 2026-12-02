import { performance } from 'node:perf_hooks'

const WINDOW_MS = 60_000
const PRESENCE_MS = 5 * 60_000
const MAX_EVENTS = 50_000
const EXCLUDED_PATHS = new Set(['/api/capx/v1/admin/observability', '/api/capx/v1/session/heartbeat'])

/** Bounded, process-local HTTP metrics and authenticated session presence. */
export function createObservability({ now = () => performance.now(), wallNow = () => Date.now() } = {}) {
  const events = new Array(MAX_EVENTS)
  let head = 0
  let size = 0
  let lostThrough = -Infinity
  const presence = new Map()
  const startedAt = now()
  let metricsEnabled = false

  function pruneEvents(time) {
    const cutoff = time - WINDOW_MS
    while (size) {
      const event = events[head]
      if (event.time >= cutoff) break
      events[head] = undefined
      head = (head + 1) % MAX_EVENTS
      size -= 1
    }
  }

  function record(event) {
    pruneEvents(event.time)
    if (size === MAX_EVENTS) {
      events[head] = undefined
      head = (head + 1) % MAX_EVENTS
      size -= 1
      lostThrough = event.time + WINDOW_MS
    }
    events[(head + size) % MAX_EVENTS] = event
    size += 1
  }

  function prunePresence(time) {
    for (const [key, entry] of presence) if (time - entry.lastSeen >= PRESENCE_MS) presence.delete(key)
  }

  function touch(identity, time = now()) {
    if (!identity?.userId || !identity?.sessionKey) return
    prunePresence(time)
    if (!presence.has(identity.sessionKey) && presence.size >= 10_000) {
      let oldestKey
      let oldest = Infinity
      for (const [key, entry] of presence) if (entry.lastSeen < oldest) { oldest = entry.lastSeen; oldestKey = key }
      if (oldestKey) presence.delete(oldestKey)
    }
    presence.set(identity.sessionKey, { userId: identity.userId, lastSeen: time })
  }

  function safePath(path) {
    if (path === '/' || path === '/health' || path === '/verify') return path
    if (path.startsWith('/api/capx/v1/')) return '/api/capx/v1/*'
    if (path.startsWith('/api/capable/')) return '/api/capable/*'
    if (path.startsWith('/api/')) return '/api/*'
    if (path.startsWith('/media/')) return '/media/*'
    if (path.startsWith('/assets/')) return '/assets/*'
    if (path.startsWith('/fixtures/')) return '/fixtures/*'
    return '/static'
  }

  function observe(request, response) {
    const path = String(request.url ?? '').split('?', 1)[0]
    const excluded = EXCLUDED_PATHS.has(path)
    const started = now()
    let recorded = false
    const complete = () => {
      if (recorded) return
      recorded = true
      const finished = now()
      touch(request.observabilityIdentity, finished)
      if (excluded) return
      const status = response.statusCode
      const duration = Math.max(0, finished - started)
      record({ time: finished, status, duration, aborted: false })
      if (metricsEnabled) console.log(JSON.stringify({ path: safePath(path), status, durationMs: Math.round(duration), bytes: Number(response.getHeader('Content-Length')) || 0 }))
    }
    const abort = () => {
      if (recorded || response.writableFinished) return
      recorded = true
      const time = now()
      touch(request.observabilityIdentity, time)
      if (excluded) return
      record({ time, aborted: true })
      if (metricsEnabled) console.log(JSON.stringify({ path: safePath(path), status: 'aborted' }))
    }
    response.once('finish', complete)
    response.once('close', abort)
  }

  function snapshot() {
    const time = now()
    pruneEvents(time)
    prunePresence(time)
    let clientErrors = 0, serverErrors = 0, latencyTotal = 0, abortedRequests = 0
    const durations = []
    const trend = Array.from({ length: 12 }, (_, index) => ({ at: new Date(wallNow() - (11 - index) * 5000).toISOString(), count: 0 }))
    for (let offset = 0; offset < size; offset++) {
      const event = events[(head + offset) % MAX_EVENTS]
      if (event.aborted) { abortedRequests += 1; continue }
      durations.push(event.duration)
      latencyTotal += event.duration
      if (event.status >= 400 && event.status < 500) clientErrors += 1
      if (event.status >= 500 && event.status < 600) serverErrors += 1
      const age = time - event.time
      const trendIndex = 11 - Math.floor(age / 5000)
      if (trendIndex >= 0 && trendIndex < trend.length) trend[trendIndex].count += 1
    }
    durations.sort((a, b) => a - b)
    const totalRequests = durations.length
    const p95LatencyMs = totalRequests ? durations[Math.ceil(totalRequests * 0.95) - 1] : 0
    const currentWallTime = wallNow()
    return {
      requestsPerMinute: totalRequests,
      totalRequests,
      clientErrors,
      serverErrors,
      failedRequests: serverErrors,
      abortedRequests,
      errorRate: totalRequests ? (serverErrors / totalRequests) * 100 : 0,
      averageLatencyMs: totalRequests ? latencyTotal / totalRequests : 0,
      p95LatencyMs,
      trend,
      windowStart: new Date(currentWallTime - WINDOW_MS).toISOString(),
      windowEnd: new Date(currentWallTime).toISOString(),
      uptimeSeconds: Math.max(0, (time - startedAt) / 1000),
      freshness: new Date(currentWallTime).toISOString(),
      metricsSaturated: time <= lostThrough,
    }
  }

  return {
    observe,
    touchPresence: touch,
    setMetricsEnabled(value) { metricsEnabled = Boolean(value) },
    snapshot,
    async activeCounts(db) {
      prunePresence(now())
      const sessionKeys = [...presence.keys()]
      if (!sessionKeys.length) return { activeUsers: 0, activeSessions: 0 }
      const { rows } = await db.query(`SELECT s.token_hash AS "sessionKey", u.id AS "userId"
        FROM capx_core.sessions s JOIN capx_core.users u ON u.id=s.user_id
        WHERE s.token_hash = ANY($1) AND s.revoked_at IS NULL AND s.expires_at > now() AND u.disabled_at IS NULL`, [sessionKeys])
      return { activeUsers: new Set(rows.map((row) => row.userId)).size, activeSessions: rows.length }
    },
  }
}
