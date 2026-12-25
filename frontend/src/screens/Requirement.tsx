import { Fold } from '../components/Fold'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable } from '../components/DataTable'
import { DataStrip } from '../components/DataStrip'
import { PageHead } from '../components/ui'
import { DECISION_LABEL, FORMS, GRADES, TIGHT_SHARE, capacityFor, capacityVerdict, isEmerging, knockOutReasons, monthsOf, offerCheck, qualFor, requiredPerYear, requirementIssues, SUPPLIERS, TIMEFRAMES, type CapacityVerdict, type ClientReference, type Qualification, type Requirement as Req, type Supplier } from '../prototype/data'
import { QualBadge, SanctionsFlagChip } from '../prototype/parts'
import { useSelection } from '../prototype/selection'
import { formatSelectionCount } from '../prototype/settings'
import { SelectedChips } from '../components/SelectedChips'

export function Requirement() {
  const { requirement, setRequirement, selected, limit, add, remove } = useSelection()
  const set = <K extends keyof Req>(k: K, v: Req[K]) => setRequirement({ ...requirement, [k]: v })

  const volumeOk = Number.isFinite(requirement.volumeT) && requirement.volumeT > 0
  const deliveryOk = requirement.delivery.trim().length > 0
  const assayBad = requirement.assay != null && !(Number.isFinite(requirement.assay) && requirement.assay > 0 && requirement.assay <= 1)
  // the supplier table: every candidate, with columns that follow the form, grade, volume and timeframe chosen above (nothing to save)
  const [f, setF] = useState({ q: '', country: '', qual: '', emerging: false, offers: false, covers: false })
  const grade = requirement.grade
  const perYear = volumeOk ? requiredPerYear(requirement.volumeT, requirement.timeframe) : null
  const rows = useMemo(() => SUPPLIERS.map((s) => {
    const check = offerCheck(s, requirement.form, grade)
    const cap = capacityFor(s, requirement.form)
    return { s, check, cap, verdict: capacityVerdict(cap, requirement.volumeT, requirement.timeframe), qual: qualFor(s, requirement.form), out: knockOutReasons(s, { form: requirement.form, grade }) }
  }), [requirement.form, grade, requirement.volumeT, requirement.timeframe, SUPPLIERS.length])
  const shown = rows.filter((r) => {
    if (f.q.trim() && !`${r.s.name} ${r.s.country}`.toLowerCase().includes(f.q.trim().toLowerCase())) return false
    if (f.country && r.s.country !== f.country) return false
    if (f.qual && r.qual !== f.qual) return false
    if (f.emerging && !isEmerging(r.s)) return false
    if (f.offers && r.check === 'no') return false
    if (f.covers && !(r.verdict === 'enough' || r.verdict === 'tight')) return false
    return true
  })
  const notSelected = shown.filter((r) => !selected.includes(r.s.id)).map((r) => r.s)
  const countries = [...new Set(SUPPLIERS.map((s) => s.country))].sort()
  const atLimit = limit != null && selected.length >= limit
  // the selected suppliers a comparison would drop, and why
  const chosen = rows.filter((r) => selected.includes(r.s.id))
  const dropped = chosen.filter((r) => r.out.length > 0)
  // the header names what the markers compare against: the entered volume over 12 months, otherwise the requirement per year
  const perYearHead = perYear != null && monthsOf(requirement.timeframe) !== 12
  const capHead = !volumeOk ? '–' : perYearHead ? fmtT(perYear!) : requirement.volumeT.toLocaleString('en-GB')
  const capHeadYear = perYearHead ? ' a year' : ''
  const offerWord = `${requirement.form} ${grade.toLowerCase()}`
  const droppedLine = dropped.length === 0 ? null : (() => {
    const notOffer = dropped.filter((r) => r.check === 'no').length
    if (notOffer === dropped.length && dropped.every((r) => r.out.length === 1)) return `${dropped.length} of ${chosen.length} selected suppliers do not offer ${offerWord}.`
    return `${dropped.length} of ${chosen.length} selected suppliers will be listed but not scored in the comparison: ${[...new Set(dropped.flatMap((r) => r.out))].join('; ')}.`
  })()
  const overLimit = limit != null && selected.length > limit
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
      <DataStrip representative={['requirement values']}>The buyer sets these values. They start representative; the delivery team records the client’s own from its requirement template.</DataStrip>

      <Fold id="requirement" need={issues.length > 0}>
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
            <select id="r-grade" aria-describedby="r-grade-help" value={requirement.grade} onChange={(e) => set('grade', e.target.value)}>{GRADES.map((g) => <option key={g}>{g}</option>)}</select>
            <div id="r-grade-help" className="muted small" data-testid="req-assay-help">Use the assay on your contract or certificate. 0.885 is the minimum specification, used only when you have no assay.</div>
          </div>
          <div className="field">
            <label htmlFor="r-assay">Assay (% WO₃, optional)</label>
            <input id="r-assay" type="number" min={0} max={100} step="0.01" placeholder="Minimum specification" value={requirement.assay != null && Number.isFinite(requirement.assay) ? Math.round(requirement.assay * 10000) / 100 : ''} aria-invalid={assayBad}
              onChange={(e) => set('assay', e.target.value === '' ? null : Number(e.target.value) / 100)} />
            {assayBad
              ? <span className="bad-text small" role="alert" data-testid="req-assay-error">Enter a WO₃ content above 0 and up to 100, or leave it empty.</span>
              : <span className="muted small" data-testid="req-assay-note">{requirement.assay != null ? 'Used for every supplier that has no assay of its own on its quote.' : 'Empty: the minimum specification is used (0.885 for APT), and says so.'}</span>}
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
      </Fold>

      <Fold id="suppliers-to-compare" need={overLimit} state={`${selected.length} selected`}>
        <header>
          <h2>Suppliers to compare</h2>
          <span className="muted small" data-testid="rq-selected-count">{formatSelectionCount(selected.length, limit)}. Add or remove at any stage.</span>
        </header>
        {selected.length > 0 && (
          <div className="row" style={{ marginBottom: 8 }} data-testid="rq-chips">
            <SelectedChips ids={selected} onRemove={remove} />
          </div>
        )}
        <p className="small" style={{ margin: '0 0 8px' }} data-testid="rq-need">
          {perYear == null
            ? <span className="muted">Enter a volume above zero to compare each supplier’s capacity with the requirement.</span>
            : <>Requirement: <strong>{requirement.volumeT.toLocaleString('en-GB')} t of {requirement.form} {grade.toLowerCase()}</strong> over {requirement.timeframe}, which is <strong>{fmtT(perYear)} t a year</strong> ({monthsOf(requirement.timeframe)} months). Capacity is in tonnes APT-equivalent a year, per product form. All supplier records here are <span className="badge b-sim">Representative</span>.</>}
        </p>
        <div className="filters" role="search" aria-label="Filter the suppliers" style={{ marginBottom: 6 }}>
          <div className="field"><label htmlFor="rq-search">Search</label><input id="rq-search" value={f.q} placeholder="Name or country" onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
          <div className="field"><label htmlFor="rq-country">Country</label>
            <select id="rq-country" value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })}><option value="">All</option>{countries.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className="field"><label htmlFor="rq-qual">Qualification ({requirement.form})</label>
            <select id="rq-qual" value={f.qual} onChange={(e) => setF({ ...f, qual: e.target.value })}><option value="">All</option>{(Object.keys(QUAL_WORD) as Qualification[]).map((k) => <option key={k} value={k}>{QUAL_WORD[k]}</option>)}</select></div>
          <button className="btn" onClick={() => setF({ q: '', country: '', qual: '', emerging: false, offers: false, covers: false })}>Reset filters</button>
        </div>
        <div className="row" style={{ gap: 18, flexWrap: 'wrap', margin: '0 0 6px' }}>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" id="rq-emerging" checked={f.emerging} onChange={(e) => setF({ ...f, emerging: e.target.checked })} /> Emerging only</label>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" id="rq-offers" checked={f.offers} onChange={(e) => setF({ ...f, offers: e.target.checked })} /> Offers the selected form and grade</label>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" id="rq-covers" checked={f.covers} onChange={(e) => setF({ ...f, covers: e.target.checked })} /> Capacity covers the requirement (Enough or Tight)</label>
        </div>
        <p className="muted small" style={{ margin: '0 0 6px' }} role="status" data-testid="rq-count">Showing {shown.length} of {SUPPLIERS.length} suppliers</p>
        <p className="muted small" style={{ margin: '0 0 8px' }} data-testid="rq-legend">
          <span className="cap cap-enough">Enough</span> capacity covers the requirement a year. <span className="cap cap-tight">Tight</span> it covers it, but the requirement is above {Math.round(TIGHT_SHARE * 100)}% of capacity. <span className="cap cap-short">Short</span> capacity is below the requirement. Capacity never excludes a supplier.
        </p>
        {droppedLine && <div className="notice" role="status" data-testid="rq-dropped" style={{ marginBottom: 8 }}>{droppedLine} They stay in the list below. The comparison lists them with the reason and does not score them.</div>}
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th data-info="reqSelected">Selected</th><th data-info="supplierName">Supplier</th><th data-info="supplierCountry" data-filter>Country</th><th data-info="qualForm">Qualification ({requirement.form})</th><th data-info="offers">Offers {offerWord}</th><th data-info="reqCapacity">Capacity for {requirement.form} (t/yr)</th><th data-info="capVs">Capacity vs {capHead} t{capHeadYear}</th></tr></thead>
            <tbody>
              {shown.map((r) => {
                const s = r.s; const isSel = selected.includes(s.id); const out = r.out.length > 0
                return (
                  <tr key={s.id} className={`${isSel ? 'sel' : ''}${out ? ' excluded' : ''}`} data-testid={`rq-row-${s.id}`}>
                    <td>
                      {isSel
                        ? <><span className="badge b-ok">Selected</span> <button className="btn" onClick={() => remove(s.id)} aria-label={`Remove ${s.name}`}>Remove</button></>
                        : <button className="btn" disabled={atLimit} title={atLimit ? `The limit is ${limit}` : undefined} onClick={() => add(s.id)} aria-label={`Add ${s.name}`}>Add</button>}
                    </td>
                    <td><Link to={`/suppliers/${s.id}`}>{s.name}</Link>{isEmerging(s) && <> <span className="badge b-live">Emerging</span></>}{out && <div className="small" data-testid={`rq-why-${s.id}`}>Not scored in the comparison: {r.out.join('; ')}</div>}<SanctionsFlagChip s={s} /></td>
                    <td>{s.country}</td>
                    <td><QualBadge value={r.qual} /></td>
                    <td data-testid={`rq-offers-${s.id}`}>{offerCell(r.check, s, requirement.form, grade)}</td>
                    <td data-testid={`rq-cap-${s.id}`}>{r.cap === 'not_offered' ? <span className="muted">Not offered</span> : r.cap == null ? <span className="muted">Not disclosed</span> : r.cap.toLocaleString('en-GB')}</td>
                    <td data-testid={`rq-verdict-${s.id}`}>{verdictCell(r.verdict, perYear)}</td>
                  </tr>
                )
              })}
            </tbody>
          </DataTable>
        </div>
        {shown.length === 0 && <div className="empty">No supplier matches these filters.</div>}
        <div className="row" style={{ marginTop: 12 }}>
          {(limit == null || selected.length < limit) && (
            <select aria-label="Add a supplier" value="" onChange={(e) => e.target.value && add(e.target.value)}>
              <option value="">+ Add supplier… ({notSelected.length} match the filters)</option>
              {notSelected.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.country})</option>)}
            </select>
          )}
          <Link to="/suppliers" className="small">Back to dashboard</Link>
          <span className="spacer" style={{ flex: 1 }} />
          {selected.length < 2 && <span className="muted small">Select at least two suppliers to compare.</span>}
          {overLimit && <span className="bad-text small" role="alert">{selected.length} selected; the cap is {limit}. Remove {selected.length - limit!}.</span>}
          {canCompare
            ? <Link to="/data" className="btn primary">Continue to data & quotes</Link>
            : <button className="btn primary" disabled title={issues[0] ?? (selected.length < 2 ? 'Select at least two suppliers' : 'Remove suppliers above the limit')}>Continue to data & quotes</button>}
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>
          Qualification is confirmed by the client’s Engineering/Quality Lead and recorded per product form in the Supplier Master; this prototype holds it for APT, WO3 and FeW (invented, Representative). A supplier that does not offer the chosen form and grade, is not qualified for it, or has a sanctions match is excluded in the comparison.
        </p>
      </Fold>
    </div>
  )
}

const QUAL_WORD: Record<Qualification, string> = { qualified: 'Qualified', pending: 'Pending', unknown: 'Unknown', not_qualified: 'Not qualified' }
const fmtT = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 1 })

// Yes or No for the chosen form and grade; a supplier with no grade record says so and is not excluded for it.
function offerCell(check: 'yes' | 'no' | 'not_recorded', s: Supplier, form: string, grade: string) {
  if (check === 'yes') return <span className="badge b-ok">Yes</span>
  if (check === 'not_recorded') return <><span className="badge b-neutral">Yes</span> <span className="muted small">Grade not recorded</span></>
  return <><span className="badge b-bad">No</span> <span className="small">{s.forms.includes(form) ? `Does not offer ${form} ${grade.toLowerCase()}` : `Does not offer ${form}`}</span></>
}
// Enough, Tight or Short: a shape and the word as well as the colour (● ▲ ■, as the rating chips do). Never a zero.
function verdictCell(v: CapacityVerdict, perYear: number | null) {
  if (v === 'not_offered') return <span className="muted" aria-label="No marker: not offered">–</span>
  if (v === 'no_volume') return <span className="muted">Enter a volume</span>
  if (v === 'not_disclosed') return <span className="muted">Not disclosed</span>
  const word = v === 'enough' ? 'Enough' : v === 'tight' ? 'Tight' : 'Short'
  return <span className={`cap cap-${v}`} title={perYear != null ? `The requirement is ${fmtT(perYear)} t a year` : undefined}>{word}</span>
}
