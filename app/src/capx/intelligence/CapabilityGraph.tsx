import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import type { Capability, GraphNode, Role } from './types';
import { readable } from './format';
import { Badge, Empty, Icon } from './ui';

type Lane = 'shared' | 'inferred' | 'branch' | 'awaiting';

const lanes: { id: Lane; title: string; tone: 'mint' | 'blue' | 'purple' | 'amber' }[] = [
  { id: 'shared', title: 'Shared foundation', tone: 'mint' },
  { id: 'inferred', title: 'Inferred prerequisite', tone: 'blue' },
  { id: 'branch', title: 'Company branch', tone: 'purple' },
  { id: 'awaiting', title: 'Awaiting validation', tone: 'amber' },
];

function classify(node: GraphNode, shared: Set<string>): Lane {
  if (node.kind === 'awaiting') return 'awaiting';
  if (node.kind === 'inferred') return 'inferred';
  return shared.has(node.id) ? 'shared' : 'branch';
}

export function CapabilityGraph({ role, capabilities, selectedId, onSelect, changedIds = [] }: {
  role: Role;
  capabilities: Map<string, Capability>;
  selectedId?: string;
  onSelect: (id: string) => void;
  changedIds?: string[];
}) {
  const [view, setView] = useState<'graph' | 'table'>('graph');
  const [search, setSearch] = useState('');
  const [scale, setScale] = useState(1);
  const scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const shared = new Set(role.sharedFoundationIds);
  const explicit = new Set(role.requirements.map(req => req.capabilityId));
  const fallbackNodes: GraphNode[] = role.capabilityIds.map(id => ({
    id,
    title: capabilities.get(id)?.title ?? readable(id),
    kind: explicit.has(id) ? 'explicit' : 'inferred',
    validation: capabilities.get(id)?.validation ?? 'awaiting_validation',
    requirementIds: role.requirements.filter(req => req.capabilityId === id).map(req => req.id),
  }));
  const nodes = role.graph?.nodes ?? fallbackNodes;
  const topologicalOrder = role.graph?.orderedIds ?? [];
  const sortOrder = new Map(topologicalOrder.map((id, index) => [id, index]));
  const groups = lanes.map(lane => ({
    ...lane,
    nodes: nodes.filter(node => classify(node, shared) === lane.id)
      .sort((a, b) => (sortOrder.get(a.id) ?? Infinity) - (sortOrder.get(b.id) ?? Infinity)),
  }));
  const query = search.toLowerCase().trim();
  const matches = (node: GraphNode) => (node.title + ' ' + node.id).toLowerCase().includes(query);
  const column = 222;
  const row = 66;
  const width = column * groups.length;
  const height = Math.max(246, 63 + Math.max(0, ...groups.map(group => group.nodes.length)) * row);
  const coordinates = new Map(groups.flatMap((group, laneIndex) => group.nodes.map((node, index) =>
    [node.id, { x: laneIndex * column + 16, y: 54 + index * row }] as const)));
  const edges = role.graph?.edges ?? [];
  const selected = nodes.find(node => node.id === selectedId) ?? nodes[0];
  const selectedLane = selected && lanes.find(lane => lane.id === classify(selected, shared));
  const selectedCapability = selected && capabilities.get(selected.id);
  const relatedEdges = edges.filter(edge => edge.to === selected?.id || edge.from === selected?.id);
  const titleFor = (id: string) => nodes.find(node => node.id === id)?.title ?? capabilities.get(id)?.title ?? readable(id);

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (event.button !== 0 || event.pointerType === 'touch' || typeof target.closest !== 'function' || target.closest('button')) return;
    drag.current = { x: event.clientX, y: event.clientY, left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pan(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    event.currentTarget.scrollLeft = drag.current.left + drag.current.x - event.clientX;
    event.currentTarget.scrollTop = drag.current.top + drag.current.y - event.clientY;
  }

  function fit() {
    if (!scroller.current) return;
    setScale(Math.max(0.55, Math.min(1, scroller.current.clientWidth / width)));
    scroller.current.scrollTo({ top: 0, left: 0 });
  }

  // Fit every lane into view on first render (projector widths clipped the last lane); manual zoom stays manual.
  const autoFitted = useRef(false);
  useEffect(() => {
    const element = scroller.current;
    if (autoFitted.current || !element || view !== 'graph') return;
    autoFitted.current = true;
    if (element.clientWidth < width) setScale(Math.max(0.55, Math.min(1, element.clientWidth / width)));
  }, [width, view]);

  if (!nodes.length) return <Empty title="No capability map yet">Compile a work profile to see its requirements and prerequisites.</Empty>;

  return <>
    <div className="ci-graph-toolbar">
      <label className="ci-search"><Icon name="search" size={16} /><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Find a capability" aria-label="Find a capability" /></label>
      <div className="ci-segment" aria-label="Capability map view">
        <button type="button" aria-pressed={view === 'graph'} onClick={() => setView('graph')}>Graph</button>
        <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>Table</button>
      </div>
      {view === 'graph' && <div className="ci-zoom" aria-label="Graph zoom">
        <button type="button" className="ci-icon-button" aria-label="Zoom out" disabled={scale <= 0.55} onClick={() => setScale(old => Math.max(0.55, old - 0.15))}><Icon name="minus" size={15} /></button>
        <output>{Math.round(scale * 100)}%</output>
        <button type="button" className="ci-icon-button" aria-label="Zoom in" disabled={scale >= 1.6} onClick={() => setScale(old => Math.min(1.6, old + 0.15))}><Icon name="plus" size={15} /></button>
        <button type="button" className="ci-icon-button" aria-label="Fit graph to view" onClick={fit}><Icon name="fit" size={16} /></button>
      </div>}
    </div>
    {query && !nodes.some(matches) && <p className="ci-inline-note" role="status">No capabilities match this search.</p>}
    <div className="ci-graph-layout">
      {view === 'graph' ? <div className="ci-graph-scroll" ref={scroller} tabIndex={0} aria-label="Scrollable capability graph"
        onPointerDown={startDrag} onPointerMove={pan} onPointerUp={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}>
        <div className="ci-graph-stage" style={{ width, height, zoom: scale }}>
          <svg width={width} height={height} className="ci-edges" aria-hidden="true">
            {edges.map(edge => {
              const from = coordinates.get(edge.from);
              const to = coordinates.get(edge.to);
              if (!from || !to) return null;
              const active = edge.from === selected?.id || edge.to === selected?.id;
              const x1 = from.x + (from.x <= to.x ? 186 : 0);
              const x2 = to.x + (from.x > to.x ? 186 : 0);
              const y1 = from.y + 25;
              const y2 = to.y + 25;
              const control = from.x === to.x ? x1 + 27 : (x1 + x2) / 2;
              return <path key={`${edge.from}-${edge.to}`} className={active ? 'ci-edge-active' : undefined}
                d={`M${x1} ${y1} C${control} ${y1}, ${control} ${y2}, ${x2} ${y2}`} />;
            })}
          </svg>
          {groups.map((group, index) => <div key={group.id} className={`ci-graph-lane ci-${group.tone}`} style={{ left: index * column }}>
            <div className="ci-graph-lane-title"><span aria-hidden="true" />{group.title}<b>{group.nodes.length}</b></div>
            {group.nodes.map(node => {
              const point = coordinates.get(node.id)!;
              return <button type="button" className={`ci-node${matches(node) ? '' : ' ci-dim'}${changedIds.includes(node.id) ? ' ci-node-changed' : ''}`} key={node.id}
                style={{ top: point.y }} aria-pressed={selected?.id === node.id} onClick={() => onSelect(node.id)}>
                <span className="ci-node-icon"><Icon name={group.id === 'inferred' ? 'branch' : group.id === 'awaiting' ? 'clock' : 'layers'} size={14} /></span>
                <span>{node.title}</span>
              </button>;
            })}
          </div>)}
        </div>
      </div> : <div className="ci-table-wrap"><table className="ci-table">
        <thead><tr><th scope="col">Capability</th><th scope="col">Category</th><th scope="col">Validation</th></tr></thead>
        <tbody>{groups.flatMap(group => group.nodes.filter(matches).map(node => <tr key={node.id} className={selected?.id === node.id ? 'ci-selected-row' : undefined}>
          <th scope="row"><button className="ci-table-link" type="button" aria-pressed={selected?.id === node.id} onClick={() => onSelect(node.id)}>{node.title}</button></th>
          <td><Badge tone={group.tone}>{group.title}</Badge></td><td>{readable(node.validation)}</td>
        </tr>))}</tbody>
      </table></div>}
      {selected && <aside className="ci-node-detail" aria-label="Selected capability" aria-live="polite" tabIndex={0}>
        {selectedLane && <Badge tone={selectedLane.tone}>{selectedLane.title}</Badge>}
        {selected.kind === 'inferred' && shared.has(selected.id) && <span className="ci-row-note">Part of the shared foundation</span>}
        <h3>{selected.title}</h3>
        {selectedCapability?.description && <p>{selectedCapability.description}</p>}
        {selected.reason && <p>{selected.reason}</p>}
        <dl><dt>Registry validation</dt><dd><Badge tone={selected.validation === 'awaiting_validation' ? 'amber' : selected.validation === 'supervised' ? 'blue' : 'mint'}>{readable(selected.validation)}</Badge></dd></dl>
        {relatedEdges.length > 0 && <><h4>Prerequisite links</h4><ul>{relatedEdges.map(edge => <li key={`${edge.from}-${edge.to}`}><strong>{titleFor(edge.from)} → {titleFor(edge.to)}</strong>{edge.reason && <small>{edge.reason}</small>}</li>)}</ul></>}
      </aside>}
    </div>
  </>;
}
