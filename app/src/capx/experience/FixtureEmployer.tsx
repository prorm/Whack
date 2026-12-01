import { useState } from 'react'
import type { Api, CandidateDTO, RoleDTO, Session } from '../platform/contract'
import { Badge, LoadState, Message, PageHeading, Panel, useAction, useRemote } from './shared'

function Invitation({ api, candidate, roleId }: { api: Api; candidate: CandidateDTO; roleId: string }) {
  const [when, setWhen] = useState('')
  const [message, setMessage] = useState('')
  const [sent, setSent] = useState(false)
  const action = useAction()
  return <details><summary>Draft an interview invitation</summary>
    <form className="cx-form" onSubmit={(event) => { event.preventDefault(); void action.run(async () => {
      await api(`/employer/roles/${roleId}/invitations`, { method: 'POST', body: {
        learnerId: candidate.learnerId, proposedAt: new Date(when).toISOString(), message,
      } })
      setSent(true); setMessage('')
    }) }}>
      <label>Proposed time<input type="datetime-local" value={when} required onChange={(event) => setWhen(event.target.value)} /></label>
      <label>Invitation message<textarea value={message} required maxLength={1200} onChange={(event) => setMessage(event.target.value)} /></label>
      {action.error && <Message error>{action.error}</Message>}{sent && <Message>Invitation saved to the learner’s workspace.</Message>}
      <button className="cx-button cx-primary" disabled={action.busy || !when || !message.trim()}>Send internal invitation</button>
    </form>
  </details>
}

export function FixtureEmployer({ api, session }: { api: Api; session: Session }) {
  const published = useRemote<{ items: RoleDTO[] }>(api, '/roles')
  const [picked, setPicked] = useState('')
  const roles = published.data?.items.filter((role) => session.orgIds.includes(role.orgId)) ?? []
  const role = roles.find(({ id }) => id === picked) ?? roles[0]
  const candidates = useRemote<{ items: CandidateDTO[] }>(api, role ? `/employer/roles/${role.id}/candidates` : null)
  return <>
    <PageHeading section="Local fixture" title="Employer workspace">Inspect evidence shared with your organization for a published demo role.</PageHeading>
    <Panel title="Consented dossiers">
      {!published.data ? <LoadState error={published.error} retry={published.reload} label="Loading your published roles…" />
        : !role ? <p>There are no published fixture roles for this employer.</p> : <>
          <label className="cx-field">Published role<select value={role.id} onChange={(event) => setPicked(event.target.value)}>
            {roles.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
          {!candidates.data ? <LoadState error={candidates.error} retry={candidates.reload} label="Loading consented candidates…" /> :
            !candidates.data.items.length ? <p>No learners have shared evidence for this role.</p> : <ul className="cx-list">
              {candidates.data.items.map((candidate) => <li key={candidate.learnerId}>
                <div className="cx-stack"><strong>{candidate.displayName}</strong>
                  <div className="cx-tags">
                    {candidate.demo && <Badge>DEMO</Badge>}
                    <Badge tone={candidate.readiness === 'simulation_complete' ? 'good' : 'warn'}>
                      {candidate.readiness === 'simulation_complete' ? 'Simulation and scoped evidence complete' : 'Partial evidence'}
                    </Badge>
                  </div>
                  <dl className="cx-data">
                    <div><dt>Covered</dt><dd>{candidate.coveredCapabilityIds.join(', ') || 'None shared and proven'}</dd></div>
                    <div><dt>Missing</dt><dd>{candidate.missingCapabilityIds.join(', ') || 'All role requirements covered'}</dd></div>
                    <div><dt>Receipt references</dt><dd>{candidate.receiptIds.join(', ') || 'None'}</dd></div>
                  </dl>
                  <Invitation api={api} candidate={candidate} roleId={role.id} />
                </div>
              </li>)}
            </ul>}
        </>}
    </Panel>
  </>
}
