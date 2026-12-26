import { InfoTip } from '../components/InfoTip'
import { Fold } from '../components/Fold'
import { useEffect, useMemo, useState } from 'react'
import { DataTable } from '../components/DataTable'
import { RouteCell, routeHead } from '../components/ExtrasViews'
import { useExtras } from '../data/credibl/extras'
import { Link } from 'react-router-dom'
import { DataStrip, repOfSelection } from '../components/DataStrip'
import { PageHead } from '../components/ui'
import {
  CONFIG, DECISION_LABEL, DEFAULT_WEIGHTS, DIMS, BENCHMARK_NOT_LICENSED, PRICE_BASIS_CHOICES, PRICE_BASIS_LABEL, PRICE_UNITS_NOTE, fmtDate, PROFILES, RATING_LABEL, coverageOf, SUPPLIERS, SUPPLIER_BY_ID, compare, confidenceOf, isEmerging, quoteOf, ratingOf, requirementIssues, robustness, tradeoffSummary, usd, weightsTotal,
  capacityVerdict, type Assessment, type Dim, type PriceBasis, type Supplier,
} from '../prototype/data'
import { aptContentStatement } from '../prototype/reference'
import { joinParts } from '../data/text'
import { DATA_BASIS_LABEL, METRICS, STATUS_LABEL, SANCTIONS_UNAVAILABLE_NOTE, STAND_IN_NOTE, excludedByBasis, undeliveredIn, type DataBasis } from '../prototype/data'
import { OverallWhyPanel, WhyButton, WhyLine, overallWhy } from '../prototype/why'
import { Coverage, RagBadge, SanctionsBadge, SanctionsFlagChip, SupplierDrawer } from '../prototype/parts'
import { useQuotes } from '../prototype/quotes'
import { useSelection } from '../prototype/selection'
import { formatSelectionCount } from '../prototype/settings'
import { SelectedChips } from '../components/SelectedChips'
import { saveComparison, usePackForSave } from '../prototype/saved'
import { useMyCustomer } from './Portfolio'
import { useAuth } from '../auth/AuthContext'
import { BestBadge, BestBanner, ListFilterFields, NO_LIST, Showing, ANY, passesShared, ratingKeyOf, sanctionsKeyOf, sharedActive, useScreenFilters } from '../prototype/filters'
import { bestChoice } from '../prototype/best'
import { ProducerScoreNote } from '../components/ProducerScore'
import { useC09 } from '../data/credibl/c09'
import { crediblProducers, producerCapacity } from '../data/credibl/producers'

function Heat({ a, dim, onOpen }: { a: Assessment; dim: Dim; onOpen: (s: Supplier, d: Dim) => void }) {
  const v = a.dims[dim]
  const r = ratingOf(v)
  return (
    <td className={`heat heat-${r}`}>
      <button className="heatbtn" onClick={() => onOpen(a.supplier, dim)} title="Open the evidence behind this score">
        <strong>{v == null ? '–' : v.toFixed(1)}</strong>
        <span className="small">{RATING_LABEL[r]}</span>
      </button>
    </td>
  )
}

export function Comparison() {
  useExtras() // C-11 arrives after first paint
  useC09() // a screening result or a decision changes the flags shown here
  const { selected, limit, add, remove, requirement, weights: applied, setWeights: setApplied, scenario, priceBasis, setPriceBasis, dataBasis, setDataBasis } = useSelection()
  const { version: qv } = useQuotes()
  const [draft, setDraft] = useState<Record<Dim, number>>(() => ({ ...applied }))
  const [open, setOpen] = useState<{ s: Supplier; dim?: Dim } | null>(null)
  const { user, can } = useAuth()
  const customerId = useMyCustomer()
  const pack = usePackForSave()
  const [saveName, setSaveName] = useState('')
  const [shareSave, setShareSave] = useState(false)
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const total = weightsTotal(draft)
  const valid = total === 100
  // the ranking only recalculates for weightings that total 100%; otherwise the last valid result stays
  const setWeight = (d: Dim, raw: string) => {
    const n = raw === '' ? CONFIG.weightMin : Math.max(CONFIG.weightMin, Math.min(CONFIG.weightMax, Math.round(Number(raw))))
    const next = { ...draft, [d]: n }
    setDraft(next)
    if (weightsTotal(next) === 100) setApplied(next)
  }
  const reset = () => { setDraft({ ...DEFAULT_WEIGHTS }); setApplied({ ...DEFAULT_WEIGHTS }) }
  const isDefault = DIMS.every((d) => applied[d.id] === DEFAULT_WEIGHTS[d.id])

  const overLimit = limit != null && selected.length > limit
  const reqIssues = requirementIssues(requirement)
  // an incomplete requirement or a selection over the limit never produces a result
  const paused = overLimit || reqIssues.length > 0
  const result = useMemo(() => compare(paused ? [] : selected, applied, requirement, undefined, priceBasis), [selected, applied, requirement, paused, qv, priceBasis, dataBasis])
  const defaultRank = useMemo(() => compare(paused ? [] : selected, DEFAULT_WEIGHTS, requirement, undefined, priceBasis).ranked.map((a) => a.supplier.id), [selected, requirement, paused, qv, priceBasis, dataBasis])
  const robust = useMemo(() => (paused ? null : robustness(selected, requirement, applied, scenario, priceBasis)), [selected, requirement, applied, scenario, overLimit, qv, priceBasis, dataBasis])
  // rank is the position in the default order; the table sorts any column and the rank numbers stay as they are
  const [flt, patchFlt, resetFlt] = useScreenFilters('comparison', NO_LIST)  // kept for the session, cleared at sign-out
  // the best choice is worked out on every ranked supplier of the selection, never on the rows the filters leave; it also never changes the ranking
  const best = useMemo(() => bestChoice(paused ? [] : selected, applied, requirement, priceBasis), [selected, applied, requirement, paused, qv, priceBasis, dataBasis])
  // the registry's best choice, to say when it is not in this selection
  const registryBest = useMemo(() => (paused ? null : bestChoice(SUPPLIERS.map((s) => s.id), applied, requirement, priceBasis)), [applied, requirement, paused, qv, priceBasis, dataBasis])
  const allRows = result.ranked.map((a, i) => ({ a, rank: i + 1 }))
  const shown = (a: Assessment) => (flt.country === ANY || a.supplier.country === flt.country) && (flt.stage === ANY || a.supplier.stage === flt.stage)
    && passesShared(flt, { rating: ratingKeyOf(a.status, ratingOf(a.overall)), sanctions: sanctionsKeyOf(a.supplier), isBest: best.ids.includes(a.supplier.id) })
  const rows = allRows.filter(({ a }) => shown(a))  // rank numbers stay those of the full ranking
  const fltOn = sharedActive(flt) || flt.country !== ANY || flt.stage !== ANY
  // every selected supplier is in the one table: the ranked ones in rank order, then the others (never sorted, always last) with their status, reason and missing items
  const allUnranked = [...result.excluded, ...result.insufficient]
  const unranked = allUnranked.filter(shown)
  // what the last add or remove did, said in words below the chips and highlighted in the table for a moment
  const [action, setAction] = useState<{ kind: 'added' | 'removed'; id: string; n: number } | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const addSupplier = (id: string) => { add(id); setAction((a) => ({ kind: 'added', id, n: (a?.n ?? 0) + 1 })) }
  const removeSupplier = (id: string) => { remove(id); setAction((a) => ({ kind: 'removed', id, n: (a?.n ?? 0) + 1 })) }
  useEffect(() => {
    if (!action || action.kind !== 'added') { setFlash(null); return }
    setFlash(action.id)
    const t = window.setTimeout(() => setFlash(null), 2500)
    return () => window.clearTimeout(t)
  }, [action])
  const statusLine = useMemo(() => {
    if (!action) return null
    const name = SUPPLIER_BY_ID[action.id]?.name ?? action.id
    if (action.kind === 'removed') return { text: `${name} removed.`, id: null as string | null }
    if (!selected.includes(action.id)) return null // the add did not take (the limit)
    if (paused) return { text: `${name} added. The comparison is paused, so it is not ranked yet.`, id: null }
    const i = result.ranked.findIndex((a) => a.supplier.id === action.id)
    if (i >= 0) return { text: `${name} added: ranked ${i + 1} of ${result.ranked.length}.`, id: action.id }
    const a = allUnranked.find((x) => x.supplier.id === action.id)
    if (!a) return null
    const why = a.status === 'insufficient' ? `missing data (${coverageOf(a.supplier).withData} of ${coverageOf(a.supplier).applicable} metrics)` : `cannot supply this requirement: ${a.reasons.join('; ')}`
    return { text: `${name} added, listed but not scored: ${why}.`, id: action.id }
  }, [action, result, selected, paused, allUnranked])
  const showRow = (id: string) => {
    const el = document.getElementById(`cmp-row-${id}`)
    if (!el) return
    el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' })
    setFlash(id)
    window.setTimeout(() => setFlash((f) => (f === id ? null : f)), 2500)
  }
  const missingText = (a: Assessment) => `Missing: ${a.missing.map((m) => { const t = m.replace(/ \(.*\)$/, ''); return t.charAt(0).toLowerCase() + t.slice(1) }).join(', ')}`
  const summary = useMemo(() => tradeoffSummary(result, requirement), [result, requirement])
  const applyProfile = (w: Record<Dim, number>) => { setDraft({ ...w }); setApplied({ ...w }) }
  const notSelected = SUPPLIERS.filter((s) => !selected.includes(s.id))
  const enough = result.ranked.length >= 1

  return (
    <div className="page">
      <PageHead title="Comparison">
        Ranked comparison on total landed cost and three risk dimensions. Click any score for its source, date and calculation.
      </PageHead>
      <DataStrip credibl={['C-01', 'C-05', 'C-07', 'C-09', 'C-11']} representative={repOfSelection(selected)}>Scoring follows the proposed rules. Quotes and supplier ratings are representative until the client loads its own. The robustness check is below; the <Link to="/stress">stress test</Link> and the <Link to="/decision">decision pack</Link> follow this comparison.</DataStrip>

      <Fold id="requirement" need={paused}>
        <header>
          <h2>Requirement and suppliers</h2>
          <span className={overLimit ? 'bad-text small' : 'muted small'} data-testid="cmp-count">{formatSelectionCount(selected.length, limit, ' suppliers')} (<Link to="/configuration">cap is a setting</Link>)</span>
        </header>
        <div className="row small" style={{ marginBottom: 10 }}>
          <span><strong>{requirement.commodity}</strong> · {requirement.form} · grade {requirement.grade}</span>
          <span>· {requirement.volumeT} t over {requirement.timeframe}</span>
          <span>· Delivery: {requirement.delivery || '(missing)'}</span> <span className="badge b-neutral">{DECISION_LABEL[requirement.decision]}</span> <Link to="/requirement" className="small">Edit requirement</Link>
        </div>
        <div className="row" data-testid="cmp-chips">
          <SelectedChips ids={selected} onRemove={removeSupplier} />
          {!selected.length && <span className="muted">No suppliers selected. <Link to="/suppliers">Choose from the dashboard</Link>.</span>}
          {(limit == null || selected.length < limit) && notSelected.length > 0 && (
            <select aria-label="Add a supplier" value="" onChange={(e) => e.target.value && addSupplier(e.target.value)}>
              <option value="">+ Add supplier…</option>
              {notSelected.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.country})</option>)}
            </select>
          )}
          <Link to="/suppliers" className="small">Back to dashboard</Link>
        </div>
        <p className="small" role="status" aria-live="polite" data-testid="cmp-status" style={{ margin: '8px 0 0', minHeight: '1.4em' }}>
          {statusLine && <>{statusLine.text}{statusLine.id && <> <button type="button" className="linkbtn" onClick={() => showRow(statusLine.id!)}>Show in the table</button></>}</>}
        </p>
        {can('comparison.save') && (
          <div className="row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
            <div className="field"><label htmlFor="cmp-save">Save this comparison</label>
              <input id="cmp-save" value={saveName} placeholder="A name to find it by" onChange={(e) => { setSaveName(e.target.value); setSaveMsg(null) }} style={{ minWidth: 260 }} /></div>
            <label className="row" style={{ gap: 6 }} title="Private to you unless you tick this; you can change it later on Saved comparisons">
              <input type="checkbox" checked={shareSave} onChange={(e) => setShareSave(e.target.checked)} /> Share with my customer's team
            </label>
            <button className="btn" disabled={paused || !enough}
              onClick={() => { const err = saveComparison(saveName, selected, applied, requirement, user.name, pack, customerId, shareSave, priceBasis, dataBasis); setSaveMsg(err ? { ok: false, text: err } : { ok: true, text: 'Saved with its inputs, results and rules.' }); if (!err) setSaveName('') }}>Save comparison</button>
            {saveMsg && <span className={saveMsg.ok ? 'ok-text small' : 'bad-text small'} role={saveMsg.ok ? 'status' : 'alert'}>{saveMsg.text}{saveMsg.ok && <> <Link to="/saved">Open saved comparisons</Link></>}</span>}
          </div>
        )}
      </Fold>

      {reqIssues.length > 0 && <div className="notice" role="alert">The requirement is incomplete, so no comparison is shown: {reqIssues.join(' ')} <Link to="/requirement">Complete the requirement</Link>.</div>}
      {overLimit && <div className="notice" role="alert">{selected.length} suppliers are selected but the configured cap is {limit}. Remove {selected.length - limit!} to run the comparison.</div>}

      <Fold id="weightings" need={!valid}>
        <header>
          <h2>Weightings <InfoTip id="secWeightings" /></h2>
          <span className={valid ? 'muted small' : 'bad-text small'} role="status">Total {total}% {valid ? '' : '— must equal 100% before the ranking updates'} · each weighting {CONFIG.weightMin}% to {CONFIG.weightMax}%</span>
        </header>
        <div className="row" style={{ alignItems: 'flex-end', gap: 16 }}>
          {DIMS.map((d) => (
            <div className="field" key={d.id}>
              <label htmlFor={`w-${d.id}`}>{d.label} (default {DEFAULT_WEIGHTS[d.id]}%)</label>
              <div className="row" style={{ gap: 6 }}>
                <input id={`w-${d.id}`} type="range" min={CONFIG.weightMin} max={CONFIG.weightMax} value={draft[d.id]} onChange={(e) => setWeight(d.id, e.target.value)} />
                <input type="number" min={CONFIG.weightMin} max={CONFIG.weightMax} value={draft[d.id]} onChange={(e) => setWeight(d.id, e.target.value)} style={{ width: 60 }} aria-label={`${d.short} weighting percent`} />
              </div>
            </div>
          ))}
          <button className="btn" onClick={reset} disabled={isDefault && valid}>Reset to defaults</button>
        </div>
        <div className="row small" style={{ marginTop: 10 }}>
          <span className="muted">Named profiles:</span>
          {PROFILES.map((p) => <button key={p.id} className="btn" onClick={() => applyProfile(p.weights)} title={DIMS.map((d) => `${d.short} ${p.weights[d.id]}%`).join(', ')}>{p.label}</button>)}
        </div>
        {!isDefault && <p className="muted small" style={{ marginBottom: 0 }}>Weightings differ from the defaults; the decision pack will also show the ranking under the defaults ({defaultRank.map((id) => SUPPLIER_BY_ID[id].name).join(' › ') || 'none'}).</p>}
      </Fold>

      <Fold id="ranking">
        <header><h2>Ranking</h2><span className="muted small">1 = most favourable · green below {CONFIG.greenBelow} · red above {CONFIG.redAbove}</span></header>
        <div className="row small" style={{ marginBottom: 8, alignItems: 'center' }} data-testid="price-reference">
          <label htmlFor="price-basis"><strong>Price reference</strong></label>
          <select id="price-basis" value={priceBasis} onChange={(e) => setPriceBasis(e.target.value as PriceBasis)}>
            {PRICE_BASIS_CHOICES.map((b) => b === 'credibl_benchmark'
              ? <option key={b} value={b} disabled>{PRICE_BASIS_LABEL[b]} ({BENCHMARK_NOT_LICENSED})</option>
              : <option key={b} value={b}>{PRICE_BASIS_LABEL[b]}</option>)}
          </select>
          {result.reference.available
            ? <span>In use: <strong>{result.reference.label}</strong>, {usd(result.reference.usdPerT)} per tonne{result.reference.used === 'client' && result.reference.asOf ? ` (${fmtDate(result.reference.asOf)})` : ''}.</span>
            : <span>In use: <strong>{result.reference.label}</strong>.</span>}
          {result.reference.basis !== result.reference.used && <span className="badge b-warn" title={result.reference.detail}>{result.reference.used === 'median_quoted' ? 'Fell back to the median' : result.reference.used === 'client' ? 'Fell back to the client reference' : 'No price reference'}</span>}
        </div>
        <div className="row small" style={{ marginBottom: 8, alignItems: 'center' }} data-testid="data-basis">
          <label htmlFor="data-basis"><strong>Data basis</strong></label>
          <select id="data-basis" value={dataBasis} onChange={(e) => setDataBasis(e.target.value as DataBasis)}>
            {(Object.keys(DATA_BASIS_LABEL) as DataBasis[]).map((b) => <option key={b} value={b}>{DATA_BASIS_LABEL[b]}</option>)}
          </select>
          <span>In use: <strong>{DATA_BASIS_LABEL[dataBasis]}</strong>. {STAND_IN_NOTE}</span>
        </div>
        {dataBasis === 'delivered_only' && (
          <div className="notice info" role="status" style={{ marginBottom: 8 }}>
            <strong>Left out of every score:</strong> {METRICS.filter(excludedByBasis).map((m) => `${m.label} (${undeliveredIn(m.product).join(', ')})`).join('; ')}. They count neither for nor against a supplier, and they are not counted in data completeness. {SANCTIONS_UNAVAILABLE_NOTE}
          </div>
        )}

        {!enough && <div className="empty">{reqIssues.length ? 'The comparison is paused until the requirement is complete.' : overLimit ? 'The comparison is paused until the selection is within the limit.' : 'No supplier can be ranked yet. Select at least two eligible suppliers with enough data.'}</div>}
        {allRows.length + allUnranked.length > 0 && (
          <>
            <div className="filters" data-testid="cmp-filters" style={{ marginBottom: 6 }}>
              <ListFilterFields f={flt} set={patchFlt} countries={[...new Set(selected.map((id) => SUPPLIER_BY_ID[id]?.country).filter(Boolean))].sort()} />
            </div>
            <Showing shown={rows.length + unranked.length} total={allRows.length + allUnranked.length} active={fltOn} onReset={resetFlt} />
            <BestBanner best={best} setText={`Among the ${best.rankedCount} ranked of your ${selected.length} selected`} visibleIds={rows.map(({ a }) => a.supplier.id)} onReset={resetFlt}>
              {registryBest && registryBest.ids.length > 0 && !registryBest.ids.some((id) => selected.includes(id)) && (
                <div className="small" data-testid="best-registry-note">The registry's best choice, {registryBest.winners.map((a) => a.supplier.name).join(' and ')}, is not in this selection.</div>
              )}
            </BestBanner>
          </>
        )}
        {allRows.length + allUnranked.length > 0 && (
          <div className={rows.length + unranked.length > 10 ? 'table-wrap table-scroll' : 'table-wrap'}>
            <DataTable noFilterBar className="rank fit">
              <thead>
                <tr>
                  <th data-info="rank" data-col-fixed>#</th><th data-info="supplierName" data-col-fixed>Supplier</th><th data-info="landedCost">Total landed cost</th><th data-info="overallScore">Overall</th>
                  {DIMS.map((d) => <th data-info={`dim_${d.id}`} key={d.id}>{d.short}<span className="muted small"> {applied[d.id]}%</span></th>)}
                  <th data-info="sanctionsCol" data-col-fixed data-filter>Sanctions</th>{routeHead()}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ a, rank }) => (
                  <tr key={a.supplier.id} id={`cmp-row-${a.supplier.id}`} data-testid={`cmp-row-${a.supplier.id}`} className={flash === a.supplier.id ? 'just-added' : undefined}>
                    <td><strong>{rank}</strong></td>
                    <td>
                      <Link to={`/suppliers/${a.supplier.id}`}>{a.supplier.name}</Link>
                      {best.ids.includes(a.supplier.id) && <> <BestBadge best={best} id={a.supplier.id} /></>}
                      <div className="muted small">{a.supplier.country}{isEmerging(a.supplier) && ' · emerging'}</div>
                      <SanctionsFlagChip s={a.supplier} />
                      <ProducerScoreNote s={a.supplier} />
                      <div className="muted small">Data {Math.round(a.coverage * 100)}% ({coverageOf(a.supplier).withData} of {coverageOf(a.supplier).applicable}) · Confidence {confidenceOf(a.landed, a.coverage, !!quoteOf(a.supplier)?.fx)}</div>
                      {a.landed.indicative && <span className="muted small">Lower confidence: no quote, price is indicative</span>}
                      {a.landed.unknown.length > 0 && <span className="muted small">Lower confidence: {a.landed.unknown.join(' and ')} unknown; price score held at {CONFIG.unknownCostFloor} or worse</span>}
                    </td>
                    <td>
                      <button className="linkbtn" onClick={() => setOpen({ s: a.supplier, dim: 'price' })}>{usd(a.landed.total)}</button>
                      {a.landed.indicative && <> <span className="badge b-warn">Indicative</span></>}
                      {a.landed.unknown.length > 0 && <> <span className="badge b-warn" title={`Excludes ${a.landed.unknown.join(' and ')}, which the quote did not supply`}>Incomplete</span></>}
                      <div className="muted small">{a.landed.perTonneWo3 == null ? '–' : usd(a.landed.perTonneWo3)} per t WO₃</div>
                    </td>
                    <td className="col-overall"><RagBadge rating={ratingOf(a.overall)} score={a.overall} /><WhyLine text={overallWhy(a.dims, a.overall)} id={`${a.supplier.id}-overall`} /><WhyButton title={`Why ${a.supplier.name} is rated this way`} id={a.supplier.id}><OverallWhyPanel dims={a.dims} overall={a.overall} weights={applied} coveragePct={Math.round(a.coverage * 100)} /></WhyButton></td>
                    {DIMS.map((d) => <Heat key={d.id} a={a} dim={d.id} onOpen={(s, dim) => setOpen({ s, dim })} />)}
                    <td data-testid={`cmp-sanc-${a.supplier.id}`}><SanctionsBadge value={a.supplier.sanctions} s={a.supplier} /></td>
                    <RouteCell s={a.supplier} delivery={requirement.delivery} />
                  </tr>
                ))}
                {unranked.map((a) => (
                  <tr key={a.supplier.id} id={`cmp-row-${a.supplier.id}`} data-testid={`cmp-row-${a.supplier.id}`} data-pinned="last" className={`unranked${flash === a.supplier.id ? ' just-added' : ''}`}>
                    <td aria-label="Not ranked">–</td>
                    <td>
                      <Link to={`/suppliers/${a.supplier.id}`}>{a.supplier.name}</Link>
                      <div className="muted small">{a.supplier.country}{isEmerging(a.supplier) && ' · emerging'}</div>
                      <div style={{ margin: '2px 0' }}>
                        {a.status === 'excluded' && <span className="badge b-bad">{STATUS_LABEL.excluded}</span>}
                        {a.status === 'insufficient' && <span className="badge b-warn">{STATUS_LABEL.insufficient}</span>}
                        {' '}<SanctionsFlagChip s={a.supplier} />
                      </div>
                      <div className="small" data-testid={`cmp-reason-${a.supplier.id}`}>{a.reasons.map((r) => <div key={r}>{r}</div>)}{a.status === 'excluded' && <div>Not scored, whatever its price.</div>}</div>
                      {a.supplier.fromCredibl && <ProducerCapacityLine id={a.supplier.id} volumeT={requirement.volumeT} timeframe={requirement.timeframe} />}
                      {a.status === 'insufficient' && <div className="small" data-testid={`cmp-missing-${a.supplier.id}`}>{missingText(a)} <Coverage {...coverageOf(a.supplier)} /></div>}
                    </td>
                    <td>–</td><td>–</td>
                    {DIMS.map((d) => <td key={d.id}>–</td>)}
                    <td data-testid={`cmp-sanc-${a.supplier.id}`}><SanctionsBadge value={a.supplier.sanctions} s={a.supplier} /></td>
                    <RouteCell s={a.supplier} delivery={requirement.delivery} />
                  </tr>
                ))}
                {rows.length + unranked.length === 0 && <tr><td colSpan={5 + DIMS.length} className="empty">No supplier matches these filters.</td></tr>}
              </tbody>
            </DataTable>
          </div>
        )}
        <p className="muted small" style={{ marginBottom: 0 }}>
          {joinParts([
            'Overall is the weighted average of the four dimension scores',
            `Price score (prototype rule): landed cost per tonne against the price reference shown above, 1 at ${Math.round(CONFIG.priceGoodPct * 100)}% or less and 5 at ${Math.round(CONFIG.priceBadPct * 100)}% or more`,
            result.reference.notice, result.reference.detail, PRICE_UNITS_NOTE, `Per-tonne WO₃ figures use ${aptContentStatement()}`,
            `A supplier is ranked only if at least ${Math.round(CONFIG.minCoverage * 100)}% of applicable metrics have data and every dimension has at least one`,
          ])}
        </p>
      </Fold>

      {summary.length > 0 && (
        <Fold id="tradeoffs">
          <header><h2>Trade-offs in plain language <InfoTip id="secTradeoffs" /></h2><span className="muted small">Generated from the figures above</span></header>
          {summary.map((t, i) => <p key={i} style={{ margin: '0 0 6px' }}>{t}</p>)}
        </Fold>
      )}

      {robust && robust.currentLeader && (
        <Fold id="robustness">
          <header>
            <h2>Robustness check <InfoTip id="secRobustness" /></h2>
            <span className="muted small">Does the leader change?</span>
          </header>
          <div className="table-wrap">
            <DataTable>
              <thead><tr><th data-info="stressCase">Case</th><th data-info="leader">Leading supplier</th><th data-info="result" data-filter>Result</th></tr></thead>
              <tbody>
                {robust.rows.map((r) => (
                  <tr key={r.label}><td>{r.label}</td><td>{r.leader ?? <span className="muted">none ranked</span>}</td>
                    <td>{r.same ? <span className="badge b-ok">Same leader</span> : <span className="badge b-warn">Leader changes</span>}</td></tr>
                ))}
              </tbody>
            </DataTable>
          </div>
          <p className="muted small" style={{ marginBottom: 0 }}>
            Current leader: {robust.currentLeader}. {robust.rows.every((r) => r.same) ? 'It leads in every case tested, so the recommendation does not depend on the weightings or on the export-licence scenario.' : `It does not lead in every case: ${robust.rows.filter((r) => !r.same).length} of ${robust.rows.length} cases change the leader. Review before recommending.`} Set the scenario on the <Link to="/stress">Stress test</Link> screen.
          </p>
        </Fold>
      )}

      {open && <SupplierDrawer s={open.s} dim={open.dim} onClose={() => setOpen(null)} />}
    </div>
  )
}

const nf = (n: number) => Math.round(n).toLocaleString('en-GB')
/** A Credibl producer's capacity in the comparison: APT-equivalent with the working beside it, or Credibl's reason when none is given. Never 0 for a missing figure. */
function ProducerCapacityLine({ id, volumeT, timeframe }: { id: string; volumeT: number; timeframe: string }) {
  const p = crediblProducers().find((x) => x.id === id)
  if (!p) return null
  const c = producerCapacity(p)
  const verdict = capacityVerdict(c.aptTotal, volumeT, timeframe)
  return (
    <div className="small" data-testid={`cmp-capacity-${id}`}>
      <div>Capacity: {c.aptTotal == null ? <span data-testid={`cmp-capacity-none-${id}`}>not disclosed</span> : <strong>{nf(c.aptTotal)} t APT-equivalent a year</strong>}
        {verdict === 'enough' ? ' · covers the requirement' : verdict === 'tight' ? ' · covers it, tight' : verdict === 'short' ? ' · below the requirement' : ''}</div>
      {c.sites.map((x) => (
        <div key={x.siteId} className="muted" data-testid={`cmp-capacity-${x.siteId}`}>
          {x.name}: {x.wo3 == null ? x.reason : `${nf(x.wo3)} t WO₃ ÷ ${c.factor} = ${nf(x.apt!)} t APT-equivalent (${c.working})`}
        </div>
      ))}
    </div>
  )
}
