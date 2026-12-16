import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Background, Controls, MarkerType, MiniMap, ReactFlow, ReactFlowProvider, useReactFlow, type Edge as FlowEdge, type Node as FlowNode } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { DataTable } from '../components/DataTable'
import { PageHead } from '../components/ui'
import { useScopeKey } from '../components/ScopeSync'
import { edgeTypes, nodeTypes, type NodeData } from '../components/netflow'
import { SUPPLIERS, fmtDate } from '../prototype/data'
import { useMaster } from '../prototype/master'
import { NETWORK_LABEL } from '../prototype/network'
import { RepresentativeBadge } from '../prototype/parts'
import {
  BASIS_LABEL, COL_W, LAYERS, LINK_LABEL, NODE_W, ROW_H, buildGraph, defaultView, layout, nodeRating, shownView,
  type GLink, type Graph, type Layer, type ViewState,
} from '../prototype/netgraph'

// Supply network (screen 20), the explorer. Every role may view it (Annex E). Everything invented is labelled Representative; real producer sites, owners, countries and
// trade corridors come from the Credibl samples and carry their own source, date and licence. A link the licence does not allow is not drawn, named or counted.
// "Same country" links are context only: they never say who supplies whom or who owns what.
const STORE = 'proto.netview.v1.'
const loadView = (scope: string): ViewState => {
  const d = defaultView()
  try {
    const v = JSON.parse(localStorage.getItem(STORE + scope) ?? 'null') as Partial<ViewState> | null
    if (v && typeof v === 'object') return { ...d, ...v, layers: { ...d.layers, ...(v.layers ?? {}) }, tiers: { ...d.tiers, ...(v.tiers ?? {}) } }
  } catch { /* none */ }
  return d
}
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const asOfText = (s: string | null) => (s == null ? 'Not supplied' : /^\d{4}-\d{2}-\d{2}$/.test(s) ? fmtDate(s) : s)

export function Network() {
  return <ReactFlowProvider><NetworkInner /></ReactFlowProvider>
}

function NetworkInner() {
  const scope = useScopeKey()
  const master = useMaster()
  const graph = useMemo<Graph>(() => buildGraph(), [master]) // eslint-disable-line react-hooks/exhaustive-deps
  const [view, setViewRaw] = useState<ViewState>(() => loadView(scope))
  const [loadedFor, setLoadedFor] = useState(scope)
  // another person on the same tab has their own saved view
  if (loadedFor !== scope) { setLoadedFor(scope); setViewRaw(loadView(scope)) }
  const setView = useCallback((fn: (v: ViewState) => ViewState) => {
    setViewRaw((v) => { const n = fn(v); try { localStorage.setItem(STORE + scope, JSON.stringify(n)) } catch { /* ignore */ } return n })
  }, [scope])
  // a supplier the master no longer holds cannot be the centre
  const supplierOk = SUPPLIERS.some((s) => s.id === view.supplier)
  const v: ViewState = useMemo(() => {
    const capParam = Number(new URLSearchParams(window.location.search).get('cap'))
    const cap = Number.isFinite(capParam) && capParam >= 5 ? Math.min(capParam, view.cap) : view.cap
    return { ...view, supplier: supplierOk ? view.supplier : SUPPLIERS[0]?.id ?? 'B', cap }
  }, [view, supplierOk])
  const shown = useMemo(() => shownView(graph, v), [graph, v])
  const lay = useMemo(() => layout(shown.nodes, shown.links, () => 0), [shown])
  const [picked, setPicked] = useState<{ type: 'node' | 'link'; id: string } | null>(null)
  const rf = useReactFlow()
  const wrap = useRef<HTMLDivElement>(null)

  const open = useCallback((id: string) => setPicked({ type: 'node', id }), [])
  const move = useCallback((id: string, key: string) => {
    // arrow keys: right and left follow the links to the next and previous tier; up and down step through the same tier
    const here = lay.placed[id]; if (!here) return
    const sameCol = shown.nodes.filter((n) => lay.placed[n.id]?.col === here.col).sort((a, b) => lay.placed[a.id].y - lay.placed[b.id].y)
    let target: string | undefined
    if (key === 'ArrowDown') target = sameCol[sameCol.findIndex((n) => n.id === id) + 1]?.id
    else if (key === 'ArrowUp') target = sameCol[sameCol.findIndex((n) => n.id === id) - 1]?.id
    else {
      const dir = key === 'ArrowRight' ? 1 : -1
      const cands = shown.links.filter((l) => l.kind !== 'corridor').flatMap((l) => [l.from === id ? l.to : l.to === id ? l.from : null]).filter((x): x is string => !!x)
        .filter((x) => lay.placed[x] && Math.sign(lay.placed[x].col - here.col) === dir).sort((a, b) => lay.placed[a].y - lay.placed[b].y)
      target = cands[0]
    }
    if (target) (wrap.current?.querySelector(`[data-nid="${CSS.escape(target)}"]`) as HTMLElement | null)?.focus()
  }, [lay, shown])

  const { nodes, edges } = useMemo(() => {
    const ns: FlowNode[] = shown.nodes.map((g) => {
      const p = lay.placed[g.id]
      const data: NodeData = {
        g, rating: nodeRating(g), caption: null, badge: null, dim: false, match: false, selected: picked?.type === 'node' && picked.id === g.id, onPath: false, sizeStep: 0, colour: 'rating', open, move,
      }
      return { id: g.id, type: 'gnode', position: { x: p.x, y: p.y }, data, draggable: false, selectable: false, focusable: false, width: p.w, height: p.h }
    })
    const countryCol = Object.values(lay.placed).filter((p) => shown.nodes.find((n) => n.id === p.id)?.kind === 'country')
    const boundaries = countryCol.length ? [...countryCol.map((p) => p.y + p.h / 2 - ROW_H / 2), countryCol.reduce((m, p) => Math.max(m, p.y + p.h / 2 + ROW_H / 2), 0)] : []
    const es: FlowEdge[] = shown.links.map((l: GLink) => {
      const a = lay.placed[l.from]; const b = lay.placed[l.to]
      const leftToRight = a.x <= b.x
      const [src, dst] = leftToRight ? [l.from, l.to] : [l.to, l.from]
      const sp = lay.placed[src]; const dp = lay.placed[dst]
      const base: Partial<FlowEdge> = {
        id: l.id, source: src, target: dst, sourceHandle: 'r', targetHandle: 'l', className: `net-edge net-edge-${l.basis} link-${l.kind}`,
        ariaLabel: `${graph.byId[l.from].name} ${LINK_LABEL[l.kind]} ${graph.byId[l.to].name}. ${BASIS_LABEL[l.basis]}.`,
        markerEnd: l.kind === 'located' ? undefined : { type: MarkerType.ArrowClosed },
        style: l.inferred ? { strokeDasharray: '6 4' } : l.kind === 'located' ? { strokeDasharray: '2 4' } : l.kind === 'corridor' ? { strokeDasharray: '8 3 2 3' } : undefined,
        label: l.inferred ? 'Inferred' : l.kind === 'corridor' ? 'derived' : undefined,
      }
      if (l.kind === 'corridor') return { ...base, type: 'arc', sourceHandle: 'r', targetHandle: 'rt', source: l.from, target: l.to } as FlowEdge
      // a registry match crosses the country band: along the gaps between its rows
      const crosses = l.kind === 'registry' && boundaries.length > 0 && countryCol.some((c) => c.x > sp.x && c.x < dp.x)
      if (crosses) {
        const cy = dp.y + dp.h / 2
        const gapY = boundaries.reduce((best, y) => (Math.abs(y - cy) < Math.abs(best - cy) ? y : best), boundaries[0])
        const cx = countryCol[0].x
        return { ...base, type: 'lane', data: { lane1: cx - (COL_W - NODE_W) / 2, lane2: cx + NODE_W + (COL_W - NODE_W) / 2, gapY }, label: 'registry match' } as FlowEdge
      }
      return base as FlowEdge
    })
    return { nodes: ns, edges: es }
  }, [shown, lay, graph, picked, open, move])

  // fit the view whenever the set of boxes changes
  const sig = shown.nodes.map((n) => n.id).join('|')
  useEffect(() => { const t = setTimeout(() => { void rf.fitView({ padding: 0.12, duration: reducedMotion() ? 0 : 250 }) }, 60); return () => clearTimeout(t) }, [sig, rf])

  const setLayer = (l: Layer, on: boolean) => setView((x) => ({ ...x, layers: { ...x.layers, [l]: on, ...(l === 'corridors' && on ? { countries: true } : {}), ...(l === 'countries' && !on ? { corridors: false } : {}) } }))
  const reset = () => { setView(() => defaultView()); setPicked(null); setTimeout(() => { void rf.fitView({ padding: 0.12, duration: reducedMotion() ? 0 : 250 }) }, 80) }
  const noRegistry = !shown.links.some((l) => l.kind === 'registry') && !graph.links.some((l) => l.kind === 'registry')
  const nameOf = (id: string) => graph.byId[id]?.name ?? id
  const picklink = picked?.type === 'link' ? shown.links.find((l) => l.id === picked.id) ?? null : null
  const pickNode = picked?.type === 'node' ? graph.byId[picked.id] ?? null : null

  return (
    <div className="page">
      <PageHead title="Supply network">
        The selected supplier and what surrounds it: the plants it supplies, the products they make, the country it is in and the real producer sites in that country. Click a box or a line to see its source, date and licence.
      </PageHead>
      <div className="row"><RepresentativeBadge /><span className="badge b-sim" data-testid="network-label">{NETWORK_LABEL}</span><span className="muted small">Suppliers, plants, products and every supply link are invented for the pilot. Producer sites, owners, countries and trade corridors come from the Credibl samples and say so.</span></div>

      <section className="card">
        <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div className="field"><label htmlFor="net-sup">Supplier at the centre</label>
            <select id="net-sup" value={v.supplier} onChange={(e) => { setView((x) => ({ ...x, supplier: e.target.value })); setPicked(null) }}>{SUPPLIERS.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.country})</option>)}</select></div>
          <fieldset className="field net-fs" aria-label="Depth"><legend>Depth</legend>
            {[1, 2, 3].map((d) => <label key={d} className="row" style={{ gap: 4 }}><input type="radio" name="net-depth" disabled={v.whole} checked={v.depth === d} onChange={() => setView((x) => ({ ...x, depth: d as 1 | 2 | 3 }))} /> {d}</label>)}
          </fieldset>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" id="net-whole" checked={v.whole} onChange={(e) => setView((x) => ({ ...x, whole: e.target.checked }))} /> Show whole network</label>
          <button type="button" className="btn" onClick={() => void rf.fitView({ padding: 0.12, duration: reducedMotion() ? 0 : 250 })}>Fit view</button>
          <button type="button" className="btn" onClick={reset}>Reset view</button>
        </div>
        <fieldset className="row net-fs" aria-label="Layers" style={{ gap: 14, flexWrap: 'wrap', marginTop: 8 }}><legend className="small muted">Layers</legend>
          {LAYERS.map((l) => (
            <label key={l.id} className="row" style={{ gap: 6 }}>
              <input type="checkbox" data-layer={l.id} checked={l.id === 'corridors' ? v.layers.corridors && v.layers.countries : v.layers[l.id]} onChange={(e) => setLayer(l.id, e.target.checked)} /> {l.label}
            </label>
          ))}
        </fieldset>
        <p className="muted small" style={{ margin: '6px 0' }} data-testid="network-bounds">
          Showing {shown.nodes.length} of {graph.nodes.length} boxes{v.whole ? ' (whole network)' : ` within ${v.depth} step${v.depth === 1 ? '' : 's'} of the chosen supplier`}
          {shown.capped ? `, capped at ${v.cap}: ${shown.totalNodes - shown.nodes.length} nearest-last boxes left out` : ''}. The pilot has no network service: this page holds the whole pilot network in your browser and shows a bounded part of it. The build will fetch the network from the server in pages, with a limit on depth and size.
        </p>
        <div ref={wrap} style={{ height: 560, marginTop: 6, border: '1px solid var(--border)', borderRadius: 8 }} data-testid="network-canvas" onKeyDown={(e) => { if (e.key === 'Escape') setPicked(null) }}>
          <ReactFlow
            nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} fitView minZoom={0.15} maxZoom={1.6} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false}
            elementsSelectable={false} onEdgeClick={(_, e) => setPicked({ type: 'link', id: e.id })} onPaneClick={() => setPicked(null)} proOptions={{ hideAttribution: true }}
          >
            <Background /><Controls showInteractive={false} /><MiniMap pannable zoomable ariaLabel="Overview of the network" nodeColor={(n) => ((n.data as NodeData)?.g.basis === 'real' ? '#1f5fbf' : '#8a8f98')} />
          </ReactFlow>
        </div>
        <ul className="net-legend small muted" aria-label="Legend">
          <li><span className="lg lg-solid" /> Supply or make link (Representative)</li>
          <li><span className="lg lg-dashed" /> Dashed, labelled “Inferred”: worked out, not licensed</li>
          <li><span className="lg lg-dotted" /> Dotted: same country, context only. Not a supply relationship</li>
          <li><span className="lg lg-dashdot" /> Dash-dot, labelled “derived”: trade corridor (C-03, derived only)</li>
          <li>◇ owner · ◆ producer site · ● country · ■ supplier · ▲ plant · ▣ product</li>
        </ul>
        {shown.hiddenNote && <div className="notice info" role="note" data-testid="hidden-links">Some links are not shown: not licensed</div>}
        {noRegistry && (
          <div className="notice info" role="note" data-testid="registry-gap">
            No candidate supplier has a genuine registry match, so nothing is linked across the gap between the real producer sites and the suppliers. They meet only through a shared country (context, not a supply relationship). Ownership is never invented for a candidate supplier.
          </div>
        )}
        <p className="muted small" style={{ marginBottom: 0 }} data-testid="licence-demo">
          Pilot demonstration of the licence mechanism: a few invented links are marked inferred (dashed) and a few are withheld as not licensed. Every invented link is Representative; none is a licensed source, and no real supply-link source is licensed yet.
        </p>
      </section>

      <section className="card" data-testid="network-detail">
        <header><h2>Detail</h2><span className="muted small">{pickNode ? pickNode.name : picklink ? `${nameOf(picklink.from)} to ${nameOf(picklink.to)}` : 'Choose a box or a line above'}</span></header>
        {pickNode ? <dl className="kv" style={{ gridTemplateColumns: '140px 1fr' }}><dt>Name</dt><dd>{pickNode.name}</dd><dt>Basis</dt><dd>{BASIS_LABEL[pickNode.basis]}</dd><dt>Source</dt><dd>{pickNode.source}</dd><dt>As of</dt><dd>{asOfText(pickNode.asOf)}</dd><dt>Licence</dt><dd>{pickNode.licence}</dd></dl>
          : picklink ? <dl className="kv" style={{ gridTemplateColumns: '140px 1fr' }}><dt>Link</dt><dd>{nameOf(picklink.from)} {LINK_LABEL[picklink.kind]} {nameOf(picklink.to)}</dd><dt>Basis</dt><dd>{BASIS_LABEL[picklink.basis]}</dd><dt>Source</dt><dd>{picklink.source}</dd><dt>As of</dt><dd>{asOfText(picklink.asOf)}</dd><dt>Licence</dt><dd>{picklink.licence}</dd></dl>
            : <div className="empty">Nothing chosen.</div>}
      </section>

      <section className="card" data-testid="network-links">
        <header><h2>Links shown</h2><span className="muted small" data-testid="link-count">{shown.links.length} link{shown.links.length === 1 ? '' : 's'}</span></header>
        <div className="table-wrap"><DataTable>
          <thead><tr><th>From</th><th>To</th><th>Type</th><th>Basis</th><th>Source</th><th>As of</th><th>Licence</th><th>Confidence</th></tr></thead>
          <tbody>{shown.links.map((l) => (
            <tr key={l.id} data-testid={`link-${l.id}`}>
              <td>{nameOf(l.from)}</td><td>{nameOf(l.to)}</td><td>{LINK_LABEL[l.kind]}</td>
              <td>{l.inferred ? <span className="badge b-warn">Inferred</span> : l.representative ? <span className="badge b-sim">Representative</span> : <span className="badge b-neutral">{BASIS_LABEL[l.basis]}</span>}</td>
              <td className="small">{l.source}</td><td className="small">{asOfText(l.asOf)}</td><td className="small">{l.licence}</td><td className="small">{l.confidence}</td>
            </tr>
          ))}</tbody>
        </DataTable></div>
        {shown.links.length === 0 && <div className="empty">No links in this view.</div>}
      </section>
      <p className="sr-only" aria-live="polite">{shown.nodes.length} boxes and {shown.links.length} links shown</p>
    </div>
  )
}

