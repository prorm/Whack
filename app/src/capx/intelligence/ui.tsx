import type { ReactNode } from 'react';

type IconName = 'work' | 'branch' | 'check' | 'clock' | 'users' | 'pipeline' | 'layers' | 'settings' | 'search' | 'plus' | 'minus' | 'fit' | 'arrow' | 'chevron' | 'source' | 'chart' | 'shield' | 'refresh';

const paths: Record<IconName, string> = {
  work: 'M3 7h18v14H3zM8 7V4h8v3M3 12h18m-11 0v2h4v-2',
  branch: 'M6 7v10m0-7h8a4 4 0 004-4m-12 1a2 2 0 100-4 2 2 0 000 4Zm0 14a2 2 0 100-4 2 2 0 000 4ZM18 6a2 2 0 100-4 2 2 0 000 4Z',
  check: 'm5 12 4 4L19 6',
  clock: 'M12 7v5l3 2m6-2a9 9 0 11-18 0 9 9 0 0118 0Z',
  users: 'M3 21v-2a4 4 0 014-4h5a4 4 0 014 4v2m2-5a4 4 0 013 4v1m-8-13a4 4 0 11-8 0 4 4 0 018 0Zm3-4a4 4 0 010 8',
  pipeline: 'M3 4h5v5H3zM16 15h5v5h-5zM5.5 9v8.5H16m0-11h5m-5 4h5',
  layers: 'm3 8 9-5 9 5-9 5-9-5Zm0 4 9 5 9-5m-18 4 9 5 9-5',
  settings: 'M4 7h16M4 17h16M8 4v6m8 4v6',
  search: 'm16 16 5 5m-3-11a8 8 0 11-16 0 8 8 0 0116 0Z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  fit: 'M8 4H4v4m12-4h4v4m-16 8v4h4m12-4v4h-4',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  chevron: 'm9 6 6 6-6 6',
  source: 'M7 3h7l5 5v13H5V3zm7 0v6h5M8 13h8m-8 4h6',
  chart: 'M4 3v17h17M8 16v-3m4 3V9m4 7v-5m4 5V6',
  shield: 'M12 3 4 6v6c0 4 4 7 8 9 4-2 8-5 8-9V6l-8-3Zm-3 9 2 2 4-5',
  refresh: 'M20 7v5h-5m4.2-1A7.5 7.5 0 106 18m-2-1 2 1 2-1',
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg className="ci-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'mint' | 'amber' | 'blue' | 'purple' | 'red' }) {
  return <span className={`ci-badge ci-${tone}`}><span aria-hidden="true" />{children}</span>;
}

export function Feedback({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={`ci-feedback${error ? ' ci-feedback-error' : ''}`} role={error ? 'alert' : 'status'}>{children}</div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="ci-empty"><strong>{title}</strong>{children && <p>{children}</p>}</div>;
}

export function Skeleton() {
  return <div className="ci-skeleton" role="status" aria-label="Loading"><span /><span /><span /></div>;
}

export function SectionHeading({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return <div className="ci-section-heading"><div><h2>{title}</h2>{detail && <p>{detail}</p>}</div>{children && <div className="ci-actions">{children}</div>}</div>;
}
