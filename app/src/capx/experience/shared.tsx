import { useEffect, useState, type ReactNode } from 'react'
import type { Api } from '../platform/contract'

export const paylane = 'role-paylane-backend'
export const paymentsTest = 'test.pay-101'
export const stamp = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
export const errorText = (error: unknown) => error instanceof Error ? error.message : 'The request did not finish.'

export function PageHeading({ section, title, children }: { section?: string; title: string; children?: ReactNode }) {
  return <header className="cx-heading">
    {section && <p className="cx-eyebrow">{section}</p>}
    <h1>{title}</h1>
    {children && <p>{children}</p>}
  </header>
}

export function Panel({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) {
  return <section className={`cx-panel ${className}`}>
    {title && <h2>{title}</h2>}
    {children}
  </section>
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'good' | 'warn' | 'danger' | 'info'; children: ReactNode }) {
  return <span className={`cx-badge cx-badge-${tone}`}>{children}</span>
}

export function Message({ error, children }: { error?: boolean; children: ReactNode }) {
  return <div className={`cx-message${error ? ' cx-message-error' : ''}`} role={error ? 'alert' : 'status'}>{children}</div>
}

export function ActionLink({ href, children, secondary = false }: { href: string; children: ReactNode; secondary?: boolean }) {
  return <a className={`cx-button ${secondary ? 'cx-secondary' : 'cx-primary'}`} href={href}>{children}</a>
}

export function useRemote<T>(api: Api, path: string | null, { refreshOnFocus = false } = {}) {
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ path: string; revision: number; data?: T; error?: string }>()
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    void api<T>(path, { signal: controller.signal }).then(
      (data) => { if (!controller.signal.aborted) setResult({ path, revision, data }) },
      (error: unknown) => { if (!controller.signal.aborted) setResult({ path, revision, error: errorText(error) }) },
    )
    return () => controller.abort()
  }, [api, path, revision])
  useEffect(() => {
    if (!path) return
    const revalidate = () => setRevision((value) => value + 1)
    window.addEventListener('online', revalidate)
    if (refreshOnFocus) window.addEventListener('focus', revalidate)
    return () => {
      window.removeEventListener('online', revalidate)
      if (refreshOnFocus) window.removeEventListener('focus', revalidate)
    }
  }, [path, refreshOnFocus])
  const active = result?.path === path ? result : undefined
  return { data: active?.data, error: active?.error, pending: path !== null && active?.revision !== revision,
    reload: () => setRevision((value) => value + 1) }
}

export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => Promise<void>) {
    setError('')
    setBusy(true)
    try { await action() } catch (failure) { setError(errorText(failure)) } finally { setBusy(false) }
  }
  return { busy, error, run }
}

export function LoadState({ error, retry, label }: { error?: string; retry?: () => void; label: string }) {
  if (!error) return <Message>{label}</Message>
  return <Message error>{error} {retry && <button className="cx-button cx-secondary" onClick={retry}>Retry</button>}</Message>
}
