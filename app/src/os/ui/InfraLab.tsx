// InfraLab preview: practise containerising the payments service. Practice only: no receipt, no evidence.
import { useState } from 'react'
import { useLocal } from '../../capable/client'
import { INFRA_STARTER, checkDockerfile, type InfraCheck } from '../infralab'
import { CAP } from '../taxonomy'
import { Editor } from './Labs'

export function InfraLab() {
  const [text, setText] = useLocal('capable:os:infra:dockerfile', INFRA_STARTER)
  const [checks, setChecks] = useState<InfraCheck[] | null>(null)
  const passed = checks?.filter((c) => c.pass).length ?? 0
  return <div className="os">
    <header className="os-intro"><div>
      <span className="os-tag">InfraLab preview · practice only</span>
      <h1>Ship the payments service in a container.</h1>
      <p>Your team’s Dockerfile works on a laptop and fails a security review. Fix it. The checks run on this device and give the same answer every time, but they are not yet a validated assessment, so nothing here can be awarded.</p>
    </div></header>
    <div className="os-ide">
      <section className="os-ticket" aria-label="Task">
        <h2>Security review: blocked</h2>
        <p>Platform will not deploy this image. The reviewer’s notes: the base image moves, a live gateway secret is inside the image, every code change reinstalls all dependencies, the process runs as root, and build tools ship to production.</p>
        <h3>The service</h3>
        <pre className="os-log">{'package.json · package-lock.json\nserver.js   (listens on 8080)\nsrc/        (webhook handler, ledger, router)'}</pre>
      </section>
      <section className="os-code" aria-label="Editor and checks">
        <div className="os-file"><span>Dockerfile</span><button className="os-link" onClick={() => { setText(INFRA_STARTER); setChecks(null) }}>Reset file</button></div>
        <Editor value={text} onChange={(v) => { setText(v); setChecks(null) }} label="Dockerfile" />
        <div className="os-runbar"><button className="c2-primary" onClick={() => setChecks(checkDockerfile(text))}>Check the Dockerfile</button></div>
        <div className="os-output" role="status">{checks ? <>
          <p className={passed === checks.length ? 'os-good' : 'os-bad'}><b>{passed} of {checks.length} review checks pass</b></p>
          <ul className="os-tests">{checks.map((c) => <li key={c.id} className={c.pass ? 'pass' : 'fail'}>
            <span className="os-badge">{c.pass ? 'Pass' : 'Fix'}</span><div><b>{c.label}</b>{!c.pass && <small>{c.hint.split('`').map((part, i) => i % 2 ? <code key={i}>{part}</code> : part)}</small>}</div></li>)}</ul>
          {passed === checks.length && <p className="os-fine">Ready for review. This is practice: it does not create evidence for {CAP['containers']!.title}.</p>}
        </> : <p className="os-muted">Edit the Dockerfile, then run the review checks.</p>}</div>
      </section>
      <aside className="os-contract" aria-label="Status of this lab">
        <h2>What this is, honestly</h2>
        <dl className="c2-specs">
          <div><dt>Mode</dt><dd>Practice on this device</dd></div>
          <div><dt>Checks</dt><dd>5 deterministic rules</dd></div>
          <div><dt>Receipt</dt><dd>None</dd></div>
          <div><dt>{CAP['containers']!.title}</dt><dd>Awaiting validation</dd></div>
          <div><dt>{CAP['ci-cd']!.title}</dt><dd>Awaiting validation</dd></div>
          <div><dt>AI in grading</dt><dd>None</dd></div>
        </dl>
        <p className="os-fine">A capability can only be awarded by a validated, server-graded trial. InfraLab does not have one yet.</p>
      </aside>
    </div>
  </div>
}
