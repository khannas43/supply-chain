import { useMemo, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { PageHead, formatTime } from '../components/ui'
import { SUPPLIERS, SUPPLIER_BY_ID } from '../prototype/data'
import { DEMAND_T, INVENTORY_T, VOLUME_T, networkFor } from '../prototype/network'
import { RepresentativeBadge } from '../prototype/parts'
import { EXPOSURE_RULE_VERSION, eventCsv, exposureFor, impactsOf, recordSimEvent, usePilot, type EventImpact } from '../prototype/pilot'

export const SIMULATED = 'Simulated'
const num = (n: number | null) => (n == null ? null : n.toLocaleString('en-GB'))

// Risk event and mitigation (screen 21). C: a labelled SIMULATED event on a selected supplier, plant and product, with its exposure and the inputs used.
// "Simulated" is on this screen, in every alert, in the pack and in the CSV. An input that is missing gives "Incomplete: missing <inputs>", never zero.
export function RiskEvent() {
  const { user, can } = useAuth()
  const run = can('event.run')
  const pilot = usePilot()
  const [sid, setSid] = useState('B')
  const view = useMemo(() => networkFor(sid), [sid])
  const [plant, setPlant] = useState('')
  const plantId = view.plants.some((p) => p.id === plant) ? plant : view.plants[0]?.id ?? ''
  const products = useMemo(() => view.products.filter((r) => view.edges.some((e) => e.kind === 'makes' && e.from === plantId && e.to === r.id)), [view, plantId])
  const [product, setProduct] = useState('')
  const productId = products.some((r) => r.id === product) ? product : products[0]?.id ?? ''
  const [severity, setSeverity] = useState(50)
  const [months, setMonths] = useState(6)
  const [last, setLast] = useState<{ id: string; version: number } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const supplier = SUPPLIER_BY_ID[sid]

  const shown = last ?? (pilot.events[0] ? { id: pilot.events[0].event_id, version: pilot.events[0].version } : null)
  const event = shown ? pilot.events.find((e) => e.event_id === shown.id && e.version === shown.version) ?? null : null
  const impacts = event ? impactsOf(event.event_id, event.version) : []

  const start = () => {
    if (!plantId || !productId) { setMsg('This supplier has no licensed link to a plant and product to run the event on.'); return }
    // every plant the supplier is linked to, and every product those plants make, is affected; the chosen plant and product are the focus
    const rows: Omit<EventImpact, 'impact_id' | 'event_id' | 'event_version' | 'customer_id'>[] = []
    for (const p of view.plants) {
      const lines = view.edges.filter((e) => e.kind === 'makes' && e.from === p.id)
      for (const l of lines) {
        const inputs = { volume_t: VOLUME_T[`${sid}>${p.id}`] ?? null, inventory_t: INVENTORY_T[p.id] ?? null, demand_t: DEMAND_T[l.to] ?? null, lines_at_plant: lines.length }
        const x = exposureFor(inputs, severity, months)
        rows.push({ plant_id: p.id, plant: `${p.name}`, product_id: l.to, product: view.products.find((r) => r.id === l.to)?.name ?? l.to, inputs, missing: x.missing, exposure_t: x.exposure_t, uncovered_t: x.uncovered_t, demand_share_pct: x.demand_share_pct, rule_version: EXPOSURE_RULE_VERSION, confidence: x.confidence })
      }
    }
    const r = recordSimEvent({ supplier_id: sid, supplier: supplier.name, plant_id: plantId, product_id: productId, severity_pct: severity, duration_months: months, by: user.name }, rows)
    setLast({ id: r.event.event_id, version: r.event.version })
    setMsg(r.created ? `Simulated event recorded (version ${r.event.version}).` : 'The same simulated event is already recorded: nothing new was added.')
  }

  return (
    <div className="page">
      <PageHead title="Risk event and mitigation">
        Test what a disruption at one supplier would mean for the plants and products you make. The event is simulated: it is not a real incident.
      </PageHead>
      <div className="row"><RepresentativeBadge /><span className="badge b-sim" data-testid="sim-label">{SIMULATED}</span><span className="muted small">Every figure here comes from invented, representative inputs and a simulated event. The label stays on the event in every alert, in the pack and in the CSV.</span></div>

      <section className="card">
        <header><h2>Simulated event</h2>{!run && <span className="muted small">Your role can view this screen but not run an event.</span>}</header>
        <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div className="field"><label htmlFor="ev-sup">Supplier</label>
            <select id="ev-sup" value={sid} disabled={!run} onChange={(e) => setSid(e.target.value)}>{SUPPLIERS.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.country})</option>)}</select></div>
          <div className="field"><label htmlFor="ev-plant">Plant</label>
            <select id="ev-plant" value={plantId} disabled={!run} onChange={(e) => setPlant(e.target.value)}>{view.plants.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div className="field"><label htmlFor="ev-prod">Product</label>
            <select id="ev-prod" value={productId} disabled={!run} onChange={(e) => setProduct(e.target.value)}>{products.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
          <div className="field"><label htmlFor="ev-sev">Severity (% of supply lost)</label><input id="ev-sev" type="number" min={5} max={100} step={5} value={severity} disabled={!run} onChange={(e) => setSeverity(Number(e.target.value))} style={{ width: 90 }} /></div>
          <div className="field"><label htmlFor="ev-dur">Duration (months)</label><input id="ev-dur" type="number" min={1} max={12} value={months} disabled={!run} onChange={(e) => setMonths(Number(e.target.value))} style={{ width: 90 }} /></div>
          {run && <button className="btn primary" onClick={start}>Run simulated event</button>}
          {event && <button className="btn" onClick={() => { const url = URL.createObjectURL(new Blob([eventCsv(event, impacts)], { type: 'text/csv' })); const a = document.createElement('a'); a.href = url; a.download = `simulated-event-${event.supplier_id}-v${event.version}.csv`; a.click(); URL.revokeObjectURL(url) }}>Download CSV</button>}
        </div>
        {msg && <p role="status" className="small" data-testid="ev-msg">{msg}</p>}
        {view.plants.length === 0 && <div className="notice info" role="note">This supplier has no licensed link to a plant, so there is nothing to run the event on.</div>}
      </section>

      {event ? (
        <section className="card" data-testid="event-record">
          <header><h2><span className="badge b-sim">{SIMULATED}</span> {event.supplier}</h2><span className="muted small">Version {event.version} · {formatTime(event.occurred_at)}</span></header>
          <dl className="kv" style={{ gridTemplateColumns: '170px 1fr' }}>
            <dt>Event identity</dt><dd><code>{event.event_id}</code> (version {event.version})</dd>
            <dt>Focus</dt><dd>{event.plant_id && impacts.find((i) => i.plant_id === event.plant_id)?.plant}, {impacts.find((i) => i.product_id === event.product_id)?.product}</dd>
            <dt>Severity and duration</dt><dd>{event.severity_pct}% of supply lost for {event.duration_months} month{event.duration_months === 1 ? '' : 's'}</dd>
            <dt>Source, licence, quality</dt><dd>{event.source} · {event.licence} · {event.quality}</dd>
            <dt>Material-change rule</dt><dd data-testid="event-rule">{event.rule.label}: {event.rule.bandChange ? 'a change of rating band' : 'no band rule'} or a move of {event.rule.minDelta} or more in the overall score</dd>
            <dt>Recorded by</dt><dd>{event.by}</dd>
          </dl>
        </section>
      ) : <section className="card"><div className="empty">No event yet. Choose a supplier, plant and product and run a simulated event.</div></section>}

      {event && (
        <section className="card" data-testid="impacts">
          <header><h2>Affected plants and products</h2><span className="muted small">Exposure for {event.supplier}, <span className="badge b-sim">{SIMULATED}</span></span></header>
          <div className="table-wrap"><DataTable>
            <thead><tr><th>Plant</th><th>Product</th><th>Contract volume (t/yr)</th><th>Plant inventory (t)</th><th>Product demand (t/yr)</th><th>Exposure</th><th>Rule and confidence</th></tr></thead>
            <tbody>{impacts.map((i) => {
              const focus = i.plant_id === event.plant_id && i.product_id === event.product_id
              return (
                <tr key={i.impact_id} data-testid={`impact-${i.plant_id}-${i.product_id}`} className={focus ? 'sel' : undefined}>
                  <td>{i.plant}{focus && <div className="muted small">Chosen</div>}</td><td>{i.product}</td>
                  <td>{num(i.inputs.volume_t) ?? <span className="muted">Not supplied</span>}</td>
                  <td>{num(i.inputs.inventory_t) ?? <span className="muted">Not supplied</span>}</td>
                  <td>{num(i.inputs.demand_t) ?? <span className="muted">Not supplied</span>}</td>
                  <td>{i.missing.length ? <span className="badge b-warn" data-testid="incomplete">Incomplete: missing {i.missing.join(', ')}</span> : <><strong>{num(i.exposure_t)} t</strong> affected, {num(i.uncovered_t)} t not covered by stock<div className="muted small">{i.demand_share_pct}% of product demand</div></>}</td>
                  <td className="small">{i.rule_version}<div className="muted">{i.confidence}</div></td>
                </tr>
              )
            })}</tbody>
          </DataTable></div>
          <p className="muted small" style={{ marginBottom: 0 }}>Exposure = contract volume x severity x duration (months / 12), split equally across the product lines the plant makes; not covered = affected less the plant’s stock share. If any input is missing the row says so and shows no exposure: a missing input is never read as zero. Inputs are representative until the client supplies its own (BR-27).</p>
        </section>
      )}
    </div>
  )
}
