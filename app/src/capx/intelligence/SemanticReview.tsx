import { useEffect, useRef, useState } from 'react';
import { errorText, readable } from './format';
import type { Api, Capability, Requirement, Role } from './types';
import { Badge, Feedback, Icon } from './ui';

export interface SemanticRequirement {
  capabilityId: string;
  quote: string;
  span: { start: number; end: number };
  confidence: number;
  priority: Requirement['priority'];
  level: Requirement['level'];
}

interface Analysis {
  mode: string;
  reason?: string | null;
  workUnits: { action: string; capabilityId: string; quote: string; start: number; end: number; priority: string; level: string; agreement: string }[];
  proposals: SemanticRequirement[];
  pending: { term: string; quote: string; start: number; reason: string }[];
  rejected: unknown[];
}

interface Opinion {
  mode: string;
  reason?: string;
  latencyMs?: number;
  proposals: SemanticRequirement[];
  rejected?: unknown[];
}

function proposalKey(proposal: SemanticRequirement) {
  return `${proposal.capabilityId}:${proposal.span.start}:${proposal.span.end}`;
}

export function SemanticReview({ api, role, capabilities, selected, onSelect }: {
  api: Api;
  role: Role;
  capabilities: Map<string, Capability>;
  selected: SemanticRequirement[];
  onSelect: (requirements: SemanticRequirement[]) => void;
}) {
  const [opinion, setOpinion] = useState<Opinion>();
  const [analysis, setAnalysis] = useState<Analysis>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function ask() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const result = await api<Opinion>(`/employer/roles/${encodeURIComponent(role.id)}/semantic-proposals`, {
        method: 'POST', body: { expectedVersion: role.version }, signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        const proposals = result.proposals.map(({ capabilityId, quote, span, confidence, priority, level }) => ({ capabilityId, quote, span, confidence, priority, level }));
        setOpinion({ ...result, proposals });
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(errorText(error));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function change(proposal: SemanticRequirement, fields?: Partial<SemanticRequirement>) {
    const key = proposalKey(proposal);
    const rest = selected.filter(item => proposalKey(item) !== key);
    onSelect(fields ? [...rest, { ...proposal, ...fields }] : rest);
  }

  async function analyse() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const result = await api<Analysis>(`/employer/roles/${encodeURIComponent(role.id)}/ai-analysis`, {
        method: 'POST', body: { expectedVersion: role.version }, signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setAnalysis(result);
        setOpinion({ mode: result.mode, reason: result.reason ?? undefined, proposals: result.proposals, rejected: result.rejected });
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(errorText(error));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return <details className="ci-semantic-review"><summary>Semantic review and AI requirement analysis</summary>
    <div className="ci-semantic-controls">
      <p>Run the A1 requirement analyst over the sanitized source. It proposes work units with exact quotes; nothing is added until you select it and confirm.</p>
      <button type="button" className="ci-secondary" disabled={loading} onClick={() => void analyse()}>
        <Icon name="layers" size={16} />{loading ? 'Analysing…' : 'Run AI requirement analysis'}
      </button>
    </div>
    {analysis && <div className="ci-semantic-result" aria-live="polite">
      <div className="ci-actions"><Badge tone={analysis.mode === 'live' ? 'mint' : analysis.mode === 'fixture' ? 'purple' : analysis.mode === 'cached' ? 'blue' : 'amber'}>
        {analysis.mode === 'fixture' ? 'Synthetic fixture · not a model' : readable(analysis.mode)}</Badge>
        <span className="ci-row-note">{analysis.workUnits.length} work units · {analysis.pending.length} awaiting validation · {analysis.rejected.length} rejected by validators</span></div>
      {analysis.reason && <p>{analysis.reason}</p>}
      {analysis.workUnits.length > 0 && <ul className="ci-semantic-proposals">{analysis.workUnits.slice(0, 12).map(unit => <li key={unit.capabilityId + unit.start}>
        <strong>{unit.action}</strong> → {capabilities.get(unit.capabilityId)?.title ?? unit.capabilityId} <Badge tone={unit.agreement === 'matches_compiler' ? 'neutral' : 'amber'}>{unit.agreement === 'matches_compiler' ? 'Matches compiler' : 'New: needs your review'}</Badge>
        <p><q>{unit.quote}</q> <span className="ci-data">{unit.start}–{unit.end} · {unit.priority} · {unit.level}</span></p></li>)}</ul>}
      {analysis.pending.length > 0 && <><h4>Awaiting validation</h4><ul>{analysis.pending.map(item => <li key={item.term + item.start}><q>{item.quote}</q>: {item.reason}</li>)}</ul></>}
    </div>}
    <div className="ci-semantic-controls">
      <p>Request advisory mappings for the current sanitized source. Only suggestions you select are included in your confirmation.</p>
      <button type="button" className="ci-secondary" disabled={loading} onClick={() => void ask()}>
        <Icon name="branch" size={16} />{loading ? 'Checking…' : 'Ask for a second opinion'}
      </button>
    </div>
    {error && <Feedback error>{error}</Feedback>}
    {opinion && <div aria-live="polite" className="ci-semantic-result">
      <div className="ci-actions"><Badge tone="blue">{readable(opinion.mode)}</Badge>
        {Number.isFinite(opinion.latencyMs) && <span className="ci-data">{Math.round(opinion.latencyMs!)} ms</span>}
        {opinion.rejected && opinion.rejected.length > 0 && <span className="ci-row-note">{opinion.rejected.length} proposals failed validation</span>}
      </div>
      {opinion.reason && <p>{opinion.reason}</p>}
      {opinion.proposals.length > 0 && <ul className="ci-semantic-proposals">{opinion.proposals.map(proposal => {
        const key = proposalKey(proposal);
        const chosen = selected.find(item => proposalKey(item) === key);
        const title = capabilities.get(proposal.capabilityId)?.title ?? readable(proposal.capabilityId);
        return <li key={key}>
          <label className="ci-checkbox"><input type="checkbox" checked={Boolean(chosen)} onChange={event => change(proposal, event.target.checked ? {} : undefined)} />
            Include {title}</label>
          <p><q>{proposal.quote}</q> <span className="ci-data">{proposal.span.start}–{proposal.span.end}</span></p>
          {chosen && <div className="ci-req-edit">
            <label>Priority<select value={chosen.priority} onChange={event => change(chosen, { priority: event.target.value as SemanticRequirement['priority'] })}><option value="must">Must have</option><option value="nice">Nice to have</option></select></label>
            <label>Level<select value={chosen.level} onChange={event => change(chosen, { level: event.target.value as SemanticRequirement['level'] })}><option value="awareness">Awareness</option><option value="working">Working</option><option value="proficient">Proficient</option></select></label>
          </div>}
        </li>;
      })}</ul>}
      {!opinion.proposals.length && !opinion.reason && <p>No additional anchored proposals passed validation.</p>}
    </div>}
  </details>;
}
