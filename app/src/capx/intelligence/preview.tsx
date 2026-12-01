import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AdminDashboard, EmployerDashboard } from './entry';
import './preview.css';

type Session = {
  userId: string; displayName: string; role: 'employer' | 'admin' | 'mentor' | 'learner';
  orgIds: string[]; scopes: string[]; demo: boolean; csrfToken: string;
};
type ApiOptions = { method?: string; body?: unknown; signal?: AbortSignal };
type Course = { id: string; title: string; version: number; status: string; modules: { id: string; title: string; units: { id: string; title: string; effortMinutes: number; objectives: string[] }[] }[] };

async function transport<T>(path: string, options: ApiOptions = {}, session: Session | null = null): Promise<T> {
  const { method = 'GET', body, signal } = options;
  const headers: Record<string, string> = {};
  if (method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    if (session) headers['X-CSRF-Token'] = session.csrfToken;
  }
  const response = await fetch('/api/capx/v1' + path, {
    method, headers, credentials: 'same-origin', signal, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  const payload = await response.json();
  if (!payload.ok) throw Object.assign(new Error(payload.error.message), { ...payload.error, status: response.status });
  return payload.data as T;
}

export function CourseList({ courseId, session }: { courseId?: string; session: Session }) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [message, setMessage] = useState('Loading published courses…');
  useEffect(() => {
    const controller = new AbortController();
    const path = courseId ? '/courses/' + encodeURIComponent(courseId) : '/courses';
    transport<Course | { items: Course[] }>(path, { signal: controller.signal }, session).then(result => {
      const entries = 'items' in result ? result.items : [result];
      setCourses(entries);
      setMessage(entries.length ? '' : 'No course has been published yet.');
    }).catch(error => { if (error.name !== 'AbortError') setMessage(error.message); });
    return () => controller.abort();
  }, [courseId, session]);
  if (message) return <p role="status">{message}</p>;
  return <div>{courses.map(course => <article key={course.id}>
    <h2><a href={'#/courses/' + course.id}>{course.title}</a></h2>
    <p>Version {course.version} · {course.status}</p>
    {course.modules.map(module => <details key={module.id}>
      <summary>{module.title}</summary>
      <ul>{module.units.map(unit => <li key={unit.id}>{unit.title} ({unit.effortMinutes} min)<ul>{unit.objectives.map(objective => <li key={objective}>{objective}</li>)}</ul></li>)}</ul>
    </details>)}
  </article>)}</div>;
}

export function Preview() {
  const [session, setSession] = useState<Session | null>(null);
  const [hash, setHash] = useState(window.location.hash);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [epoch, setEpoch] = useState(0);

  const navigate = useCallback((route: string) => {
    if (/^#\/(?:infralab|codelab|datalab|ailab|fl-course|fl-lesson|flux-pay)(?:[?/]|$)/.test(route)) {
      window.location.assign('/index.html' + route);
    } else {
      window.location.hash = route;
    }
  }, []);
  useEffect(() => {
    const change = () => setHash(window.location.hash);
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    transport<Session | null>('/session').then(async existing => {
      const next = existing ?? await transport<Session>('/preview/switch', { method: 'POST', body: { role: window.location.hash === '#/admin' ? 'admin' : 'employer' } });
      setSession(next);
      if (!window.location.hash) window.location.hash = next.role === 'admin' ? '#/admin' : '#/employer';
    }).catch(error => setError(error.message)).finally(() => setBusy(false));
  }, []);

  const api = useCallback(<T,>(path: string, options?: ApiOptions) => transport<T>(path, options, session), [session]);
  const switchRole = async (role: Session['role']) => {
    setBusy(true);
    setError('');
    try {
      const next = await api<Session>('/preview/switch', { method: 'POST', body: { role } });
      setSession(next);
      navigate('#/' + role);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  };
  const reset = async () => {
    if (!window.confirm('Reset the three standalone demo employers and their course versions?')) return;
    setError('');
    try {
      await api('/preview/reset', { method: 'POST' });
      setEpoch(current => current + 1);
    } catch (error) { setError((error as Error).message); }
  };

  const courseId = hash.match(/^#\/courses\/([^/?]+)/)?.[1];
  const inspectCourses = Boolean(courseId || hash === '#/courses' || session?.role === 'learner');
  const dashboard = hash === '#/admin' && session?.role === 'admin' ? 'admin' : hash === '#/employer' && session?.role === 'employer' ? 'employer' : null;
  return <div className="capx-preview">
    <header className="capx-preview-bar">
      <a href={session?.role === 'admin' ? '#/admin' : '#/employer'} className="capx-preview-brand">CAPABLE <span>X</span></a>
      <span className="capx-preview-mode">Standalone demo · Fictional accounts</span>
      <nav aria-label="Preview account">
        <button disabled={busy} aria-pressed={session?.role === 'employer'} onClick={() => void switchRole('employer')}>Employer</button>
        <button disabled={busy} aria-pressed={session?.role === 'admin'} onClick={() => void switchRole('admin')}>Admin</button>
        {session && <a href="#/courses">Published courses</a>}
        {session?.role === 'admin' && <button onClick={() => void reset()}>Reset demo</button>}
      </nav>
    </header>
    {error && <p className="capx-preview-notice" role="alert">{error}</p>}
    {busy && !session && <p className="capx-preview-notice" role="status">Opening local demo…</p>}
    {session && (inspectCourses
      ? <main className="capx-preview-notice"><h1>Published courses</h1><CourseList key={courseId ?? 'index'} courseId={courseId} session={session} /></main>
      : dashboard === 'admin'
        ? <main><AdminDashboard key={epoch} session={session} api={api} navigate={navigate} /></main>
        : dashboard === 'employer'
          ? <main><EmployerDashboard key={epoch} session={session} api={api} navigate={navigate} /></main>
          : <main className="capx-preview-notice"><h1>Standalone preview</h1><p>This route is hosted by the CAPABLE X platform after integration. Use Employer, Admin, or Published courses here.</p></main>)}
  </div>;
}

const root = document.getElementById('root');
if (!root) throw new Error('Preview root is missing.');
const previewRoot = createRoot(root);
previewRoot.render(<Preview />);
import.meta.hot?.dispose(() => previewRoot.unmount());
