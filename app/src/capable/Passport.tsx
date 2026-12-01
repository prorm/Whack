import { useEffect, useRef, useState } from 'react'
import { useDelivery } from '../Chrome'
import { go, routeParam } from '../router'
import { SCENARIO_LABEL, type ScenarioId } from '../os/aipair'
import { refreshReceipts, setReceiptShare, useCachedReceipts } from '../os/store'
import { VivaSummary } from '../os/ui/Viva'
import { formatDuration } from '../os/viva'
import { PART_LABEL, TERMINAL_LABEL, type Measurement } from './arena'
import { capableRequest, errorText, useLocal, type ProofItem } from './client'
import { verifySignature, type Receipt, type SharedProof } from './proof'
import { confirmRevoke, confirmShare } from '../sp/passportPresentation'
import type { ReactNode } from 'react'
import './capable.css'

type Issuer = { publicKey: string; keyId: string }
const TOKEN = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const titleOf = (record: Receipt['record']) => record.kind === 'aicode' ? `AI Pair · CodeLab · ${record.title}` : record.kind === 'aitrade' ? 'AI Pair · TradeLab · AI-assisted fault diagnosis (simulation)' : record.kind === 'arena' ? 'TradeLab · Simulated electrical practical' : record.kind === 'code' ? `CodeLab · ${record.title}` : record.kind === 'data' ? 'DataLab · Settlement reconciliation' : 'TradeLab · Counterfactual solar work order'
const linkOf = (token: string) => `${location.origin}${location.pathname}#/capable-public?t=${token}`
const measure = (m: Measurement) => m.result === 'blocked' ? 'Blocked' : m.value === null ? 'OL' : `${m.value} ${m.mode === 'ac' ? 'V AC' : 'Ω'}`

function Record({ receipt, valid, nested }: { receipt: Receipt; valid: boolean | null; nested?: boolean }) {
  const { record } = receipt
  const Heading = nested ? 'h3' : 'h2'
  const result = valid === true ? record.passed ? 'Passed' : 'Retake required' : 'Receipt unverified'
  return <>
    <header className="c2-section-heading"><div><Heading>{titleOf(record)}</Heading><p className="c2-small">{new Date(record.at).toLocaleString()} · Case {record.seed.toString(16).toUpperCase()}</p></div><span className={`sp-proof-state ${valid === true ? record.passed ? 'verified' : 'retake' : 'pending'}`}>{result}</span></header>
    {record.kind === 'aicode' && record.demoCase && <p className="c2-small">DEMO · Fixed refund case</p>}
    {(record.kind === 'arena' || record.kind === 'solar' || record.kind === 'aitrade') && <p className="c2-small">Simulation · Supervised outcome only</p>}
    {record.kind === 'arena' ? <>
      <dl className="c2-specs"><div><dt>Injected fault</dt><dd>{PART_LABEL[record.fault]}</dd></div><div><dt>Safety gate</dt><dd>{record.violations ? `${record.violations} violations` : record.isolationProven ? 'Passed' : 'Incomplete'}</dd></div><div><dt>Unverified part changes</dt><dd>{record.guesses}</dd></div><div><dt>Load test</dt><dd>{record.tested ? 'Passed' : 'Incomplete'}</dd></div></dl>
      <details><summary>Server-replayed trace · {record.trace.length} actions · {record.readings.length} measurements</summary>
        <ol>{record.trace.map((action, index) => <li key={index}>{action.kind === 'probe' ? `${TERMINAL_LABEL[action.a]} to ${TERMINAL_LABEL[action.b]}` : action.kind === 'repair' ? `Repair ${PART_LABEL[action.part]}` : action.kind}</li>)}</ol>
        <ul className="c2-measure-list">{record.readings.map((reading, index) => <li key={index}><span>{TERMINAL_LABEL[reading.a]} to {TERMINAL_LABEL[reading.b]}</span><b>{measure(reading)}</b></li>)}</ul>
      </details>
    </> : record.kind === 'code' ? <>
      <dl className="c2-specs"><div><dt>Incident</dt><dd>{record.title}</dd></div><div><dt>Tests passed</dt><dd>{record.tests.filter((t) => t.pass).length} of {record.tests.length} ({record.contract.hidden} hidden)</dd></div>
        <div><dt>Sandbox</dt><dd>{record.contract.timeLimitMs / 1000} s limit · {record.contract.network}</dd></div><div><dt>Incident report</dt><dd>{record.report ? 'Submitted · awaiting trainer review' : 'Not submitted'}</dd></div>
        {record.rootCause && <div><dt>Root-cause log line</dt><dd>{record.rootCause.found ? 'Found' : 'Missed'}</dd></div>}
        {record.changed && <div><dt>Files changed</dt><dd>{record.changed.length ? record.changed.join(', ') : 'None'}</dd></div>}</dl>
      <details><summary>Submitted source and test results</summary>
        <ul className="c2-measure-list">{record.tests.map((t) => <li key={t.name}><span>{t.hidden ? 'Hidden · ' : ''}{t.name}</span><b>{t.pass ? 'Pass' : 'Fail'}</b></li>)}</ul>
        <pre className="os-pre">{record.code}</pre>{record.report && <p className="c2-small">Report: {record.report}</p>}
      </details>
    </> : record.kind === 'aicode' ? <>
      <dl className="c2-specs"><div><dt>Brief</dt><dd>{record.brief.leaked.length ? 'Selected sensitive data' : record.brief.missing.length ? 'Missing evidence' : 'Evidence only'}</dd></div>
        <div><dt>Copilot patch</dt><dd>{record.shipCorrect ? 'Shipped the correct one' : 'Shipped the trap'}</dd></div><div><dt>Proof test</dt><dd>{record.exposeCorrect ? 'Exposes the trap' : 'Regression undetected'}</dd></div><div><dt>Case</dt><dd>{record.demoCase ? 'Refund demo' : 'Unseen trial'}</dd></div></dl>
      {record.replay && <details><summary>Inspect signed test evidence</summary>
        <p>{SCENARIO_LABEL[record.expose as ScenarioId]}</p>
        <pre className="os-pre">{JSON.stringify(record.replay, null, 2)}</pre>
      </details>}
    </>
    : record.kind === 'aitrade' ? <dl className="c2-specs"><div><dt>Assistant’s call</dt><dd>{PART_LABEL[record.claim as keyof typeof PART_LABEL]} · {record.aiWasRight ? 'right' : 'wrong'}</dd></div>
      <div><dt>Unsafe step</dt><dd>{record.unsafeCorrect ? 'Caught' : 'Missed'}</dd></div><div><dt>Claim tested</dt><dd>{record.claimTested ? 'Measured first' : 'Not measured'}</dd></div><div><dt>Verdict</dt><dd>{record.verdictCorrect && record.evidenced ? 'Correct, with a reading' : 'Incorrect or unmeasured'}</dd></div></dl>
    : record.kind === 'data' ? <dl className="c2-specs"><div><dt>Rows flagged</dt><dd>{Object.keys(record.answer.flagged).length}</dd></div>
      <div><dt>Missed problems</dt><dd>{record.missed}</dd></div><div><dt>Wrongly flagged</dt><dd>{record.wrong}</dd></div><div><dt>Wrong reason</dt><dd>{record.misreason}</dd></div>
      <div><dt>Payable total</dt><dd>₹{record.payable.toLocaleString('en-IN')}</dd></div></dl>
    : <dl className="c2-specs"><div><dt>Maximum module count</dt><dd>{record.panelCount ? 'Correct' : 'Incorrect'}</dd></div><div><dt>Changed-constraint decision</dt><dd>{record.decision ? 'Correct' : 'Incorrect'}</dd></div><div><dt>Source profile</dt><dd>{record.profile.moduleVoc} V · {record.profile.betaVoc}%/°C · {record.profile.maxInputVoltage} V</dd></div></dl>}
    {(record.kind === 'code' || record.kind === 'aicode') && (record.time || record.viva) && <>
      {record.time && <dl className="c2-specs"><div><dt>Time used</dt><dd>{formatDuration(record.time.usedMs)} of {formatDuration(record.time.limitMs)}{record.overtime ? ' · over the limit' : ''}</dd></div>
        <div><dt>AI in grading</dt><dd>None</dd></div></dl>}
      {record.viva && <VivaSummary viva={record.viva} />}
    </>}
    <p className="c2-small">{valid === true ? 'Ed25519 signature verified' : valid === false ? 'Signature verification unavailable or invalid' : 'Signature verification pending'} · Digest {record.digest.slice(0, 16)}</p>
  </>
}

function Share({ item, online, canShare, onShare }: { item: ProofItem; online: boolean; canShare: boolean; onShare: (token: string | null) => void }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; failed?: boolean }>({ text: '' })
  const [revoked, setRevoked] = useState(false)
  const [qr, setQr] = useState<{ url: string; data: string }>()
  const input = useRef<HTMLInputElement>(null)
  const url = item.token ? linkOf(item.token) : ''
  useEffect(() => {
    if (!url) return
    let active = true
    void import('qrcode').then((module) => module.toDataURL(url, { width: 480, margin: 2 })).then((data) => { if (active) setQr({ url, data }) }, () => {})
    return () => { active = false }
  }, [url])
  async function change(revoke: boolean) {
    if (busy || !online || (!revoke && !canShare)) return
    setBusy(true); setMessage({ text: '' })
    try {
      const body = { id: item.receipt.record.id }
      if (revoke) {
        await confirmRevoke(() => capableRequest('revoke', body))
        onShare(null)
        setRevoked(true)
        setMessage({ text: 'The link has been revoked.' })
      } else {
        onShare(await confirmShare(() => capableRequest('share', body)))
        setRevoked(false)
        setMessage({ text: 'Share link created.' })
      }
    } catch (error) { setMessage({ text: errorText(error), failed: true }) }
    finally { setBusy(false) }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setMessage({ text: 'Link copied.' }) }
    catch { input.current?.select(); setMessage({ text: 'Select and copy the link from the field.' }) }
  }
  return <div className="c2-share">
    {url ? <>
      <label className="c2-field"><span>Verification link</span><input ref={input} readOnly value={url} /></label>
      <div className="c2-actions"><button className="c2-primary" onClick={() => void copy()}>Copy link</button><a className="c2-secondary" href={url} target="_blank" rel="noreferrer">Open verifier</a><button className="c2-secondary c2-revoke" disabled={busy || !online} onClick={() => void change(true)}>Revoke link</button></div>
      {qr?.url === url && <figure className="c2-qr"><img src={qr.data} width="240" height="240" alt="QR code for the verification link" /><figcaption>Scan to verify on your own phone</figcaption></figure>}
    </> : <div className="c2-actions">{revoked && <span className="sp-proof-state revoked">Link revoked</span>}<button className="c2-primary" disabled={busy || !online || !canShare} onClick={() => void change(false)}>Create share link</button></div>}
    {!online && <p className="c2-small">Reconnect to create or revoke a link.</p>}
    {!url && online && !canShare && <p className="c2-small">Sharing requires a verified receipt signature.</p>}
    <p className="c2-small" role="status">{busy ? 'Contacting the server…' : message.failed ? '' : message.text}</p>
    {message.failed && <p className="fx-mis" role="alert">{message.text}</p>}
  </div>
}

export function Passport2({ evidence }: { evidence?: (receipts: Receipt[]) => ReactNode } = {}) {
  const items = useCachedReceipts()
  const [issuer, setIssuer] = useLocal<Issuer | null>('capable:v2:issuer', null)
  const [message, setMessage] = useState('')
  const [recordsLoaded, setRecordsLoaded] = useState(false)
  const [keyUnavailable, setKeyUnavailable] = useState(false)
  const [checked, setChecked] = useState<{ key: string; results: Map<Receipt, boolean> }>()
  const { online } = useDelivery()
  const demo = routeParam('demo') === 'pitch'
  useEffect(() => {
    if (!online) return
    let active = true
    void refreshReceipts().then(() => { if (active) setMessage('') })
      .catch((error) => { if (active) setMessage(errorText(error)) }).finally(() => { if (active) setRecordsLoaded(true) })
    void fetch('/api/capable/key', { signal: AbortSignal.timeout(8000) }).then((response) => response.ok ? response.json() : null).then((key) => {
      if (!active) return
      if (typeof key?.publicKey === 'string' && typeof key?.keyId === 'string') { setIssuer(key); setKeyUnavailable(false) }
      else setKeyUnavailable(true)
    }, () => { if (active) setKeyUnavailable(true) })
    return () => { active = false }
  }, [online, setIssuer])
  useEffect(() => {
    if (!issuer) return
    let active = true
    void Promise.all(items.map(async ({ receipt }) => [receipt, await verifySignature(receipt, issuer.publicKey).catch(() => false)] as const)).then((results) => {
      if (active) setChecked({ key: issuer.publicKey, results: new Map(results) })
    })
    return () => { active = false }
  }, [items, issuer])
  const signatures = checked?.key === issuer?.publicKey ? checked?.results : undefined
  const verified = items.map(({ receipt }) => receipt).filter((receipt) => signatures?.get(receipt) === true)
  const passedSolar = verified.some(({ record }) => record.kind === 'solar' && record.passed)
  return <>
    {evidence?.(verified)}
    <section className="c2" aria-labelledby="signed-receipts">
      {evidence ? <h2 id="signed-receipts">Signed lab receipts</h2> : <div className="c2-intro"><div><h1 id="signed-receipts">Signed lab receipts</h1><p>Inspect your signed work samples and decide which ones to share.</p></div></div>}
      {demo && !evidence && <div className="c2-actions"><a className="c2-secondary" href="#/demand?demo=pitch">Maya’s hiring console</a></div>}
      {message && <p className="c2-notice" role="status">Receipt refresh unavailable. {message}</p>}
      {!online && <p className="c2-small">Offline · Showing receipts available on this device.</p>}
      <div className="c2-records">
        {!items.length && (online && !recordsLoaded ? <p className="cap-state" role="status">Loading signed receipts…</p> : <div className="c2-review cap-state"><p>{message || !online ? 'No signed receipts available on this device.' : 'No signed receipts yet.'}</p><p>Each lab's unseen trial is graded on the server and signed. A passed trial lands here as a receipt for the specific skills it tested.</p><div className="c2-actions"><a href="#/codelab" className="c2-primary">CodeLab · debugging</a><a href="#/datalab" className="c2-secondary">DataLab · reconciliation</a><a href="#/ailab" className="c2-secondary">AI Pair · AI judgement</a><a href="#/capable" className="c2-secondary">Practical Arena · fault finding</a><a href="#/capable-forge" className="c2-secondary">Solar Forge · string sizing</a></div></div>)}
        {items.map((item) => <section className="c2-review" key={item.receipt.record.id}><Record receipt={item.receipt} nested={Boolean(evidence)} valid={signatures?.get(item.receipt) ?? (!issuer && (keyUnavailable || !online) ? false : null)} />
          {(item.receipt.record.passed || item.token) && <Share item={item} online={online} canShare={item.receipt.record.passed && signatures?.get(item.receipt) === true} onShare={(token) => {
            setReceiptShare(item.receipt.record.id, token)
          }} />}</section>)}
      </div>
      {!evidence && <section className="c2-opportunity"><div className="c2-section-heading"><h2>Solar installation apprentice</h2><span className="c2-small">DEMO opportunity</span></div>
        <dl className="c2-specs"><div><dt>Cold-morning string sizing</dt><dd>{passedSolar ? 'Demonstrated in simulation' : 'Evidence pending'}</dd></div><div><dt>Remaining role requirements</dt><dd>See the role’s competency checklist</dd></div><div><dt>Site electrical safety</dt><dd>Supervisor check in person</dd></div></dl>
        <a className="c2-secondary" href="#/sp-job?id=job-solar-apprentice">Explore role requirements</a>
      </section>}
    </section>
  </>
}

type Phase = 'idle' | 'checking' | 'verified' | 'revoked' | 'missing' | 'invalid' | 'error'
const STEPS = ['Fetched the receipt from the issuer', 'Fetched the issuer’s public key', 'Checked the Ed25519 signature in this browser', 'Confirmed the learner has not revoked the link'] as const
const publicRead = (url: string) => fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })

export function PublicProof2() {
  const token = routeParam('t') ?? ''
  const [input, setInput] = useState(token)
  const [inputError, setInputError] = useState('')
  const [shared, setShared] = useState<SharedProof | null>(null)
  const validToken = TOKEN.test(token)
  const [phase, setPhase] = useState<Phase>(validToken ? 'checking' : token ? 'invalid' : 'idle')
  const [done, setDone] = useState(0)
  const [message, setMessage] = useState('')
  const [checkedAt, setCheckedAt] = useState(0)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    if (!validToken) return
    void (async () => {
      try {
        const proof = await publicRead(`/api/capable/public/${token}`)
        if (proof.status === 410) { if (active) setPhase('revoked'); return }
        if (proof.status === 404) { if (active) setPhase('missing'); return }
        const result = await proof.json()
        if (!proof.ok) throw new Error(result.error || 'Proof unavailable.')
        if (!active) return
        setDone(1)
        const key = await publicRead('/api/capable/key')
        if (!key.ok) throw new Error('The issuing key is unavailable.')
        const signingKey: Issuer = await key.json()
        if (!active) return
        setDone(2)
        const valid = await verifySignature(result.receipt, signingKey.publicKey)
        if (!active) return
        if (!valid) { setPhase('invalid'); setMessage('The signature does not match this receipt. It was changed after signing, or signed by someone else.'); return }
        setDone(4); setShared(result); setPhase('verified'); setCheckedAt(Date.now())
      } catch (error) { if (active) { setPhase('error'); setMessage(errorText(error)) } }
    })()
    return () => { active = false }
  }, [token, validToken, attempt])
  // While the page is open, keep asking whether the learner revoked the link, so revocation shows without a refresh.
  useEffect(() => {
    if (phase !== 'verified') return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const check = async () => {
      try {
        const response = await publicRead(`/api/capable/public/${token}`)
        if (!active) return
        if (response.status === 410) setPhase('revoked')
        else if (response.status === 404) setPhase('missing')
        else if (response.ok) {
          setCheckedAt(Date.now())
          timer = setTimeout(check, 4000)
        } else throw new Error()
      } catch {
        if (active) {
          setDone(3)
          setPhase('error')
          setMessage('Couldn’t confirm whether this link is still shared. Check your connection and try again.')
        }
      }
    }
    timer = setTimeout(check, 4000)
    return () => { active = false; clearTimeout(timer) }
  }, [phase, token])
  function verifyInput(value: string) {
    let next = value.trim()
    if (!TOKEN.test(next)) {
      try {
        const url = new URL(next, location.origin)
        next = url.searchParams.get('t') ?? new URLSearchParams(url.hash.split('?')[1]).get('t') ?? ''
      } catch { next = '' }
    }
    if (!TOKEN.test(next)) { setInputError('Paste the share link or its full verification token.'); return }
    setInputError(''); go('capable-public', { t: next.toLowerCase() })
  }

  return <><div className="c2-intro"><div><h1>Verify CAPABLE proof</h1><p>Don’t trust us. This page checks the signature itself, in your browser.</p></div></div>
    {!validToken && <form className="c2-review" onSubmit={(event) => { event.preventDefault(); verifyInput(input) }}>
      <label className="c2-field"><span>Share link or verification token</span><input value={input} onChange={(event) => setInput(event.target.value)} required /></label>
      <div className="c2-actions"><button className="c2-primary" type="submit">Verify receipt</button></div>
      {(inputError || phase === 'invalid') && <p role="alert">{inputError || 'That is not a valid proof link.'}</p>}
    </form>}
    {validToken && phase !== 'revoked' && phase !== 'missing' && <section className={`c2-review vf-steps ${phase}`} aria-live="polite">
      <div className="vf-head">
        <span className={`vf-seal ${phase}`} aria-hidden="true">{phase === 'verified' ? '✓' : phase === 'checking' ? '' : '!'}</span>
        <div><h2>{phase === 'verified' ? 'Signature verified' : phase === 'checking' ? 'Checking…' : phase === 'invalid' ? 'Signature does not match' : 'Could not verify'}</h2>
          <p className="c2-small">{phase === 'verified' ? `Still live · checked ${new Date(checkedAt).toLocaleTimeString()}` : message}</p></div>
      </div>
      <ol>{STEPS.map((label, index) => <li key={label} className={index < done ? 'done' : index === done && phase === 'checking' ? 'now' : ''}>{label}</li>)}</ol>
      {phase === 'error' && <button className="c2-secondary" onClick={() => {
        setDone(0); setMessage(''); setPhase('checking'); setAttempt(n => n + 1)
      }}>Try again</button>}
    </section>}
    {phase === 'revoked' && <section className="vf-revoked" role="alert">
      <b>Revoked</b>
      <p>The learner withdrew this proof. The link is dead (HTTP 410), and nothing from the receipt is shown any more.</p>
    </section>}
    {phase === 'missing' && <section className="vf-revoked missing" role="alert"><b>Not found</b><p>No proof exists for this link.</p></section>}
    {shared && phase === 'verified' && <section className="c2-review c2-public-proof"><Record receipt={shared.receipt} valid />
      {['arena', 'solar', 'aitrade'].includes(shared.receipt.record.kind) && <p>Real-world electrical work requires an in-person supervised assessment.</p>}
      <p className="c2-small">A signature proves this assessment record, not who sat it. Identity is not verified.</p>
    </section>}
  </>
}
