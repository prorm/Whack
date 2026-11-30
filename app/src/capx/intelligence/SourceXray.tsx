import type { ReactNode } from 'react';
import type { Capability, Redaction, Requirement, Role } from './types';
import { readable } from './format';
import { Badge, Empty, Icon } from './ui';

function spanOf(redaction: Redaction) {
  return redaction.span ?? { start: redaction.start ?? -1, end: redaction.end ?? -1 };
}

function renderHighlights(source: string, requirements: Requirement[], redactions: Redaction[], selectedId: string | undefined) {
  const exactRequirements = requirements.filter(req => req.span.start >= 0 && req.span.end <= source.length && source.slice(req.span.start, req.span.end) === req.quote);
  const masks = redactions.map(redaction => ({ ...spanOf(redaction), category: redaction.category }))
    .filter(span => span.start >= 0 && span.end <= source.length && span.start < span.end);
  const bounds = [...new Set([0, source.length, ...exactRequirements.flatMap(req => [req.span.start, req.span.end]), ...masks.flatMap(span => [span.start, span.end])])].sort((a, b) => a - b);
  return bounds.slice(0, -1).map((start, index): ReactNode => {
    const end = bounds[index + 1];
    const text = source.slice(start, end);
    const mask = masks.find(span => span.start <= start && end <= span.end);
    if (mask) return <mark className="ci-mask" title={readable(mask.category)} key={start}>{text}</mark>;
    const requirementsHere = exactRequirements.filter(req => req.span.start <= start && end <= req.span.end);
    if (!requirementsHere.length) return text;
    const selected = requirementsHere.some(req => (req.capabilityId ?? req.id) === selectedId);
    return <mark className={selected ? 'ci-span-active' : requirementsHere.some(req => !req.capabilityId) ? 'ci-span-pending' : undefined} key={start}>{text}</mark>;
  });
}

export type PriorityEdits = Record<string, Pick<Requirement, 'priority' | 'level'>>;

export function SourceXray({ role, capabilities, selectedId, onSelect, priorityEdits, onPriority, onLevel, reviewing }: {
  role: Role;
  capabilities: Map<string, Capability>;
  selectedId?: string;
  onSelect: (id: string) => void;
  priorityEdits: PriorityEdits;
  reviewing: boolean;
  onPriority: (requirement: Requirement, priority: Requirement['priority']) => void;
  onLevel: (requirement: Requirement, level: Requirement['level']) => void;
}) {
  const source = role.sourceText ?? role.sanitizedSource ?? role.source ?? '';
  const redactions = role.redactions ?? [];

  return <div className="ci-xray">
    <section className="ci-xray-source" aria-label="Sanitized work source">
      <div className="ci-panel-heading"><Icon name="source" size={17} /><h3>Work source</h3><span className="ci-data">{source.length.toLocaleString()} UTF-16 units</span></div>
      {source ? <div className="ci-source-text" tabIndex={0}>{renderHighlights(source, role.requirements, redactions, selectedId)}</div> : <Empty title="No source text available">Open or compile an employer-owned draft to inspect its source.</Empty>}
      <details className="ci-redactions"><summary>Known patterns redacted <strong>{redactions.length}</strong></summary>
        {redactions.length ? <ul>{redactions.map((redaction, index) => {
          const span = spanOf(redaction);
          return <li key={index}>{readable(redaction.category)} <span className="ci-data">{span.start}–{span.end}</span></li>;
        })}</ul> : <p>No known secret patterns were detected in this source.</p>}
      </details>
    </section>
    <section className="ci-xray-task" aria-label="Normalized requirements">
      <div className="ci-panel-heading"><Icon name="layers" size={17} /><h3>Normalized requirements</h3><span className="ci-data">{role.requirements.length} {role.requirements.length === 1 ? 'match' : 'matches'}</span></div>
      {role.requirements.length ? <ul className="ci-req-list">
        {role.requirements.map(requirement => {
          const selected = selectedId === (requirement.capabilityId ?? requirement.id);
          const capability = requirement.capabilityId ? capabilities.get(requirement.capabilityId) : undefined;
          const title = capability?.title ?? (requirement.capabilityId ? readable(requirement.capabilityId) : requirement.quote);
          const edits = priorityEdits[requirement.id];
          return <li key={requirement.id} data-selected={selected}>
            <button type="button" className="ci-req-pick" aria-pressed={selected} onClick={() => onSelect(requirement.capabilityId ?? requirement.id)}>
              <span><strong>{title}</strong><q>{requirement.quote}</q></span>
              <Badge tone={requirement.status === 'awaiting_validation' ? 'amber' : 'neutral'}>{requirement.status === 'awaiting_validation' ? 'Awaiting validation' : (edits?.priority ?? requirement.priority) === 'must' ? 'Must have' : 'Nice to have'}</Badge>
            </button>
            {(selected || reviewing) && <div className="ci-req-detail">
              {requirement.reason && <p>{requirement.reason}</p>}
              {requirement.alias && <p>Matched “{requirement.alias}”{requirement.provenance && ` from ${requirement.provenance}`}.</p>}
              {!!requirement.candidateAliases?.length && <ul>{requirement.candidateAliases.map(alias => <li key={`${alias.capabilityId}-${alias.label}`}>{alias.label} · {alias.provenance}</li>)}</ul>}
              <small className="ci-data">Source offsets {requirement.span.start}–{requirement.span.end}</small>
              {reviewing && <div className="ci-req-edit">
                <label>Priority<select value={edits?.priority ?? requirement.priority} onChange={event => onPriority(requirement, event.target.value as Requirement['priority'])}><option value="must">Must have</option><option value="nice">Nice to have</option></select></label>
                <label>Level<select value={edits?.level ?? requirement.level} onChange={event => onLevel(requirement, event.target.value as Requirement['level'])}><option value="awareness">Awareness</option><option value="working">Working</option><option value="proficient">Proficient</option></select></label>
              </div>}
            </div>}
          </li>;
        })}
      </ul> : <Empty title="No requirements mapped">Add a specific action and work context to the profile, then compile.</Empty>}
    </section>
  </div>;
}
