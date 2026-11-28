// Stage scenes for the Backend & Payments course, in the FLUX house style (deep navy, glass panels, mono numbers).
// Every scene is parametric and every number comes from payments.ts, so the stage can never drift from the code.
import { Glass, Num, Vars } from './scenes'
import { SCENE, backoffSchedule, naivePaise, process, rupees, toPaise, type Event } from '../payments'

const ev = (id: string, type: Event['type'], orderId: string, amount = '0'): Event => ({ id, type, orderId, amount })
const PAY = SCENE.payment

// ---------------------------------------------------------------- 0 · cold open
export function PayHook() {
  return <div className="ln-hook">
    <div className="ln-hook-copy">
      <p className="ln-mono">BENGALURU · 21:04</p>
      <h2 className="ln-clock">₹998.00</h2>
      <p className="ln-mono frost">one tap · two charges</p>
      <div className="ln-fault"><i /> DISPUTE · CUSTOMER CHARGED TWICE</div>
    </div>
  </div>
}

// ---------------------------------------------------------------- 1 · charged twice: idempotent vs broken server
export function Charge({ retries = 0 }: { retries?: number }) {
  // The app sends once, then retries `retries` times after a lost reply. The broken server charges every delivery.
  const deliveries = 1 + retries
  const once = toPaise(PAY)
  const broken = once * deliveries
  const Col = ({ title, charges, paise, bad }: { title: string; charges: number; paise: number; bad: boolean }) => (
    <div className={`pay-col ${bad ? 'bad' : 'ok'}`}>
      <h5>{title}</h5>
      <div className="pay-charges" aria-hidden="true">{Array.from({ length: charges }, (_, k) => <span key={k} className="pay-rc">₹{PAY}</span>)}</div>
      <b className="ln-num">{rupees(paise)}</b>
      <em>{charges} charge{charges === 1 ? '' : 's'}</em>
    </div>
  )
  return <div className="ln-split">
    <div className="pay-stage">
      <div className="pay-wire"><span className="pay-tap">TAP ₹{PAY}</span><i className="pay-arrow" />{retries > 0 && <span className="pay-lost">reply lost · {retries} retr{retries === 1 ? 'y' : 'ies'}</span>}</div>
      <div className="pay-cols">
        <Col title="Idempotent server" charges={1} paise={once} bad={false} />
        <Col title="No idempotency key" charges={deliveries} paise={broken} bad={deliveries > 1} />
      </div>
    </div>
    <div className="ln-side">
      <Glass title="What the customer pays">
        <Vars rows={[
          { k: 'deliveries (1 + retries)', v: <Num v={deliveries} dp={0} />, hot: true },
          { k: 'idempotent · charged', v: <Num v={once / 100} dp={2} unit="₹" />, tone: 'g' },
          { k: 'broken · charged', v: <Num v={broken / 100} dp={2} unit="₹" />, tone: broken > once ? 'r' : 'g' },
        ]} />
      </Glass>
      <div className="ln-eq">same key → replay, charge once</div>
    </div>
  </div>
}

// ---------------------------------------------------------------- 2 · webhooks lie about event types
export function LedgerScene({ declined = 0 }: { declined?: number }) {
  // A clean stream: one captured payment is money. `declined` failed payments arrive too. A buggy filter that
  // matches `payment.*` credits the declined ones as well; the correct filter credits only `payment.captured`.
  const stream: Event[] = [
    ev('c1', 'payment.captured', 'ORD-1', PAY),
    ...Array.from({ length: declined }, (_, k) => ev(`f${k}`, 'payment.failed', `ORD-${2 + k}`, PAY)),
    ev('o1', 'order.created', 'ORD-9'),
  ]
  const correct = process(stream) // only the captured one
  const buggyPaise = toPaise(PAY) * (1 + declined) // startsWith('payment.') credits failed too
  const TYPE_TONE: Record<string, string> = { 'payment.captured': 'g', 'payment.failed': 'r', 'order.created': '', 'refund.requested': 'o' }
  return <div className="ln-split">
    <div className="pay-stage">
      <ul className="pay-stream" aria-label="Incoming webhooks">
        {stream.map((e) => <li key={e.id} className={e.type === 'payment.captured' ? 'money' : ''}>
          <span className={`pay-type ${TYPE_TONE[e.type]}`}>{e.type}</span>
          <span className="pay-amt">{e.type === 'order.created' ? '—' : `₹${e.amount}`}</span>
          <span className="pay-verdict">{e.type === 'payment.captured' ? 'MONEY' : 'not money'}</span>
        </li>)}
      </ul>
    </div>
    <div className="ln-side">
      <Glass title="What reaches the ledger">
        <Vars rows={[
          { k: 'webhooks received', v: <Num v={stream.length} dp={0} /> },
          { k: 'correct · credited', v: <Num v={correct.creditedPaise / 100} dp={2} unit="₹" />, tone: 'g', hot: true },
          { k: 'buggy payment.* filter', v: <Num v={buggyPaise / 100} dp={2} unit="₹" />, tone: buggyPaise > correct.creditedPaise ? 'r' : 'g' },
        ]} />
      </Glass>
      <div className="ln-eq">only payment.captured is money</div>
    </div>
  </div>
}

// ---------------------------------------------------------------- 3a · money is whole paise (the float trap)
export function Paise({ amount = SCENE.awkward }: { amount?: string }) {
  const naive = naivePaise(amount)
  const whole = toPaise(amount)
  const drift = !Number.isInteger(naive)
  return <div className="ln-split">
    <div className="pay-stage">
      <div className="pay-paise">
        <div className="pay-paise-row"><span className="pay-mono big">"{amount}"</span><em>rupees, as text from the gateway</em></div>
        <div className="pay-paise-row"><span className="pay-mono">Number("{amount}") × 100</span><b className={`ln-num ${drift ? 'r' : ''}`}>{naive}</b></div>
        <div className="pay-paise-row ok"><span className="pay-mono">Math.round(… × 100)</span><b className="ln-num g">{whole}<small> paise</small></b></div>
      </div>
      {drift && <div className="ln-alert">NOT A WHOLE PAISA · settlement export rejects it</div>}
    </div>
    <div className="ln-side">
      <Glass title="Store whole paise">
        <Vars rows={[
          { k: 'rupees (text)', v: <b className="ln-num">{amount}</b> },
          { k: 'naive × 100', v: <b className={`ln-num ${drift ? 'r' : ''}`}>{naive}</b>, tone: drift ? 'r' : 'g' },
          { k: 'rounded paise', v: <Num v={whole} dp={0} unit="paise" />, tone: 'g', hot: true },
        ]} />
      </Glass>
      <div className="ln-eq">paise = round(rupees × 100)</div>
    </div>
  </div>
}

// ---------------------------------------------------------------- 3b · refunds have a balance
export function Refund({ rupees: req = 0 }: { rupees?: number }) {
  const capturedPaise = toPaise(SCENE.capture)
  const reqPaise = toPaise(req)
  const over = reqPaise > capturedPaise
  const pct = Math.min(100, (reqPaise / capturedPaise) * 100)
  return <div className="ln-split">
    <div className="pay-stage">
      <div className="pay-refund">
        <p className="ln-svg-label">CAPTURED {rupees(capturedPaise)} · balance to refund</p>
        <div className="pay-bar">
          <span className="pay-bar-cap" />
          <span className={`pay-bar-req ${over ? 'over' : ''}`} style={{ width: `${pct}%` }} />
          <i className="pay-bar-limit" />
        </div>
        <p className="pay-bar-labels"><span>refund requested {rupees(reqPaise)}</span><span className="red">limit {rupees(capturedPaise)}</span></p>
      </div>
      <div className={`pay-http ${over ? 'bad' : 'ok'}`}>{over ? 'HTTP 422 · refund exceeds captured amount' : req > 0 ? 'HTTP 200 · refund accepted' : 'awaiting refund request'}</div>
    </div>
    <div className="ln-side">
      <Glass title="The rule">
        <Vars rows={[
          { k: 'captured', v: <Num v={capturedPaise / 100} dp={2} unit="₹" />, tone: 'g' },
          { k: 'refund requested', v: <Num v={reqPaise / 100} dp={2} unit="₹" />, tone: over ? 'r' : 'c', hot: true },
          { k: 'balance left', v: <Num v={Math.max(0, capturedPaise - reqPaise) / 100} dp={2} unit="₹" />, tone: over ? 'r' : 'g' },
        ]} />
      </Glass>
      <div className="ln-eq">refund ≤ captured − refunded</div>
    </div>
  </div>
}

// ---------------------------------------------------------------- the payments job ticket / method
export function PayTicket() {
  const method = [['Deliveries repeat → credit each event id once', 'idempotent'], ['Only payment.captured is money', 'event type'], ['Rupees → round(× 100) whole paise', 'no float drift'], ['Refund ≤ balance, else 422', 'protect the balance']]
  const schedule = backoffSchedule(4)
  return <div className="ln-split">
    <div className="ln-ticket-paper big">
      <header><b>WEBHOOK-HANDLER</b><span>DEMO incident runbook</span></header>
      <dl>
        <dt>Deliveries</dt><dd>At-least-once. The gateway retries until it hears 200.</dd>
        <dt>Backoff</dt><dd>{schedule.map((s) => `${s}s`).join(' · ')} … + jitter</dd>
        <dt>Money</dt><dd>Whole paise only. Capture credits; failed never does.</dd>
        <dt>Refunds</dt><dd>Never above the balance left to refund.</dd>
      </dl>
    </div>
    <div className="ln-side">
      <Glass title="The four rules">
        <ol className="ln-method">{method.map(([m, tag], k) => <li key={m}><b>{k + 1}</b><span>{m}</span><em>{tag}</em></li>)}</ol>
      </Glass>
    </div>
  </div>
}
