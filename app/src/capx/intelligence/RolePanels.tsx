import { useState } from 'react';
import type { Api, AssessmentPreview, Candidate, Capability, Page, Role, RoleComparisonData, RoleDiff } from './types';
import { itemsOf } from './types';
import { errorText, readable, safeHref } from './format';
import { Badge, Empty, Feedback, Icon, SectionHeading, Skeleton } from './ui';
import { useRequest } from './useRequest';

type Lookup = Map<string, Capability>;
const names = (ids: string[], capabilities: Lookup) => ids.map(id => capabilities.get(id)?.title ?? readable(id));

export function RoleVersions({ api, role, capabilities, refresh, busy, update, navigate }: {
  api: Api; role: Role; capabilities: Lookup; refresh: number; busy: boolean;
  update: (input: Record<string, unknown>, message: string) => void;
  navigate: (hash: string) => void;
}) {
  const rolePath = `/employer/roles/${encodeURIComponent(role.id)}`;
  const diff = useRequest<RoleDiff>(api, role.version > 1 ? `${rolePath}/diff` : null, refresh);
  const previousSource = useRequest<Page<Pick<Role, 'version' | 'status' | 'title'>>>(api, `${rolePath}/versions`, refresh);
  const versions = itemsOf(previousSource.data);
  const latestChange = diff.data;
  const practiceRoute = latestChange?.practiceRoute && safeHref(latestChange.practiceRoute);
  const hasDock = /\b(?:docker|containers?)\b/i.test(role.jobDescription ?? '') && /\bCI\s*\/\s*CD\b/i.test(role.jobDescription ?? '');
  const diffGroups = latestChange && [
    { title: 'Added', ids: latestChange.addedIds, tone: 'mint' as const },
    { title: 'Removed', ids: latestChange.removedIds, tone: 'red' as const },
    { title: 'Changed', ids: latestChange.changedIds, tone: 'blue' as const },
    { title: 'Unchanged', ids: latestChange.unchangedIds, tone: 'neutral' as const },
  ];

  return <section className="ci-region">
    <SectionHeading title="Stack drift" detail="See which requirements and learning units change when your team updates its stack.">
      <button type="button" className="ci-secondary" disabled={busy || hasDock} onClick={() => update({ appendDockerCi: true }, 'Docker and CI/CD added in a new version.')}>
        <Icon name="plus" size={16} />{hasDock ? 'Docker and CI/CD already in scope' : 'Add Docker + CI/CD'}
      </button>
    </SectionHeading>
    {diff.loading && <Skeleton />}
    {Boolean(diff.error) && <Feedback error>{errorText(diff.error)}</Feedback>}
    {!latestChange && !diff.loading && !diff.error && <Empty title="No version changes yet">The first edit creates a comparison here. Historical evidence stays with the version that issued it.</Empty>}
    {diffGroups && latestChange && <div className="ci-diff">
      <div className="ci-diff-meta"><strong>Version {latestChange.fromVersion} <Icon name="arrow" size={16} /> {latestChange.toVersion}</strong>
        <span>{latestChange.affectedUnitIds.length} affected {latestChange.affectedUnitIds.length === 1 ? 'unit' : 'units'}{typeof latestChange.effortMinutes === 'number' && ` · ${latestChange.effortMinutes} min of learning`}</span>
      </div>
      <div className="ci-diff-grid">{diffGroups.map(group => <section key={group.title}><h3><Badge tone={group.tone}>{group.title} · {group.ids.length}</Badge></h3>
        {group.ids.length ? <ul>{names(group.ids, capabilities).map((label, index) => <li key={group.ids[index]}>{label}</li>)}</ul> : <p>None</p>}
      </section>)}</div>
      {latestChange.awaitingValidation.length > 0 && <p className="ci-inline-note">Awaiting validation · {latestChange.awaitingValidation.join(', ')}</p>}
      {latestChange.affectedUnitIds.length > 0 && <details className="ci-redactions"><summary>Affected unit IDs</summary><ul>{latestChange.affectedUnitIds.map(id => <li key={id} className="ci-data">{id}</li>)}</ul></details>}
      <div className="ci-actions ci-version-actions">
        {practiceRoute && <button type="button" className="ci-secondary" onClick={() => navigate(practiceRoute)}>Open practice lab</button>}
        <button type="button" className="ci-secondary" disabled={busy} onClick={() => update({ restoreVersion: latestChange.fromVersion }, 'Earlier requirements restored in a new version.')}>Restore v{latestChange.fromVersion} as new version</button>
      </div>
    </div>}
    {versions.length > 0 && <details className="ci-redactions"><summary>Version history</summary>
      <ul className="ci-history-list">{versions.map(version => <li key={version.version}>v{version.version} · {version.title} <Badge>{readable(version.status)}</Badge></li>)}</ul>
    </details>}
  </section>;
}

export function RoleComparison({ role, capabilities, comparison: result }: {
  role: Role; capabilities: Lookup; comparison: { data?: RoleComparisonData; error?: unknown; loading: boolean };
}) {
  const knownRoles = new Map([...(result.data?.comparedRoles ?? []), role].map(candidate => [candidate.id, candidate]));
  return <section className="ci-region">
    <SectionHeading title="Compare employer requirements" detail="The shared foundation uses capability IDs present across active roles and their prerequisites." />
    {result.loading && <Skeleton />}
    {Boolean(result.error) && <Feedback error>{errorText(result.error)}</Feedback>}
    {result.data && <>
      <div className="ci-compare-foundation">
        <Badge tone="mint">Shared foundation · {result.data.sharedFoundationIds.length}</Badge>
        {result.data.sharedFoundationIds.length ? <ul>{names(result.data.sharedFoundationIds, capabilities).map((item, index) => <li key={result.data!.sharedFoundationIds[index]}>{item}</li>)}</ul> : <p>No shared capabilities in this comparison.</p>}
      </div>
      {result.data.roles?.length ? <div className="ci-table-wrap"><table className="ci-table">
        <thead><tr><th scope="col">Role</th><th scope="col">Shared</th><th scope="col">Company branch</th></tr></thead>
        <tbody>{result.data.roles.map(comparisonRole => {
          const comparedRole = knownRoles.get(comparisonRole.roleId);
          return <tr key={comparisonRole.roleId}>
            <th scope="row">{comparedRole?.companyName ?? readable(comparisonRole.roleId)}{comparedRole?.demo && <span className="ci-row-note">Fictional demo</span>}</th>
            <td className="ci-data">{comparisonRole.sharedFoundationIds.length}</td>
            <td>{names(comparisonRole.branchIds, capabilities).join(', ') || 'No company-specific capabilities'}</td>
          </tr>;
        })}</tbody>
      </table></div> : <Empty title="No comparable roles available" />}
    </>}
  </section>;
}

export function RoleAssessments({ api, role, capabilities, refresh }: { api: Api; role: Role; capabilities: Lookup; refresh: number }) {
  const result = useRequest<AssessmentPreview>(api, `/employer/roles/${encodeURIComponent(role.id)}/assessment-preview`, refresh);
  const groups = result.data?.available ?? [];
  const assessments = [...new Map(groups.flatMap(group => group.assessments.map(assessment => [`${assessment.id}-${assessment.version}`, assessment] as const))).values()];
  const pending = result.data?.pending ?? [];
  const trap = result.data?.practiceVariant;
  const route = trap?.practiceRoute && safeHref(trap.practiceRoute);
  return <section className="ci-region">
    <SectionHeading title="Assessment availability" detail="Review public assessment criteria for this role. Learner evidence appears only after assessed work." />
    {result.loading && <Skeleton />}
    {Boolean(result.error) && <Feedback error>{errorText(result.error)}</Feedback>}
    {result.data && <>
      {assessments.length ? <div className="ci-table-wrap"><table className="ci-table">
        <thead><tr><th scope="col">Assessment</th><th scope="col">Capability coverage</th><th scope="col">Public criteria</th></tr></thead>
        <tbody>{assessments.map(assessment => <tr key={`${assessment.id}-${assessment.version}`}>
          <th scope="row">{readable(assessment.kind)} <Badge tone={assessment.status === 'approved' ? 'mint' : 'amber'}>{readable(assessment.status)}</Badge><span className="ci-row-note">{assessment.estimatedMinutes} min · {readable(assessment.difficulty)} · v{assessment.version}</span></th>
          <td>{groups.filter(group => group.assessments.some(item => item.id === assessment.id && item.version === assessment.version)).map(group => group.title).join(', ')}</td>
          <td><ul>{assessment.publicRubric.map(item => <li key={item}>{item}</li>)}</ul></td>
        </tr>)}</tbody>
      </table></div> : <Empty title="No approved assessment available for this role">The role can still contain learning-only objectives while authoring and validation are pending.</Empty>}
      {pending.length > 0 && <div className="ci-pending-list"><h3>Authoring backlog</h3><ul>{pending.map((item, index) => {
        const id = typeof item === 'string' ? item : item.capabilityId ?? item.id ?? '';
        return <li key={id || index}><Badge tone="amber">Awaiting validation</Badge><span>{typeof item === 'string' ? capabilities.get(item)?.title ?? item : item.label ?? capabilities.get(id)?.title ?? id}{typeof item === 'object' && item.reason && <small>{item.reason}</small>}</span></li>;
      })}</ul></div>}
      {((result.data.invariants?.length ?? 0) > 0 || (result.data.humanRubric?.length ?? 0) > 0) && <div className="ci-pending-list">
        {!!result.data.invariants?.length && <><h3>Role invariants</h3><ul>{result.data.invariants.map(item => <li key={item}>{item}</li>)}</ul></>}
        {!!result.data.humanRubric?.length && <><h3>Human rubric</h3><ul>{result.data.humanRubric.map(item => <li key={item}>{item}</li>)}</ul></>}
      </div>}
      {trap && <details className="ci-trap"><summary>Inspect the trap</summary>
        <h3>{trap.title}</h3>
        {trap.label && <p>{trap.label}</p>}
        <p><Badge tone="mint">Visible check</Badge> {trap.visibleOutcome}</p>
        <p><Badge tone="amber">Invariant check</Badge> {trap.invariantOutcome}</p>
        {route && <a href={route}>Open the practice variant</a>}
      </details>}
    </>}
  </section>;
}

export function RoleCandidates({ api, role, capabilities, refresh }: { api: Api; role: Role; capabilities: Lookup; refresh: number }) {
  const rolePath = `/employer/roles/${encodeURIComponent(role.id)}`;
  const result = useRequest<Page<Candidate>>(api, `${rolePath}/candidates`, refresh);
  const candidates = itemsOf(result.data);
  const [selectedId, setSelectedId] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteNotice, setInviteNotice] = useState<{ message: string; error?: boolean }>();
  const selected = candidates.find(candidate => candidate.learnerId === selectedId) ?? candidates[0];

  async function invite(candidate: Candidate, fields: FormData) {
    setInviting(true);
    setInviteNotice(undefined);
    try {
      const date = new Date(String(fields.get('proposedAt')));
      if (!Number.isFinite(date.getTime()) || date <= new Date()) throw new Error('Choose a future interview time.');
      await api(`${rolePath}/invitations`, { method: 'POST', body: {
        learnerId: candidate.learnerId, proposedAt: date.toISOString(), message: fields.get('message'),
      } });
      setInviteNotice({ message: `Interview invitation recorded for ${candidate.displayName}.` });
    } catch (error) {
      setInviteNotice({ message: errorText(error), error: true });
    } finally {
      setInviting(false);
    }
  }

  return <section className="ci-region">
    <SectionHeading title="Candidate dossiers" detail="Read evidence that candidates consented to share for this role." />
    {result.loading && <Skeleton />}
    {Boolean(result.error) && <Feedback error>Candidate evidence is unavailable. {errorText(result.error)}</Feedback>}
    {result.data && !candidates.length && <Empty title="No consented dossiers for this role">Candidates will appear after they share scoped evidence with your team.</Empty>}
    {selected && <div className="ci-dossier">
      <div className="ci-dossier-list" aria-label="Consented candidates">{candidates.map(candidate => <button key={candidate.learnerId} type="button" aria-pressed={candidate.learnerId === selected.learnerId} onClick={() => {
        setSelectedId(candidate.learnerId);
        setInviteNotice(undefined);
      }}><strong>{candidate.displayName}</strong><span>{candidate.coveredCapabilityIds.length} covered · {candidate.missingCapabilityIds.length} missing</span></button>)}</div>
      <div className="ci-dossier-detail">
        <div className="ci-actions">{selected.demo && <Badge>Fictional demo</Badge>}<Badge tone={selected.readiness === 'simulation_complete' ? 'mint' : 'amber'}>{readable(selected.readiness)}</Badge></div>
        <h3>{selected.displayName}</h3>
        <dl><dt>Covered by shared evidence</dt><dd>{names(selected.coveredCapabilityIds, capabilities).join(', ') || 'None'}</dd><dt>Missing requirements</dt><dd>{names(selected.missingCapabilityIds, capabilities).join(', ') || 'None'}</dd><dt>Shared receipts</dt><dd>{selected.receiptIds.length}</dd></dl>
        {!!selected.artifacts?.length && <ul>{selected.artifacts.map(artifact => {
          const href = safeHref(artifact.url);
          return <li key={artifact.url}>{href ? <a href={href} rel="noopener noreferrer">{artifact.label}</a> : artifact.label}</li>;
        })}</ul>}
        <form className="ci-invitation" key={selected.learnerId} onSubmit={event => {
          event.preventDefault();
          void invite(selected, new FormData(event.currentTarget));
        }}>
          <label>Proposed interview time<input name="proposedAt" type="datetime-local" required /></label>
          <label>Invitation message<textarea name="message" required maxLength={1200} /></label>
          <button type="submit" className="ci-secondary" disabled={inviting}>{inviting ? 'Recording…' : 'Invite to interview'}</button>
        </form>
        {inviteNotice && <Feedback error={inviteNotice.error}>{inviteNotice.message}</Feedback>}
      </div>
    </div>}
  </section>;
}
