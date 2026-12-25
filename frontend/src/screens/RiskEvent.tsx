import { Fold } from '../components/Fold'
import { InfoTip } from '../components/InfoTip'
import { useMemo, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { DataStrip } from '../components/DataStrip'
import { PageHead, formatTime } from '../components/ui'
import { DEFAULT_SCENARIO, DIMS, RATING_LABEL, SUPPLIERS, SUPPLIER_BY_ID, ratingOf, type Dim, type Rating } from '../prototype/data'
import { networkFor } from '../prototype/network'
import { impactRowsFor } from '../prototype/exposure'
import { RagBadge } from '../prototype/parts'
import { ACTION_STATUSES, actionsOf, addAction, mitigationOwners, updateAction, eventCsv, impactsOf, recordSimEvent, scoreRunsOf, setRule, usePilot } from '../prototype/pilot'
import { useAccess } from '../prototype/access'
import { rescoreEvent } from '../prototype/rescore'
import { useC07Numbers, C07_RATINGS_ONLY_NOTE } from '../prototype/c07'
import { WhyLine, dimWhy, overallWhy, priceWhy, rescoreWhy } from '../prototype/why'

export const SIMULATED = 'Simulated'
// a dimension score shown as a rating: the same thresholds as everywhere else
const ratingOfDim = (v: number, _d: string): Rating => ratingOf(v)
const num = (n: number | null) => (n == null ? null : n.toLocaleString('en-GB'))
const asDims = (dims: Record<string, number>): Record<Dim, number | null> => Object.fromEntries(DIMS.map((d) => [d.id, dims[d.id] ?? null])) as Record<Dim, number | null>
const dimReason = (sid: string, dim: Dim, sc?: typeof DEFAULT_SCENARIO) => (dim === 'price' ? priceWhy(SUPPLIER_BY_ID[sid]) : dimWhy(SUPPLIER_BY_ID[sid], dim, true, sc))

// Risk event and mitigation (screen 21). C: a labelled SIMULATED event on a selected supplier, plant and product, with its exposure and the inputs used.
// "Simulated" is on this screen, in every alert, in the pack and in the CSV. An input that is missing gives "Incomplete: missing <inputs>", never zero.
export function RiskEvent() {
  const { user, can } = useAuth()
  const run = can('event.run')
  const pilot = usePilot()
  useAccess() // the owner list follows the current access records
  // a deep link from the supply network opens this screen with the supplier, plant, product, severity and duration already chosen (nothing is recorded by the link)
  const pre = useMemo(() => new URLSearchParams(window.location.search), [])
  const [sid, setSid] = useState(() => (SUPPLIERS.some((x) => x.id === pre.get('supplier')) ? pre.get('supplier')! : 'B'))
  const view = useMemo(() => networkFor(sid), [sid])
  const [plant, setPlant] = useState(() => pre.get('plant') ?? '')
  const plantId = view.plants.some((p) => p.id === plant) ? plant : view.plants[0]?.id ?? ''
  const products = useMemo(() => view.products.filter((r) => view.edges.some((e) => e.kind === 'makes' && e.from === plantId && e.to === r.id)), [view, plantId])
  const [product, setProduct] = useState(() => pre.get('product') ?? '')
  const productId = products.some((r) => r.id === product) ? product : products[0]?.id ?? ''
  const clampTo = (raw: string | null, lo: number, hi: number, d: number) => { const n = Number(raw); return raw != null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d }
  const [severity, setSeverity] = useState(() => clampTo(pre.get('severity'), 5, 100, 50))
  const [months, setMonths] = useState(() => clampTo(pre.get('months'), 1, 12, 6))
  const [last, setLast] = useState<{ id: string; version: number } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const supplier = SUPPLIER_BY_ID[sid]

  const shown = last ?? (pilot.events[0] ? { id: pilot.events[0].event_id, version: pilot.events[0].version } : null)
  const event = shown ? pilot.events.find((e) => e.event_id === shown.id && e.version === shown.version) ?? null : null
  const impacts = event ? impactsOf(event.event_id, event.version) : []
  const runs = event ? scoreRunsOf(event.event_id, event.version) : []
  const numbers = useC07Numbers()
  const configure = can('event.configure')
  const mitigate = can('mitigation.edit')
  const actions = event ? actionsOf(event.event_id, event.version) : []
  const [aImpact, setAImpact] = useState('')
  const [aTitle, setATitle] = useState('')
  const [aOwner, setAOwner] = useState('')
  const [aDue, setADue] = useState('')
  const [aMsg, setAMsg] = useState<string | null>(null)
  const [ev8, setEv8] = useState<Record<string, string>>({})
  const [rowMsg, setRowMsg] = useState<Record<string, string>>({})
  const [band, setBand] = useState<boolean | null>(null)
  const [delta, setDelta] = useState<string | null>(null)

  const start = () => {
    if (!plantId || !productId) { setMsg('This supplier has no licensed link to a plant and product to run the event on.'); return }
    // every plant the supplier is linked to, and every product those plants make, is affected; the chosen plant and product are the focus
    const rows = impactRowsFor(sid, severity, months)
    const r = recordSimEvent({ supplier_id: sid, supplier: supplier.name, plant_id: plantId, product_id: productId, severity_pct: severity, duration_months: months, by: user.name }, rows)
    if (r.created) rescoreEvent(r.event)
    setLast({ id: r.event.event_id, version: r.event.version })
    setMsg(r.created ? `Simulated event recorded (version ${r.event.version}).` : 'The same simulated event is already recorded: nothing new was added.')
  }

  return (
    <div className="page">
      <PageHead title="Risk event and mitigation">
        Test what a disruption at one supplier would mean for the plants and products you make. The event is simulated: it is not a real incident.
      </PageHead>
      <DataStrip representative={['suppliers', 'quotes']} simulated={['risk event']}>The event is simulated and the suppliers it is applied to are representative. The Simulated label stays on the event in every alert, in the pack and in the CSV.</DataStrip><div className="row"><span className="badge b-sim" data-testid="sim-label">{SIMULATED}</span></div>

      <Fold id="event">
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
      </Fold>

      {event ? (
        <Fold id="event-record" need={last?.id} data-testid="event-record">
          <header><h2><span className="badge b-sim">{SIMULATED}</span> {event.supplier}</h2><span className="muted small">Version {event.version} · {formatTime(event.occurred_at)}</span></header>
          <dl className="kv" style={{ gridTemplateColumns: '170px 1fr' }}>
            <dt>Event identity</dt><dd><code>{event.event_id}</code> (version {event.version})</dd>
            <dt>Focus</dt><dd>{event.plant_id && impacts.find((i) => i.plant_id === event.plant_id)?.plant}, {impacts.find((i) => i.product_id === event.product_id)?.product}</dd>
            <dt>Severity and duration</dt><dd>{event.severity_pct}% of supply lost for {event.duration_months} month{event.duration_months === 1 ? '' : 's'}</dd>
            <dt>Source, licence, quality</dt><dd>{event.source} · {event.licence} · {event.quality}</dd>
            <dt>Material-change rule</dt><dd data-testid="event-rule">{event.rule.label}: {event.rule.bandChange ? 'a change of rating band' : 'no band rule'} or a move of {event.rule.minDelta} or more in the overall score</dd>
            <dt>Recorded by</dt><dd>{event.by}</dd>
          </dl>
        </Fold>
      ) : <section className="card"><div className="empty">No event yet. Choose a supplier, plant and product and run a simulated event.</div></section>}

      {event && (
        <Fold id="impacts" need={last?.id} data-testid="impacts">
          <header><h2>Affected plants and products</h2><span className="muted small">Exposure for {event.supplier}, <span className="badge b-sim">{SIMULATED}</span></span></header>
          <div className="table-wrap"><DataTable>
            <thead><tr><th data-info="plant">Plant</th><th data-info="plantProduct" data-filter>Product</th><th data-info="contractVol">Contract volume (t/yr)</th><th data-info="inventory">Plant inventory (t)</th><th data-info="demand">Product demand (t/yr)</th><th data-info="exposure">Exposure</th><th data-info="ruleConfidence">Rule and confidence</th></tr></thead>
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
        </Fold>
      )}

      {event && (
        <Fold id="rescore" data-testid="rescore">
          <header><h2>Re-score against the original decision <InfoTip id="secRescore" /></h2><span className="badge b-sim">{SIMULATED}</span></header>
          {runs.length === 0 ? <div className="empty" data-testid="rescore-none">No saved decision ranked this supplier, so there is no original snapshot to compare with. Save a comparison that includes it, then run the event again.</div> : runs.map((r) => (
            <div key={r.score_run_id} className="rescore-run" data-testid={`rescore-${r.decision_id}`} style={{ marginBottom: 14 }}>
              <div className="row"><strong>{r.decision_name}</strong><span className="muted small">decision owner {r.decision_owner}</span>
                {r.material ? <span className="badge b-bad" data-testid="material">Material change</span> : <span className="badge b-neutral" data-testid="material">Not material</span>}</div>
              <div className="grid two" style={{ marginTop: 6 }}>
                <div className="tile" data-testid="rescore-original"><h3>Original decision snapshot <span className="badge b-neutral">Frozen</span> <InfoTip id="tSnapshot" /></h3>
                  <div><RagBadge rating={r.original.rating as Rating} score={numbers ? r.original.overall : undefined} /></div>
                  <WhyLine text={overallWhy(asDims(r.original.dims), r.original.overall)} />
                  <div className="sub small">{DIMS.map((d) => `${d.short} ${RATING_LABEL[ratingOfDim(r.original.dims[d.id], d.id)]}`).join(' · ')}</div>
                  {DIMS.map((d) => <WhyLine key={d.id} text={dimReason(r.supplier_id, d.id)} />)}</div>
                <div className="tile" data-testid="rescore-new"><h3>New score under the simulated event <InfoTip id="tNewScore" /></h3>
                  <div><RagBadge rating={r.rescored.rating as Rating} score={numbers ? r.rescored.overall : undefined} /> {numbers && <span className="muted small">{r.delta > 0 ? '+' : ''}{r.delta.toFixed(2)}</span>}</div>
                  <WhyLine text={overallWhy(asDims(r.rescored.dims), r.rescored.overall)} />
                  <div className="sub small">{DIMS.map((d) => `${d.short} ${RATING_LABEL[ratingOfDim(r.rescored.dims[d.id], d.id)]}`).join(' · ')}</div>
                  {DIMS.map((d) => <WhyLine key={d.id} text={dimReason(r.supplier_id, d.id, { ...DEFAULT_SCENARIO, severity: event.severity_pct, durationMonths: event.duration_months })} />)}</div>
              </div>
              <WhyLine text={rescoreWhy(r)} />
              <p className="small" data-testid="crossed" style={{ marginBottom: 2 }}>{r.crossed.length ? `Threshold crossed: ${r.crossed.join('; ')}.` : 'No threshold crossed: the rating band is the same and the overall score moved by less than the minimum.'}</p>
              <p className="muted small" style={{ marginTop: 0 }}>Rule: {r.rule.label}: a change of rating band{r.rule.bandChange ? '' : ' (switched off)'} or a move of {r.rule.minDelta} or more in the overall score. Saved with this event.</p>
            </div>
          ))}
          {!numbers && <p className="muted small" style={{ marginBottom: 0 }}>{C07_RATINGS_ONLY_NOTE}</p>}
        </Fold>
      )}

      {event && (
        <Fold id="mitigation" data-testid="mitigation">
          <header><h2>Mitigation <InfoTip id="secMitigation" /></h2><span className="badge b-sim">{SIMULATED}</span><span className="muted small">Event, impact and action stay linked. Statuses and closure evidence are a prototype policy to be confirmed with the client (BR-28).</span></header>
          {mitigate ? (
            <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div className="field"><label htmlFor="ma-impact">Impact</label>
                <select id="ma-impact" value={aImpact || impacts[0]?.impact_id || ''} onChange={(e) => setAImpact(e.target.value)}>{impacts.map((i) => <option key={i.impact_id} value={i.impact_id}>{i.plant}, {i.product}</option>)}</select></div>
              <div className="field"><label htmlFor="ma-title">Action</label><input id="ma-title" value={aTitle} onChange={(e) => setATitle(e.target.value)} style={{ width: 240 }} /></div>
              <div className="field"><label htmlFor="ma-owner">Owner</label>
                <select id="ma-owner" value={aOwner} onChange={(e) => setAOwner(e.target.value)}><option value="">Choose</option>{mitigationOwners().map((n) => <option key={n} value={n}>{n}</option>)}</select></div>
              <div className="field"><label htmlFor="ma-due">Due date</label><input id="ma-due" type="date" value={aDue} onChange={(e) => setADue(e.target.value)} /></div>
              <button className="btn primary" onClick={() => {
                const impact = impacts.find((i) => i.impact_id === (aImpact || impacts[0]?.impact_id))
                const err = impact ? addAction({ impact, title: aTitle, owner: aOwner, due: aDue, by: user.name }) : 'Run an event first.'
                setAMsg(err ?? 'Action added.'); if (!err) { setATitle(''); setAOwner(''); setADue('') }
              }}>Add action</button>
            </div>
          ) : <p className="muted small">Your role can view mitigation actions but not change them.</p>}
          {aMsg && <p role="status" className="small" data-testid="ma-msg">{aMsg}</p>}
          {actions.length === 0 ? <div className="empty">No mitigation actions yet for this event.</div> : (
            <div className="table-wrap"><DataTable>
              <thead><tr><th>Action</th><th data-info="actionLink">Linked to</th><th data-info="owner" data-filter>Owner</th><th data-info="due">Due</th><th data-info="status" data-filter>Status</th><th data-info="evidence">Evidence note</th><th data-info="closure" data-filter>Closure</th></tr></thead>
              <tbody>{actions.map((a) => (
                <tr key={a.action_id} data-testid="action-row">
                  <td><span className="badge b-sim">{SIMULATED}</span> {a.title}</td>
                  <td className="small">{event.event_id} v{a.event_version}<div className="muted">{a.plant}, {a.product}{a.decision_name ? ` · ${a.decision_name}` : ''}</div></td>
                  <td>{a.owner}</td><td>{a.due}</td>
                  <td>{a.status === 'Closed' || !mitigate ? <span className={`badge ${a.status === 'Closed' ? 'b-ok' : 'b-neutral'}`}>{a.status}</span> : (
                    <select aria-label={`Status of ${a.title}`} value={a.status} onChange={(e) => { const r = updateAction(a.action_id, { status: e.target.value as typeof a.status, evidence: ev8[a.action_id] ?? a.evidence }, user.name); setRowMsg({ ...rowMsg, [a.action_id]: r ?? '' }) }}>{ACTION_STATUSES.map((x) => <option key={x}>{x}</option>)}</select>)}
                    {rowMsg[a.action_id] && <div className="small" role="alert" data-testid="row-msg">{rowMsg[a.action_id]}</div>}</td>
                  <td>{a.status === 'Closed' || !mitigate ? (a.evidence || <span className="muted">None yet</span>) : <input aria-label={`Evidence note for ${a.title}`} value={ev8[a.action_id] ?? a.evidence} onChange={(e) => setEv8({ ...ev8, [a.action_id]: e.target.value })} onBlur={() => updateAction(a.action_id, { evidence: ev8[a.action_id] ?? a.evidence }, user.name)} style={{ width: 200 }} />}</td>
                  <td className="small">{a.status === 'Closed' ? <span data-testid="closure">Closed by {a.closed_by} at {formatTime(a.closed_at!)}</span> : <span className="muted">Not closed</span>}</td>
                </tr>
              ))}</tbody>
            </DataTable></div>
          )}
          <p className="muted small" style={{ marginBottom: 0 }}>Closing needs an evidence note and records who closed it and when. A closed action is kept as a record. Actions go into the next decision pack that is issued.</p>
        </Fold>
      )}

      <Fold id="rule" data-testid="rule-card">
        <header><h2>Material-change rule <InfoTip id="secMaterial" /></h2><span className="badge b-neutral">Prototype rule, to be approved by the client</span></header>
        <p className="small" style={{ marginTop: 0 }} data-testid="rule-text">A re-score is material when the rating band changes{pilot.rule.bandChange ? '' : ' (currently switched off)'} or the overall score moves by {pilot.rule.minDelta} or more. The rule in force when an event is recorded is saved with that event.</p>
        {configure ? (
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={band ?? pilot.rule.bandChange} onChange={(e) => setBand(e.target.checked)} /> A change of rating band is material</label>
            <div className="field"><label htmlFor="rule-delta">Minimum move in the overall score</label><input id="rule-delta" type="number" step={0.1} min={0.1} max={4} value={delta ?? String(pilot.rule.minDelta)} onChange={(e) => setDelta(e.target.value)} style={{ width: 90 }} /></div>
            <button className="btn" onClick={() => { const d = Number(delta ?? pilot.rule.minDelta); if (Number.isFinite(d) && d > 0) setRule({ bandChange: band ?? pilot.rule.bandChange, minDelta: d }, user.name) }}>Save rule</button>
          </div>
        ) : <p className="muted small" style={{ marginBottom: 0 }}>Only a Platform Admin can change the rule. <span data-testid="configure-assumption">(Assumption: Annex E gives the administrator “A” on this screen; the prototype reads it as configuring this rule and the mitigation policy.)</span></p>}
      </Fold>
    </div>
  )
}
