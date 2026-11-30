import { useState, type ReactNode } from 'react'
import type { Api, Role, Session } from '../platform/contract'
import { LoadState, Message, Panel, stamp, useAction, useRemote } from './shared'

interface User { id: string; displayName: string; role: Role; demo: boolean; version: number; disabledAt: string | null }
const roles: Role[] = ['learner', 'employer', 'mentor', 'admin']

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
  const [panel, setPanel] = useState<'intelligence' | 'platform'>('intelligence')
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
      <button className="cx-button cx-secondary" aria-pressed={!active} onClick={() => setPanel('intelligence')}>Intelligence</button>
      <button className="cx-button cx-secondary" aria-pressed={active} onClick={() => setPanel('platform')}>Platform administration</button>
    </div>
    {!active ? children : <>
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
