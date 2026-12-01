import { useEffect, useMemo, useState } from 'react'
import { verifySignature } from '../../capable/proof'
import { sessionApi } from '../platform/api'
import type { Api, CapabilityDTO, EvidenceSummaryDTO, ReceiptDTO } from '../platform/contract'
import { Badge, LoadState, Message, PageHeading, Panel, errorText, stamp, useAction, useRemote } from './shared'
import { CompletionCertificates } from './Certificates'

interface Share { id: string; expiresAt: string; publicShareUrl?: string }

function Shares({ api, receiptId }: { api: Api; receiptId: string }) {
  const shares = useRemote<{ items: Share[] }>(api, `/evidence/${receiptId}/shares`)
  const [created, setCreated] = useState<Share>()
  const [qr, setQr] = useState<{ link: string; image: string }>()
  const action = useAction()
  const httpsLink = created?.publicShareUrl?.startsWith('https:') ? created.publicShareUrl : undefined
  useEffect(() => {
    if (!httpsLink) return
    let active = true
    void import('qrcode').then((module) => module.toDataURL(httpsLink, { width: 165, margin: 3 })).then(
      (image) => { if (active) setQr({ link: httpsLink, image }) },
      () => {},
    )
    return () => { active = false }
  }, [httpsLink])
  function revoke(id: string) {
    void action.run(async () => {
      await api(`/evidence/shares/${id}/revoke`, { method: 'POST' })
      if (created?.id === id) setCreated(undefined)
      shares.reload()
    })
  }
  return <div className="cx-stack">
    <p>Sharing publishes the result, assessed capabilities and any signed review for seven days.</p>
    <button className="cx-button cx-secondary" disabled={action.busy} onClick={() => void action.run(async () => {
      setCreated(await api<Share>(`/evidence/${receiptId}/share`, { method: 'POST' }))
      shares.reload()
    })}>Create public link</button>
    {created?.publicShareUrl && <Message><a href={created.publicShareUrl} target="_blank" rel="noreferrer">Open public proof</a>{' '}
      <button className="cx-button cx-secondary cx-small" onClick={() => void action.run(async () => {
        await navigator.clipboard.writeText(created.publicShareUrl!)
      })}>Copy link</button></Message>}
    {qr && qr.link === httpsLink && <img width="165" height="165" src={qr.image} alt="QR code for the configured public proof URL" />}
    {action.error && <Message error>{action.error}</Message>}
    {shares.error && <Message error>{shares.error}</Message>}
    {(shares.data?.items.length ?? 0) > 0 && <ul className="cx-list">{shares.data?.items.map((share) =>
      <li key={share.id}><span>Active link<small>Expires {stamp(share.expiresAt)}</small></span>
        <button className="cx-button cx-secondary cx-small" disabled={action.busy} onClick={() => revoke(share.id)}>Revoke link</button></li>)}</ul>}
  </div>
}

function Receipt({ api, receipt, names }: { api: Api; receipt: ReceiptDTO; names: Map<string, string> }) {
  const [sharing, setSharing] = useState(false)
  return <Panel title={receipt.assessmentId === 'test.pay-101' ? 'Backend and Payments' : receipt.assessmentId}>
    <div className="cx-tags">
      <Badge tone={receipt.passed ? 'good' : 'warn'}>{receipt.passed ? 'System assessed' : 'Assessment incomplete'}</Badge>
      {receipt.level === 'reviewer_verified' && <Badge tone="good">Mentor review signed</Badge>}
      {receipt.reviewStatus === 'pending' && <Badge tone="warn">Mentor review pending</Badge>}
      {receipt.reviewStatus === 'changes_requested' && <Badge tone="warn">Review returned</Badge>}
    </div>
    <p>{stamp(receipt.issuedAt)} · Assessment v{receipt.assessmentVersion}</p>
    {receipt.capabilityIds.length > 0 && <ul>{receipt.capabilityIds.map((id) => <li key={id}>{names.get(id) ?? id}</li>)}</ul>}
    <details><summary>Receipt details</summary><dl className="cx-data">
      <div><dt>Issuer key</dt><dd>{receipt.keyId}</dd></div><div><dt>Digest</dt><dd>{receipt.digest}</dd></div>
      <div><dt>Signature</dt><dd>{receipt.signature}</dd></div>
    </dl></details>
    {receipt.passed && receipt.capabilityIds.length > 0 && <>
      <button className="cx-button cx-secondary" aria-expanded={sharing} onClick={() => setSharing(!sharing)}>{sharing ? 'Hide sharing controls' : 'Share or revoke'}</button>
      {sharing && <Shares api={api} receiptId={receipt.id} />}
    </>}
  </Panel>
}

export function Passport({ api }: { api: Api }) {
  const summary = useRemote<EvidenceSummaryDTO>(api, '/learner/evidence')
  const catalog = useRemote<CapabilityDTO[]>(api, '/capabilities')
  const names = new Map(catalog.data?.map(({ id, title }) => [id, title]))
  return <>
    <PageHeading section="My work" title="Proof Passport">Inspect what each assessment demonstrated and choose what to share.</PageHeading>
    <CompletionCertificates api={api} />
    {!summary.data ? <LoadState error={summary.error} retry={summary.reload} label="Loading your evidence…" /> : <>
      <Panel title="Current evidence"><div className="cx-tags">{summary.data.provenCapabilityIds.map((id) => <Badge key={id} tone="good">{names.get(id) ?? id}</Badge>)}</div>
        {!summary.data.provenCapabilityIds.length && <p>No current capability evidence.</p>}
        <p>Receipts attest to work. Identity is unverified.</p>
        <button className="cx-button cx-secondary" onClick={summary.reload}>Refresh evidence</button>
      </Panel>
      {!summary.data.receipts.length && <Message>Complete an unseen assessment to add a receipt.</Message>}
      {summary.data.receipts.map((receipt) => <Receipt key={receipt.id} api={api} receipt={receipt} names={names} />)}
    </>}
  </>
}

interface Envelope { record: Record<string, unknown>; signature: string; keyId: string }
interface PublicBundle { receipt: Envelope; publicKey: string; summary: ReceiptDTO; review?: Envelope & { publicKey: string } }

export function PublicProof({ token }: { token: string }) {
  const api = useMemo(() => sessionApi(), [])
  const proof = useRemote<PublicBundle>(api, `/public/receipts/${token}`)
  const data = proof.data
  const [checked, setChecked] = useState<{ key: string; valid: boolean; review: boolean; error?: string }>()
  const [tamper, setTamper] = useState<boolean>()
  useEffect(() => {
    if (!data) return
    let stopped = false
    void Promise.all([
      verifySignature(data.receipt, data.publicKey),
      data.review ? verifySignature(data.review, data.review.publicKey) : false,
    ]).then(([valid, review]) => {
      if (!stopped) setChecked({ key: data.receipt.signature, valid, review })
    }, (error: unknown) => {
      if (!stopped) setChecked({ key: data.receipt.signature, valid: false, review: false, error: errorText(error) })
    })
    return () => { stopped = true }
  }, [data])
  return <div className="cx-root cx-public"><main className="cx-content">
    <PageHeading section="CAPABLE · Public verification" title="Verify assessment proof">Identity is unverified.</PageHeading>
    {!data ? <LoadState error={proof.error} retry={proof.reload} label="Fetching the receipt and issuer key…" /> : <Panel title="Signed assessment">
      {checked?.key !== data.receipt.signature ? <Message>Checking the Ed25519 signature in this browser…</Message>
        : <Message error={!checked.valid}>{checked.error ?? (checked.valid ? 'Assessment signature verified.' : 'Assessment signature did not verify.')}</Message>}
      {checked?.review && <Message>Mentor attestation verified against the same assessment digest.</Message>}
      {checked?.valid && <>
        {data.receipt.record.demo === true && <Badge>DEMO receipt</Badge>}
        <ul>{data.summary.capabilityIds.map((id) => <li key={id}>{id}</li>)}</ul>
        <p>Issued {stamp(data.summary.issuedAt)} · Version {data.summary.assessmentVersion}</p>
        <div className="cx-actions">
          <button className="cx-button cx-secondary" onClick={() => void verifySignature({
            ...data.receipt, record: { ...data.receipt.record, version: 0 },
          }, data.publicKey).then(setTamper)}>Test a modified copy</button>
          <button className="cx-button cx-secondary" onClick={proof.reload}>Refresh verification</button>
        </div>
        {tamper !== undefined && <Message error={tamper}>{tamper ? 'Unexpected result.' : 'The modified copy failed verification.'}</Message>}
      </>}
    </Panel>}
  </main></div>
}
