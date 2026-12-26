import { Fold } from '../components/Fold'
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { DataTable } from '../components/DataTable'
import { ORIGIN_BADGE, ORIGIN_LABEL, REPRESENTATIVE_SOURCE, isRepresentativeMetric, originOfMetric, type Origin } from './provenance'
import { lossOf, useFeedLoss } from './feedloss'
import {
  DATA_BASIS_LABEL, DIMS, METRICS, SANCTIONS_FLAG_LABEL, SANCTIONS_KNOCKOUT_NOTE, STAND_IN_NOTE, sanctionsFlagOf, sanctionsShownAsUnavailable, undeliveredIn, RATING_LABEL, dimensionScore, qualFor, isEmerging, landedCost, excludedByBasis, metricDim, metricFreshness, metricScore, metricStale, priceReference, quoteOf, ratingOf, registryCompleteness, usd,
  type C09Flag, type Dim, type Qualification, type Rating, type Rmi, type Sanctions, type SanctionsFlag, type Supplier, assayPct,
} from './data'
import { FLAG_WORD, useC09 } from '../data/credibl/c09'
import { datesText, joinParts } from '../components/SourceLine'
import { aptContentStatement } from './reference'
import { ConversionWorking } from '../components/ConversionWorking'
import { SANCTIONS_PRODUCT, notAvailableLabel } from '../data/products'
import { standInWords, stateWords } from '../data/wording'
import { useExtras } from '../data/credibl/extras'
import { isC07Derived, useC07Numbers } from './c07'
import { registryMatch } from '../data/credibl/registry'
import { useSelection } from './selection'

// Rating is always text as well as colour, so it does not rely on colour alone.
/** band: Credibl's whole-number band (1 to 5), shown with the colour word when the number itself is not shown. */
export const RagBadge = ({ rating, score, band }: { rating: Rating; score?: number | null; band?: number | null }) => (
  <span className={`rag rag-${rating}`} title={score != null ? `Score ${score.toFixed(1)} (1 = most favourable)` : band != null ? `Band ${band} of 5 (1 = most favourable)` : undefined}>
    {RATING_LABEL[rating]}{score != null ? ` ${score.toFixed(1)}` : band != null ? ` · band ${band}` : ''}
  </span>
)

// with_data of applicable: the share the 70% rule is judged on
export const Coverage = ({ withData, applicable }: { withData: number; applicable: number }) => (
  <span className="muted small" title={`${withData} of ${applicable} applicable metrics have data`}>{withData} of {applicable} metrics</span>
)

// Registry completeness: complete, or partial with the fields the registry does not have
export function RegistryBadge({ s, list = true }: { s: Supplier; list?: boolean }) {
  const c = registryCompleteness(s)
  return (
    <span title={c.missing.length ? `The registry does not report: ${c.missing.join(', ')}` : 'The registry reports every field that applies'}>
      <span className={`badge ${c.status === 'complete' ? 'b-ok' : 'b-warn'}`}>{c.status === 'complete' ? 'Complete' : 'Partial'}</span>
      {list && c.missing.length > 0 && <span className="muted small"> missing: {c.missing.join(', ')}</span>}
    </span>
  )
}

/** The C-05 registry record for a client supplier: a link only on a genuine match (same country and name), otherwise "No registry match". */
export function RegistryMatch({ s }: { s: Supplier }) {
  const m = registryMatch(s)
  return m
    ? <Link to={`/suppliers/${s.id}`} title={`Registry record ${m.site_id}: ${m.name}, ${m.country}`}>Registry record</Link>
    : <span className="muted small" title="No registry record has this supplier's name in this supplier's country">No registry match</span>
}

import { crediblLabel, crediblWord } from '../data/credibl/store'
export const RepresentativeBadge = () => <span className="badge b-sim" title="Invented data shaped like the Credibl and client inputs">Representative</span>

const QUAL: Record<Qualification, [string, string]> = {
  qualified: ['b-ok', 'Qualified'], pending: ['b-warn', 'Pending'], not_qualified: ['b-bad', 'Not qualified'], unknown: ['b-neutral', 'Unknown'],
}
export const QualBadge = ({ value }: { value: Qualification }) => <span className={`badge ${QUAL[value][0]}`}>{QUAL[value][1]}</span>

const SANC: Record<Sanctions, [string, string]> = { clear: ['b-ok', 'Clear'], review: ['b-warn', 'Review'], match: ['b-bad', 'Match'] }
/** Marks an invented value: its product is connected but not used in the score, not connected, or not delivered. Always shown, on either data basis. Renders nothing for a product the score uses. */
export function StandInBadge({ product }: { product: string }) {
  useExtras(); useC09() // these products arrive after first paint
  const w = standInWords(product)
  return w ? <span className="badge b-sim" title={w.title}>{w.text}</span> : null
}
/** One line saying which data basis the scores on this screen use. The basis is chosen on Comparison and every screen follows it. */
export function DataBasisNote() {
  const { dataBasis } = useSelection()
  return (
    <p className="muted small" data-testid="data-basis-note" style={{ margin: '6px 0' }}>
      Data basis in use: <strong>{DATA_BASIS_LABEL[dataBasis]}</strong>. {STAND_IN_NOTE} Choose the basis on <Link to="/comparison">Comparison</Link>.
    </p>
  )
}
/** What a screen shows where the data basis leaves a value out. */
export const NotAvailable = ({ product }: { product: string }) => <span className="badge b-neutral" title="Left out: this data basis does not use its product">{notAvailableLabel(product)}</span>
/** The sanctions status is a stand-in until C-09 is delivered. On the delivered-data basis it is shown as not available, never as clear. */
const C09_CLASS: Record<C09Flag, string> = { listed: 'b-bad', needs_check: 'b-warn', clear: 'b-ok', not_screened: 'b-neutral', cleared: 'b-ok' }
/** The result of Credibl's C-09 screening for a supplier that was checked: Listed (red flag), Needs a check, No match or Not screened. Never a removal. */
export const C09Badge = ({ id, flag }: { id: string; flag: C09Flag }) => (
  <span className={`badge ${C09_CLASS[flag]}`} data-testid={`c09-result-${id}`} data-flag={flag} title="Credibl C-09 screening against the US, UK and EU lists. Ownership chains, people and addresses are not screened. The supplier stays in the ranking.">{flag === 'listed' ? '⚑ ' : flag === 'needs_check' ? '⚑ ' : flag === 'cleared' ? '✓ ' : ''}{FLAG_WORD[flag]}</span>
)
export const SanctionsBadge = ({ value, s }: { value: Sanctions; s?: { id: string; c09Flag?: C09Flag; note?: string } }) => s?.c09Flag ? <C09Badge id={s.id} flag={s.c09Flag} /> : sanctionsShownAsUnavailable()
  ? <span className="badge b-neutral" title="Left out: this data basis does not use its product. This is not clear.">Screening not available · {SANCTIONS_PRODUCT}</span>
  : <span className={`badge ${SANC[value][0]}`} title="Named-entity screening only; ownership is not screened">{SANC[value][1]}</span>
/** The sanctions flag beside a supplier's name. A match or possible match is a red or amber flag with an icon (never colour alone); where screening is not delivered it says "Screening not available", never a flag and never clear. A clear supplier shows nothing. */
const FLAG_CLASS: Record<SanctionsFlag, string> = { match: 'b-bad', possible: 'b-warn', not_screened: 'b-neutral', clear: '', unavailable: 'b-neutral' }
const FLAG_ICON: Record<SanctionsFlag, string> = { match: '⚑ ', possible: '⚑ ', not_screened: '', clear: '', unavailable: '' }
export function SanctionsFlagChip({ s, always = false }: { s: { id: string; sanctions: Sanctions; note?: string; c09Flag?: C09Flag }; always?: boolean }) {
  const f = sanctionsFlagOf(s)
  if (f === 'clear' && !always) return null
  const title = f === 'match' ? 'A named-entity sanctions match. The supplier stays in the ranking; the flag is for the people deciding to weigh. Ownership is not screened.'
    : f === 'possible' ? 'A possible named-entity match awaiting review. The supplier stays in the ranking.'
    : f === 'not_screened' ? 'Added in the Supplier Master and not screened yet. Not a flag and not clear.'
    : f === 'unavailable' ? `Screening (${SANCTIONS_PRODUCT}) is not used on this data basis, so no flag can be shown. This is not "clear".` : 'No named-entity match found. Ownership is not screened.'
  return <span className={`badge sanc-flag ${FLAG_CLASS[f]}`} data-testid={`sanc-flag-${s.id}`} data-flag={f} title={title}>{FLAG_ICON[f]}{SANCTIONS_FLAG_LABEL[f]}</span>
}

const RMI: Record<Rmi, string> = { conformant: 'RMI conformant', not_conformant: 'Not on RMI list', unknown: 'RMI unknown', na: 'Not a smelter' }
export const rmiLabel = (r: Rmi) => RMI[r]

export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <>
      <div className="drawer-back" onClick={onClose} />
      <aside className="drawer wide" role="dialog" aria-label={title}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="btn" onClick={onClose} autoFocus>Close</button>
        </div>
        {children}
      </aside>
    </>
  )
}

export const OriginBadge = ({ o }: { o: Origin }) => <span className={`badge ${ORIGIN_BADGE[o]}`}>{ORIGIN_LABEL[o]}</span>

export function MetricTable({ s, dim }: { s: Supplier; dim?: Dim }) {
  useFeedLoss() // redraw when a feed is lost or restored
  const c07Numbers = useC07Numbers()
  const rows = METRICS.filter((m) => !dim || metricDim(m) === dim)
  return (
    <div className="table-wrap">
      <DataTable>
        <thead><tr><th data-info="metric">Metric</th><th data-info="score">Score</th><th data-info="suppliedBy">Supplied by</th><th data-info="sourceAsOf">Source and date</th></tr></thead>
        <tbody>
          {rows.map((m) => {
            const v = metricScore(s, m.id)
            const left = excludedByBasis(m)
            return (
              <tr key={m.id}>
                <td>{m.label}<div className="muted small">{m.product} <StandInBadge product={m.product} /></div></td>
                <td>{left ? <NotAvailable product={m.product} /> : v == null ? <span className="badge b-neutral">Unknown</span> : <RagBadge rating={ratingOf(v)} score={c07Numbers || !isC07Derived(m.product) ? v : undefined} />}</td>
                <td>{v == null ? <span className="muted">–</span> : <OriginBadge o={originOfMetric(m)} />}</td>
                <td className="small">
                  {left ? <span className="muted">Left out of the score on the delivered-data basis. {stateWords(undeliveredIn(m.product)[0])}.</span> : v == null ? <span className="muted">No data. A missing value is never treated as a good score.</span> : isRepresentativeMetric(m) ? <span className="muted" data-testid="rep-source">{REPRESENTATIVE_SOURCE}</span> : (
                    <>
                      {m.source}<br />
                      <span className="muted">{datesText({ product: m.product, asOf: m.asOf, refreshed: m.refreshed, rule: m.freshness })}</span>
                      {metricStale(m) && <> <span className="badge b-warn" title={`Older than its own rule allows: ${metricFreshness(m)!.rule}`}>Stale</span></>}
                      {lossOf(m.product) && <> <span className="badge b-bad" title={`Feed ${lossOf(m.product)!.code} is lost since ${lossOf(m.product)!.since.slice(0, 10)}. This is the last-known value.`}>Feed lost: last-known</span></>}
                      <br /><span className="muted">{joinParts([m.licence])}</span>
                    </>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </DataTable>
    </div>
  )
}

export function CostBuildUp({ s }: { s: Supplier }) {
  const { requirement, selected, priceBasis } = useSelection()
  const ref = priceReference(selected, requirement.volumeT, priceBasis, requirement.referencePrice)
  const lc = landedCost(s, requirement.volumeT, undefined, ref, requirement.assay)
  const qt = quoteOf(s)
  const unk = (k: 'freight' | 'insurance' | 'handling') => lc.unknown.includes(k)
  const Unknown = () => <span className="badge b-warn">Unknown: excluded from the total</span>
  return (
    <Fold id="landed-cost" state={usd(lc.total)}>
      <header><h2>Landed cost build-up</h2>{lc.indicative ? <span className="badge b-warn">Indicative</span> : <span className="badge b-ok">Quoted</span>}</header>
      <dl className="kv" style={{ gridTemplateColumns: '200px 1fr' }}>
        <dt>Goods</dt><dd>{usd(lc.goods)}</dd>
        {qt?.split ? (
          <>
            <dt>Freight</dt><dd>{unk('freight') ? <Unknown /> : usd(qt.split.freightUsd)}</dd>
            <dt>Insurance</dt><dd>{unk('insurance') ? <Unknown /> : usd(qt.split.insuranceUsd)}</dd>
            <dt>Handling</dt><dd>{unk('handling') ? <Unknown /> : usd(qt.split.handlingUsd)}</dd>
          </>
        ) : (
          <><dt>Freight, insurance, handling</dt><dd>{unk('freight') ? <Unknown /> : usd(lc.freight)}{qt && <span className="muted small"> (one combined figure in this quote)</span>}</dd></>
        )}
        <dt>Duties and tariffs</dt><dd>{lc.unknown.includes('tariff') ? <span className="badge b-warn">Unknown: excluded from the total</span> : <>{usd(lc.tariff)}{lc.indicative && ' (not estimated)'}</>}</dd>
        <dt><strong>Total landed cost</strong></dt><dd><strong>{usd(lc.total)}</strong>{lc.unknown.length > 0 && <> <span className="badge b-warn">Incomplete</span></>}</dd>
        <dt>Per tonne contained WO₃</dt><dd>{lc.perTonneWo3 == null ? '–' : usd(lc.perTonneWo3)} <span className="muted small" data-testid="wo3-basis">at {lc.assay && lc.assay.source !== 'minimum' ? `${assayPct(lc.assay.fraction)} WO₃ (${lc.assay.label})` : aptContentStatement()}</span></dd>
      </dl>
      <ConversionWorking volumeT={requirement.volumeT} totalUsd={lc.perTonneWo3 == null ? null : lc.total} excluded={lc.unknown} assay={lc.assay} />
      {qt && (qt.paymentTerms || qt.fx) && (
        <p className="small" style={{ marginBottom: 4 }}>
          {qt.paymentTerms && <>Payment terms: {qt.paymentTerms}. </>}
          {qt.fx && <>Converted from {qt.fx.currency} at {qt.fx.rate} USD per {qt.fx.currency} ({qt.fx.date}), a client-supplied rate.</>}
        </p>
      )}
      <p className="muted small" style={{ marginBottom: 0 }}>{joinParts([lc.note, lc.indicative && ref.notice, 'Costs not supplied, such as financing or storage, are not estimated'])}</p>
    </Fold>
  )
}

// Supplier profile (S04) when no dimension is given; evidence for one dimension when it is (S03 drill-down).
export function SupplierDrawer({ s, dim, onClose }: { s: Supplier; dim?: Dim; onClose: () => void }) {
  const { requirement, selected, priceBasis } = useSelection()
  const ref = priceReference(selected, requirement.volumeT, priceBasis, requirement.referencePrice)
  const d = dim ? DIMS.find((x) => x.id === dim)! : null
  const score = dim ? dimensionScore(s, dim, requirement.volumeT, undefined, ref) : null
  return (
    <Drawer title={d ? `${s.name}: ${d.label}` : s.name} onClose={onClose}>
      <div className="row">{s.fromCredibl ? <span className="badge b-ok">{crediblLabel(crediblWord('C-05'), 'C-05')}</span> : <RepresentativeBadge />}{isEmerging(s) && <span className="badge b-live">Emerging supplier</span>}</div>
      {d && (
        <div className="row">
          <RagBadge rating={ratingOf(score)} score={score} />
          <span className="muted small">{dim === 'price' ? joinParts([`Landed cost against the price reference (${ref.label.toLowerCase()}, ${usd(ref.usdPerT)} per tonne)`, ref.notice]) : 'Average of the metrics below.'} 1 is most favourable.</span>
        </div>
      )}
      {(!dim || dim === 'price') && <CostBuildUp s={s} />}
      {dim !== 'price' && (
        <div className="card">
          <header><h2>{d ? 'Metric evidence' : 'Risk profile'}</h2></header>
          <MetricTable s={s} dim={dim} />
        </div>
      )}
      {!dim && (
        <div className="card">
          <header><h2>Supplier record</h2></header>
          <dl className="kv" style={{ gridTemplateColumns: '170px 1fr' }}>
            <dt>Country</dt><dd>{s.country}</dd>
            <dt>Asset</dt><dd>{s.assetType}, {s.stage.toLowerCase()}</dd>
            <dt>Capacity</dt><dd>{s.capacityT != null ? `${s.capacityT.toLocaleString('en-GB')} t APT-equivalent per year` : 'Not disclosed'}</dd>
            <dt>Product forms</dt><dd>{s.forms.join(', ')}</dd>
            <dt>Qualification ({requirement.form})</dt><dd><QualBadge value={qualFor(s, requirement.form)} /> <span className="muted small">to be confirmed by the client’s Engineering/Quality Lead</span></dd>
            <dt>Sanctions screening</dt><dd><SanctionsBadge value={s.sanctions} /> <StandInBadge product={SANCTIONS_PRODUCT} /> <span className="muted small">ownership: not screened</span>{sanctionsShownAsUnavailable() && <div className="muted small">{SANCTIONS_KNOCKOUT_NOTE}</div>}</dd>
            <dt>RMI status</dt><dd>{rmiLabel(s.rmi)}</dd>
            {s.note && <><dt>Note</dt><dd>{s.note}</dd></>}
          </dl>
        </div>
      )}
    </Drawer>
  )
}
