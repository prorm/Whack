// Live roles: the hiring workspace and learner pages for ANY job post, driven by the real CAPX pipeline through the demo bridge
// (scripts/capx/dev/demo_proxy.mjs). The curated Paylane course stays as it is; everything else comes from the generated,
// human-gated course. AI only drafts; code validates; a person approves. Everything is labelled DEMO.
import { useEffect, useState } from 'react'
import { CAP } from '../os/taxonomy.ts'
import type { Clip, Module, Reading } from './curriculum.ts'
import { MODULES, PAYLANE_REQ, STAGES } from './curriculum.ts'
import { routeParam } from '../router.ts'

export type As = 'employer' | 'admin' | 'learner'
export async function demo<T = any>(as: As, method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = await fetch('/api/demo/capx', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ as, method, path, body }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error?.message ?? (typeof j?.error === 'string' ? j.error : `The pipeline answered ${r.status}.`))
  return j.data as T
}
/** True when the demo bridge and the CAPX pipeline are reachable. */
export async function pipelineUp(): Promise<boolean> {
  try { await demo('admin', 'GET', '/admin/budget'); return true } catch { return false }
}

export interface LiveRole { id: string; version: number; sourceText: string; title: string; org: string }
const KEY = 'capable:live:role'
export const getLiveRole = (): LiveRole | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null } }
export const setLiveRole = (r: LiveRole | null) => { try { r ? localStorage.setItem(KEY, JSON.stringify(r)) : localStorage.removeItem(KEY) } catch { /* private mode */ } window.dispatchEvent(new Event('capable:live')) }
export function useLiveRole() {
  const [role, setRole] = useState<LiveRole | null>(getLiveRole)
  useEffect(() => { const on = () => setRole(getLiveRole()); addEventListener('capable:live', on); return () => removeEventListener('capable:live', on) }, [])
  return role
}

// ---------------------------------------------------------------- the course the learner pages render
export interface Lesson { explanation: string; workedExample: string; context: string; criteria: string[]; misconceptions: { text: string; correction: string }[] }
export interface CourseView {
  key: string; live: boolean; title: string; role: string; org: string; subtitle: string
  modules: (Module & { lesson?: Lesson; studyOnly?: boolean })[]
  groups: { name: string; outcome: string; modules: string }[]
  provenance?: string
}

export const staticView: CourseView = {
  key: 'paylane', live: false, title: 'Backend & Payments Engineering', role: PAYLANE_REQ.role, org: PAYLANE_REQ.org,
  subtitle: `Built from ${PAYLANE_REQ.org}’s own words. 12 modules, one evolving payment service, a capstone, and unseen proof.`,
  modules: MODULES, groups: STAGES.slice(0, -1).map((s) => ({ name: s.stage, outcome: s.outcome, modules: s.modules })),
}

type Unit = { id: string; title: string; objectives?: string[]; lesson?: { explanation?: string; workedExample?: string; workplaceContext?: string; successCriteria?: string[]; misconceptions?: { text: string; correction: string }[]; predictionQuestions?: { prompt: string; choices: string[]; answerIndex: number; explanation: string }[] }
  resources?: { lane: string; title: string; status: string; canonicalUrl: string; creatorName: string; creatorUrl?: string; source: string; media?: { kind: string; videoId?: string }; minutes?: number }[]
  capabilityIds: string[]; effortMinutes?: number; applicationTask?: string; validation?: string; reviewedAi?: { outline?: { approval?: string } } }
type Doc = { id: string; title: string; roleId: string; modules: { id: string; title: string; level: string; units: Unit[] }[]; provenance?: unknown }

/** Turn a published CAPX course into the module shape the pages already know. Pure, so it is tested. */
export function viewFromCourse(doc: Doc, role: { title: string; companyName: string }): CourseView {
  let n = 0
  const groups: CourseView['groups'] = []
  const modules = doc.modules.flatMap((m) => {
    const first = n + 1
    const out = m.units.map((u) => {
      n += 1
      const caps = u.capabilityIds ?? []
      const vids: Clip[] = (u.resources ?? []).filter((r) => r.status === 'published' && r.lane === 'watch' && r.media?.kind === 'youtube' && /^[\w-]{11}$/.test(r.media.videoId ?? ''))
        .map((r) => ({ videoId: r.media!.videoId!, start: 0, label: r.title, credit: { title: r.title, channel: r.creatorName, channelUrl: r.creatorUrl ?? r.canonicalUrl } }))
      const reads: Reading[] = (u.resources ?? []).filter((r) => r.status === 'published' && r.lane !== 'watch' && r.canonicalUrl.startsWith('https://'))
        .map((r) => ({ title: r.title, url: r.canonicalUrl, site: r.source, by: r.creatorName, frame: false, focus: 'Found by the Source Scouts and approved by a mentor.', notes: [] }))
      const lab = caps.map((c) => CAP[c]?.learn).find(Boolean)
      const l = u.lesson
      const learnable = caps.length === 0 || caps.some((c) => CAP[c]?.proof.kind === 'pending' || CAP[c]?.proof.kind === 'human')
      return {
        n, id: `u-${u.id.split('-unit-')[1] ?? u.id}`, title: u.title, stage: m.title, core: m.level !== 'capstone',
        purpose: u.objectives?.[0] ?? u.title, concepts: l?.successCriteria ?? u.objectives ?? [],
        readings: reads, clips: vids,
        task: u.applicationTask ? [u.applicationTask] : (u.objectives ?? []), checkpoint: u.objectives?.[0] ?? u.title,
        recall: (l?.predictionQuestions ?? []).map((q) => ({ q: q.prompt, options: q.choices.map((t, i) => ({ t, ...(i === q.answerIndex ? { ok: true } : {}) })), why: q.explanation })),
        caps, lessons: [], lab: lab ? { href: lab.href, label: lab.label } : undefined,
        lesson: l ? { explanation: l.explanation ?? '', workedExample: l.workedExample ?? '', context: l.workplaceContext ?? '', criteria: l.successCriteria ?? [],
          misconceptions: (l.misconceptions ?? []).map((x) => ({ text: x.text, correction: x.correction })) } : undefined,
        studyOnly: learnable,
      } as CourseView['modules'][number]
    })
    if (out.length) groups.push({ name: m.title, outcome: m.level === 'capstone' ? 'Apply it on one work sample' : m.level === 'foundations' ? 'The base everything else needs' : 'The role’s core skills', modules: first === n ? `${first}` : `${first}–${n}` })
    return out
  })
  return {
    key: doc.roleId, live: true, title: `${role.title} course`, role: role.title, org: role.companyName,
    subtitle: `Generated from ${role.companyName}’s own job post: AI drafts, code validates, a mentor approves. Resources were found live and chosen by a person.`,
    modules, groups, provenance: 'Live pipeline · DEMO',
  }
}

export function useCourseView(): { view: CourseView | null; error: string } {
  const roleId = routeParam('role')
  const [state, setState] = useState<{ view: CourseView | null; error: string; for: string | null }>({ view: null, error: '', for: null })
  useEffect(() => {
    if (!roleId) return
    let live = true
    void (async () => {
      try {
        const [doc, role] = await Promise.all([demo<Doc>('learner', 'GET', `/courses/course-${roleId}`), demo<{ title: string; companyName: string }>('employer', 'GET', `/employer/roles/${roleId}`)])
        if (live) setState({ view: viewFromCourse(doc, role), error: '', for: roleId })
      } catch (e) { if (live) setState({ view: null, error: (e as Error).message, for: roleId }) }
    })()
    return () => { live = false }
  }, [roleId])
  if (!roleId) return { view: staticView, error: '' }
  return state.for === roleId ? { view: state.view, error: state.error } : { view: null, error: '' }
}
