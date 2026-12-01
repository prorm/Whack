export type WorkspacePage = 'learner' | 'mentor' | 'employer' | 'admin' | 'courses' | 'gps' | 'workplace' | 'test' | 'passport' | 'exchange' | 'proof' | 'reels' | 'motion' | 'reel-review'
export type WorkspaceRoute = { page: WorkspacePage; id?: string; legacy?: boolean }

const pages = new Set<WorkspacePage>(['learner', 'mentor', 'employer', 'admin', 'courses', 'gps', 'workplace', 'test', 'passport', 'exchange', 'proof', 'motion', 'reel-review'])
const aliases: Record<string, WorkspacePage> = {
  gps: 'gps', path: 'gps', exchange: 'exchange', 'sp-jobs': 'exchange', 'sp-job': 'exchange',
  'sp-passport': 'passport', 'capable-proof': 'passport', 'sp-employer': 'employer', demand: 'employer',
  reels: 'reels',
}
const exams: Record<string, string> = {
  'pay.idempotency': 'test.pay-101', 'pay.backoff': 'test.pay-101', 'solar.series': 'test.solar-series',
  'solar.cold-max': 'test.solar-string', 'solar.mppt-min': 'test.solar-string', 'ev.load': 'test.ev-load',
}

export function workspaceRoute(hash: string): WorkspaceRoute | null {
  const [path, params] = hash.replace(/^#\/?/, '').split('?')
  const query = new URLSearchParams(params)
  if (query.get('demo') === 'pitch') return null
  const [name, id, ...rest] = path.split('/')
  if (rest.length || (id && !/^[\w.-]{1,160}$/.test(id))) return null
  if (name === 'capx') return { page: 'learner' }
  if (name === 'sp-assess') {
    const exam = exams[query.get('c') ?? '']
    return exam ? { page: 'test', id: exam, legacy: true } : null
  }
  if (Object.hasOwn(aliases, name)) return { page: aliases[name], id: id ?? query.get('role') ?? undefined, legacy: true }
  if (pages.has(name as WorkspacePage)) return { page: name as WorkspacePage, id }
  return null
}
