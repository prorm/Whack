import { useState } from 'react';
import { redactKnownPatterns } from '../../../../scripts/capx/intelligence/redaction.mjs';
import { AiGateReview, type AiSelection } from '../experience/AiReview';
import { TopicClipStudio } from '../experience/TopicClips';
import { AssignmentBuilder } from '../experience/BeaconAssignment';
import type { Gate, IntelligenceProps, Page } from './types';
import { itemsOf } from './types';
import { errorText, formatDate, readable, safeHref } from './format';
import { Badge, Empty, Feedback, Icon, SectionHeading, Skeleton } from './ui';
import { useRequest } from './useRequest';

const views = [
  { id: 'pipelines', title: 'Pipeline', icon: 'pipeline' },
  { id: 'runs', title: 'AI & cost', icon: 'chart' },
  { id: 'resources', title: 'Resource quality', icon: 'layers' },
  { id: 'gates', title: 'Review backlog', icon: 'check' },
  { id: 'analytics', title: 'Analytics', icon: 'chart' },
  { id: 'users', title: 'Users & audit', icon: 'users' },
  { id: 'settings', title: 'Settings', icon: 'settings' },
] as const;

type View = typeof views[number]['id'];
type RecordData = Record<string, unknown>;
type Notice = { message: string; error?: boolean };

const config: Record<Exclude<View, 'settings'>, { heading: string; detail: string; empty: string; icon: typeof views[number]['icon'] }> = {
  pipelines: { heading: 'Course pipelines', detail: 'Track course jobs from authoring through review and publication.', empty: 'No curriculum pipelines are queued.', icon: 'pipeline' },
  runs: { heading: 'Agent runs', detail: 'Inspect recorded runs, duration, provider mode and budget reservations.', empty: 'No agent runs have been recorded.', icon: 'chart' },
  resources: { heading: 'Resource quality', detail: 'Review attribution, availability and resource placement.', empty: 'No resource records are available.', icon: 'layers' },
  gates: { heading: 'Review backlog', detail: 'Record curriculum decisions against their exact version.', empty: 'No gate records are available.', icon: 'check' },
  analytics: { heading: 'Learning analytics', detail: 'Metrics are supplied by the platform analytics service.', empty: 'The platform has no analytics rows to report.', icon: 'chart' },
  users: { heading: 'Users and access', detail: 'Read platform roles and recent audit activity.', empty: 'No user rows are available.', icon: 'users' },
};

const statusFilters: Partial<Record<View, string[]>> = {
  pipelines: ['queued', 'running', 'paused', 'review', 'published', 'failed', 'dead_letter', 'cancelled'],
  resources: ['draft', 'published', 'unavailable'],
  gates: ['pending', 'approved', 'changes_requested', 'rejected'],
};

function stringValue(row: RecordData, ...keys: string[]): string {
  const value = keys.map(key => row[key]).find(candidate => typeof candidate === 'string');
  return typeof value === 'string' ? value : '';
}

function numberValue(row: RecordData, ...keys: string[]): number | undefined {
  const value = keys.map(key => row[key]).find(candidate => typeof candidate === 'number' && Number.isFinite(candidate));
  return typeof value === 'number' ? value : undefined;
}

function shape(value: unknown): RecordData | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as RecordData : undefined;
}

function records(value: unknown): RecordData[] {
  return Array.isArray(value) ? value.map(shape).filter((row): row is RecordData => Boolean(row)) : [];
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

function displayedStatus(row: RecordData) {
  return row.applicable === false ? 'not_applicable' : stringValue(row, 'status', 'state', 'role', 'mode');
}

const tone = (status: string) => ['approved', 'complete', 'completed', 'published', 'succeeded', 'available'].includes(status) ? 'mint'
  : ['pending', 'queued', 'draft', 'paused', 'changes_requested', 'awaiting_validation'].includes(status) ? 'amber'
    : ['dead', 'dead_letter', 'failed', 'rejected', 'unavailable', 'cancelled', 'canceled'].includes(status) ? 'red'
      : status === 'running' ? 'blue' : 'neutral';

function titleOf(row: RecordData, view: View) {
  if (view === 'gates') return [stringValue(row, 'kind'), stringValue(row, 'title')].filter(Boolean).join(' · ');
  if (view === 'pipelines') {
    const role = stringValue(row, 'roleTitle', 'courseTitle');
    const id = stringValue(row, 'roleId', 'courseId', 'id').replace(/^role-/, '');
    return role || (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) ? `Role ${id.slice(-8)}` : readable(id));
  }
  return stringValue(row, 'title', 'courseTitle', 'name', 'displayName', 'agent', 'actor', 'stage', 'action', 'metric', 'courseId', 'id');
}

function rowId(row: RecordData, index: number, view: View) {
  return stringValue(row, 'id', 'userId', 'metric', 'agentId') || `${view}-${index}`;
}

function usd(microdollars: number | undefined) {
  return microdollars === undefined ? '—' : new Intl.NumberFormat(undefined, { currency: 'USD', style: 'currency', minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(microdollars / 1_000_000);
}

function fieldList(row: RecordData, pairs: [string, string[]][]) {
  return pairs.flatMap(([label, keys]) => {
    const value = stringValue(row, ...keys) || numberValue(row, ...keys);
    return value === '' || value === undefined ? [] : [{ label, value: String(value) }];
  });
}

function exportRows(rows: RecordData[]) {
  const columns = ['metric', 'value', 'count', 'denominator', 'period'];
  const csvCell = (value: unknown) => {
    const primitive = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    const first = [...primitive].find(character => character.charCodeAt(0) > 32 && character.trim());
    const safe = first && '=+@-'.includes(first) ? "'" + primitive : primitive;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const csv = [columns.join(','), ...rows.map(row => columns.map(key => csvCell(row[key])).join(','))].join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = 'capable-x-analytics.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const modeTone = (mode: string) => mode === 'live' ? 'mint' : mode === 'cached' ? 'blue' : mode === 'fixture' ? 'purple' : mode === 'unavailable' ? 'amber' : 'neutral';

/** Per-stage provider configuration and recent invocations. Fixture and cached results are labelled; no replay is shown as live. */
function AiOperations({ api, refresh }: Pick<IntelligenceProps, 'api'> & { refresh: number }) {
  const config = useRequest<RecordData>(api, '/admin/ai/config', refresh);
  const [jobId, setJobId] = useState('');
  const [jobFilter, setJobFilter] = useState('');
  const calls = useRequest<Page<RecordData>>(api, `/admin/ai/invocations?limit=25${jobFilter ? `&jobId=${encodeURIComponent(jobFilter)}` : ''}`, refresh);
  const stages = records(config.data?.stages);
  const rows = itemsOf(calls.data);
  return <section className="ci-region">
    <SectionHeading title="AI stages" detail="Each stage uses its own configured model. Without a configured model, a verified price record and live mode, a stage never calls a provider.">
      {typeof config.data?.mode === 'string' && <Badge tone={modeTone(String(config.data.mode))}>{`Mode · ${readable(String(config.data.mode))}`}</Badge>}
    </SectionHeading>
    {config.error ? <Feedback error>{errorText(config.error)}</Feedback> : null}
    {stages.length > 0 && <div className="ci-table-wrap"><table className="ci-table"><caption>Stage configuration</caption>
      <thead><tr><th scope="col">Stage</th><th scope="col">Model setting</th><th scope="col">Tier</th><th scope="col">State</th><th scope="col">Reserve per call</th></tr></thead>
      <tbody>{stages.map(stage => <tr key={stringValue(stage, 'stage')}>
        <th scope="row">{stringValue(stage, 'stage')} · {stringValue(stage, 'promptId')}<br /><small>{stringValue(stage, 'promptVersion')}</small></th>
        <td><code>{stringValue(stage, 'modelEnv')}</code><br /><small>{stringValue(stage, 'model') || 'not set'}</small></td>
        <td>{readable(stringValue(stage, 'tier'))}</td>
        <td><Badge tone={modeTone(stringValue(stage, 'mode'))}>{readable(stringValue(stage, 'mode'))}</Badge>{stringValue(stage, 'reason') && <><br /><small>{stringValue(stage, 'reason')}</small></>}</td>
        <td>{usd(numberValue(stage, 'reservationMicrodollars'))}</td>
      </tr>)}</tbody></table></div>}
    {config.data && <p className="ci-inline-note">ElevenLabs narration and transcription: {readable(String(shape(config.data.elevenLabs)?.mode ?? 'disabled'))}. {String(shape(config.data.elevenLabs)?.reason ?? '')}</p>}
    <form className="ci-invocation-filter" onSubmit={event => { event.preventDefault(); setJobFilter(jobId.trim()); }}>
      <label>Pipeline ID<input value={jobId} maxLength={160} onChange={event => setJobId(event.target.value)} placeholder="All pipelines" /></label>
      <button className="ci-secondary" type="submit">Filter invocations</button>
      {jobFilter && <button className="ci-plain" type="button" onClick={() => { setJobId(''); setJobFilter(''); }}>Clear filter</button>}
    </form>
    {Boolean(calls.error) && <Feedback error>{errorText(calls.error)}</Feedback>}
    <div className="ci-table-wrap"><table className="ci-table"><caption>Recent invocations</caption>
      <thead><tr><th scope="col">Stage</th><th scope="col">Mode</th><th scope="col">Result</th><th scope="col">Model</th><th scope="col">Latency</th><th scope="col">Budget and usage</th><th scope="col">Recorded</th></tr></thead>
      <tbody>{rows.length ? rows.map(row => {
        const reservations = records(row.reservations);
        const reserved = reservations.reduce((sum, item) => sum + (numberValue(item, 'microdollars') ?? 0), 0);
        const usage = shape(row.usage) ?? {};
        const validation = shape(row.validation) ?? {};
        const estimate = numberValue(usage, 'estimatedMicrodollars');
        const inputTokens = numberValue(usage, 'inputTokens');
        const outputTokens = numberValue(usage, 'outputTokens');
        const attempts = numberValue(row, 'attempts');
        const repairs = numberValue(validation, 'repairs');
        const latency = numberValue(row, 'latencyMs');
        const masked = strings(row.redactionCategories);
        return <tr key={stringValue(row, 'id')}>
          <th scope="row">{stringValue(row, 'stage')}<br /><small>{stringValue(row, 'promptVersion')}</small></th>
          <td><Badge tone={modeTone(stringValue(row, 'mode'))}>{readable(stringValue(row, 'mode'))}</Badge></td>
          <td><Badge tone={tone(stringValue(row, 'status'))}>{readable(stringValue(row, 'status'))}</Badge>
            {typeof validation.ok === 'boolean' && <small>{validation.ok ? 'Validation passed' : 'Validation failed'}</small>}
            {attempts !== undefined && <small>{attempts} {attempts === 1 ? 'attempt' : 'attempts'}{repairs ? ` · ${repairs} repaired` : ''}</small>}
            {stringValue(row, 'reason') && <small>{stringValue(row, 'reason')}</small>}
            {masked.length > 0 && <small>Redacted {masked.join(', ')}</small>}
          </td>
          <td><small>{stringValue(row, 'model') || '—'}</small></td>
          <td>{latency === undefined ? '—' : `${latency} ms`}</td>
          <td>{reservations.length ? `${usd(reserved)} reserved` : 'No reservation'}
            {estimate !== undefined && <small>{usd(estimate)} estimated</small>}
            {(inputTokens !== undefined || outputTokens !== undefined) && <small>{inputTokens ?? '—'} in · {outputTokens ?? '—'} out</small>}
          </td>
          <td>{formatDate(stringValue(row, 'createdAt'))}</td>
        </tr>;
      }) : <tr><td colSpan={7}>{calls.loading ? 'Loading invocations…' : 'No AI invocations match this view.'}</td></tr>}</tbody></table></div>
  </section>;
}

/** Durable per-stage runs for one pipeline. Proposals attach to open review gates; reviewers decide. */
function AiStageRuns({ api, jobId, status, refresh, onChanged }: Pick<IntelligenceProps, 'api'> & { jobId: string; status: string; refresh: number; onChanged: () => void }) {
  const runs = useRequest<Page<RecordData>>(api, `/admin/pipelines/${encodeURIComponent(jobId)}/stages`, refresh);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const items = [...itemsOf(runs.data)].sort((left, right) =>
    stringValue(left, 'stage').localeCompare(stringValue(right, 'stage'), undefined, { numeric: true }));
  async function run() {
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await api<RecordData>(`/admin/pipelines/${encodeURIComponent(jobId)}/ai-stages`, { method: 'POST', body: {} });
      setNotice({ message: 'AI stages finished: ' + records(result.outcomes).map(item => `${stringValue(item, 'stage')} ${readable(stringValue(item, 'status'))}${stringValue(item, 'mode') ? ' (' + stringValue(item, 'mode') + ')' : ''}`).join(' · ') });
      onChanged();
    } catch (error) {
      setNotice({ message: errorText(error), error: true });
    } finally {
      setBusy(false);
    }
  }
  function preview(spec: unknown) {
    try { sessionStorage.setItem('capx:motion-draft', JSON.stringify(spec)); } catch { /* Preview needs session storage. */ }
    location.hash = '#/motion/draft';
  }
  return <div className="ci-stage-runs">
    <h4>AI stages</h4>
    <p className="ci-inline-note">Outputs attach to G2–G5. Authorized reviewers can select eligible curriculum, recall and motion proposals for publication.</p>
    {status === 'review' && <button type="button" className="ci-secondary" disabled={busy} onClick={() => void run()}>{busy ? 'Running AI stages…' : 'Run AI stages'}</button>}
    {notice && <Feedback error={notice.error}>{notice.message}</Feedback>}
    {items.length > 0 && <ul className="ci-stage-list">{items.map(item => {
      const outputs = records(item.output);
      const previews = outputs.flatMap(output => shape(output.spec) ? [output.spec] : []);
      const attempts = numberValue(item, 'attempts');
      return <li key={stringValue(item, 'stage')}>
        <strong>{stringValue(item, 'stage')}</strong> <Badge tone={tone(stringValue(item, 'status'))}>{readable(stringValue(item, 'status'))}</Badge>
        {stringValue(item, 'mode') && <Badge tone={modeTone(stringValue(item, 'mode'))}>{readable(stringValue(item, 'mode'))}</Badge>}
        {attempts !== undefined && <small>{attempts} {attempts === 1 ? 'attempt' : 'attempts'} · {formatDate(stringValue(item, 'updatedAt'))}</small>}
        {stringValue(item, 'detail') && <small> {stringValue(item, 'detail')}</small>}
        {previews.map((spec, index) => <button key={index} type="button" className="ci-secondary" onClick={() => preview(spec)}>
          {index === 0 ? 'Preview motion draft' : 'Preview ' + (stringValue(shape(spec) ?? {}, 'title') || 'another motion draft')}
        </button>)}
      </li>;
    })}</ul>}
  </div>;
}

function BudgetSummary({ api, refresh }: Pick<IntelligenceProps, 'api'> & { refresh: number }) {
  const result = useRequest<RecordData>(api, '/admin/budget', refresh);
  if (result.loading && !result.data) return <Skeleton />;
  if (result.error) return <Feedback error>Budget records are unavailable. {errorText(result.error)}</Feedback>;
  if (!result.data) return <Empty title="No budget records available" />;
  const row = result.data;
  const cap = numberValue(row, 'capMicrodollars', 'hardCapMicrodollars');
  const committed = numberValue(row, 'committedMicrodollars', 'reservedMicrodollars');
  const remaining = numberValue(row, 'remainingMicrodollars');
  const mode = stringValue(row, 'mode', 'providerMode');
  const reason = stringValue(row, 'haltedReason', 'reason');
  const groups = (['byCourse', 'byDay'] as const).filter(key => Array.isArray(row[key]) && (row[key] as unknown[]).length);
  return <section className="ci-region ci-budget">
    <SectionHeading title="Provider budget" detail="Reservations cover the maximum recorded cost of a provider request.">{mode && <Badge>{readable(mode)}</Badge>}</SectionHeading>
    <dl className="ci-budget-stats">
      <div><dt>Committed</dt><dd>{usd(committed)}</dd></div>
      <div><dt>Configured cap</dt><dd>{usd(cap)}</dd></div>
      <div><dt>Available</dt><dd>{usd(remaining ?? (cap !== undefined && committed !== undefined ? Math.max(0, cap - committed) : undefined))}</dd></div>
    </dl>
    {cap !== undefined && cap > 0 && committed !== undefined && <progress aria-label="Committed provider budget" max={cap} value={Math.min(committed, cap)} />}
    {reason && <p className="ci-inline-note">{reason}</p>}
    <dl className="ci-budget-stats">
      <div><dt>Committed today</dt><dd>{usd(numberValue(row, 'todayCommittedMicrodollars'))}</dd></div>
      <div><dt>Daily cap</dt><dd>{usd(numberValue(row, 'dayCapMicrodollars'))}</dd></div>
      <div><dt>Per-course cap</dt><dd>{usd(numberValue(row, 'courseCapMicrodollars'))}</dd></div>
    </dl>
    {groups.map(key => <div className="ci-table-wrap" key={key}><table className="ci-table"><caption>{key === 'byCourse' ? 'Commitments by course' : 'Commitments by day'}</caption>
      <thead><tr><th scope="col">{key === 'byCourse' ? 'Course' : 'Date'}</th><th scope="col">Committed</th></tr></thead><tbody>
        {(row[key] as RecordData[]).map((group, index) => <tr key={index}><th scope="row">{stringValue(group, 'courseId', 'day', 'date')}</th><td>{usd(numberValue(group, 'committedMicrodollars', 'reservedMicrodollars'))}</td></tr>)}
      </tbody></table></div>)}
  </section>;
}

function SourceHealth({ api, refresh }: Pick<IntelligenceProps, 'api'> & { refresh: number }) {
  const result = useRequest<Page<RecordData>>(api, '/admin/source-health', refresh);
  const rows = itemsOf(result.data);
  return <section className="ci-region"><SectionHeading title="Source status" detail="Configuration and quota information reported by source adapters." />
    {result.loading && !result.data && <Skeleton />}
    {Boolean(result.error) && <Feedback error>{errorText(result.error)}</Feedback>}
    {result.data && !rows.length && <Empty title="No source status has been recorded" />}
    {rows.length > 0 && <div className="ci-table-wrap"><table className="ci-table">
      <thead><tr><th scope="col">Source</th><th scope="col">Status</th><th scope="col">Details</th><th scope="col">Quota remaining</th></tr></thead>
      <tbody>{rows.map((row, index) => {
        const source = stringValue(row, 'source', 'id', 'name');
        const status = stringValue(row, 'status', 'mode');
        return <tr key={source || index}><th scope="row">{readable(source)}</th><td><Badge tone={tone(status)}>{readable(status || 'unknown')}</Badge></td><td>{readable(stringValue(row, 'detail')) || '—'}</td><td>{numberValue(row, 'quotaRemaining', 'remaining') ?? '—'}</td></tr>;
      })}</tbody>
    </table></div>}
  </section>;
}

function AuditTable({ api, refresh }: Pick<IntelligenceProps, 'api'> & { refresh: number }) {
  const result = useRequest<Page<RecordData>>(api, '/admin/audit', refresh);
  const rows = itemsOf(result.data);
  return <section className="ci-region"><SectionHeading title="Audit activity" detail="The platform records access and review actions." />
    {result.loading && !result.data && <Skeleton />}
    {Boolean(result.error) && <Feedback error>Audit activity is unavailable. {errorText(result.error)}</Feedback>}
    {result.data && !rows.length && <Empty title="No audit records were returned" />}
    {rows.length > 0 && <div className="ci-table-wrap"><table className="ci-table">
      <thead><tr><th scope="col">Action</th><th scope="col">Subject</th><th scope="col">Time</th></tr></thead>
      <tbody>{rows.map((row, index) => <tr key={rowId(row, index, 'users')}><th scope="row">{stringValue(row, 'action')}</th>
        <td>{stringValue(row, 'subjectId') || '—'}</td><td>{formatDate(stringValue(row, 'createdAt', 'timestamp', 'at'))}</td></tr>)}</tbody>
    </table></div>}
  </section>;
}

function GateArtifacts({ payload }: { payload: unknown }) {
  const review = shape(payload);
  if (!review) return null;
  const modules = records(review.modules);
  const checkpoints = records(review.checkpoints);
  const resources = records(review.resources);
  const references = records(review.references);
  if (!(modules.length || checkpoints.length || resources.length || references.length)) return null;
  return <details className="ci-review-artifacts">
    <summary>Review materials</summary>
    {modules.map((module, index) => <section key={stringValue(module, 'id') || index}>
      <h4>{stringValue(module, 'title')}</h4>
      <ul>{records(module.units).map((unit, unitIndex) => <li key={stringValue(unit, 'id') || unitIndex}>
        <strong>{stringValue(unit, 'title')}</strong> · {numberValue(unit, 'effortMinutes')} min
        {strings(unit.objectives).map(objective => <p key={objective}>{objective}</p>)}
      </li>)}</ul>
    </section>)}
    {resources.length > 0 && <section><h4>Resource attribution</h4>
      <ul>{resources.map((resource, index) => {
        const url = safeHref(stringValue(resource, 'canonicalUrl'));
        const title = stringValue(resource, 'title');
        return <li key={`${stringValue(resource, 'id')}-${index}`}>{url ? <a href={url} rel="noopener noreferrer">{title}</a> : title}
          <p>{[stringValue(resource, 'creatorName'), stringValue(resource, 'provenance')].filter(Boolean).join(' · ')}</p></li>;
      })}</ul>
    </section>}
    {checkpoints.length > 0 && <section><h4>Checkpoint prompts</h4>
      <ul>{checkpoints.flatMap(checkpoint => records(checkpoint.items).map((item, index) => <li key={`${stringValue(checkpoint, 'unitId')}-${index}`}>{stringValue(item, 'prompt')}</li>))}</ul>
    </section>}
    {references.length > 0 && <section><h4>Assessment registry references</h4>
      <ul>{references.map((reference, index) => <li key={index}>{stringValue(reference, 'blueprintId', 'assessmentId', 'id')} · v{numberValue(reference, 'version', 'assessmentVersion')}</li>)}</ul>
    </section>}
  </details>;
}

function ResourceDiscovery({ api, gate, onChanged }: { api: IntelligenceProps['api']; gate: RecordData; onChanged: () => void }) {
  const review = shape(gate.reviewPayload);
  const units = records(review?.units);
  const courseId = review && stringValue(review, 'courseId');
  const courseVersion = numberValue(gate, 'roleVersion');
  const expectedVersion = numberValue(gate, 'version');
  const template = review?.assignment as Parameters<typeof AssignmentBuilder>[0]['template'] | undefined;
  const [selectedUnit, setSelectedUnit] = useState('');
  const [notice, setNotice] = useState<Notice>();
  const [sourceResults, setSourceResults] = useState<RecordData[]>([]);
  const [working, setWorking] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const unitId = units.some(unit => unit.id === selectedUnit) ? selectedUnit : units[0] && stringValue(units[0], 'id');
  const resourceContext = courseId && courseVersion !== undefined && unitId ? { courseId, courseVersion, unitId } : null;
  const params = resourceContext && new URLSearchParams({ courseId: resourceContext.courseId, courseVersion: String(resourceContext.courseVersion), unitId: resourceContext.unitId });
  const evaluations = useRequest<Page<RecordData>>(api, params ? `/admin/resources/evaluations?${params}` : null, refresh);
  const suggestions = itemsOf(evaluations.data).filter(item => !stringValue(item, 'resourceId').startsWith('topic-clip-'));

  async function discover() {
    if (!resourceContext) return;
    setNotice(undefined);
    setSourceResults([]);
    setWorking(true);
    try {
      const result = await api<RecordData>('/admin/resources/discover', { method: 'POST', body: resourceContext });
      const count = records(result.queued).length;
      setSourceResults(records(result.sources));
      setNotice({ message: `${count} evaluated ${count === 1 ? 'candidate was' : 'candidates were'} queued for review.` });
      setRefresh(old => old + 1);
    } catch (error) {
      setNotice({ message: errorText(error), error: true });
    } finally {
      setWorking(false);
    }
  }

  async function select(resourceId: string) {
    if (!resourceContext || !resourceId || expectedVersion === undefined) return;
    setNotice(undefined);
    setWorking(true);
    try {
      await api('/admin/resources/select', { method: 'POST', body: { ...resourceContext, resourceId, expectedVersion } });
      setNotice({ message: 'Resource selected for this unit. Review the updated gate before approval.' });
      setRefresh(old => old + 1);
      onChanged();
    } catch (error) {
      setNotice({ message: errorText(error), error: true });
    } finally {
      setWorking(false);
    }
  }

  if (!resourceContext) return null;
  return <>
    {courseVersion !== undefined && expectedVersion !== undefined && <TopicClipStudio api={api} payload={review}
      courseVersion={courseVersion} gateVersion={expectedVersion} onChanged={onChanged} />}
    {template && courseVersion !== undefined && expectedVersion !== undefined && <AssignmentBuilder api={api} template={template}
      courseId={resourceContext.courseId} courseVersion={courseVersion} gateVersion={expectedVersion} onChanged={onChanged} />}
    <details className="ci-review-artifacts">
    <summary>Discover and select resources</summary>
    <div className="ci-gate-form">
      <label>Learning unit<select value={unitId} onChange={event => { setSelectedUnit(event.target.value); setNotice(undefined); setSourceResults([]); }} disabled={working}>
        {units.map(unit => <option key={stringValue(unit, 'id')} value={stringValue(unit, 'id')}>{stringValue(unit, 'title', 'id')}</option>)}
      </select></label>
      <button type="button" className="ci-secondary" disabled={working} onClick={() => void discover()}><Icon name="search" size={15} />{working ? 'Working…' : 'Search configured sources'}</button>
    </div>
    {notice && <Feedback error={notice.error}>{notice.message}</Feedback>}
    {sourceResults.length > 0 && <ul>{sourceResults.map(source => {
      const name = stringValue(source, 'source');
      const status = stringValue(source, 'status');
      const count = numberValue(source, 'metadataCount');
      return <li key={name}>{readable(name)} · {readable(status)}{count ? ` · ${count} records` : ''}</li>;
    })}</ul>}
    {evaluations.loading && <Skeleton />}
    {Boolean(evaluations.error) && <Feedback error>{errorText(evaluations.error)}</Feedback>}
    {!evaluations.loading && evaluations.data && !suggestions.length && <p>No evaluated resources for this unit. Search configured sources to find candidates.</p>}
    {suggestions.length > 0 && <ul className="ci-resource-suggestions">{suggestions.map(item => {
      const resource = shape(item.resource) ?? {};
      const id = stringValue(item, 'resourceId');
      const title = stringValue(resource, 'title') || id;
      const original = safeHref(stringValue(resource, 'canonicalUrl'));
      const points = numberValue(item, 'points');
      const rationale = [...strings(item.rationale), stringValue(item, 'rationale')].filter(Boolean).join(' · ');
      return <li key={id}>
        <strong>{original ? <a href={original} rel="noopener noreferrer">{title}</a> : title}</strong>
        <p>{[stringValue(resource, 'creatorName'), readable(stringValue(resource, 'source')), points === undefined ? '' : `${points} resource points`].filter(Boolean).join(' · ')}</p>
        {rationale && <p>{rationale}</p>}
        {item.selected ? <Badge tone="mint">Selected</Badge> : <button type="button" className="ci-secondary" disabled={working} onClick={() => void select(id)}>Select resource</button>}
      </li>;
    })}</ul>}
    </details>
  </>;
}

function Settings({ api, refresh, busy, mutate }: {
  api: IntelligenceProps['api']; refresh: number; busy: boolean;
  mutate: (path: string, body: RecordData, message: string) => Promise<void>;
}) {
  const result = useRequest<RecordData>(api, '/admin/settings', refresh);
  const pipelineEnabled = result.data?.pipelineEnabled;
  const semanticEnabled = result.data?.semanticEnabled;
  const provider = shape(result.data?.provider);
  const [confirmed, setConfirmed] = useState<'pipeline' | 'semantic'>();
  return <section className="ci-region"><SectionHeading title="Intelligence settings" detail="Inspect provider controls and operational configuration." />
    {result.loading && !result.data && <Skeleton />}
    {Boolean(result.error) && <Feedback error>{errorText(result.error)}</Feedback>}
    {result.data && <div className="ci-settings">
      <dl>
        {provider && fieldList(provider, [['Provider mode', ['mode']], ['Configuration', ['reason']], ['Prompt version', ['promptVersion']]]).map(row => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
        <div><dt>Hard cap</dt><dd>{usd(numberValue(result.data, 'hardCapMicrodollars'))}</dd></div>
        <div><dt>Narration provider</dt><dd>{readable(stringValue(result.data, 'elevenLabs') || 'unavailable')}</dd></div>
      </dl>
      {typeof pipelineEnabled === 'boolean' && <form onSubmit={event => {
        event.preventDefault();
        void mutate('/admin/settings', { pipelineEnabled: !pipelineEnabled }, 'Pipeline setting updated.').then(() => setConfirmed(undefined));
      }}>
        <div><h3>Pipeline kill switch</h3><p>{pipelineEnabled ? 'Workers can claim new jobs.' : 'New work is paused.'}</p></div>
        <label className="ci-checkbox"><input type="checkbox" checked={confirmed === 'pipeline'} onChange={event => setConfirmed(event.target.checked ? 'pipeline' : undefined)} />Confirm pipeline change</label>
        <button type="submit" className="ci-secondary" disabled={confirmed !== 'pipeline' || busy}>{pipelineEnabled ? 'Stop new work' : 'Resume new work'}</button>
      </form>}
      {typeof semanticEnabled === 'boolean' && <form onSubmit={event => {
        event.preventDefault();
        void mutate('/admin/settings', { semanticEnabled: !semanticEnabled }, 'Semantic review setting updated.').then(() => setConfirmed(undefined));
      }}>
        <div><h3>Semantic proposals</h3><p>{semanticEnabled ? 'Enabled when a guarded provider is configured.' : 'The compiler uses deterministic mapping.'}</p></div>
        <label className="ci-checkbox"><input type="checkbox" checked={confirmed === 'semantic'} onChange={event => setConfirmed(event.target.checked ? 'semantic' : undefined)} />Confirm semantic change</label>
        <button type="submit" className="ci-secondary" disabled={confirmed !== 'semantic' || busy}>{semanticEnabled ? 'Disable proposals' : 'Enable proposals'}</button>
      </form>}
    </div>}
  </section>;
}

function AdminGateDecision({ gate, api, disabled, onSaved }: {
  gate: Gate; api: IntelligenceProps['api']; disabled: boolean; onSaved: () => void;
}) {
  const [choice, setChoice] = useState('approved');
  const [note, setNote] = useState('');
  const [selection, setSelection] = useState<AiSelection[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    setError('');
    setSaving(true);
    try {
      await api(`/admin/gates/${encodeURIComponent(gate.id)}/decision`, { method: 'POST', body: {
        expectedVersion: gate.version, decision: choice, comment: redactKnownPatterns(note.trim()).sourceText,
        ...(choice === 'approved' && selection.length ? { acceptedAi: selection } : {}),
      } });
      onSaved();
    } catch (error) {
      setError(errorText(error));
    } finally {
      setSaving(false);
    }
  }
  return <>
    <AiGateReview payload={gate.reviewPayload} selections={selection} setSelections={choice === 'approved' ? setSelection : undefined} disabled={saving || disabled} />
    <form className="ci-gate-form" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <label>Decision<select value={choice} onChange={event => setChoice(event.target.value)}><option value="approved">Approve</option>
        <option value="changes_requested">Request changes</option><option value="rejected">Reject</option>
      </select></label>
      <label>Review note<textarea required rows={3} maxLength={800} value={note} onChange={event => setNote(event.target.value)} placeholder="Record what you reviewed" /></label>
      {error && <Feedback error>{error}</Feedback>}
      <button type="submit" className="ci-primary" disabled={saving || disabled || !note.trim()}>Record decision</button>
    </form>
  </>;
}

export function AdminDashboard({ session, api }: IntelligenceProps) {
  const [view, setView] = useState<View>('pipelines');
  const [statusFilter, setStatusFilter] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [comment, setComment] = useState('');
  const [resourceAction, setResourceAction] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const params = new URLSearchParams();
  if (cursor) params.set('cursor', cursor);
  if (statusFilter) params.set('status', statusFilter);
  const response = useRequest<Page<RecordData>>(api, view !== 'settings' ? `/admin/${view}${params.size ? `?${params}` : ''}` : null, refresh);
  const heading = view !== 'settings' ? config[view] : undefined;
  const aggregate = view === 'analytics' ? shape(response.data) : undefined;
  const metrics = [
    ['users', 'Active users'],
    ['beaconPracticeAttempts', 'Beacon practice attempts'],
    ['assignmentsAwaitingReview', 'Assignments awaiting review'],
    ['activeCompletionCertificates', 'Active completion certificates'],
  ];
  const sourceRows = aggregate ? metrics.flatMap(([id, title]) => {
    const value = numberValue(aggregate, id);
    return value === undefined ? [] : [{ id, title, value } as RecordData];
  }) : itemsOf(response.data).map(row => view === 'resources' ? { ...shape(row.document), ...row } : row);
  const rows = sourceRows.map((record, index) => ({ id: rowId(record, index, view), record }));
  const search = query.trim().toLowerCase();
  const filtered = rows.filter(({ id, record }) => [id, titleOf(record, view), displayedStatus(record), stringValue(record, 'source', 'stage')].some(value => value.toLowerCase().includes(search)));
  const selectedRow = filtered.find(row => row.id === selectedId) ?? filtered[0];
  const row = selectedRow?.record;
  const status = row ? displayedStatus(row) : '';
  const nextCursor = !Array.isArray(response.data) && response.data?.nextCursor;

  function changeView(next: View) {
    setView(next);
    setQuery('');
    setCursor(null);
    setStatusFilter('');
    setSelectedId('');
    setComment('');
    setResourceAction('');
    setNotice(undefined);
  }

  async function mutate(path: string, body: RecordData, message: string) {
    setBusy(true);
    setNotice(undefined);
    try {
      await api(path, { method: 'POST', body });
      setNotice({ message });
      setRefresh(old => old + 1);
    } catch (error) {
      setNotice({ message: errorText(error), error: true });
    } finally {
      setBusy(false);
    }
  }

  function renderActions(record: RecordData) {
    const id = stringValue(record, 'id');
    const expectedVersion = numberValue(record, 'version');
    if (view === 'pipelines' && id) {
      const available = record.actions;
      const actions = Array.isArray(available) ? available.filter((value): value is string => typeof value === 'string')
        : ({ queued: ['run', 'pause', 'cancel'], running: ['pause', 'cancel'], paused: ['resume', 'cancel'], failed: ['retry', 'pause', 'cancel'], dead_letter: ['retry', 'cancel'], review: ['publish', 'cancel'] }[status] ?? []);
      return actions.length ? <div className="ci-actions ci-admin-actions">{actions.map(action => <button type="button" key={action}
        className={action === 'publish' || action === 'run' ? 'ci-primary' : 'ci-secondary'} disabled={busy}
        onClick={() => void mutate(`/admin/pipelines/${encodeURIComponent(id)}/action`, { action, expectedVersion }, `Pipeline action recorded · ${readable(action)}.`)}>{action === 'run' ? 'Run ready jobs' : readable(action)}</button>)}</div> : null;
    }
    if (view === 'gates' && id && ['pending', 'changes_requested'].includes(status) && record.kind !== 'G1') {
      const gate = record as unknown as Gate;
      return <AdminGateDecision key={`${gate.id}:${gate.version}`} api={api} gate={gate} disabled={busy}
        onSaved={() => { setNotice({ message: 'Review decision recorded.' }); setRefresh(value => value + 1); }} />;
    }
    if (view === 'resources' && id) {
      const actions = status === 'unavailable' ? ['restore'] : status === 'published' ? ['delist'] : [];
      if (stringValue(record, 'canonicalUrl').startsWith('https://')) actions.push('opt_out');
      if (!actions.length) return null;
      const currentAction = actions.includes(resourceAction) ? resourceAction : actions[0];
      return <form className="ci-gate-form" onSubmit={event => {
        event.preventDefault();
        void mutate(`/admin/resources/${encodeURIComponent(id)}/action`, { action: currentAction, comment: redactKnownPatterns(comment.trim()).sourceText }, 'Resource status updated.');
      }}>
        <label>Resource action<select value={currentAction} onChange={event => setResourceAction(event.target.value)}>
          {actions.map(action => <option key={action} value={action}>{readable(action)}</option>)}
        </select></label>
        <label>Action reason<textarea required rows={3} maxLength={500} value={comment} onChange={event => setComment(event.target.value)} /></label>
        <button className="ci-secondary" type="submit" disabled={busy || !comment.trim()}>Apply resource action</button>
      </form>;
    }
    return null;
  }

  function renderInspector(record: RecordData) {
    const details = fieldList(record, [
      ['Stage', ['stage']], ['Role', ['roleId', 'subjectId']], ['Role version', ['roleVersion']], ['Course', ['courseId', 'course_id']], ['Version', ['version', 'courseVersion']],
      ['Provider', ['provider', 'model', 'mode']], ['Prompt version', ['promptVersion']], ['Attempts', ['attempts', 'attemptCount']],
      ['Duration (ms)', ['latencyMs', 'durationMs']], ['Creator', ['creatorName']], ['Language', ['language']],
      ['Minutes', ['minutes']], ['Licence', ['licence']], ['Role', ['role']], ['Metric value', ['value', 'count']],
    ]);
    const createdAt = stringValue(record, 'createdAt', 'startedAt');
    const updatedAt = stringValue(record, 'updatedAt');
    const summary = stringValue(record, 'summary', 'provenance', 'reason', 'detail');
    const failure = stringValue(record, 'failureReason', 'lastError', 'errorMessage');
    const rawSourceUrl = stringValue(record, 'canonicalUrl');
    const sourceUrl = rawSourceUrl && safeHref(rawSourceUrl);
    return <aside className="ci-admin-inspector" aria-label="Selected record">
      {status && <Badge tone={tone(status)}>{readable(status)}</Badge>}
      <h3>{titleOf(record, view) || 'Record details'}</h3>
      {summary && <p>{summary}</p>}
      {failure && <Feedback error>{failure}</Feedback>}
      {details.length > 0 || createdAt || updatedAt ? <dl>{details.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
        {createdAt && <div><dt>Recorded</dt><dd>{formatDate(createdAt)}</dd></div>}
        {updatedAt && updatedAt !== createdAt && <div><dt>Updated</dt><dd>{formatDate(updatedAt)}</dd></div>}</dl> : null}
      {sourceUrl && <a href={sourceUrl} rel="noopener noreferrer">Open original resource <Icon name="arrow" size={14} /></a>}
      {view === 'gates' && <GateArtifacts payload={record.reviewPayload} />}
      {view === 'gates' && ['approved', 'rejected'].includes(status) && <AiGateReview payload={record.reviewPayload} />}
      {view === 'gates' && record.kind === 'G3' && ['pending', 'changes_requested'].includes(status) &&
        <ResourceDiscovery key={stringValue(record, 'id')} api={api} gate={record} onChanged={() => setRefresh(value => value + 1)} />}
      {view === 'pipelines' && stringValue(record, 'id') && <AiStageRuns api={api} jobId={stringValue(record, 'id')} status={status} refresh={refresh} onChanged={() => setRefresh(value => value + 1)} />}
      {view === 'pipelines' && status === 'review' && <button type="button" className="ci-secondary" onClick={() => {
        changeView('gates');
        setQuery(stringValue(record, 'roleId'));
        setStatusFilter('pending');
      }}>Open pending reviews <Icon name="arrow" size={15} /></button>}
      {renderActions(record)}
    </aside>;
  }

  return <section className="capx-intel ci-workspace" aria-labelledby="capx-intel-admin-heading">
    <header className="ci-workspace-header"><div><h1 id="capx-intel-admin-heading">Intelligence Operations</h1><p>Review curriculum, oversee provider usage, and publish approved courses.</p></div>
      <div className="ci-actions">{session.demo && <Badge>Fictional demo</Badge>}
        <button type="button" className="ci-secondary" disabled={busy} onClick={() => setRefresh(old => old + 1)}><Icon name="refresh" size={16} />Refresh</button>
      </div>
    </header>
    <nav className="ci-nav" aria-label="Intelligence operations">{views.map(item => <button type="button" key={item.id} aria-current={item.id === view ? 'page' : undefined} onClick={() => changeView(item.id)}>
      <Icon name={item.icon} size={16} />{item.title}</button>)}</nav>
    {notice && <Feedback error={notice.error}>{notice.message}</Feedback>}
    {view === 'runs' && <BudgetSummary api={api} refresh={refresh} />}
    {view === 'runs' && <AiOperations api={api} refresh={refresh} />}
    {view === 'settings' && <Settings api={api} refresh={refresh} busy={busy} mutate={mutate} />}
    {heading && <section className="ci-region">
      <SectionHeading title={heading.heading} detail={heading.detail}>
        {view === 'analytics' && filtered.length > 0 && <button type="button" className="ci-secondary" onClick={() => exportRows(filtered.map(item => item.record))}>Export visible rows</button>}
        {statusFilters[view] && <label className="ci-filter-label"><span>Status</span><select aria-label="Filter by status" value={statusFilter} onChange={event => {
          setStatusFilter(event.target.value);
          setCursor(null);
          setSelectedId('');
          setComment('');
          setResourceAction('');
        }}><option value="">All statuses</option>{statusFilters[view]?.map(status => <option key={status} value={status}>{readable(status)}</option>)}</select></label>}
        {sourceRows.length > 0 && <label className="ci-search"><Icon name="search" size={16} /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search visible rows" aria-label="Search visible rows" /></label>}
      </SectionHeading>
      {response.loading && !response.data && <Skeleton />}
      {Boolean(response.error) && <Feedback error>{errorText(response.error)}</Feedback>}
      {response.data && !filtered.length && <Empty title={query ? 'No rows match this search' : statusFilter ? 'No rows match this status' : heading.empty} />}
      {filtered.length > 0 && <div className="ci-operations-layout"><div className="ci-table-wrap"><table className="ci-table ci-operations-table">
        <thead><tr><th scope="col">{view === 'pipelines' ? 'Pipeline' : view === 'resources' ? 'Resource' : 'Record'}</th>
          <th scope="col">{view === 'analytics' ? 'Value' : 'Status'}</th><th scope="col">Updated</th></tr></thead>
        <tbody>{filtered.map(item => {
          const recordStatus = displayedStatus(item.record);
          return <tr key={item.id} className={selectedRow?.id === item.id ? 'ci-selected-row' : undefined}>
            <th scope="row"><button type="button" className="ci-table-link" aria-pressed={selectedRow?.id === item.id} onClick={() => { setSelectedId(item.id); setComment(''); setResourceAction(''); }}>
              <Icon name={heading.icon} size={15} />{titleOf(item.record, view) || item.id}</button></th>
            <td>{view === 'analytics' ? numberValue(item.record, 'value', 'count') ?? '—' : recordStatus ? <Badge tone={tone(recordStatus)}>{readable(recordStatus)}</Badge> : '—'}</td>
            <td>{formatDate(stringValue(item.record, 'updatedAt', 'createdAt', 'startedAt'))}</td>
          </tr>;
        })}</tbody></table></div>{row && renderInspector(row)}</div>}
      {(nextCursor || cursor) && <div className="ci-actions ci-pagination">{cursor && <button type="button" className="ci-secondary" onClick={() => setCursor(null)}>First page</button>}
        {nextCursor && <button type="button" className="ci-secondary" onClick={() => setCursor(nextCursor)}>Next page<Icon name="arrow" size={15} /></button>}</div>}
    </section>}
    {view === 'resources' && <SourceHealth api={api} refresh={refresh} />}
    {view === 'users' && <AuditTable api={api} refresh={refresh} />}
  </section>;
}
