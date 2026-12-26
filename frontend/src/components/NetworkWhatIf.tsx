import { Link } from 'react-router-dom'
import { DataTable } from './DataTable'
import { badgeText, type Sim, type SimResult } from '../prototype/exposure'
import { NOT_SUPPLIED, type GNode } from '../prototype/netgraph'

// What if: a simulated event at a supplier, or at the suppliers in a country, previewed on the network. The rows are the ones Risk event and mitigation records
// (prototype/exposure.ts), so the numbers match. Nothing here is saved.
//
// ASSUMPTION (Annex E): screen 20 is view-only for every role, and the preview changes nothing, so the prototype lets every role that can view the screen open it.
// This is our reading, to be confirmed with the client. Recording an event stays on Risk event and mitigation, for the roles that have event.run.
export const PREVIEW_ASSUMPTION = 'Assumption: Annex E gives the supply network to every role as view-only. The preview records nothing, so the prototype lets every role that can view this screen open it. This is our reading, to be confirmed with the client. Recording an event is done on Risk event and mitigation, for the roles allowed to run one.'

const num = (n: number | null) => (n == null ? null : n.toLocaleString('en-GB'))

export function NetworkWhatIf({ node, suppliers, sim, onChange, onStart, onClear, result, canRecord }: {
  node: GNode
  suppliers: GNode[]
  sim: Sim | null
  onChange: (s: { severity: number; months: number }) => void
  onStart: (s: { severity: number; months: number }) => void
  onClear: () => void
  result: SimResult | null
  canRecord: boolean
}) {
  const active = sim?.id === node.id ? sim : null
  const sev = active?.severity ?? 50; const dur = active?.months ?? 6
  const none = suppliers.length === 0
  return (
    <div className="np-sec" data-testid="whatif">
      <h3>What if <span className="badge b-sim">Simulated</span></h3>
      {none ? <p className="muted small" style={{ marginTop: 0 }}>No supplier of this network is in this country, so there is no event to simulate here.</p> : (
        <>
          <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
            <div className="field"><label htmlFor="sim-sev">Severity (% of supply lost)</label>
              <input id="sim-sev" type="number" min={5} max={100} step={5} value={sev} style={{ width: 90 }} onChange={(e) => { const s = { severity: Math.min(100, Math.max(5, Number(e.target.value) || 5)), months: dur }; if (active) onChange(s); else onStart(s) }} /></div>
            <div className="field"><label htmlFor="sim-dur">Duration (months)</label>
              <input id="sim-dur" type="number" min={1} max={12} value={dur} style={{ width: 90 }} onChange={(e) => { const s = { severity: sev, months: Math.min(12, Math.max(1, Number(e.target.value) || 1)) }; if (active) onChange(s); else onStart(s) }} /></div>
            <button type="button" className="btn primary" data-testid="sim-start" onClick={() => onStart({ severity: sev, months: dur })}>Simulate event here</button>
            {active && <button type="button" className="btn" onClick={onClear}>Clear preview</button>}
          </div>
          {node.kind === 'country' && <p className="muted small">The same event at each supplier in {node.name}: {suppliers.map((s) => s.name).join(', ')}. Figures add the events of those suppliers, each worked out as on Risk event.</p>}
        </>
      )}
      <p className="muted small" data-testid="preview-assumption" style={{ marginBottom: 4 }}>{PREVIEW_ASSUMPTION}</p>
      {active && result && (
        <div data-testid="sim-result">
          <p className="small" style={{ margin: '6px 0' }}><span className="badge b-sim">Simulated</span> Preview only: not saved, not an incident, worked out from invented inputs. {result.per.every((x) => x.rows.length === 0) ? 'No plant is linked to it, so nothing is affected.' : ''}</p>
          {result.per.some((x) => x.rows.length > 0) && (
            <div className="table-wrap"><DataTable>
              <thead><tr><th data-info="supplierName">Supplier</th><th data-info="plant">Plant</th><th data-info="plantProduct" data-filter>Product</th><th data-info="affected">Affected</th><th data-info="uncovered">Not covered by stock</th></tr></thead>
              <tbody>{result.per.flatMap((x) => x.rows.map((r) => (
                <tr key={`${x.supplier}-${r.plant_id}-${r.product_id}`} data-testid={`sim-row-${x.supplier}-${r.plant_id}-${r.product_id}`}>
                  <td className="small">{suppliers.find((s) => s.ref === x.supplier)?.name ?? x.supplier}</td><td>{r.plant}</td><td>{r.product}</td>
                  {r.missing.length ? <td colSpan={2}><span className="badge b-warn" data-testid="sim-incomplete">Incomplete: missing {r.missing.join(', ')}</span></td>
                    : <><td data-testid="sim-affected">{num(r.exposure_t)} t</td><td data-testid="sim-uncovered">{num(r.uncovered_t)} t</td></>}
                </tr>
              )))}</tbody>
            </DataTable></div>
          )}
          {result.per.length > 0 && <p className="muted small">A box shows the total of its rows: {Object.entries(result.plants).map(([id, t]) => `plant ${id}: ${badgeText(t)}`).slice(0, 3).join('; ')}{Object.keys(result.plants).length > 3 ? '…' : ''}. A missing input gives “Incomplete”, never zero ({NOT_SUPPLIED}).</p>}
          {canRecord ? (
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }} data-testid="sim-record">
              {result.per.filter((x) => x.rows.length > 0).map((x) => {
                const first = x.rows[0]
                const name = suppliers.find((s) => s.ref === x.supplier)?.name ?? x.supplier
                return <Link key={x.supplier} className="btn" to={`/risk-event?supplier=${x.supplier}&plant=${first.plant_id}&product=${first.product_id}&severity=${active.severity}&months=${active.months}`}>Record this event for {name} in Risk event and mitigation</Link>
              })}
            </div>
          ) : <p className="muted small" data-testid="sim-cannot-record">Your role can preview an event but not record one.</p>}
        </div>
      )}
    </div>
  )
}
