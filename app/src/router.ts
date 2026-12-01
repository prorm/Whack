import { useEffect, useState } from 'react'
export type CapableRoute = 'capable' | 'capable-forge' | 'capable-scars' | 'capable-proof' | 'capable-public'
export type OsRoute = 'gps' | 'demand' | 'codelab' | 'datalab' | 'ailab' | 'infralab' | 'exchange' | 'incident-reel'

export type PaylaneRoute = 'paylane-hire' | 'paylane-course' | 'paylane-module' | 'paylane-exam' | 'paylane-certificate'
export type Route = CapableRoute | OsRoute | 'home' | 'flux-solar' | 'flux-pay' | 'flux-reels' | 'flux-ev' | 'flux-studio' | 'flux-queue' | 'fl-course' | 'fl-lesson' | 'fl-project' | 'sp-jobs' | 'sp-job' | 'sp-assess' | 'sp-passport' | 'sp-employer' | 'sp-teach' | 'sp-view' | PaylaneRoute | 'not-found'
const ROUTES: Route[] = ['gps', 'demand', 'codelab', 'datalab', 'ailab', 'infralab', 'exchange', 'incident-reel', 'capable', 'capable-forge', 'capable-scars', 'capable-proof', 'capable-public', 'home', 'flux-solar', 'flux-pay', 'flux-reels', 'flux-ev', 'flux-studio', 'flux-queue', 'fl-course', 'fl-lesson', 'fl-project', 'sp-jobs', 'sp-job', 'sp-assess', 'sp-passport', 'sp-employer', 'sp-teach', 'sp-view', 'paylane-hire', 'paylane-course', 'paylane-module', 'paylane-exam', 'paylane-certificate']

function parse(): Route {
  const r = location.hash.replace(/^#\/?/, '').split('?')[0] as Route
  if (!r && location.pathname === '/verify') return 'capable-public'
  if (!r) return 'home'
  if ((r as string) === 'reels') return 'flux-reels'
  if ((r as string) === 'path') return 'gps'
  return ROUTES.includes(r) ? r : 'not-found'
}

export function go(r: Route, params?: Record<string, string>) {
  location.hash = `/${r}${params ? '?' + new URLSearchParams(params) : ''}`
}

export function routeParam(name: string) {
  return new URLSearchParams(location.hash.split('?')[1]).get(name) ??
    (location.pathname === '/verify' && !location.hash ? new URLSearchParams(location.search).get(name) : null)
}

export function useRoute(): Route {
  // track the whole hash so a change of params on the same route (#/sp-passport?r=…) re-renders too
  const [, setHash] = useState(() => location.hash)
  const [r, setR] = useState(parse)
  useEffect(() => {
    const on = () => { setR(parse()); setHash(location.hash); window.scrollTo(0, 0) }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return r
}
