import { useEffect, useMemo, useState } from 'react'
import { verifySignature } from '../../capable/proof'
import { sessionApi } from '../platform/api'
import type { Api } from '../platform/contract'
import { LoadState, Message, PageHeading, Panel, stamp, useAction, useRemote } from './shared'

type Certificate = { id: string; record: { learnerName: string; courseTitle: string; courseVersion: number; serial: string; issuedAt: string; demo: boolean }
  envelope: { bytes: string; publicKey: string; keyId: string; signature: string } }
type Entry = { courseId: string; courseVersion: number; title: string; missing: string[]; certificate: Certificate | null }
type Share = { id: string; publicUrl?: string; expiresAt: string }

function Sharing({ api, certificate }: { api: Api; certificate: Certificate }) {
  const path = `/learner/certificates/${certificate.id}`
  const shares = useRemote<{ items: Share[] }>(api, path + '/shares')
  const [permission, setPermission] = useState(false)
  const [created, setCreated] = useState<Share>()
  const action = useAction()
  return <details>
    <summary>Share or revoke completion links</summary>
    <div className="cx-stack">
      <label className="cx-check"><input type="checkbox" checked={permission} onChange={event => setPermission(event.target.checked)} />
        <span>Show my display name and course completion to anyone with the link for seven days.</span></label>
      <button className="cx-button cx-secondary" disabled={action.busy || !permission} onClick={() => void action.run(async () => {
        setCreated(await api<Share>(path + '/share', { method: 'POST', body: { publishDisplayName: true } }))
        setPermission(false)
        shares.reload()
      })}>Create public completion link</button>
      {created?.publicUrl && <a href={created.publicUrl}>Open public completion link</a>}
      {shares.data?.items.map(share => <div className="cx-actions" key={share.id}><span>Expires {stamp(share.expiresAt)}</span>
        <button className="cx-button cx-secondary cx-small" disabled={action.busy} onClick={() => void action.run(async () => {
          await api(path + `/shares/${share.id}/revoke`, { method: 'POST' })
          if (created?.id === share.id) setCreated(undefined)
          shares.reload()
        })}>Revoke completion link</button></div>)}
      {action.error && <Message error>{action.error}</Message>}
    </div>
  </details>
}

function CompletionCard({ api, entry, onIssued }: { api: Api; entry: Entry; onIssued: () => void }) {
  const action = useAction()
  const certificate = entry.certificate
  function signedJson() {
    if (!certificate) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(certificate.envelope, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = certificate.record.serial + '.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 500)
  }
  return <div className="cx-stack">
    <h3>{entry.title}</h3>
    <p>Edition {entry.courseVersion} · Learning completion</p>
    {entry.missing.length > 0 && <ul>{entry.missing.map(item => <li key={item}>{item}</li>)}</ul>}
    {certificate ? <>
      <p>{certificate.record.serial} · Issued {stamp(certificate.record.issuedAt)}</p>
      <div className="cx-actions">
        <a className="cx-button cx-secondary" href={`/api/capx/v1/learner/certificates/${certificate.id}/pdf`}>Download PDF</a>
        <button className="cx-button cx-secondary" onClick={signedJson}>Download signed JSON</button>
      </div>
      <Sharing api={api} certificate={certificate} />
    </> : entry.missing.length === 0 && <button className="cx-button cx-primary" disabled={action.busy}
      onClick={() => void action.run(async () => {
        await api('/learner/certificates', { method: 'POST', body: { courseId: entry.courseId, courseVersion: entry.courseVersion } })
        onIssued()
      })}>Issue completion certificate</button>}
    {action.error && <Message error>{action.error}</Message>}
  </div>
}

export function CompletionCertificates({ api }: { api: Api }) {
  const remote = useRemote<{ items: Entry[] }>(api, '/learner/certificates')
  if (!remote.data?.items.length) return null
  return <Panel title="Course certificates"><div className="cx-stack">
    {remote.data.items.map(entry => <CompletionCard key={entry.courseId + ':' + entry.courseVersion}
      api={api} entry={entry} onIssued={remote.reload} />)}
  </div></Panel>
}

export function PublicCertificate({ token }: { token: string }) {
  const api = useMemo(() => sessionApi(), [])
  const privateId = token.startsWith('private-') ? token.slice(8) : ''
  const remote = useRemote<Certificate>(api, privateId ? `/learner/certificates/${privateId}` : `/public/certificates/${token}`)
  const [verified, setVerified] = useState<{ signature: string; valid: boolean }>()
  useEffect(() => {
    const data = remote.data
    if (!data) return
    let current = true
    const { bytes, publicKey, keyId, signature } = data.envelope
    void verifySignature({ record: JSON.parse(bytes), keyId, signature }, publicKey)
      .then(valid => { if (current) setVerified({ signature, valid }) }, () => { if (current) setVerified({ signature, valid: false }) })
    return () => { current = false }
  }, [remote.data])
  return <div className="cx-root cx-public"><main className="cx-content">
    <PageHeading title="Verify course completion">Identity is unverified.</PageHeading>
    {!remote.data ? <LoadState label="Loading the signed certificate…" error={remote.error} retry={remote.reload} />
      : <Panel title={remote.data.record.courseTitle}>
        {verified?.signature !== remote.data.envelope.signature ? <Message>Checking the issuer signature…</Message>
          : !verified.valid ? <Message error>Verification could not confirm this signature.</Message>
            : <>
              <Message>Completion signature verified.</Message>
              <p>{remote.data.record.learnerName} · Edition {remote.data.record.courseVersion}{remote.data.record.demo ? ' · DEMO' : ''}</p>
              <p>{remote.data.record.serial} · {stamp(remote.data.record.issuedAt)}</p>
              <p>Learning completion. This credential carries no professional capability award.</p>
            </>}
        <button className="cx-button cx-secondary" onClick={remote.reload}>Refresh verification</button>
      </Panel>}
  </main></div>
}
