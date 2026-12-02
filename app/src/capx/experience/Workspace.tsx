import { lazy, Suspense, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react'
import { CapxError, login, logout, refreshSession, sessionApi } from '../platform/api'
import type { Api, FeatureProps, Role, Session } from '../platform/contract'
import { loadIntelligence } from '../platform/intelligence'
import type { WorkspaceRoute } from '../platform/routes'
import { Assessment } from './Assessment'
import { PlatformAdmin } from './Admin'
import { FixtureEmployer } from './FixtureEmployer'
import { Career, Courses, Learner } from './Learner'
import { Mentor } from './Mentor'
import { Passport, PublicProof } from './Proof'
import { PublicCertificate } from './Certificates'
import { Revision } from './Revision'
import { ActionLink, Badge, LoadState, Message, PageHeading, Panel, errorText, paylane, paymentsTest, useAction } from './shared'
import { Workplace } from './Workplace'
import './workspace.css'

const MotionLessonPage = lazy(() => import('./Motion'))
const ReelStudio = lazy(() => import('./ReelStudio'))

interface Health {
  mode: 'legacy' | 'standard' | 'demo'
  database: string
  intelligence: 'ready' | 'not_installed' | 'fixture'
  worker: string
}
const labels: Record<Role, string> = { learner: 'Learner', employer: 'Employer', mentor: 'Mentor', admin: 'Administrator' }
const heading: Record<WorkspaceRoute['page'], string> = {
  learner: 'Workspace', mentor: 'Review queue', employer: 'Employer workspace', admin: 'Administration',
  courses: 'Courses', gps: 'Career GPS', workplace: 'Workplace', test: 'Unseen assessment', passport: 'Proof Passport', exchange: 'Opportunities', proof: 'Verify proof', reels: 'Revise', motion: 'Motion lessons', 'reel-review': 'Reel review',
}
const learnerNav = [['learner', 'Overview'], ['courses', 'Courses'], ['gps', 'Career GPS'], ['exchange', 'Opportunities'], ['passport', 'Proof Passport']]
const navigate = (hash: string) => { if (hash.startsWith('#/')) location.hash = hash }

function Login({ setSession, route }: { setSession: (value: Session) => void; route: WorkspaceRoute }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const action = useAction()
  return <div className="cx-root cx-public"><main className="cx-content cx-login">
    <PageHeading section="CAPABLE X" title="Sign in to your workspace">
      Open your saved learning, workplace practice, and assessment evidence.
    </PageHeading>
    <Panel>
      <form className="cx-form" onSubmit={(e) => { e.preventDefault(); void action.run(async () => {
        const session = await login(email, password)
        setPassword('')
        setSession(session)
        if (route.page === 'learner' && session.role !== 'learner') navigate('#/' + session.role)
      }) }}>
        <label>Email<input type="email" name="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Password<input type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {action.error && <Message error>{action.error}</Message>}
        <div className="cx-actions">
          <button className="cx-button cx-primary" disabled={action.busy}>{action.busy ? 'Signing in…' : 'Sign in'}</button>
          <a href="#/home">Open FLUX Learn practice</a>
        </div>
      </form>
    </Panel>
  </main></div>
}

function Intelligence({ page, session, api, routeParams, fixture }: { page: 'employer' | 'admin'; session: Session; api: Api; routeParams?: Record<string, string>; fixture?: boolean }) {
  const [view, setView] = useState<{ Feature?: ComponentType<FeatureProps>; error?: string }>()
  useEffect(() => {
    let active = true
    void loadIntelligence().then((entry) => {
      if (active) setView({ Feature: page === 'admin' ? entry?.AdminDashboard : entry?.EmployerDashboard })
    }, (error: unknown) => { if (active) setView({ error: errorText(error) }) })
    return () => { active = false }
  }, [page])
  if (!view) return <Message>Loading the workspace module…</Message>
  if (view.Feature) return <view.Feature session={session} api={api} navigate={navigate} routeParams={routeParams} />
  if (page === 'employer' && fixture && !view.error) return <FixtureEmployer api={api} session={session} />
  return <><PageHeading title={heading[page]} /><Message error>{view.error ?? 'The Intelligence UI is unavailable in this build.'}</Message>
    <p>Install the Intelligence module to open authoring and administration views.</p></>
}

function Content({ route, api, session, health }: { route: WorkspaceRoute; api: Api; session: Session; health?: Health }) {
  const { page, id } = route
  const owner = page === 'mentor' || page === 'employer' || page === 'admin' ? page : 'learner'
  // Motion lessons are learning material; mentors and administrators open them to review G4 media.
  if (page === 'reel-review') {
    return session.role === 'mentor' || session.role === 'admin'
      ? <Suspense fallback={<Message>Loading reel review…</Message>}><ReelStudio api={api} /></Suspense>
      : <><PageHeading title="Reel review is for mentors and administrators" /><ActionLink href={`#/${session.role}`}>Open my workspace</ActionLink></>
  }
  if (page !== 'motion' && session.role !== owner) {
    return <><PageHeading title="This workspace needs a different role" />
      <Message>You are signed in as {labels[session.role].toLowerCase()}.</Message>
      <ActionLink href={`#/${session.role}`}>Open my workspace</ActionLink></>
  }
  switch (page) {
    case 'learner': return <Learner api={api} />
    case 'mentor': return <Mentor api={api} />
    case 'employer': return <Intelligence page={page} session={session} api={api} fixture={health?.intelligence === 'fixture'} routeParams={id ? { id } : undefined} />
    case 'admin': return <PlatformAdmin api={api} session={session}><Intelligence page={page} session={session} api={api} /></PlatformAdmin>
    case 'courses': return <Courses api={api} id={id} userId={session.userId} />
    case 'exchange': case 'gps': return <Career api={api} roleId={id} />
    case 'workplace': return <Workplace api={api} roleId={id ?? paylane} />
    case 'test': return <Assessment api={api} id={id ?? paymentsTest} />
    case 'passport': return <Passport api={api} />
    case 'reels': return <Revision api={api} />
    case 'motion': return <Suspense fallback={<Message>Loading the lesson player…</Message>}><MotionLessonPage id={id} canReviewDraft={session.role === 'admin' || session.role === 'mentor'} /></Suspense>
    default: return <Message error>This page is unavailable.</Message>
  }
}

function Shell({ route, session, setSession, health }: { route: WorkspaceRoute; session: Session; setSession: (value: Session | null) => void; health?: Health }) {
  const api = useMemo(() => sessionApi(session), [session])
  const [menu, setMenu] = useState(false)
  const [role, setRole] = useState(session.role)
  const [present, setPresent] = useState(false)
  const action = useAction()
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined
    let inFlight = false
    let active = true
    const beat = async () => {
      if (!active || inFlight || document.visibilityState !== 'visible') return
      inFlight = true
      try { await api('/session/heartbeat', { method: 'POST' }) } catch { /* Presence is best effort; the next visible tick retries. */ }
      finally { inFlight = false }
    }
    const start = () => {
      if (document.visibilityState !== 'visible' || timer) return
      void beat()
      timer = setInterval(() => void beat(), 30_000)
    }
    const stop = () => { if (timer) clearInterval(timer); timer = undefined }
    const visibility = () => { if (document.visibilityState === 'visible') start(); else stop() }
    start()
    document.addEventListener('visibilitychange', visibility)
    return () => { active = false; stop(); document.removeEventListener('visibilitychange', visibility) }
  }, [api])
  const links = session.role === 'learner' ? learnerNav : [[session.role, heading[session.role]]]
  const journey = [['courses', 'Learn'], ['workplace', 'Workplace'], ['test', 'Assess'], ['mentor', 'Review'], ['passport', 'Proof']]
  return <div className={`cx-root${present ? ' cx-present' : ''}`}>
    <a className="cx-skip" href="#cx-main" onClick={(event) => { event.preventDefault(); document.getElementById('cx-main')?.focus() }}>Skip to content</a>
    <div className="cx-frame">
      <aside className="cx-sidebar">
        <div className="cx-brand"><a href={`#/${session.role}`}>CAPABLE</a><span>WORKSPACE</span></div>
        <button className="cx-button cx-secondary cx-mobile-nav" aria-controls="cx-nav" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          {menu ? 'Close menu' : 'Open menu'}
        </button>
        <nav id="cx-nav" className={menu ? 'cx-nav is-open' : 'cx-nav'} aria-label="Workspace navigation">
          {links.map(([page, label]) => <a key={page} href={`#/${page}`} aria-current={route.page === page ? 'page' : undefined}>{label}</a>)}
          <a href="#/motion" aria-current={route.page === 'motion' ? 'page' : undefined}>Motion lessons</a>
          {(session.role === 'mentor' || session.role === 'admin') && <a href="#/reel-review" aria-current={route.page === 'reel-review' ? 'page' : undefined}>Reel review</a>}
          <a href="#/home">FLUX Learn</a>
          <a href={session.role === 'learner' ? '#/reels' : '#/flux-reels'}>Revise</a>
        </nav>
      </aside>
      <main className="cx-content" id="cx-main" tabIndex={-1}>
        <div className="cx-toolbar">
          <div className="cx-row"><strong>{session.displayName}</strong><Badge>{labels[session.role]}</Badge>
            {health?.intelligence === 'fixture' && <Badge tone="warn">Local fixture</Badge>}</div>
          <div className="cx-row">
            <button className="cx-button cx-secondary cx-small" aria-pressed={present} onClick={() => setPresent(!present)}>Presentation</button>
            <button className="cx-button cx-secondary cx-small" disabled={action.busy} onClick={() => void action.run(async () => {
              await logout()
              setSession(null)
            })}>Sign out</button>
          </div>
        </div>
        {session.demo && <form className="cx-demo" onSubmit={(e) => { e.preventDefault(); void action.run(async () => {
          await api('/auth/demo-switch', { method: 'POST', body: { role } })
          const next = await refreshSession()
          setSession(next)
          navigate('#/' + next.role)
        }) }}>
          <label>Demo role<select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <button className="cx-button cx-secondary cx-small" disabled={action.busy || role === session.role}>Switch identity</button>
        </form>}
        {action.error && <Message error>{action.error}</Message>}
        {session.role === 'learner' && <ol className="cx-journey" aria-label="Learner journey">
          {journey.map(([page, title]) => <li key={page} aria-current={page === route.page ? 'step' : undefined}>{title}</li>)}
        </ol>}
        <Content route={route} api={api} session={session} health={health} />
      </main>
    </div>
  </div>
}

export default function Workspace({ route, legacy }: { route: WorkspaceRoute; legacy?: ReactNode }) {
  const [health, setHealth] = useState<Health | null>()
  const [session, setSession] = useState<Session | null>()
  const [error, setError] = useState('')
  useEffect(() => {
    document.title = `${heading[route.page]} · CAPABLE X`
  }, [route.page])
  useEffect(() => {
    const controller = new AbortController()
    void fetch('/health', { cache: 'no-store', signal: controller.signal }).then(async (response) => {
      const envelope = await response.json().catch(() => null)
      if (controller.signal.aborted) return
      const result: Health | null = envelope?.ok ? envelope.data : response.status === 503
        ? { mode: 'standard', database: 'unavailable', intelligence: 'not_installed', worker: 'not_configured' } : null
      try { sessionStorage.setItem('capx:account-mode', result && result.mode !== 'legacy' ? 'account' : 'legacy') } catch { /* Storage is optional. */ }
      setHealth(result)
    }).catch(() => {
      if (controller.signal.aborted) return
      let account = false
      try { account = sessionStorage.getItem('capx:account-mode') === 'account' } catch { /* Storage is optional. */ }
      setHealth(account ? { mode: 'standard', database: 'unavailable', intelligence: 'not_installed', worker: 'not_configured' } : null)
    })
    return () => controller.abort()
  }, [])
  const legacyMode = route.legacy && (health === null || health?.mode === 'legacy')
  const shouldLoadSession = route.page !== 'proof' && !legacyMode && (!route.legacy || health !== undefined)
  useEffect(() => {
    if (!shouldLoadSession) return
    const controller = new AbortController()
    void refreshSession(controller.signal).then(
      (value) => { if (!controller.signal.aborted) setSession(value) },
      (failure: unknown) => {
        if (controller.signal.aborted) return
        if (!(failure instanceof CapxError) || failure.status !== 401) setError(errorText(failure))
        setSession(null)
      },
    )
    return () => controller.abort()
  }, [shouldLoadSession])
  if (legacyMode) return legacy
  if (route.page === 'proof' && route.id) return route.id.startsWith('cert-')
    ? <PublicCertificate token={route.id.slice(5)} /> : <PublicProof token={route.id} />
  if (error) return <div className="cx-root cx-public"><main className="cx-content"><PageHeading title="Workspace unavailable" />
    <LoadState error={error} retry={() => location.reload()} label="" /><ActionLink href="#/home" secondary>Open FLUX Learn</ActionLink></main></div>
  if (session === undefined) return <div className="cx-root cx-public"><main className="cx-content"><Message>Checking the workspace…</Message></main></div>
  return session ? <Shell key={session.userId} route={route} session={session} setSession={setSession} health={health ?? undefined} />
    : <Login setSession={setSession} route={route} />
}
