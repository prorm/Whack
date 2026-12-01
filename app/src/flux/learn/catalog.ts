// The career catalog on the homepage. Each track says honestly how deep its learning content is today.
import type { CompetencyId } from '../skills.ts'

export type Field = 'Trades' | 'Tech' | 'Operations'
export interface Track {
  id: string
  title: string
  field: Field
  from: string
  mood: string
  img: string
  /** What exists today, said plainly. */
  depth: string
  level: 'course' | 'episode' | 'path'
  minutes: number
  learn: string[]
  /** Where "start" goes. */
  start: string
  /** Proof checks that already exist for this track (competency ids), if any. */
  proofs: CompetencyId[]
  job?: string
  pay: string
}

// Software leads the Learn home; the same learning engine then works in the trades (solar, EV).
export const TRACKS: Track[] = [
  { id: 'pay', title: 'Backend & Payments Engineer', field: 'Tech', from: 'For freshers and self-taught developers', mood: '#5ce1ff', img: '/media/flux/pay.webp',
    depth: 'Full course · 12 modules + 3 motion lessons + unseen proof', level: 'course', minutes: 600, start: '#/paylane-course',
    learn: ['Why a customer got charged twice', 'Idempotency keys, retries and backoff', 'Webhooks lie about event types', 'Whole-paise money and refund balances'],
    proofs: ['pay.idempotency', 'pay.backoff'], job: 'job-payments-support', pay: '₹6–8 LPA · Paylane (illustrative)' },
  { id: 'solar', title: 'Rooftop Solar Technician', field: 'Trades', from: 'The same engine, now in the trades — electricians, ITI students', mood: '#FFD43B', img: '/media/flux/dawn.webp',
    depth: 'Full course · 5 lessons + project', level: 'course', minutes: 35, start: '#/fl-course?course=solar-101',
    learn: ['Volts, amps and watts from zero', 'Series and parallel strings', 'Why cold mornings kill inverters', 'Sizing a real string, round down / round up', 'Designing a customer’s roof'],
    proofs: ['solar.series', 'solar.cold-max', 'solar.mppt-min', 'solar.design'], job: 'job-solar-apprentice', pay: '₹14–18k/month apprentice stipend (illustrative)' },
  { id: 'ev', title: 'EV Charger Installer', field: 'Trades', from: 'For electricians moving into EV', mood: '#16c47f', img: '/media/flux/ev_night.webp',
    depth: 'Story lesson · 6 min + unseen work order', level: 'episode', minutes: 6, start: '#/flux-ev',
    learn: ['Why a new charger trips the whole flat at 9 PM', 'Adding up loads that run together', 'Safe fixed charger current', 'Load balancing'],
    proofs: ['ev.load'], job: 'job-ev-helper', pay: '₹15–19k/month (illustrative)' },
]
