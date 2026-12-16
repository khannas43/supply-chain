import { useMemo, useState } from 'react'
import { Background, Controls, MarkerType, ReactFlow, type Edge as FlowEdge, type Node as FlowNode } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { DataTable } from '../components/DataTable'
import { PageHead } from '../components/ui'
import { SUPPLIERS, SUPPLIER_BY_ID, fmtDate } from '../prototype/data'
import { NETWORK_LABEL, networkFor, type Edge } from '../prototype/network'
import { RepresentativeBadge } from '../prototype/parts'

const BASIS_LABEL = { licensed: 'Licensed', inferred: 'Inferred', unlicensed: 'Not licensed' } as const

// Supply network (screen 20): the selected supplier at the centre and the licensed links to the plants it supplies and the products they make. Every role may
// view it (Annex E). Page data is representative and labelled so. An inferred link is dashed and labelled; it is never shown as licensed. A link the licence
// does not allow us to show is not drawn, named or counted.
export function Network() {
  const [sid, setSid] = useState('B')
  const [picked, setPicked] = useState<string | null>(null)
  const view = useMemo(() => networkFor(sid), [sid])
  const supplier = SUPPLIER_BY_ID[sid]
  const name = (id: string) => (id === sid ? supplier.name : view.plants.find((p) => p.id === id)?.name ?? view.products.find((r) => r.id === id)?.name ?? id)

  const { nodes, edges } = useMemo(() => {
    const ns: FlowNode[] = [{ id: sid, position: { x: 0, y: 150 }, data: { label: supplier.name }, className: 'net-node net-supplier', ariaLabel: `Supplier ${supplier.name}` }]
    view.plants.forEach((p, i) => ns.push({ id: p.id, position: { x: 280, y: 40 + i * 120 }, data: { label: `${p.name} (${p.country})` }, className: 'net-node net-plant', ariaLabel: `Plant ${p.name}` }))
    view.products.forEach((r, i) => ns.push({ id: r.id, position: { x: 580, y: 40 + i * 120 }, data: { label: r.name }, className: 'net-node net-product', ariaLabel: `Product ${r.name}` }))
    const es: FlowEdge[] = view.edges.map((e) => ({
      id: e.id, source: e.from, target: e.to, label: e.basis === 'inferred' ? 'Inferred' : undefined, markerEnd: { type: MarkerType.ArrowClosed },
      style: e.basis === 'inferred' ? { strokeDasharray: '6 4' } : undefined, className: `net-edge net-edge-${e.basis}`, ariaLabel: `${name(e.from)} to ${name(e.to)}, ${BASIS_LABEL[e.basis]}`,
    }))
    return { nodes: ns, edges: es }
  }, [view, sid]) // eslint-disable-line react-hooks/exhaustive-deps

  const edge: Edge | null = view.edges.find((e) => e.id === picked) ?? null

  return (
    <div className="page">
      <PageHead title="Supply network">
        The selected supplier, the plants it supplies and the products those plants make. Click a link or a box to see its source, date and licence.
      </PageHead>
      <div className="row"><RepresentativeBadge /><span className="badge b-sim" data-testid="network-label">{NETWORK_LABEL}</span><span className="muted small">Invented for the pilot. The client’s real plants, products and contracts are not in yet.</span></div>

      <section className="card">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field"><label htmlFor="net-sup">Supplier at the centre</label>
            <select id="net-sup" value={sid} onChange={(e) => { setSid(e.target.value); setPicked(null) }}>{SUPPLIERS.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.country})</option>)}</select></div>
        </div>
        <div style={{ height: 380, marginTop: 10, border: '1px solid var(--border)', borderRadius: 8 }} data-testid="network-canvas">
          <ReactFlow nodes={nodes} edges={edges} fitView nodesDraggable={false} nodesConnectable={false} onEdgeClick={(_, e) => setPicked(e.id)} onNodeClick={(_, n) => setPicked(view.edges.find((e) => e.to === n.id || e.from === n.id)?.id ?? null)} proOptions={{ hideAttribution: true }}>
            <Background /><Controls showInteractive={false} />
          </ReactFlow>
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>Solid line: licensed link. Dashed line labelled “Inferred”: worked out from other data, not licensed, shown so the gap is visible. {supplier.name} is shown with its direct plants and one further step to products.</p>
        {view.someHidden && <div className="notice info" role="note" data-testid="hidden-links">Some links are not shown: not licensed</div>}
      </section>

      <section className="card" data-testid="network-detail">
        <header><h2>Link detail</h2><span className="muted small">{edge ? `${name(edge.from)} to ${name(edge.to)}` : 'Choose a link or a box above'}</span></header>
        {edge ? (
          <dl className="kv" style={{ gridTemplateColumns: '140px 1fr' }}>
            <dt>Link</dt><dd>{name(edge.from)} {edge.kind === 'supplies' ? 'supplies' : 'makes'} {name(edge.to)}</dd>
            <dt>Basis</dt><dd>{edge.basis === 'inferred' ? <span className="badge b-warn">Inferred: not licensed</span> : <span className="badge b-ok">Licensed</span>}</dd>
            <dt>Source</dt><dd>{edge.source}</dd><dt>As of</dt><dd>{fmtDate(edge.asOf)}</dd><dt>Licence</dt><dd>{edge.licence}</dd>
          </dl>
        ) : <div className="empty">No link chosen.</div>}
      </section>

      <section className="card" data-testid="network-links">
        <header><h2>Links shown</h2><span className="muted small">{view.edges.length} link{view.edges.length === 1 ? '' : 's'}</span></header>
        <div className="table-wrap"><DataTable>
          <thead><tr><th>From</th><th>To</th><th>Basis</th><th>Source</th><th>As of</th><th>Licence</th></tr></thead>
          <tbody>{view.edges.map((e) => (
            <tr key={e.id} data-testid={`link-${e.id}`}>
              <td>{name(e.from)}</td><td>{name(e.to)}</td>
              <td>{e.basis === 'inferred' ? <span className="badge b-warn">Inferred</span> : <span className="badge b-ok">Licensed</span>}</td>
              <td className="small">{e.source}</td><td className="small">{fmtDate(e.asOf)}</td><td className="small">{e.licence}</td>
            </tr>
          ))}</tbody>
        </DataTable></div>
      </section>
    </div>
  )
}
