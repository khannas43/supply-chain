import { Link } from 'react-router-dom'
import { DataTable } from '../components/DataTable'
import { PageHead } from '../components/ui'
import { DECISION_LABEL, FORMS, GRADES, qualFor, requirementIssues, SUPPLIERS, SUPPLIER_BY_ID, TIMEFRAMES, isEmerging, type ClientReference, type Requirement as Req } from '../prototype/data'
import { QualBadge, RepresentativeBadge } from '../prototype/parts'
import { useSelection } from '../prototype/selection'

export function Requirement() {
  const { requirement, setRequirement, selected, limit, add, remove } = useSelection()
  const set = <K extends keyof Req>(k: K, v: Req[K]) => setRequirement({ ...requirement, [k]: v })

  const volumeOk = Number.isFinite(requirement.volumeT) && requirement.volumeT > 0
  const deliveryOk = requirement.delivery.trim().length > 0
  const notSelected = SUPPLIERS.filter((s) => !selected.includes(s.id))
  const overLimit = selected.length > limit
  const issues = requirementIssues(requirement)
  // the client's own reference price for APT: the first thing the price score is measured against. It may be left empty.
  const ref = requirement.referencePrice ?? { usdPerT: null, asOf: '', source: '' }
  const setRef = (patch: Partial<ClientReference>) => setRequirement({ ...requirement, referencePrice: { ...ref, ...patch } })
  const priceBad = ref.usdPerT != null && !(Number.isFinite(ref.usdPerT) && ref.usdPerT > 0)
  const dateBad = ref.usdPerT != null && !priceBad && !ref.asOf.trim()
  const canCompare = issues.length === 0 && selected.length >= 2 && !overLimit

  return (
    <div className="page">
      <PageHead title="Requirement">
        Define the purchase the comparison is for. Volume and product form feed the landed cost, the capacity check and the knock-out rules.
      </PageHead>
      <div className="row"><RepresentativeBadge /><span className="muted small">Prototype for buyer review. In the service the delivery team records this from the client’s requirement template.</span></div>

      <section className="card">
        <header><h2>Purchase requirement</h2></header>
        <div className="filters">
          <div className="field">
            <label htmlFor="r-decision">Decision type</label>
            <select id="r-decision" value={requirement.decision} onChange={(e) => set('decision', e.target.value as Req['decision'])}>
              {(Object.keys(DECISION_LABEL) as Req['decision'][]).map((k) => <option key={k} value={k}>{DECISION_LABEL[k]}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="r-commodity">Commodity</label><input id="r-commodity" value="Tungsten" disabled /></div>
          <div className="field">
            <label htmlFor="r-form">Product form</label>
            <select id="r-form" value={requirement.form} onChange={(e) => set('form', e.target.value)}>{FORMS.map((f) => <option key={f}>{f}</option>)}</select>
          </div>
          <div className="field">
            <label htmlFor="r-grade">Grade</label>
            <select id="r-grade" value={requirement.grade} onChange={(e) => set('grade', e.target.value)}>{GRADES.map((g) => <option key={g}>{g}</option>)}</select>
          </div>
          <div className="field">
            <label htmlFor="r-vol">Volume (tonnes)</label>
            <input id="r-vol" type="number" min={1} value={Number.isFinite(requirement.volumeT) ? requirement.volumeT : ''} aria-invalid={!volumeOk}
              onChange={(e) => set('volumeT', e.target.value === '' ? NaN : Number(e.target.value))} />
            {!volumeOk && <span className="bad-text small" role="alert">Enter a volume above zero.</span>}
          </div>
          <div className="field">
            <label htmlFor="r-time">Timeframe</label>
            <select id="r-time" value={requirement.timeframe} onChange={(e) => set('timeframe', e.target.value)}>{TIMEFRAMES.map((t) => <option key={t}>{t}</option>)}</select>
          </div>
          <div className="field">
            <label htmlFor="r-del">Delivery point</label>
            <input id="r-del" value={requirement.delivery} aria-invalid={!deliveryOk} onChange={(e) => set('delivery', e.target.value)} />
            {!deliveryOk && <span className="bad-text small" role="alert">Enter a delivery point.</span>}
          </div>
        </div>
        <h3 style={{ margin: '16px 0 6px' }}>Reference price</h3>
        <p className="muted small" style={{ marginTop: 0 }}>The client’s own price for APT, if it gave one. The price score measures each supplier’s landed cost against it. It is not a market benchmark. With none entered, the median of the quoted landed costs is used instead.</p>
        <div className="filters">
          <div className="field">
            <label htmlFor="r-ref-price">Reference price (USD per tonne APT)</label>
            <input id="r-ref-price" type="number" min={1} value={ref.usdPerT ?? ''} aria-invalid={priceBad}
              onChange={(e) => setRef({ usdPerT: e.target.value === '' ? null : Number(e.target.value) })} />
            {priceBad && <span className="bad-text small" role="alert">Enter a price above zero, or leave it empty.</span>}
          </div>
          <div className="field">
            <label htmlFor="r-ref-date">As of</label>
            <input id="r-ref-date" type="date" value={ref.asOf} aria-invalid={dateBad} onChange={(e) => setRef({ asOf: e.target.value })} />
            {dateBad && <span className="bad-text small" role="alert">Enter the date the price applies to.</span>}
          </div>
          <div className="field" style={{ minWidth: 280 }}>
            <label htmlFor="r-ref-source">Source note</label>
            <input id="r-ref-source" value={ref.source} placeholder="Where the client got it" onChange={(e) => setRef({ source: e.target.value })} />
          </div>
        </div>
        {issues.length > 0 && <div className="notice" role="alert" style={{ marginTop: 10 }}>The requirement is incomplete, so no comparison is shown: {issues.join(' ')}</div>}
      </section>

      <section className="card">
        <header>
          <h2>Suppliers to compare</h2>
          <span className="muted small">{selected.length} of {limit}. Add or remove at any stage.</span>
        </header>
        {selected.length === 0 ? (
          <div className="empty">No suppliers selected. <Link to="/suppliers">Choose from the dashboard</Link>.</div>
        ) : (
          <div className="table-wrap">
            <DataTable>
              <thead><tr><th>Supplier</th><th>Country</th><th>Qualification</th><th>{requirement.form} offered</th><th>Capacity vs {volumeOk ? requirement.volumeT : '–'} t</th><th /></tr></thead>
              <tbody>
                {selected.map((id) => {
                  const s = SUPPLIER_BY_ID[id]
                  const offers = s.forms.includes(requirement.form)
                  const cap = s.capacityT == null ? <span className="muted">Not disclosed</span>
                    : volumeOk && s.capacityT < requirement.volumeT ? <span className="badge b-warn">{s.capacityT.toLocaleString('en-GB')} t/yr: below volume</span>
                      : <span className="badge b-ok">{s.capacityT.toLocaleString('en-GB')} t/yr</span>
                  return (
                    <tr key={id}>
                      <td><Link to={`/suppliers/${s.id}`}>{s.name}</Link>{isEmerging(s) && <> <span className="badge b-live">Emerging</span></>}</td>
                      <td>{s.country}</td>
                      <td><QualBadge value={qualFor(s, requirement.form)} /></td>
                      <td>{offers ? <span className="badge b-ok">Yes</span> : <span className="badge b-bad" title="Excluded in the comparison">No</span>}</td>
                      <td>{cap}</td>
                      <td><button className="btn" onClick={() => remove(id)} aria-label={`Remove ${s.name}`}>Remove</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </DataTable>
          </div>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          {selected.length < limit && notSelected.length > 0 && (
            <select aria-label="Add a supplier" value="" onChange={(e) => e.target.value && add(e.target.value)}>
              <option value="">+ Add supplier…</option>
              {notSelected.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.country})</option>)}
            </select>
          )}
          <Link to="/suppliers" className="small">Back to dashboard</Link>
          <span className="spacer" style={{ flex: 1 }} />
          {selected.length < 2 && <span className="muted small">Select at least two suppliers to compare.</span>}
          {overLimit && <span className="bad-text small" role="alert">{selected.length} selected; the limit is {limit}. Remove {selected.length - limit}.</span>}
          {canCompare
            ? <Link to="/data" className="btn primary">Continue to data & quotes</Link>
            : <button className="btn primary" disabled title={issues[0] ?? (selected.length < 2 ? 'Select at least two suppliers' : 'Remove suppliers above the limit')}>Continue to data & quotes</button>}
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>
          Qualification is confirmed by the client’s Engineering/Quality Lead and recorded per product form in the Supplier Master; this prototype holds it for APT only. A supplier that does not offer the chosen form is excluded in the comparison.
        </p>
      </section>
    </div>
  )
}
