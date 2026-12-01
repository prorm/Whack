import { lazy, Suspense, useState } from 'react'
import { TopicClipPlayer } from './TopicClips'
import { BeaconPractice } from './BeaconPractice'
import { BeaconAssignment } from './BeaconAssignment'
import type { Api, CapabilityDTO, CourseDTO, EvidenceSummaryDTO, RequirementDTO, RoleDTO, UnitLessonDTO } from '../platform/contract'
import { PublishedAiProvenance } from './AiReview'
import { ActionLink, Badge, LoadState, Message, PageHeading, Panel, paylane, paymentsTest, stamp, useAction, useRemote } from './shared'
import { StudyTools } from './StudyTools'
import { CommunityResource } from './Community'
import { useOfflineProgress } from './offlineProgress'
import { UnitReels } from '../../paylane/cuts'

const PublishedMotion = lazy(() => import('./Motion').then((module) => ({ default: module.PublishedMotion })))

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

/** Prediction practice from the reviewed lesson. Answers stay in this browser; nothing is graded, sent or awarded. */
function PredictFirst({ question, index }: { question: NonNullable<UnitLessonDTO['predictionQuestions']>[number]; index: number }) {
  const [picked, setPicked] = useState<number | null>(null)
  return <div className="cx-predict" role="group" aria-label={`Prediction ${index + 1}`}>
    <p><strong>Predict first.</strong> {question.prompt}</p>
    <div className="cx-actions">{question.choices.map((choice, i) => <button key={i} type="button" className="cx-button cx-secondary cx-small"
      aria-pressed={picked === i} onClick={() => setPicked(i)}>{choice}</button>)}</div>
    {picked !== null && <Message>{picked === question.answerIndex ? 'That matches the reviewed answer. ' : `The reviewed answer is "${question.choices[question.answerIndex]}". `}{question.explanation}</Message>}
  </div>
}

function UnitLesson({ lesson, open }: { lesson: UnitLessonDTO; open: boolean }) {
  return <details className="cx-lesson" open={open}>
    <summary>Read the lesson</summary>
    {lesson.workplaceContext && <p className="cx-lesson-context"><strong>At work.</strong> {lesson.workplaceContext}</p>}
    {lesson.explanation && <><h4>The idea</h4><p className="cx-prose">{lesson.explanation}</p></>}
    {lesson.workedExample && <><h4>Worked example</h4><p className="cx-prose">{lesson.workedExample}</p></>}
    {lesson.misconceptions?.length ? <><h4>Watch out for</h4><ul>{lesson.misconceptions.map((item) => <li key={item.id}>
      <strong>{item.text}</strong>{item.correction && <> {item.correction}</>}</li>)}</ul></> : null}
    {lesson.predictionQuestions?.map((question, index) => <PredictFirst key={index} question={question} index={index} />)}
    {lesson.successCriteria?.length ? <><h4>You can do this when</h4><ul>{lesson.successCriteria.map((item) => <li key={item}>{item}</li>)}</ul></> : null}
    <p className="cx-note">Learning material only. Practice here never counts as evidence.</p>
  </details>
}

type MentorReply = { kind: string; mode: string; model?: string | null; answer: string; workedExample?: string; followUpQuestion?: string
  recommendedActivity?: string; escalateToMentor?: boolean; citations?: { field: string; index: number; text?: string }[]; notice?: string; aiStatus?: string }
const mentorMode: Record<string, string> = { live: 'Live AI mentor', cached: 'Cached AI reply (same question asked before)', fixture: 'Synthetic fixture, not a model', deterministic: 'Rule-based reply from the published unit (no AI)' }

/** Learner-facing mentor. The server answers only from this published unit; replies never grade, award or reveal assessments. */
function MentorPanel({ api, courseId, version, unitId }: { api: Api; courseId: string; version: number; unitId: string }) {
  const [question, setQuestion] = useState('')
  const [reply, setReply] = useState<MentorReply | null>(null)
  const action = useAction()
  function ask() {
    if (!question.trim()) return
    void action.run(async () => setReply(await api<MentorReply>('/coach/ask', { method: 'POST', body: { courseId, version, unitId, question } })))
  }
  return <details className="cx-mentor">
    <summary>Ask the mentor about this unit</summary>
    <label className="cx-field"><span>Describe what you think, or where you are stuck</span>
      <textarea rows={3} maxLength={600} value={question} onChange={(event) => setQuestion(event.target.value)}
        placeholder="For example: if the webhook is retried with the same event ID, isn't that a second payment?" /></label>
    <button type="button" className="cx-button cx-primary cx-small" disabled={action.busy || !question.trim()} onClick={ask}>{action.busy ? 'Thinking…' : 'Ask'}</button>
    {action.error && <Message error>{action.error}</Message>}
    {reply && <div className="cx-mentor-reply" aria-live="polite">
      <div className="cx-tags"><Badge tone={reply.mode === 'live' || reply.mode === 'cached' ? 'info' : 'warn'}>{mentorMode[reply.mode] ?? reply.mode}</Badge>
        {reply.model && <Badge>{reply.model}</Badge>}{reply.escalateToMentor && <Badge tone="warn">Needs a human mentor</Badge>}</div>
      <p className="cx-prose">{reply.answer}</p>
      {reply.workedExample && <><h4>A new worked example</h4><p className="cx-prose">{reply.workedExample}</p></>}
      {reply.followUpQuestion && <p><strong>Check yourself:</strong> {reply.followUpQuestion}</p>}
      {reply.recommendedActivity && <p><strong>Suggested next:</strong> {reply.recommendedActivity === 'workplace' ? 'the workplace ticket' : reply.recommendedActivity === 'checkpoint' ? 'the unit checkpoint' : `the ${reply.recommendedActivity} lane`}</p>}
      {reply.citations?.length ? <details><summary>Grounded in {reply.citations.length} reviewed passage{reply.citations.length === 1 ? '' : 's'}</summary>
        <ul>{reply.citations.map((item, index) => <li key={index}><code>{item.field}[{item.index}]</code> {item.text}</li>)}</ul></details> : null}
      <p className="cx-note">{reply.notice ?? 'Practice help only. It does not grade or award anything.'}</p>
    </div>}
  </details>
}

export function Learner({ api }: { api: Api }) {
  const status = useRemote<Dashboard>(api, '/learner/dashboard')
  const invitations = useRemote<{ items: { id: string; companyName: string; proposedAt: string; message: string }[] }>(api, '/learner/invitations')
  const [deliveries, setDeliveries] = useState(2)
  const data = status.data
  const work = data?.workplace.find((item) => item.roleId === paylane)
  const target = data?.roles.find((item) => item.id === paylane)
  const proof = data?.evidence.provenCapabilityIds
  const dayOneProof = data?.evidence.receipts.find((receipt) => receipt.assessmentId === paymentsTest)?.passed === true
  const next = dayOneProof
    ? { title: 'Open Proof Passport', href: '#/passport', detail: 'Inspect the capabilities you demonstrated and see where your mentor review stands.' }
    : work?.stage === 'done'
      ? { title: 'Take the unseen assessment', href: `#/test/${paymentsTest}`, detail: 'You completed the Day 1 refund ticket. Use an unseen case to show what you can do independently.' }
      : target
        ? { title: work ? 'Resume Day 1 ticket' : 'Start Day 1 ticket', href: `#/workplace/${paylane}`, detail: 'Investigate why a refund was accepted after the available balance should have been exhausted.' }
        : { title: data?.roles.length ? 'Choose a role in Career GPS' : 'Open Learn', href: data?.roles.length ? '#/gps' : '#/home', detail: data?.roles.length ? 'Find a published role and see which requirements your existing evidence covers.' : 'Start with an existing practice lesson while a published role becomes available.' }
  return <>
    <PageHeading title="Build the skills your next role needs">
      Practise on a workplace ticket, then prove your skills on an unseen assessment.
    </PageHeading>
    {!data ? <LoadState error={status.error} retry={status.reload} label="Loading your next action…" /> : <>
      <div className="cx-grid cx-learner-next">
        <Panel title="Your next action" className="cx-next-ticket">
          {target && <p className="cx-target-role">{target.companyName} · {target.title}</p>}
          <p>{next.detail}</p>
          <div className="cx-actions"><ActionLink href={next.href}>{next.title}</ActionLink>
            {target && <ActionLink href={`#/gps/${target.id}`} secondary>View Career GPS</ActionLink>}</div>
        </Panel>
        <Panel title="Your evidence" className="cx-next-evidence">
          <dl className="cx-proof-counts">
            <div><dt>Capabilities evidenced</dt><dd>{proof?.length ?? 0}</dd></div>
            <div><dt>Attempts awaiting review</dt><dd>{data.evidence.reviewPending}</dd></div>
          </dl>
          {proof?.length ? <ActionLink href="#/passport" secondary>View evidence details</ActionLink> : <p>Practice prepares you for an unseen assessment. Your assessed work will appear here.</p>}
        </Panel>
      </div>
      <Panel title="Why the first ticket matters">
        <details className="cx-learner-example"><summary>Explore how a ₹499 payment gets charged twice</summary>
          <p>A payment succeeded. The reply got lost, so the client sent the same event again.</p>
          <label className="cx-field">Deliveries of the same event
            <input type="range" min={1} max={5} value={deliveries} onChange={(e) => setDeliveries(+e.target.value)} />
          </label>
          <dl className="cx-data"><div><dt>Without deduplication</dt><dd>₹{(499 * deliveries).toLocaleString('en-IN')}</dd></div>
            <div><dt>With event ID deduplication</dt><dd>₹499</dd></div></dl>
            <ActionLink href="#/motion/explainer-duplicate-charge" secondary>Open the animated explanation</ActionLink>
        </details>
      </Panel>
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
  const byCapability = new Map(data.requirements.map((item) => [item.capabilityId ?? item.id, item]))
  const categories = [
    { id: 'missing', label: 'Study next', tone: 'info' },
    { id: 'proven', label: 'Already evidenced', tone: 'good' },
    { id: 'awaiting_validation', label: 'Awaiting validation', tone: 'warn' },
    { id: 'supervised', label: 'Supervised practice', tone: 'warn' },
  ] as const
  return <>
    <PageHeading section={`Career GPS · ${data.role.companyName}`} title={data.role.title}>Role version {data.role.version}</PageHeading>
    <div className="cx-grid cx-learner-next">
      <Panel title="Your pathway">
        <div className="cx-path-stats">
          {data.remainingMinutes > 0 && <Badge tone="info">{data.remainingMinutes} min of published study</Badge>}
          <Badge tone="good">{[...byCapability.values()].filter((item) => item.evidenceStatus === 'proven').length} evidenced</Badge>
        </div>
        {data.role.courseId && <div className="cx-path-action"><ActionLink href={`#/courses/${data.role.courseId}`}>Open published course</ActionLink></div>}
        {categories.map((group) => {
          const items = [...byCapability.values()].filter((item) => item.evidenceStatus === group.id)
          return items.length > 0 && <section className="cx-path-group" key={group.id}>
            <h3>{group.label} <Badge tone={group.tone}>{items.length}</Badge></h3>
            <ul className="cx-list">{items.map((item) => <li key={item.id}>
              <span>{names.get(item.capabilityId ?? '') ?? item.quote}</span>
              {group.id === 'missing' && item.diagnosticBlueprintId && <ActionLink href={`#/test/${item.diagnosticBlueprintId}`} secondary>Prove prior skill</ActionLink>}
            </li>)}</ul>
          </section>
        })}
        {byCapability.size === 0 && <p>This role has no published skill requirements.</p>}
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
  </div>
}

const unitAnchor = (id: string) => `cx-unit-${id}`
function navigateUnit(id: string) {
  const element = document.getElementById(unitAnchor(id))
  if (!element) return
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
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
  const proven = new Set(proof.data?.provenCapabilityIds)
  const optional = (unit: CourseDTO['modules'][number]['units'][number], level: CourseDTO['modules'][number]['level']) =>
    level !== 'applied' && level !== 'capstone' && unit.capabilityIds.length > 0 && unit.capabilityIds.every((id) => proven.has(id))
  const units = modules.flatMap((module) => module.units)
  const remaining = modules.flatMap((module) => module.units.filter((unit) => !optional(unit, module.level)
    && !progress.data?.checkpoints.some((item) => item.unitId === unit.id && item.result.correct === item.result.total)))
  const previous = remaining.find((unit) => progress.data?.items.some((item) => item.unitId === unit.id))
  const suggested = previous ?? remaining[0]
  const hasReviewedContent = units.some((unit) => unit.reviewedAi?.outline || unit.reviewedAi?.checkpoint || unit.reviewedAi?.motion?.length)
  const titleByUnit = new Map(units.map((unit) => [unit.id, unit.title]))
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
    <PageHeading section={`Course · Version ${version}${demo ? ' · DEMO' : ''}`} title={title}>
      {hasReviewedContent ? 'Study plan based on confirmed work requirements with human-approved learning materials.' :
        provenance === 'deterministic_backward_design' ? 'Study plan based on confirmed work requirements and linked assessments.' : provenance}
    </PageHeading>
    {action.error && <Message error>{action.error}</Message>}
    {enrollment.error && <Message error>{enrollment.error}</Message>}
    {progress.error && <Message error>{progress.error}</Message>}
    {offlineProgress.count > 0 && <Message>{offlineProgress.count} study updates waiting to sync.</Message>}
    {offlineProgress.notice && <Message>{offlineProgress.notice}</Message>}
    <section className="cx-course-launch" aria-label="Course overview">
      <div className="cx-tags">
        <Badge>{units.length} units · {units.reduce((sum, unit) => sum + unit.effortMinutes, 0)} min</Badge>
        {enrolled && <Badge tone="good">Enrolled in version {version}</Badge>}
        {hasReviewedContent && <Badge tone="info">Includes human-approved AI materials</Badge>}
      </div>
      <div className="cx-actions">
        {!enrolled && <button className="cx-button cx-primary" disabled={action.busy || enrollment.pending || !!enrollment.error} onClick={enroll}>Enroll in this course</button>}
        {suggested && <button className={`cx-button ${enrolled ? 'cx-primary' : 'cx-secondary'}`} onClick={() => navigateUnit(suggested.id)}>
          {previous ? 'Continue' : 'Start with'} {suggested.title}
        </button>}
      </div>
      {course.aiPlan && <details className="cx-course-plan"><summary>How this course is planned</summary>
        <p>{course.aiPlan.summary}</p>
        <ol>{course.aiPlan.modules.map((module) => <li key={module.title}><strong>{module.title}</strong> · {module.purpose}</li>)}</ol>
        {course.aiPlan.foundationalConcepts.length > 0 && <><h4>Foundations</h4><ul>{course.aiPlan.foundationalConcepts.map((item) => <li key={item}>{item}</li>)}</ul></>}
        {course.aiPlan.provenance && <PublishedAiProvenance label="Curriculum plan" value={course.aiPlan.provenance} />}
      </details>}
      <details className="cx-course-outline"><summary>Browse course outline</summary>
        <ul>{modules.map((module) => <li key={module.id}><strong>{module.title}</strong><ul>
          {module.units.map((unit) => <li key={unit.id}><button type="button" onClick={() => navigateUnit(unit.id)}>{unit.title}</button></li>)}
        </ul></li>)}</ul>
      </details>
    </section>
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
        const explainers = (unit.reviewedAi?.motion ?? []).filter(({ spec }) => spec && typeof spec === 'object' && 'kind' in spec && spec.kind === 'explainer')
        const alreadyProven = optional(unit, module.level)
        const prerequisites = unit.prerequisiteIds.map((id) => titleByUnit.get(id)).filter(Boolean)
        const beaconPractice = course.roleId === 'role-beacon-observability' && unit.capabilityIds.includes('obs-prom-rate')
        const beaconAssignment = Boolean(course.assignment && module.level === 'capstone')
        return <article key={unit.id} id={unitAnchor(unit.id)} tabIndex={-1} className="cx-unit">
          <div className="cx-unit-heading"><h3>{unit.title}</h3><span>{unit.effortMinutes} min</span></div>
          <div className="cx-tags">
            <Badge tone={unit.validation === 'validated' ? 'info' : 'warn'}>{unit.validation === 'validated' ? 'Assessment available' : unit.validation === 'supervised' ? 'Supervised practice' : 'Learning only · awaiting validation'}</Badge>
            {alreadyProven && <Badge tone="good">Already proven · practice optional</Badge>}
            {firstAttempt && <Badge>First checkpoint: {firstAttempt.result.correct}/{firstAttempt.result.total}</Badge>}
          </div>
          {prerequisites.length > 0 && <p className="cx-unit-requires">Builds on {prerequisites.join(', ')}</p>}
          <ul>{unit.objectives.map((objective) => <li key={objective}>{objective}</li>)}</ul>
          {unit.lesson && <UnitLesson lesson={unit.lesson} open={lane === 'read'} />}
          {unit.applicationTask && <p><strong>Work task</strong> {unit.applicationTask}</p>}
          {enrolled && <MentorPanel api={api} courseId={id!} version={version} unitId={unit.id} />}
          {!unit.lesson && unit.misconceptions?.length ? <details><summary>Common misconceptions</summary><ul>
            {unit.misconceptions.map((item) => <li key={item}>{item}</li>)}
          </ul></details> : null}
          {unit.reviewedAi?.outline && <PublishedAiProvenance label="Learning objectives" value={unit.reviewedAi.outline} />}
          {unit.reviewedAi?.checkpoint && <PublishedAiProvenance label="Recall checkpoint" value={unit.reviewedAi.checkpoint} />}
          <div className="cx-actions" role="group" aria-label={`Learning lane for ${unit.title}`}>
            {['watch', 'read', 'explain', 'practice'].map((choice) => <button key={choice} aria-pressed={lane === choice} className="cx-button cx-secondary cx-small"
              disabled={action.busy} onClick={() => saveLane(unit.id, choice)}>{choice}</button>)}
          </div>
          {lane === 'practice' && beaconPractice && (enrolled
            ? <BeaconPractice key={`${id}:${version}:${unit.id}`} api={api} placement={{ courseId: id, version, unitId: unit.id }} />
            : <Message>Enroll in this edition to check the practice incident.</Message>)}
          {lane === 'practice' && beaconAssignment && (enrolled
            ? <BeaconAssignment api={api} placement={{ courseId: id, version, unitId: unit.id }} />
            : <Message>Enroll in this edition to submit the assignment.</Message>)}
          {lane === 'explain' && explainers.length ? <Suspense fallback={<Message>Loading interactive explanations…</Message>}>
            {explainers.map((artifact) => <PublishedMotion artifact={artifact} courseVersion={version} key={artifact.provenance.artifactHash} />)}
          </Suspense> : null}
          {resources.length ? resources.map((resource) => <CommunityResource key={resource.id} api={api} enrolled={enrolled}
            placement={{ courseId: id, version, unitId: unit.id, resourceId: resource.id }}><div className="cx-resource">
            <h4>{resource.title}</h4><p>{resource.creatorName} · {resource.language} · {resource.minutes} min</p>
            {resource.notes && <p>{resource.notes.summary}</p>}
            {resource.media?.kind === 'youtube' && /^[\w-]{11}$/.test(resource.media.videoId ?? '') && <iframe
              title={resource.title} src={`https://www.youtube-nocookie.com/embed/${resource.media.videoId}`} loading="lazy" allowFullScreen />}
            {resource.media?.kind === 'mp4' && approvedUrl(resource.media.url) && <RenderedVideo media={resource.media} language={resource.language} />}
            {resource.media?.kind === 'topic-clip' && <TopicClipPlayer resource={resource} enrolled={enrolled}
              placement={{ courseId: id, courseVersion: version, unitId: unit.id }} onPlay={() => {
                if (!saved?.openedResourceIds.includes(resource.id)) saveLane(unit.id, lane, resource.id)
              }} />}
            {resource.media?.transcript && <details><summary>Transcript</summary><p>{resource.media.transcript}</p></details>}
            {approvedUrl(resource.canonicalUrl) && !(resource.media?.kind === 'topic-clip' && resource.canonicalUrl === '#/home') &&
              <a href={approvedUrl(resource.canonicalUrl)} onClick={() => saveLane(unit.id, lane, resource.id)}>
              {saved?.openedResourceIds.includes(resource.id) ? 'Reopen source' : 'Open source'}</a>}
            {resource.provenance && <details><summary>Source details</summary><p>{resource.provenance}</p></details>}
          </div></CommunityResource>) : !(lane === 'explain' && explainers.length) && !(lane === 'read' && unit.lesson) &&
            !(lane === 'practice' && (beaconPractice || beaconAssignment)) && <p>There are no published resources in this lane.</p>}
          <div className="cx-actions">
            {approvedUrl(unit.practiceRoute ?? undefined) && <ActionLink href={unit.practiceRoute!} secondary>Open practice</ActionLink>}
            {unit.assessmentBlueprintIds.map((id) => <ActionLink key={id} href={`#/test/${id}`}>Assessment</ActionLink>)}
          </div>
          {enrolled && <UnitReels capabilityIds={unit.capabilityIds} studied={!!saved} />}
          {enrolled && <StudyTools api={api} unit={unit} placement={{ courseId: id, version, unitId: unit.id }} onProgress={progress.reload} />}
        </article>
      })}</div>
    </Panel>)}
  </>
}
