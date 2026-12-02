import { useEffect, useState, type ReactNode } from 'react'
import type { Api, Role, Session } from '../platform/contract'
import { LoadState, Message, Panel, stamp, useAction, useRemote } from './shared'

interface User { id: string; displayName: string; role: Role; demo: boolean; version: number; disabledAt: string | null }
const roles: Role[] = ['learner', 'employer', 'mentor', 'admin']

interface ObservabilitySnapshot {
  requestsPerMinute: number
  totalRequests: number
  clientErrors: number
  serverErrors: number
  failedRequests: number
  abortedRequests: number
  errorRate: number
  averageLatencyMs: number
  p95LatencyMs: number
  activeUsers: number
  activeSessions: number
  windowStart: string
  windowEnd: string
  freshness: string
  metricsSaturated: boolean
  trend: { at: string; count: number }[]
}

function Observability({ api }: { api: Api }) {
  const [data, setData] = useState<ObservabilitySnapshot>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(true)
  useEffect(() => {
    let active = true
    let inFlight = false
    let timer: ReturnType<typeof setInterval> | undefined
    const controller = new AbortController()
    const refresh = async () => {
      if (inFlight || document.visibilityState !== 'visible') return
      inFlight = true
      try {
        const result = await api<ObservabilitySnapshot>('/admin/observability', { signal: controller.signal })
        if (active) { setData(result); setError(''); setPending(false) }
      } catch (failure) {
        if (active && !controller.signal.aborted) { setError(failure instanceof Error ? failure.message : 'Could not refresh observability metrics.'); setPending(false) }
      } finally { inFlight = false }
    }
    const start = () => {
      if (document.visibilityState !== 'visible' || timer) return
      void refresh()
      timer = setInterval(() => void refresh(), 5000)
    }
    const stop = () => { if (timer) clearInterval(timer); timer = undefined }
    const visibility = () => { if (document.visibilityState === 'visible') start(); else stop() }
    start()
    document.addEventListener('visibilitychange', visibility)
    return () => { active = false; stop(); document.removeEventListener('visibilitychange', visibility); controller.abort() }
  }, [api])
  const stale = Boolean(error)
  const cards: [string, string][] = data ? [
    ['Requests per minute', String(data.requestsPerMinute)], ['Error rate', `${data.errorRate.toFixed(2)}%`],
    ['Average latency', `${data.averageLatencyMs.toFixed(1)} ms`], ['P95 latency', `${data.p95LatencyMs} ms`],
    ['Active users', String(data.activeUsers)], ['Active sessions', String(data.activeSessions)],
  ] : []
  const max = Math.max(1, ...(data?.trend.map((point) => point.count) ?? []))
  return <>
    <Panel title="Application observability">
      {pending && !data && <LoadState label="Loading live request metrics…" />}
      {error && <Message error>{data ? 'Metrics are stale. ' : ''}{error}</Message>}
      {data && <>
        <div className="cx-observability-cards">{cards.map(([label, value]) => <section className="cx-observability-card" key={label}>
          <span>{label}</span><strong>{value}</strong>
        </section>)}</div>
        <div className="cx-observability-meta">
          <span>{data.clientErrors} client errors (4xx)</span><span>{data.serverErrors} server errors (5xx)</span>
          <span>{data.abortedRequests} aborted</span><span>{data.totalRequests} completed requests in the last 60 seconds</span>
        </div>
        {data.metricsSaturated && <Message error>The request buffer reached capacity during this window; request totals may be incomplete.</Message>}
        <div className="cx-observability-trend" role="img" aria-label="Completed requests in twelve consecutive five second intervals">
          {data.trend.map((point, index) => <i key={`${point.at}-${index}`} title={`${point.count} requests`} style={{ height: `${Math.max(4, point.count / max * 100)}%` }} />)}
        </div>
        <p className="cx-note">Last updated {new Date(data.freshness).toLocaleTimeString()} · Window {new Date(data.windowStart).toLocaleTimeString()}–{new Date(data.windowEnd).toLocaleTimeString()}{stale ? ' · Stale data' : ''}</p>
      </>}
    </Panel>
  </>
}

function RoleControl({ api, target, reload }: { api: Api; target: User; reload: () => void }) {
  const [role, setRole] = useState(target.role)
  const [confirmed, setConfirmed] = useState(false)
  const action = useAction()
  return <form className="cx-form" onSubmit={(event) => { event.preventDefault(); void action.run(async () => {
    await api(`/admin/users/${target.id}/roles`, { method: 'POST', body: { role, confirmed, expectedVersion: target.version } })
    setConfirmed(false)
    reload()
  }) }}>
    <label>New role<select value={role} onChange={(event) => { setRole(event.target.value as Role); setConfirmed(false) }}>
      {roles.map((item) => <option key={item}>{item}</option>)}</select></label>
    <label className="cx-check"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />Confirm this role change and sign the account out</label>
    {action.error && <Message error>{action.error}</Message>}
    <button className="cx-button cx-primary" disabled={!confirmed || role === target.role || action.busy}>Update role</button>
  </form>
}

export function PlatformAdmin({ api, session, children }: { api: Api; session: Session; children: ReactNode }) {
  const [panel, setPanel] = useState<'intelligence' | 'platform' | 'observability'>('intelligence')
  const active = panel === 'platform'
  const users = useRemote<{ items: User[] }>(api, active ? '/admin/users' : null)
  const audit = useRemote<{ items: { id: string; action: string; at: string }[] }>(api, active ? '/admin/audit' : null)
  const [user, setUser] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [didReset, setDidReset] = useState(false)
  const reset = useAction()
  const selected = users.data?.items.find(({ id }) => id === user)
  return <>
    <div className="cx-actions" role="group" aria-label="Administration modules">
      <button className="cx-button cx-secondary" aria-pressed={panel === 'intelligence'} onClick={() => setPanel('intelligence')}>Intelligence</button>
      <button className="cx-button cx-secondary" aria-pressed={active} onClick={() => setPanel('platform')}>Platform administration</button>
      <button className="cx-button cx-secondary" aria-pressed={panel === 'observability'} onClick={() => setPanel('observability')}>Observability</button>
    </div>
    {panel === 'intelligence' ? children : panel === 'observability' ? <Observability api={api} /> : <>
      <Panel title="Account roles">
        {!users.data ? <LoadState error={users.error} retry={users.reload} label="Loading accounts…" /> : <>
          <label className="cx-field">Account<select value={user} onChange={(event) => setUser(event.target.value)}><option value="">Choose an account</option>
            {users.data.items.filter((item) => item.id !== session.userId && !item.disabledAt).map((item) =>
              <option key={item.id} value={item.id}>{item.displayName} · {item.role}</option>)}</select></label>
          {selected && <RoleControl key={`${selected.id}:${selected.version}`} api={api} target={selected} reload={() => { users.reload(); audit.reload() }} />}
        </>}
      </Panel>
      <Panel title="Recent platform changes">
        {!audit.data ? <LoadState error={audit.error} retry={audit.reload} label="Loading audit events…" />
          : <ul className="cx-list">{audit.data.items.map((item) => <li key={item.id}>{item.action}<time dateTime={item.at}>{stamp(item.at)}</time></li>)}</ul>}
      </Panel>
      {session.demo && <Panel title="Reset demo fixtures">
        <p>Archive demo attempts, revoke demo links and clear the seeded users’ progress.</p>
        <form className="cx-form" onSubmit={(event) => { event.preventDefault(); void reset.run(async () => {
          await api('/demo/reset', { method: 'POST', body: { confirmation } })
          setConfirmation('')
          setDidReset(true)
          audit.reload()
        }) }}>
          <label>Type reset demo<input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label>
          {reset.error && <Message error>{reset.error}</Message>}{didReset && <Message>Demo reset complete.</Message>}
          <button className="cx-button cx-secondary" disabled={reset.busy || confirmation !== 'reset demo'}>Reset demo</button>
        </form>
      </Panel>}
    </>}
  </>
}
