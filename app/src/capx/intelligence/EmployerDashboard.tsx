import { useState } from 'react';
import { redactKnownPatterns } from '../../../../scripts/capx/intelligence/redaction.mjs';
import { CapabilityGraph } from './CapabilityGraph';
import { RoleAssessments, RoleCandidates, RoleComparison, RoleVersions } from './RolePanels';
import { SemanticReview } from './SemanticReview';
import type { SemanticRequirement } from './SemanticReview';
import { SourceXray } from './SourceXray';
import type { PriorityEdits } from './SourceXray';
import { WorkProfileEditor } from './WorkProfileEditor';
import type { WorkProfileInput } from './WorkProfileEditor';
import type { Capability, IntelligenceProps, Page, Requirement, Role, RoleComparisonData } from './types';
import { itemsOf } from './types';
import { errorText, readable } from './format';
import { Badge, Empty, Feedback, Icon, SectionHeading, Skeleton } from './ui';
import { useRequest } from './useRequest';

const views = [
  { id: 'compiler', title: 'Work Compiler', icon: 'work' },
  { id: 'compare', title: 'Compare roles', icon: 'branch' },
  { id: 'assessments', title: 'Assessments', icon: 'shield' },
  { id: 'candidates', title: 'Candidates', icon: 'users' },
  { id: 'versions', title: 'Stack drift', icon: 'clock' },
] as const;

type View = typeof views[number]['id'];
type Editor = 'new' | 'edit' | 'clone';
type Notice = { message: string; error?: boolean };

export function EmployerDashboard({ session, api, navigate, routeParams }: IntelligenceProps) {
  const [refresh, setRefresh] = useState(0);
  const [selectedRoleId, setSelectedRoleId] = useState(routeParams?.roleId ?? '');
  const [view, setView] = useState<View>('compiler');
  const [editor, setEditor] = useState<Editor>();
  const [selectedId, setSelectedId] = useState<string>();
  const [reviewing, setReviewing] = useState(false);
  const [reviewComment, setReviewComment] = useState('');
  const [priorityEdits, setPriorityEdits] = useState<PriorityEdits>({});
  const [semanticChoices, setSemanticChoices] = useState<{ key: string; items: SemanticRequirement[] }>();
  const [lastMutation, setLastMutation] = useState<Role>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const results = useRequest<Page<Role>>(api, '/employer/roles', refresh);
  const registry = useRequest<Page<Capability>>(api, '/capabilities');
  const roles = itemsOf(results.data);
  const currentId = selectedRoleId || roles.find(role => role.id === 'role-paylane-backend')?.id || roles[0]?.id;
  const rolePath = currentId ? `/employer/roles/${encodeURIComponent(currentId)}` : null;
  const detail = useRequest<Role>(api, rolePath, refresh);
  const comparison = useRequest<RoleComparisonData>(api, rolePath ? rolePath + '/compare' : null, refresh);
  const capabilities = new Map((registry.data ? itemsOf(registry.data) : comparison.data?.capabilities ?? []).map(cap => [cap.id, cap]));
  const optimistic = lastMutation?.id === currentId ? lastMutation : undefined;
  const displayed = optimistic && (!detail.data || detail.loading || optimistic.version > detail.data.version) ? optimistic : detail.data;
  const projection = comparison.data?.roles.find(candidate => candidate.roleId === displayed?.id);
  const role = displayed && projection ? { ...displayed, sharedFoundationIds: projection.sharedFoundationIds, branchIds: projection.branchIds } : displayed;
  const roleKey = role ? `${role.id}:${role.version}` : '';
  const selectedSemantic = semanticChoices?.key === roleKey ? semanticChoices.items : [];

  function switchRole(id: string) {
    setSelectedRoleId(id);
    setEditor(undefined);
    setSelectedId(undefined);
    setReviewing(false);
    setPriorityEdits({});
    setSemanticChoices(undefined);
    setNotice(undefined);
  }

  async function mutate<T>(path: string, body: unknown, onDone: (result: T) => void) {
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await api<T>(path, { method: 'POST', body });
      onDone(result);
      setRefresh(value => value + 1);
    } catch (error) {
      setNotice({ message: errorText(error), error: true });
    } finally {
      setBusy(false);
    }
  }

  function receiveRole(result: Role, message: string, clearSelection = false) {
    setLastMutation(result);
    setSelectedRoleId(result.id);
    setEditor(undefined);
    setReviewing(false);
    setReviewComment('');
    setPriorityEdits({});
    setSemanticChoices(undefined);
    if (clearSelection) setSelectedId(undefined);
    setNotice({ message });
  }

  function save(input: WorkProfileInput) {
    if (editor !== 'edit' || !role || !rolePath) {
      void mutate<Role>('/employer/roles', input, result => {
        receiveRole(result, 'Work profile draft created.', true);
        setView('compiler');
      });
      return;
    }
    void mutate<Role>(`${rolePath}/update`, { ...input, expectedVersion: role.version }, result => {
      receiveRole(result, result.version === role.version ? 'The work profile is already up to date.' : 'Work profile saved and compiled as a new version.', true);
      setView('compiler');
    });
  }

  function editRequirement(requirement: Requirement, change: Partial<PriorityEdits[string]>) {
    setPriorityEdits(old => ({
      ...old,
      [requirement.id]: { ...(old[requirement.id] ?? { priority: requirement.priority, level: requirement.level }), ...change },
    }));
  }

  function update(body: Record<string, unknown>, message: string) {
    if (!role || !rolePath) return;
    void mutate<Role>(`${rolePath}/update`, { ...body, expectedVersion: role.version }, result => {
      receiveRole(result, result.version === role.version ? 'This change is already part of the current version.' : message);
      const firstNewNode = result.capabilityIds.find(id => !role.capabilityIds.includes(id));
      if (firstNewNode) setSelectedId(firstNewNode);
    });
  }

  return <section className="capx-intel ci-workspace" aria-labelledby="capx-intel-employer-heading">
    <header className="ci-workspace-header">
      <div>
        <h1 id="capx-intel-employer-heading">Employer Command Center</h1>
        <p>Compile the work, review what it requires, and see where candidates have evidence.</p>
      </div>
      <div className="ci-actions">
        {session.demo && <Badge>Fictional demo</Badge>}
        <button className="ci-primary" type="button" disabled={busy} onClick={() => setEditor('new')}><Icon name="plus" size={17} />New work profile</button>
      </div>
    </header>

    <div className="ci-role-bar">
      <label><Icon name="work" size={19} /><span>Role</span><select aria-label="Work profile role" value={currentId ?? ''} onChange={event => switchRole(event.target.value)} disabled={busy || !roles.length}>
        {!roles.length && <option value={currentId ?? ''}>{results.loading ? 'Loading roles…' : 'No work profiles'}</option>}
        {optimistic && !roles.some(candidate => candidate.id === optimistic.id) && <option value={optimistic.id}>{optimistic.companyName} · {optimistic.title}</option>}
        {roles.map(candidate => <option value={candidate.id} key={candidate.id}>{candidate.companyName} · {candidate.title}</option>)}
      </select></label>
      {role && <div className="ci-actions"><span className="ci-data">v{role.version}</span><Badge tone={role.status === 'published' ? 'mint' : role.status === 'confirmed' ? 'blue' : 'amber'}>{readable(role.status)}</Badge></div>}
      {role && <div className="ci-actions ci-role-controls">
        <button type="button" className="ci-plain" disabled={busy} onClick={() => setEditor('edit')}>Edit profile</button>
        <button type="button" className="ci-plain" disabled={busy} onClick={() => setEditor('clone')}>Clone</button>
      </div>}
    </div>
    <nav className="ci-nav" aria-label="Employer tools">{views.map(item => <button type="button" key={item.id} aria-current={view === item.id ? 'page' : undefined}
      onClick={() => { setView(item.id); setEditor(undefined); setNotice(undefined); }}><Icon name={item.icon} size={17} />{item.title}</button>)}</nav>
    {notice && <Feedback error={notice.error}>{notice.message}</Feedback>}
    {Boolean(results.error) && <Feedback error>{errorText(results.error)} <button className="ci-plain" type="button" onClick={() => setRefresh(old => old + 1)}>Retry</button></Feedback>}
    {editor ? <WorkProfileEditor api={api} key={`${editor}-${role?.id ?? 'new'}`} role={editor === 'new' ? undefined : role} cloning={editor === 'clone'}
      organizations={session.orgIds} onSave={save} onClose={() => { setEditor(undefined); setNotice(undefined); }} saving={busy} />
      : !role ? (detail.loading || results.loading ? <Skeleton /> : detail.error ? <Feedback error>{errorText(detail.error)}</Feedback>
        : <Empty title="No work profile selected">Create a work profile to map the requirements of a role.</Empty>)
        : <>
          {view === 'compiler' && <>
            <section className="ci-region" aria-label="Work compiler and source evidence">
              <SectionHeading title={role.title} detail={role.companyName}>
                {role.status === 'draft' && <button type="button" className={role.requirements.length ? 'ci-secondary' : 'ci-primary'} disabled={busy} onClick={() => {
                  if (rolePath) void mutate<Role>(`${rolePath}/compile`, { expectedVersion: role.version }, result => receiveRole(result, 'Work profile compiled.', true));
                }}><Icon name="pipeline" size={16} />{busy ? 'Working…' : 'Compile profile'}</button>}
                {role.status === 'draft' && role.requirements.length > 0 && <button type="button" className="ci-primary" disabled={busy} aria-expanded={reviewing}
                  onClick={() => setReviewing(old => !old)}><Icon name="check" size={16} />{reviewing ? 'Close review' : 'Review requirements'}</button>}
                {role.status === 'confirmed' && <button type="button" className="ci-primary" disabled={busy} onClick={() => {
                  if (rolePath) void mutate<{ course: { id: string } | null; pipeline: { status: string } }>(`${rolePath}/generate`, { expectedVersion: role.version }, result => {
                    const message = result.pipeline.status === 'review' ? 'Curriculum materials are ready for review in the Admin pipeline.'
                      : result.pipeline.status === 'queued' ? 'Curriculum queued. Continue in the Admin pipeline.'
                        : `The curriculum pipeline is ${readable(result.pipeline.status).toLowerCase()}.`;
                    setNotice({ message });
                  });
                }}><Icon name="layers" size={17} />{busy ? 'Working…' : 'Stage curriculum'}</button>}
                {role.status === 'published' && role.courseId && <button type="button" className="ci-secondary"
                  onClick={() => navigate(`#/courses/${encodeURIComponent(role.courseId!)}`)}>Open course<Icon name="arrow" size={16} /></button>}
              </SectionHeading>
              <div className="ci-summary-line" aria-label="Compiler summary">
                <span><strong>{role.requirements.length}</strong> requirements</span>
                <span><strong>{role.sharedFoundationIds.length}</strong> shared capabilities</span>
                <span><strong>{role.awaitingValidation.length}</strong> awaiting validation</span>
                {Number.isFinite(role.latencyMs) && <span className="ci-timing">Compiled in {Math.round(role.latencyMs!)} ms</span>}
              </div>
              {Boolean(registry.error) && capabilities.size === 0 && <Feedback error>Registry labels are unavailable. {errorText(registry.error)}</Feedback>}
              <SourceXray role={role} capabilities={capabilities} selectedId={selectedId} onSelect={setSelectedId} reviewing={reviewing}
                priorityEdits={priorityEdits} onPriority={(requirement, priority) => editRequirement(requirement, { priority })}
                onLevel={(requirement, level) => editRequirement(requirement, { level })} />
              {role.status === 'draft' && role.requirements.length > 0 && <SemanticReview key={roleKey} api={api} role={role} capabilities={capabilities} selected={selectedSemantic}
                onSelect={items => setSemanticChoices({ key: roleKey, items })} />}
              {reviewing && <form className="ci-confirm" onSubmit={event => {
                event.preventDefault();
                if (!rolePath) return;
                const requirements = Object.entries(priorityEdits).map(([id, edit]) => ({ id, ...edit }));
                void mutate<Role>(`${rolePath}/confirm`, { expectedVersion: role.version, ...(reviewComment.trim() ? { comment: redactKnownPatterns(reviewComment.trim()).sourceText } : {}), requirements,
                  ...(selectedSemantic.length ? { semanticRequirements: selectedSemantic } : {}) },
                  result => receiveRole(result, 'Requirements confirmed. You can stage the curriculum for review.'));
              }}>
                <label>Review note<input value={reviewComment} onChange={event => setReviewComment(event.target.value)} maxLength={500} placeholder="Record why this version is ready" /></label>
                <button type="submit" className="ci-primary" disabled={busy} aria-label="Confirm reviewed requirements">{busy ? 'Confirming…' : 'Confirm requirements'}{selectedSemantic.length ? ` (+${selectedSemantic.length} proposals)` : ''}</button>
              </form>}
            </section>
            <section className="ci-region ci-map" aria-label="Capability map">
              <SectionHeading title="Capability map" detail="Inspect dependencies and see what still needs validation." />
              <CapabilityGraph role={role} capabilities={capabilities} selectedId={selectedId} onSelect={setSelectedId} changedIds={optimistic?.version === role.version ? optimistic?.diff?.addedIds : undefined} />
            </section>
          </>}
          {view === 'compare' && <RoleComparison role={role} capabilities={capabilities} comparison={comparison} />}
          {view === 'assessments' && <RoleAssessments api={api} role={role} capabilities={capabilities} refresh={refresh} />}
          {view === 'candidates' && <RoleCandidates key={`${role.id}-${role.version}`} api={api} role={role} capabilities={capabilities} refresh={refresh} />}
          {view === 'versions' && <RoleVersions api={api} role={role} capabilities={capabilities} refresh={refresh} busy={busy} update={update} navigate={navigate} />}
        </>}
  </section>;
}

export const EmployerCompiler = EmployerDashboard;
