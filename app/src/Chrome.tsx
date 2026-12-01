import type { ReactNode } from 'react'
import { useDelivery } from './delivery'
import { routeParam, type Route } from './router'
import { CourseReturn, DemoJump } from './paylane/Overlays'

export { OfflineCtx } from './delivery'
// eslint-disable-next-line react/only-export-components -- Preserve existing feature imports while keeping the hook in a separate module.
export { useDelivery } from './delivery'

const tabs: { label: string; route: Route; related?: Route[]; icon: ReactNode }[] = [
  { label: 'Plan', route: 'gps', icon: <><circle cx="12" cy="12" r="9" /><path d="M15.4 8.6l-2 4.8-4.8 2 2-4.8z" /></> },
  { label: 'Learn', route: 'home', related: ['fl-course', 'fl-lesson', 'fl-project', 'flux-solar', 'flux-pay', 'flux-ev', 'paylane-course', 'paylane-module'], icon: <><path d="M3 5.5h5.5A3.5 3.5 0 0 1 12 9v10.5a2.8 2.8 0 0 0-2.8-2.8H3z" /><path d="M21 5.5h-5.5A3.5 3.5 0 0 0 12 9v10.5a2.8 2.8 0 0 1 2.8-2.8H21z" /></> },
  { label: 'Revise', route: 'flux-reels', related: ['incident-reel'], icon: <><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.4" /><path d="M3.5 3.5v4.9h4.9" /></> },
  { label: 'Labs', route: 'codelab', related: ['capable', 'capable-forge', 'datalab', 'ailab', 'infralab'], icon: <path d="M9 3h6m-5 0v7l-5 8a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-8V3M8 15h8" /> },
  { label: 'Proof', route: 'sp-passport', related: ['capable-proof', 'sp-assess', 'paylane-exam', 'paylane-certificate'], icon: <><path d="M12 3l7.5 2.8v5.7c0 4.4-3.2 8-7.5 9.2-4.3-1.2-7.5-4.8-7.5-9.2V5.8z" /><path d="M8.6 12.1l2.4 2.4 4.4-4.8" /></> },
  { label: 'Jobs', route: 'exchange', related: ['sp-jobs', 'sp-job'], icon: <><rect x="3" y="7" width="18" height="13" rx="2.2" /><path d="M8.5 7V5.2A1.7 1.7 0 0 1 10.2 3.5h3.6a1.7 1.7 0 0 1 1.7 1.7V7M3 12.5h18" /></> },
]

export function Chrome({ bare }: { bare?: boolean }) {
  const { online, status } = useDelivery()
  const route = (location.hash.replace(/^#\/?/, '').split('?')[0] || 'home') as Route
  return <>
    <a href="#sp-main" className="sp-skip" onClick={(event) => {
      event.preventDefault()
      document.getElementById('sp-main')?.focus()
    }}>Skip to content</a>
    <header className="sp-top"><div className="sp-top-inner">
      <a href="#/home" className="sp-brand" aria-label="CAPABLE home"><span className="sp-mark" aria-hidden="true"><i /><i /><i /></span><b>CAPABLE</b></a>
      {!bare && <a href="#/paylane-hire" className="sp-employer-entry" aria-current={['demand', 'sp-employer', 'paylane-hire'].includes(route) ? 'page' : undefined}>For employers</a>}
      {!online && <span className="sp-off" role="status">{status === 'ready' ? 'Offline · learning pack ready' : 'Offline · download incomplete'}</span>}
      {!bare && <nav className="sp-tabs" aria-label="Main">
        {tabs.map(({ label, route: target, related, icon }) => <a key={target} href={`#/${target}`} aria-current={route === target ? 'page' : related?.includes(route) ? 'true' : undefined}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg>
          <span>{label}</span>
        </a>)}
      </nav>}
    </div></header>
    {!bare && <CourseReturn />}
    {!bare && (routeParam('demo') != null || (() => { try { return localStorage.getItem('capable:demo') === '1' } catch { return false } })()) && <DemoJump />}
  </>
}
