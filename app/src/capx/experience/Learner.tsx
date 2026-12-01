import { useState } from 'react'
import type { Api, CapabilityDTO, CourseDTO, EvidenceSummaryDTO, RequirementDTO, RoleDTO } from '../platform/contract'
import { ActionLink, Badge, LoadState, Message, PageHeading, Panel, paylane, paymentsTest, stamp, useAction, useRemote } from './shared'
import { StudyTools } from './StudyTools'
import { CommunityResource } from './Community'
import { useOfflineProgress } from './offlineProgress'

interface Dashboard {
  evidence: EvidenceSummaryDTO
  workplace: { roleId: string; stage: string }[]
  roles: RoleDTO[]
}
interface Gaps {
  role: RoleDTO
  requirements: (RequirementDTO & { diagnosticBlueprintId: string | null; evidenceStatus: 'proven' | 'missing' | 'awaiting_validation' | 'supervised' })[]
  remainingMinutes: number
}
interface Consent {
  roleId: string
  version: number
  capabilityIds: string[]
  revokedAt: string | null
}

function CompareRoles({ roles }: { roles: RoleDTO[] }) {
  const [picked, setPicked] = useState<string[]>([])
  const selected = roles.filter(({ id }) => picked.includes(id))
  const shared = selected[0]?.capabilityIds.filter((id) => selected.every((role) => role.capabilityIds.includes(id))) ?? []
  if (roles.length < 2) return null
  return <Panel title="Compare employer requirements">
    <fieldset className="cx-fieldset"><legend>Select up to three roles</legend>
      {roles.map((role) => <label className="cx-check" key={role.id}><input type="checkbox" checked={picked.includes(role.id)}
        disabled={picked.length === 3 && !picked.includes(role.id)} onChange={(e) => setPicked(e.target.checked
          ? [...picked, role.id] : picked.filter((id) => id !== role.id))} /><span>{role.companyName} · {role.title}</span></label>)}
    </fieldset>
    {selected.length > 1 && <div className="cx-stack">
      <div className="cx-tags"><strong>Shared requirements</strong>{shared.map((id) => <Badge key={id}>{id}</Badge>)}</div>
      {selected.map((role) => <div className="cx-tags" key={role.id}><strong>{role.companyName}</strong>
        {role.capabilityIds.filter((id) => !shared.includes(id)).map((id) => <Badge key={id} tone="info">{id}</Badge>)}
        {role.awaitingValidation.map((item) => <Badge key={item.label} tone="warn">{item.label} · Awaiting validation</Badge>)}</div>)}
    </div>}
  </Panel>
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
  const invitations = useRemote<{ items: { id: string; companyName: string; proposedAt: string; message: string }[] }>(api, '/learner/invitations')
  const [deliveries, setDeliveries] = useState(2)
  const data = status.data
  const work = data?.workplace.find((item) => item.roleId === paylane)
  const proof = data?.evidence.provenCapabilityIds
  const dayOneProof = data?.evidence.receipts.find((receipt) => receipt.assessmentId === paymentsTest)?.passed === true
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
          {dayOneProof ? <><p>Inspect your assessed capabilities and mentor decisions.</p><ActionLink href="#/passport">Open Proof Passport</ActionLink></>
            : work?.stage === 'done' ? <><p>Your Day 1 ticket is complete.</p><ActionLink href={`#/test/${paymentsTest}`}>Take the unseen assessment</ActionLink></>
              : data.roles.some(({ id }) => id === paylane) ? <><p>Find why a refund was accepted after the balance should have been exhausted.</p>
                <ActionLink href={`#/workplace/${paylane}`}>{work ? 'Resume Day 1 ticket' : 'Start Day 1 ticket'}</ActionLink></>
                : <><p>Practise with the existing FLUX lessons.</p><ActionLink href="#/home">Open Learn</ActionLink></>}
        </Panel>
      </div>
      {(invitations.data?.items.length ?? 0) > 0 && <Panel title="Interview invitations">
        <ul className="cx-list">{invitations.data?.items.map((invite) => <li key={invite.id}>
          <span>{invite.companyName}<small>{stamp(invite.proposedAt)} · {invite.message}</small></span><Badge>Invitation</Badge>
        </li>)}</ul>
      </Panel>}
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
  const gap = useRemote<Gaps>(api, roleId ? `/learner/roles/${roleId}/gaps` : null, { refreshOnFocus: true })
  const roles = useRemote<{ items: RoleDTO[] }>(api, roleId ? null : '/roles')
  const catalog = useRemote<CapabilityDTO[]>(api, roleId ? '/capabilities' : null)
  const data = gap.data
  if (!roleId) return <><PageHeading title="Career GPS">Choose a published role to see where your current evidence applies.</PageHeading>
    {roles.data ? <><CompareRoles roles={roles.data.items} /><Roles roles={roles.data.items} /></>
      : <LoadState error={roles.error} retry={roles.reload} label="Loading roles…" />}</>
  if (!data) return <><PageHeading title="Career GPS" /><LoadState error={gap.error} retry={gap.reload} label="Calculating role requirements…" /></>
  const names = new Map(catalog.data?.map((item) => [item.id, item.title]))
  return <>
    <PageHeading section={`Career GPS · ${data.role.companyName}`} title={data.role.title}>Role version {data.role.version}</PageHeading>
    <div className="cx-grid cx-workspace">
      <Panel title="Skill requirements">
        {data.remainingMinutes > 0 && <p>{data.remainingMinutes} minutes of published units cover your remaining mapped requirements.</p>}
        <ul className="cx-list">{data.requirements.map((item) => <li key={item.id}><span>{names.get(item.capabilityId ?? '') ?? item.quote}</span>
          <div className="cx-actions"><Badge tone={item.evidenceStatus === 'proven' ? 'good' : 'warn'}>{item.evidenceStatus.replaceAll('_', ' ')}</Badge>
            {item.diagnosticBlueprintId && <ActionLink href={`#/test/${item.diagnosticBlueprintId}`} secondary>Prove prior skill</ActionLink>}</div></li>)}</ul>
        {data.role.courseId && <ActionLink href={`#/courses/${data.role.courseId}`}>Open published course</ActionLink>}
      </Panel>
      <ConsentPanel api={api} role={data.role} />
    </div>
  </>
}

type StudyProgress = {
  items: { unitId: string; lane: string; openedResourceIds: string[] }[]
  checkpoints: { unitId: string; result: { correct: number; total: number } }[]
}
const approvedUrl = (value: string | undefined) => value && (/^(https?:\/\/|#\/)/i.test(value)
  || (/^\/(?:media|assets)\//.test(value) && !value.includes('..'))) ? value : undefined

/** A compiled motion lesson: the rendered MP4 when this server has a render of the exact spec, the interactive player always. */
function RenderedVideo({ media, language }: { media: NonNullable<CourseDTO['modules'][number]['units'][number]['resources'][number]['media']>; language: string }) {
  const [failed, setFailed] = useState(false)
  const interactive = approvedUrl(media.interactiveRoute)
  return <div className="cx-stack">
    {failed ? <Message>The rendered video is not available on this server. The interactive version plays the same reviewed lesson.</Message>
      : <video controls preload="metadata" src={approvedUrl(media.url)} poster={approvedUrl(media.posterUrl)} onError={() => setFailed(true)}>
        {approvedUrl(media.captionsUrl) && <track kind="captions" src={approvedUrl(media.captionsUrl)} srcLang={language} label="Captions" default />}
      </video>}
    {interactive && <ActionLink href={interactive} secondary>Open the interactive version</ActionLink>}
    {media.narration === 'silent-captions' && <p>Silent explainer with captions and a transcript. Narration is not recorded.</p>}
  </div>
}

export function Courses({ api, id, userId }: { api: Api; id?: string; userId: string }) {
  const detail = useRemote<CourseDTO>(api, id ? `/courses/${id}` : null, { refreshOnFocus: true })
  const list = useRemote<{ items: CourseDTO[] }>(api, id ? null : '/courses')
  const enrollment = useRemote<{ items: { courseId: string; version: number }[] }>(api, id ? '/learner/enrollments' : null)
  const pinned = enrollment.data?.items.find((item) => item.courseId === id)?.version
  const changed = pinned !== undefined && detail.data !== undefined && detail.data.version !== pinned
  const pinnedCourse = useRemote<CourseDTO>(api, changed ? `/courses/${id}?version=${pinned}` : null)
  const course = changed ? pinnedCourse.data : detail.data
  const enrolled = course?.version !== undefined && pinned === course.version
  const progress = useRemote<StudyProgress>(api, enrolled ? `/learner/progress?courseId=${id}&version=${pinned}` : null)
  const offlineProgress = useOfflineProgress(api, userId, progress.reload)
  const proof = useRemote<EvidenceSummaryDTO>(api, id ? '/learner/evidence' : null)
  const action = useAction()
  const [lanes, setLanes] = useState<Record<string, string>>({})
  if (!id) return <><PageHeading title="Published courses" />
    {!list.data ? <LoadState error={list.error} retry={list.reload} label="Loading courses…" /> : list.data.items.length ?
      <div className="cx-grid cx-cards">{list.data.items.map((course) => <Panel key={course.id} title={course.title}>
        {course.demo && <Badge>DEMO</Badge>}<p>Version {course.version} · {course.modules.length} modules</p>
        <ActionLink href={`#/courses/${course.id}`}>Open course</ActionLink>
      </Panel>)}</div> : <Message>No course is published yet.</Message>}
    <ActionLink href="#/home" secondary>Open FLUX Learn</ActionLink></>
  if (!course) return <><PageHeading title="Course" /><LoadState error={detail.error ?? pinnedCourse.error}
    retry={changed ? pinnedCourse.reload : detail.reload} label="Loading published course…" />
    {changed && detail.data && pinnedCourse.error && <button className="cx-button cx-primary" onClick={enroll}>Move to the current edition</button>}
    {action.error && <Message error>{action.error}</Message>}</>
  const { title, version, modules, demo, provenance } = course
  function enroll() {
    if (!detail.data) return
    void action.run(async () => {
      await api('/learner/enrollments', { method: 'POST', body: { courseId: id, version: detail.data!.version, expectedVersion: pinned } })
      setLanes({})
      enrollment.reload()
    })
  }
  function saveLane(unitId: string, lane: string, resourceId?: string) {
    setLanes((state) => ({ ...state, [unitId]: lane }))
    if (!enrolled) return
    void action.run(() => offlineProgress.save({ courseId: id!, version, unitId, lane, resourceId }))
  }
  return <>
    <PageHeading section={`Course · Version ${version}${demo ? ' · DEMO' : ''}`} title={title}>{provenance}</PageHeading>
    {action.error && <Message error>{action.error}</Message>}
    {enrollment.error && <Message error>{enrollment.error}</Message>}
    {progress.error && <Message error>{progress.error}</Message>}
    {offlineProgress.count > 0 && <Message>{offlineProgress.count} study updates waiting to sync.</Message>}
    {offlineProgress.notice && <Message>{offlineProgress.notice}</Message>}
    {enrolled ? <Badge tone="good">Enrolled in version {version}</Badge>
      : <button className="cx-button cx-primary" disabled={action.busy || enrollment.pending || !!enrollment.error} onClick={enroll}>Enroll in this course</button>}
    {changed && <Panel title="A new edition is published"><p>Your current edition is pinned. Moving to version {detail.data?.version} keeps compatible lane preferences.</p>
      <button className="cx-button cx-secondary" onClick={enroll} disabled={action.busy}>Move to the new edition</button></Panel>}
    {modules.map((module) => <Panel key={module.id} title={module.title}>
      <Badge>{module.level}</Badge>
      <div className="cx-stack">{module.units.map((unit) => {
        const usable = unit.resources.filter((resource) => resource.status === 'published')
        const saved = progress.data?.items.find((item) => item.unitId === unit.id)
        const firstAttempt = progress.data?.checkpoints.find((item) => item.unitId === unit.id)
        const lane = lanes[unit.id] ?? saved?.lane ?? usable[0]?.lane ?? 'practice'
        const resources = usable.filter((resource) => resource.lane === lane)
        const alreadyProven = module.level !== 'applied' && module.level !== 'capstone' && unit.capabilityIds.length > 0
          && unit.capabilityIds.every((id) => proof.data?.provenCapabilityIds.includes(id))
        return <article key={unit.id} className="cx-unit">
          <h3>{unit.title}</h3>
          <p>{unit.effortMinutes} min · {unit.validation.replaceAll('_', ' ')}</p>
          {alreadyProven && <Badge tone="good">Already proven · practice optional</Badge>}
          {firstAttempt && <Badge>First checkpoint: {firstAttempt.result.correct}/{firstAttempt.result.total}</Badge>}
          <ul>{unit.objectives.map((objective) => <li key={objective}>{objective}</li>)}</ul>
          <div className="cx-actions" role="group" aria-label={`Learning lane for ${unit.title}`}>
            {['watch', 'read', 'explain', 'practice'].map((choice) => <button key={choice} aria-pressed={lane === choice} className="cx-button cx-secondary cx-small"
              disabled={action.busy} onClick={() => saveLane(unit.id, choice)}>{choice}</button>)}
          </div>
          {resources.length ? resources.map((resource) => <CommunityResource key={resource.id} api={api} enrolled={enrolled}
            placement={{ courseId: id, version, unitId: unit.id, resourceId: resource.id }}><div className="cx-resource">
            <h4>{resource.title}</h4><p>{resource.creatorName} · {resource.language} · {resource.minutes} min</p>
            {resource.notes && <p>{resource.notes.summary}</p>}
            {resource.media?.kind === 'youtube' && /^[\w-]{11}$/.test(resource.media.videoId ?? '') && <iframe
              title={resource.title} src={`https://www.youtube-nocookie.com/embed/${resource.media.videoId}`} loading="lazy" allowFullScreen />}
            {resource.media?.kind === 'mp4' && approvedUrl(resource.media.url) && <RenderedVideo media={resource.media} language={resource.language} />}
            {resource.media?.transcript && <details><summary>Transcript</summary><p>{resource.media.transcript}</p></details>}
            {approvedUrl(resource.canonicalUrl) && <a href={approvedUrl(resource.canonicalUrl)} onClick={() => saveLane(unit.id, lane, resource.id)}>
              {saved?.openedResourceIds.includes(resource.id) ? 'Reopen source' : 'Open source'}</a>}
          </div></CommunityResource>) : <p>There are no published resources in this lane.</p>}
          <div className="cx-actions">
            {approvedUrl(unit.practiceRoute ?? undefined) && <ActionLink href={unit.practiceRoute!} secondary>Open practice</ActionLink>}
            {unit.assessmentBlueprintIds.map((id) => <ActionLink key={id} href={`#/test/${id}`}>Assessment</ActionLink>)}
          </div>
          {enrolled && <StudyTools api={api} unit={unit} placement={{ courseId: id, version, unitId: unit.id }} onProgress={progress.reload} />}
        </article>
      })}</div>
    </Panel>)}
  </>
}
