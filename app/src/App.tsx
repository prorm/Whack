import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react'
import { OfflineCtx } from './Chrome'
import { useOffline } from './offline'
import { routeParam, useRoute, type Route } from './router'
import { workspaceRoute } from './capx/platform/routes'
const Flux = lazy(() => import('./flux/Flux').then((m) => ({ default: m.Flux })))
const Capable = lazy(() => import('./capable/Capable'))
const OsPage = lazy(() => import('./os/ui/Pages'))
const Paylane = {
  run: lazy(() => import('./paylane/Hire').then((m) => ({ default: m.PaylaneHire }))),
  course: lazy(() => import('./paylane/Paylane').then((m) => ({ default: m.PaylaneCourse }))),
  module: lazy(() => import('./paylane/Paylane').then((m) => ({ default: m.PaylaneModule }))),
  exam: lazy(() => import('./paylane/Paylane').then((m) => ({ default: m.PaylaneExam }))),
  certificate: lazy(() => import('./paylane/Paylane').then((m) => ({ default: m.PaylaneCertificate }))),
}
const P = ({ v }: { v: keyof typeof Paylane }) => { const C = Paylane[v]; return <C /> }
const Workspace = lazy(() => import('./capx/experience/Workspace'))
const Sp = {
  home: lazy(() => import('./sp/Sp').then((m) => ({ default: m.SpHome }))),
  jobs: lazy(() => import('./sp/Sp').then((m) => ({ default: m.SpJobs }))),
  job: lazy(() => import('./sp/Sp').then((m) => ({ default: m.SpJob }))),
  assess: lazy(() => import('./sp/Sp').then((m) => ({ default: m.SpAssess }))),
  passport: lazy(() => import('./sp/Sp').then((m) => ({ default: m.SpPassport }))),
  employer: lazy(() => import('./sp/Sp').then((m) => ({ default: m.SpEmployer }))),
  teach: lazy(() => import('./sp/Sp').then((m) => ({ default: m.SpTeach }))),
  view: lazy(() => import('./sp/Sp').then((m) => ({ default: m.SpView }))),
  course: lazy(() => import('./sp/Sp').then((m) => ({ default: m.SpCourse }))),
  lesson: lazy(() => import('./flux/learn/Learn').then((m) => ({ default: m.LessonPlayer }))),
  project: lazy(() => import('./flux/learn/Learn').then((m) => ({ default: m.Project }))),
}
// keyed by the full hash: a new param (another record, another skill) gets fresh component state
const S = ({ v }: { v: keyof typeof Sp }) => { const C = Sp[v]; return <C /> }
const F = ({ v }: { v: 'solar' | 'pay' | 'reels' | 'ev' | 'studio' | 'queue' }) => <Flux view={v} />
const PITCH_SHORTCUTS: Record<string, string> = {
  Digit0: '#/home?demo=pitch',
  Digit1: '#/paylane-hire?step=post&demo=pitch', Digit2: '#/ailab?demo=pitch',
  Digit3: '#/incident-reel?v=refund&demo=pitch', Digit4: '#/capable-proof?demo=pitch',
}

const HOME_TITLE = 'CAPABLE | Build skills. Prove you can do the work.'
const TITLES: Partial<Record<Route, string>> = {
  'fl-course': 'Course map', 'fl-lesson': 'Lesson', 'fl-project': 'Project',
  'flux-reels': 'Revise', 'incident-reel': 'Incident reel', 'sp-passport': 'Proof Passport', 'capable-proof': 'Signed lab receipts',
  'capable-public': 'Verify proof', 'sp-view': 'Shared evidence', 'sp-jobs': 'Jobs', 'sp-job': 'Job', 'exchange': 'Opportunities',
  'sp-assess': 'Proof check', 'sp-employer': 'Candidates & missions', 'demand': 'Demand intelligence', 'gps': 'Career GPS',
  'sp-teach': 'Field Scar cards', 'capable-scars': 'Lab fault notes', 'codelab': 'CodeLab', 'datalab': 'DataLab', 'ailab': 'AI Pair',
  'infralab': 'InfraLab', 'capable': 'Practical Arena', 'capable-forge': 'Solar Forge',
  'flux-solar': 'The Cold Morning Killer', 'flux-pay': 'Charged Twice', 'flux-ev': 'The 9 PM Blackout',
  'flux-studio': 'Capture studio', 'flux-queue': 'Master review queue',
  'paylane-hire': 'Hiring workspace', 'paylane-course': 'Backend & Payments course', 'paylane-module': 'Module', 'paylane-exam': 'Proctored unseen test', 'paylane-certificate': 'Certificate',
}

class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return <main className="route-state"><h1>This page couldn’t open</h1>
      <p>Reload to try again, or return to your courses.</p>
      <div><button onClick={() => location.reload()}>Reload page</button> <a href="#/home">Back to Learn</a></div>
    </main>
  }
}

function Routes({ route }: { route: Route }) {
  const pitch = routeParam('demo') === 'pitch'
  useEffect(() => {
    const title = TITLES[route]
    document.title = title ? `${title} · CAPABLE` : HOME_TITLE
  }, [route])
  useEffect(() => {
    if (!pitch) return
    const jump = (event: KeyboardEvent) => {
      const destination = PITCH_SHORTCUTS[event.code]
      if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || !destination) return
      event.preventDefault()
      location.hash = destination
    }
    addEventListener('keydown', jump)
    return () => removeEventListener('keydown', jump)
  }, [pitch])
  useEffect(() => {
    const heading = document.querySelector<HTMLElement>('h1') ?? document.querySelector<HTMLElement>('main')
    if (heading) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
    }
  }, [route])
  switch (route) {
    case 'capable': case 'capable-forge': case 'capable-scars': case 'capable-proof': case 'capable-public':
      return <Capable route={route} />
    case 'gps': case 'demand': case 'codelab': case 'datalab': case 'ailab': case 'infralab': case 'exchange': case 'incident-reel':
      return <OsPage route={route} />
    case 'sp-jobs': return <S v="jobs" />
    case 'sp-job': return <S v="job" />
    case 'sp-assess': return <S v="assess" />
    case 'sp-passport': return <S v="passport" />
    case 'sp-employer': return <S v="employer" />
    case 'sp-teach': return <S v="teach" />
    case 'sp-view': return <S v="view" />
    case 'fl-course': return <S v="course" />
    case 'fl-lesson': return <S v="lesson" />
    case 'fl-project': return <S v="project" />
    case 'flux-solar': return <F v="solar" />
    case 'flux-pay': return <F v="pay" />
    case 'flux-reels': return <F v="reels" />
    case 'flux-ev': return <F v="ev" />
    case 'flux-studio': return <F v="studio" />
    case 'flux-queue': return <F v="queue" />
    case 'paylane-hire': return <P v="run" />
    case 'paylane-course': return <P v="course" />
    case 'paylane-module': return <P v="module" />
    case 'paylane-exam': return <P v="exam" />
    case 'paylane-certificate': return <P v="certificate" />
    case 'not-found': return <main className="route-state"><h1>Page not found</h1><a href="#/home">Back to Learn</a></main>
    default: return <S v="home" />
  }
}

export default function App() {
  const offline = useOffline()
  const route = useRoute()
  const workspace = workspaceRoute(location.hash)
  return (
    <OfflineCtx.Provider value={offline}>
      <PageBoundary key={location.hash}>
        <Suspense fallback={<main className="sp-loading" aria-busy="true"><span className="sp-loading-dot" aria-hidden="true" /><p role="status">Loading…</p></main>}>
          {workspace ? <Workspace route={workspace} legacy={workspace.legacy ? <Routes route={route} /> : undefined} /> : <Routes route={route} />}
        </Suspense>
      </PageBoundary>
    </OfflineCtx.Provider>
  )
}
