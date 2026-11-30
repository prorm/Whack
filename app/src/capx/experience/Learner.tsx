import { useState } from 'react'
import type { Api, CapabilityDTO, CourseDTO, EvidenceSummaryDTO, RequirementDTO, RoleDTO } from '../platform/contract'
import { ActionLink, Badge, LoadState, Message, PageHeading, Panel, paylane, paymentsTest, useAction, useRemote } from './shared'

interface Dashboard {
  evidence: EvidenceSummaryDTO
  workplace: { roleId: string; stage: string }[]
  roles: RoleDTO[]
}
interface Gaps {
  role: RoleDTO
  requirements: (RequirementDTO & { evidenceStatus: 'proven' | 'missing' | 'awaiting_validation' | 'supervised' })[]
}
interface Consent {
  roleId: string
  version: number
  capabilityIds: string[]
  revokedAt: string | null
}

function Roles({ roles }: { roles: RoleDTO[] }) {
  if (!roles.length) return <Panel title="No published roles available"><p>Published roles will appear here when the Intelligence module is ready.</p>
    <ActionLink href="#/home" secondary>Open FLUX practice</ActionLink></Panel>
  return <div className="cx-grid cx-cards">{roles.map((role) => <Panel key={role.id} title={role.title}>
    <div className="cx-tags"><Badge>{role.companyName}</Badge>{role.demo && <Badge>DEMO</Badge>}</div>
    <p>{role.capabilityIds.length} role requirements</p>
    <ActionLink href={`#/gps/${role.id}`} secondary>View role requirements</ActionLink>
  </Panel>)}</div>
}

export function Learner({ api }: { api: Api }) {
  const status = useRemote<Dashboard>(api, '/learner/dashboard')
  const [deliveries, setDeliveries] = useState(2)
  const data = status.data
  const work = data?.workplace.find((item) => item.roleId === paylane)
  const proof = data?.evidence.provenCapabilityIds
  return <>
    <PageHeading section="Learner workspace" title="Build the skills your next role needs">
      Practise on a workplace ticket, then prove your skills on an unseen assessment.
    </PageHeading>
    {!data ? <LoadState error={status.error} retry={status.reload} label="Loading your next action…" /> : <>
      <div className="cx-grid cx-workspace">
        <Panel title="₹499 charged twice">
          <p>A payment succeeded. The reply got lost, so the client sent the same event again.</p>
          <label className="cx-field">Deliveries of the same event
            <input type="range" min={1} max={5} value={deliveries} onChange={(e) => setDeliveries(+e.target.value)} />
          </label>
          <dl className="cx-data"><div><dt>Without deduplication</dt><dd>₹{(499 * deliveries).toLocaleString('en-IN')}</dd></div>
            <div><dt>With event ID deduplication</dt><dd>₹499</dd></div></dl>
        </Panel>
        <Panel title="Your next action">
          <div className="cx-tags"><Badge tone="good">{proof?.length ?? 0} capabilities evidenced</Badge>
            <Badge>{data.evidence.reviewPending} awaiting review</Badge></div>
          {proof?.length ? <><p>Inspect your assessed capabilities and mentor decisions.</p><ActionLink href="#/passport">Open Proof Passport</ActionLink></>
            : work?.stage === 'done' ? <><p>Your Day 1 ticket is complete.</p><ActionLink href={`#/test/${paymentsTest}`}>Take the unseen assessment</ActionLink></>
              : data.roles.some(({ id }) => id === paylane) ? <><p>Find why a refund was accepted after the balance should have been exhausted.</p>
                <ActionLink href={`#/workplace/${paylane}`}>{work ? 'Resume Day 1 ticket' : 'Start Day 1 ticket'}</ActionLink></>
                : <><p>Practise with the existing FLUX lessons.</p><ActionLink href="#/home">Open Learn</ActionLink></>}
        </Panel>
      </div>
      <h2>Published roles</h2><Roles roles={data.roles} />
    </>}
  </>
}

function ConsentPanel({ api, role }: { api: Api; role: RoleDTO }) {
  const saved = useRemote<Consent[]>(api, '/learner/consents')
  const consent = saved.data?.find((item) => item.roleId === role.id)
  const [selected, setSelected] = useState<string[] | null>(null)
  const [confirmation, setConfirmation] = useState('')
  const choices = selected ?? consent?.capabilityIds ?? []
  const action = useAction()
  function submit(revoke: boolean) {
    void action.run(async () => {
      await api('/learner/consents', { method: 'POST', body: {
        roleId: role.id, capabilityIds: choices, revoke, expectedVersion: consent?.version ?? 0,
      } })
      setSelected(null)
      setConfirmation(revoke ? 'The employer can no longer see this dossier.' : 'Sharing preferences saved.')
      saved.reload()
    })
  }
  return <Panel title={`Share a dossier with ${role.companyName}`}>
    <p>Choose the capabilities the employer can inspect for this role. Sharing is optional.</p>
    {saved.error && <Message error>{saved.error}</Message>}
    <fieldset className="cx-fieldset" disabled={saved.pending || action.busy}><legend>Capabilities to share</legend>
      {role.capabilityIds.map((id) => <label className="cx-check" key={id}><input type="checkbox" checked={choices.includes(id)}
        onChange={(e) => setSelected(e.target.checked ? [...choices, id] : choices.filter((item) => item !== id))} /><span>{id}</span></label>)}
    </fieldset>
    {action.error && <Message error>{action.error}</Message>}
    {confirmation && <Message>{confirmation}</Message>}
    <div className="cx-actions"><button className="cx-button cx-primary" disabled={!choices.length || action.busy || saved.pending || !!saved.error}
      onClick={() => submit(false)}>Save sharing choices</button>
      {consent && !consent.revokedAt && <button className="cx-button cx-secondary" disabled={saved.pending || action.busy} onClick={() => submit(true)}>Revoke employer access</button>}
    </div>
  </Panel>
}

export function Career({ api, roleId }: { api: Api; roleId?: string }) {
  const gap = useRemote<Gaps>(api, roleId ? `/learner/roles/${roleId}/gaps` : null)
  const roles = useRemote<{ items: RoleDTO[] }>(api, roleId ? null : '/roles')
  const catalog = useRemote<CapabilityDTO[]>(api, roleId ? '/capabilities' : null)
  const data = gap.data
  if (!roleId) return <><PageHeading title="Career GPS">Choose a published role to see where your current evidence applies.</PageHeading>
    {roles.data ? <Roles roles={roles.data.items} /> : <LoadState error={roles.error} retry={roles.reload} label="Loading roles…" />}</>
  if (!data) return <><PageHeading title="Career GPS" /><LoadState error={gap.error} retry={gap.reload} label="Calculating role requirements…" /></>
  const names = new Map(catalog.data?.map((item) => [item.id, item.title]))
  return <>
    <PageHeading section={`Career GPS · ${data.role.companyName}`} title={data.role.title}>Role version {data.role.version}</PageHeading>
    <div className="cx-grid cx-workspace">
      <Panel title="Skill requirements">
        <ul className="cx-list">{data.requirements.map((item) => <li key={item.id}><span>{names.get(item.capabilityId ?? '') ?? item.quote}</span>
          <Badge tone={item.evidenceStatus === 'proven' ? 'good' : 'warn'}>{item.evidenceStatus.replaceAll('_', ' ')}</Badge></li>)}</ul>
        {data.role.courseId && <ActionLink href={`#/courses/${data.role.courseId}`}>Open published course</ActionLink>}
      </Panel>
      <ConsentPanel api={api} role={data.role} />
    </div>
  </>
}

export function Courses({ api, id }: { api: Api; id?: string }) {
  const detail = useRemote<CourseDTO>(api, id ? `/courses/${id}` : null)
  const list = useRemote<{ items: CourseDTO[] }>(api, id ? null : '/courses')
  const [lanes, setLanes] = useState<Record<string, string>>({})
  if (!id) return <><PageHeading title="Published courses" />
    {!list.data ? <LoadState error={list.error} retry={list.reload} label="Loading courses…" /> : list.data.items.length ?
      <div className="cx-grid cx-cards">{list.data.items.map((course) => <Panel key={course.id} title={course.title}>
        {course.demo && <Badge>DEMO</Badge>}<p>Version {course.version} · {course.modules.length} modules</p>
        <ActionLink href={`#/courses/${course.id}`}>Open course</ActionLink>
      </Panel>)}</div> : <Message>No course is published yet.</Message>}
    <ActionLink href="#/home" secondary>Open FLUX Learn</ActionLink></>
  if (!detail.data) return <><PageHeading title="Course" /><LoadState error={detail.error} retry={detail.reload} label="Loading published course…" /></>
  const { title, version, modules, demo, provenance } = detail.data
  return <>
    <PageHeading section={`Course · Version ${version}${demo ? ' · DEMO' : ''}`} title={title}>{provenance}</PageHeading>
    {modules.map((module) => <Panel key={module.id} title={module.title}>
      <Badge>{module.level}</Badge>
      <div className="cx-stack">{module.units.map((unit) => {
        const usable = unit.resources.filter((resource) => resource.status === 'published')
        const lane = lanes[unit.id] ?? usable[0]?.lane ?? 'practice'
        const resources = usable.filter((resource) => resource.lane === lane)
        return <article key={unit.id} className="cx-unit">
          <h3>{unit.title}</h3>
          <p>{unit.effortMinutes} min · {unit.validation.replaceAll('_', ' ')}</p>
          <ul>{unit.objectives.map((objective) => <li key={objective}>{objective}</li>)}</ul>
          <div className="cx-actions" role="group" aria-label={`Learning lane for ${unit.title}`}>
            {['watch', 'read', 'explain', 'practice'].map((choice) => <button key={choice} aria-pressed={lane === choice} className="cx-button cx-secondary cx-small"
              onClick={() => setLanes({ ...lanes, [unit.id]: choice })}>{choice}</button>)}
          </div>
          {resources.length ? resources.map((resource) => <div key={resource.id} className="cx-resource">
            <h4>{resource.title}</h4><p>{resource.creatorName} · {resource.language} · {resource.minutes} min</p>
            {resource.notes && <p>{resource.notes.summary}</p>}
            {resource.media?.kind === 'youtube' && /^[\w-]{11}$/.test(resource.media.videoId ?? '') && <iframe
              title={resource.title} src={`https://www.youtube-nocookie.com/embed/${resource.media.videoId}`} loading="lazy" allowFullScreen />}
            {resource.media?.kind === 'mp4' && resource.media.url && <video controls preload="metadata" src={resource.media.url}>
              {resource.media.captionsUrl && <track kind="captions" src={resource.media.captionsUrl} srcLang={resource.language} default />}
            </video>}
            {resource.media?.transcript && <details><summary>Transcript</summary><p>{resource.media.transcript}</p></details>}
            {resource.canonicalUrl && <a href={resource.canonicalUrl}>Open source</a>}
          </div>) : <p>There are no published resources in this lane.</p>}
          <div className="cx-actions">
            {unit.practiceRoute && <ActionLink href={unit.practiceRoute} secondary>Open practice</ActionLink>}
            {unit.assessmentBlueprintIds.map((id) => <ActionLink key={id} href={`#/test/${id}`}>Assessment</ActionLink>)}
          </div>
        </article>
      })}</div>
    </Panel>)}
  </>
}
