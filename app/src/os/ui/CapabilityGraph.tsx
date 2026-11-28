import { stateOf, type EvidenceMap } from '../evidence'
import { CAP } from '../taxonomy'

const WIDTH = 200, HEIGHT = 68, COLUMN = 232, ROW = 88

export function CapabilityGraph({ ordered, before, evidence }: { ordered: string[]; before: string[]; evidence: EvidenceMap }) {
  if (!ordered.length) return null
  const positions = new Map<string, { x: number; y: number; depth: number }>()
  const rows: number[] = []
  const prior = new Set(before)
  for (const id of ordered) {
    const depth = Math.max(0, ...CAP[id].prereqs.map((prereq) => (positions.get(prereq)?.depth ?? -1) + 1))
    const row = rows[depth] ?? 0
    positions.set(id, { x: depth * COLUMN + 12, y: row * ROW + 12, depth })
    rows[depth] = row + 1
  }
  const width = rows.length * COLUMN, height = Math.max(...rows) * ROW + 8
  return <div className="os-dag-scroll" tabIndex={0} aria-label="Scrollable dependency graph">
    <div className="os-dag" style={{ width, height }}>
      <svg width={width} height={height} aria-hidden="true">
        {[...positions].flatMap(([id, to]) => CAP[id].prereqs.flatMap((prereq) => {
          const from = positions.get(prereq)
          if (!from) return []
          const x = from.x + WIDTH, y = from.y + HEIGHT / 2, endY = to.y + HEIGHT / 2
          const mid = (x + to.x) / 2
          return <path key={`${prereq}-${id}`} d={`M ${x} ${y} C ${mid} ${y}, ${mid} ${endY}, ${to.x} ${endY}`} className={prior.has(id) ? '' : 'delta'} />
        }))}
      </svg>
      <ul aria-label="Capabilities in dependency order">
        {[...positions].map(([id, at]) => {
          const proven = stateOf(evidence, id) === 'evidenced'
          const added = !prior.has(id)
          const status = proven ? 'Proven' : CAP[id].proof.kind === 'pending' ? 'Awaiting validation' : 'Evidence needed'
          const dependencies = CAP[id].prereqs.map((prereq) => CAP[prereq].title)
          return <li key={id} data-capability={id} data-added={added} data-status={status}
            className={`os-dag-node ${proven ? 'proven' : ''} ${added ? 'delta' : ''}`}
            style={{ top: at.y, left: at.x, width: WIDTH, height: HEIGHT }}
            title={dependencies.length ? `Requires ${dependencies.join(', ')}` : 'No prerequisites'}>
            <b>{CAP[id].title}</b><small>{added ? '+ New · ' : ''}{status}</small>
          </li>
        })}
      </ul>
    </div>
  </div>
}
