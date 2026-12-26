// Credibl's real tungsten producers on the Supplier dashboard, and the profile built from Credibl data only.
// Every field here is something Credibl said. What Credibl does not give is shown as missing with its reason; a quote, a qualification and a logistics
// rating are not Credibl's, so they read "No quote yet" and "Not assessed" and nothing else.
import { Fold } from './Fold'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { DataTable } from './DataTable'
import { FigureLine } from './FigureLine'
import { DataStrip } from './DataStrip'
import { OwnershipChain } from './OwnershipChain'
import { PageHead } from './ui'
import { C09Badge, RagBadge, SanctionsFlagChip } from '../prototype/parts'
import { present, exportControl, exportText, useExtras, siteHazards } from '../data/credibl/extras'
import { c09Present, useC09, LIST_NAME, FLAG_WORD, listsChecked } from '../data/credibl/c09'
import { chainOf, siteRecord } from '../data/credibl/registry'
import { confidenceLine } from '../data/credibl/risk'
import { crediblLabel, crediblWord } from '../data/credibl/store'
import { useC07Numbers } from '../prototype/c07'
import { bandOf, countryLabel, isCrediblProducer, producerById, sanctionsOf, topHazard, type CrediblProducer } from '../data/credibl/producers'
import { useSelection } from '../prototype/selection'

export const NO_QUOTE = 'No quote yet'
export const NOT_ASSESSED = 'Not assessed'
const WORD = () => `Credibl ${crediblWord('C-05')}`
const crediblBadgeOf = (id: string) => crediblLabel(crediblWord(id), id)

function Band({ p, detail = false }: { p: CrediblProducer; detail?: boolean }) {
  const numbers = useC07Numbers()
  const b = bandOf(p)
  if (!b) return <span className="muted" data-testid={`cr-band-${p.id}`}>No C-07 producer sample</span>
  return (
    <span data-testid={`cr-band-${p.id}`}>
      <RagBadge rating={b.rating} score={numbers ? b.score.raw : undefined} band={numbers ? undefined : b.score.band} />
      <div className="muted small" data-testid={`cr-conf-${p.id}`}>{confidenceLine(b.score)}</div>
      {detail && b.score.reasons.length > 0 && <div className="muted small">{b.score.reasons.join(' · ')}</div>}
    </span>
  )
}

function Hazard({ p }: { p: CrediblProducer }) {
  if (!present.c12()) return null
  const h = topHazard(p)
  return <span data-testid={`cr-hazard-${p.id}`}>{h ? <><span className="badge b-neutral">{h.label}: {h.word.toLowerCase()}</span>{p.sites.length > 1 && <div className="muted small">{h.site}</div>}</> : <span className="muted">No hazard level</span>}</span>
}

export interface ProducerFilterValues { band: string; psanc: string; hazard: string; exports: string }
const ANY = 'any'
/** Does a producer pass its own filters? One whose product is not stored is not applied (its box is not shown either). */
export function passesProducer(p: CrediblProducer, f: ProducerFilterValues): boolean {
  if (f.band !== ANY && (bandOf(p)?.rating ?? 'none') !== f.band) return false
  if (f.psanc !== ANY && c09Present() && sanctionsOf(p).flag !== f.psanc) return false
  if (f.hazard !== ANY && present.c12() && (topHazard(p)?.level ?? 'none') !== f.hazard) return false
  if (f.exports !== ANY && present.c08() && exportControl(p.country).kind !== f.exports) return false
  return true
}

export function ProducerFilters({ f, set }: { f: ProducerFilterValues; set: (p: Partial<ProducerFilterValues>) => void }) {
  useC09(); useExtras()
  const box = (key: keyof ProducerFilterValues, label: string, options: [string, string][]) => (
    <div className="field">
      <label htmlFor={`pf-${key}`}>{label}</label>
      <select id={`pf-${key}`} data-testid={`pf-${key}`} value={f[key]} onChange={(e) => set({ [key]: e.target.value })}>
        <option value={ANY}>All</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  )
  return (
    <div className="filters" style={{ marginBottom: 10 }}>
      {box('band', 'Producer band', [['green', 'Green'], ['amber', 'Amber'], ['red', 'Red'], ['insufficient', 'Insufficient data'], ['none', 'No C-07 sample']])}
      {c09Present() && box('psanc', 'Sanctions result', (['listed', 'needs_check', 'clear', 'cleared', 'not_screened'] as const).map((k) => [k, FLAG_WORD[k]]))}
      {present.c12() && box('hazard', 'Highest hazard', [['high', 'High'], ['medium', 'Medium'], ['low', 'Low'], ['very_low', 'Very low'], ['none', 'No hazard level']])}
      {present.c08() && box('exports', 'Export controls', [['in_force', 'Measure in force'], ['none', 'None in force'], ['not_covered', 'Not covered']])}
    </div>
  )
}

/** The Credibl producers table for the dashboard. `rows` are already filtered; `all` is the full count shown in "Showing n of m". */
export function ProducerTable({ rows, all, filters }: { rows: CrediblProducer[]; all: number; filters?: ReactNode }) {
  useC09(); useExtras()
  const { selected, toggle, limit, atLimit } = useSelection()
  return (
    <Fold id="credibl-producers" data-testid="credibl-producers">
      <header><h2>Credibl producers</h2><span className="badge b-ok" data-testid="cr-source-badge">{crediblBadgeOf('C-05')}</span></header>
      <p className="muted small" style={{ margin: '0 0 6px' }}>
        One record per operating company of the tungsten sites in Credibl’s producer registry, with only what Credibl says about it. A figure Credibl does not give shows its reason.
        There is no quote, qualification or logistics rating for these companies until you add them. They can still be compared; with no quote they are listed unranked.
        <span data-testid="cr-count"> {rows.length === all ? `${all} companies` : `Showing ${rows.length} of ${all} companies`}.</span>
      </p>
      {filters}
      <div className="table-wrap">
        <DataTable noFilterBar columnsKey="producers" className="stick2">
          <thead><tr>
            <th><span className="sr-only">Select</span></th><th data-info="company">Company</th><th data-info="supplierCountry" data-col="country" data-col-label="Country" data-filter>Country</th><th data-info="sites" data-col="sites" data-col-label="Sites">Sites</th><th data-info="stage" data-col="stage" data-col-label="Stage" data-filter>Stage</th><th data-info="producerCapacity" data-col="capacity" data-col-label="Capacity">Capacity (t WO₃/yr)</th>
            <th data-info="band" data-col="band" data-col-label="Producer band">Producer band (C-07)</th>{c09Present() && <th data-info="sanctions" data-col="sanctions" data-col-label="Sanctions">Sanctions (C-09)</th>}{present.c12() && <th data-info="hazard" data-col="hazard" data-col-label="Site hazard" data-col-off>Highest site hazard (C-12)</th>}{present.c08() && <th data-info="exports" data-col="exports" data-col-label="Export controls" data-col-off>Export controls (C-08)</th>}<th data-info="quote" data-col="quote" data-col-label="Quote" data-col-off>Quote</th>
          </tr></thead>
          <tbody>
            {rows.map((p) => {
              const on = selected.includes(p.id); const blocked = !on && atLimit
              const s = sanctionsOf(p)
              const exp = present.c08() ? exportControl(p.country) : null
              return (
                <tr key={p.id} className={on ? 'sel' : ''} data-testid={`cr-row-${p.id}`}>
                  <td><input type="checkbox" checked={on} disabled={blocked} onChange={() => toggle(p.id)} aria-label={`Select ${p.company} for comparison`} title={blocked ? `Cap of ${limit} suppliers reached` : undefined} /></td>
                  <td><Link to={`/suppliers/${p.id}`}>{p.company}</Link>{c09Present() && (s.flag === 'listed' || s.flag === 'needs_check') && <> <SanctionsFlagChip s={{ id: p.id, sanctions: 'clear', c09Flag: s.flag }} /></>}<div><span className="badge b-ok" title="From Credibl's producer registry">{WORD()}</span></div></td>
                  <td>{p.countries.map(countryLabel).join(', ')}</td>
                  <td>{p.sites.map((a) => <div key={a.site_id} className="small">{a.name} <span className="muted">({a.asset_type})</span></div>)}</td>
                  <td>{p.stages.join(', ') || <span className="muted">Not reported</span>}</td>
                  <td>{p.sites.map((a) => <div key={a.site_id} className="small" data-testid={`cr-capacity-${a.site_id}`}><FigureLine f={a.capacity} compact /></div>)}</td>
                  <td><Band p={p} /></td>
                  {c09Present() && <td><C09Badge id={p.id} flag={s.flag} />{!s.entity && <div className="muted small">No C-09 company record</div>}</td>}
                  {present.c12() && <td><Hazard p={p} /></td>}
                  {present.c08() && <td className="small">{exportText(exp!)}</td>}
                  <td className="muted" data-testid={`cr-quote-${p.id}`}>{NO_QUOTE}</td>
                </tr>
              )
            })}
            {!rows.length && <tr><td colSpan={12} className="empty">No Credibl producer matches these filters.</td></tr>}
          </tbody>
        </DataTable>
      </div>
    </Fold>
  )
}

/** The profile of a Credibl producer: Credibl data only. */
export function ProducerProfile({ id }: { id: string }) {
  useC09(); useExtras()
  const { selected, add, remove, limit, atLimit } = useSelection()
  const p = isCrediblProducer(id) ? producerById(id) : null
  if (!p) {
    return (
      <div className="page">
        <PageHead title="Producer not found">Credibl holds no producer with this identifier.</PageHead>
        <div><Link to="/suppliers" className="btn">Back to the supplier dashboard</Link></div>
      </div>
    )
  }
  const on = selected.includes(p.id)
  const s = sanctionsOf(p)
  const exp = present.c08() ? exportControl(p.country) : null
  return (
    <div className="page" data-testid="producer-profile">
      <div className="row small"><Link to="/suppliers">← Supplier dashboard</Link></div>
      <PageHead title={p.company}>{p.countries.map(countryLabel).join(', ')} · operator of {p.sites.map((a) => a.name).join(', ')}</PageHead>
      <DataStrip credibl={['C-05', 'C-07', 'C-09', 'C-08', 'C-12']}>Everything on this page is Credibl’s. A quote, a qualification and a logistics rating are not, so they are not shown.</DataStrip>
      <div className="row">
        <span className="badge b-ok">{WORD()}</span>
        <span style={{ flex: 1 }} />
        {on
          ? <button className="btn" onClick={() => remove(p.id)}>Remove from comparison</button>
          : <button className="btn primary" onClick={() => add(p.id)} disabled={atLimit} title={atLimit ? `Cap of ${limit} suppliers reached` : undefined}>Add to comparison</button>}
        {on && <Link to="/comparison" className="btn">Open comparison</Link>}
      </div>

      <Fold id="producer-identity" data-testid="producer-identity">
        <header><h2>Company and sites</h2><span className="badge b-ok">{crediblBadgeOf('C-05')}</span></header>
        <div className="table-wrap"><DataTable>
          <thead><tr><th data-info="site">Site</th><th data-info="assetType">Asset type</th><th data-info="siteStage" data-filter>Stage</th><th data-info="siteCapacity">Capacity</th><th data-info="siteProducts">Products</th></tr></thead>
          <tbody>{p.sites.map((a) => (
            <tr key={a.site_id}>
              <td>{a.name}<div className="muted small">{a.site_id}</div></td>
              <td>{a.asset_type}</td>
              <td>{p.stages.length ? ((a.stage as { value?: string } | undefined)?.value ?? 'not reported').replace(/_/g, ' ') : 'Not reported'}</td>
              <td><FigureLine f={a.capacity} /></td>
              <td className="muted">Not reported in C-05</td>
            </tr>))}</tbody>
        </DataTable></div>
      </Fold>

      <Fold id="producer-band" data-testid="producer-band">
        <header><h2>Producer band and confidence</h2><span className="badge b-ok">{crediblBadgeOf('C-07')}</span></header>
        <Band p={p} detail />
      </Fold>

      {c09Present() && (
        <Fold id="producer-sanctions" need={s.flag === 'listed' || s.flag === 'needs_check'} state={FLAG_WORD[s.flag]} data-testid="producer-sanctions">
          <header><h2>Sanctions result</h2><span className="badge b-ok">{crediblBadgeOf('C-09')}</span></header>
          <div className="row"><C09Badge id={p.id} flag={s.flag} /><span className="muted small">{s.entity ? `${s.entity.name} (${s.entity.country}). Lists checked: ${listsChecked().map((l) => LIST_NAME[l.id] ?? l.label).join(', ')}. Named entities only; ownership is not screened.` : 'Credibl holds no company record for the operator, so it was not screened.'}</span></div>
          {s.entity && <p className="muted small" style={{ marginBottom: 0 }}>{FLAG_WORD[s.flag]}. A flag never removes a supplier from the ranking.</p>}
        </Fold>
      )}

      {present.c12() && (
        <Fold id="producer-hazards" data-testid="producer-hazards">
          <header><h2>Site hazards</h2><span className="badge b-ok">{crediblBadgeOf('C-12')}</span></header>
          {p.sites.map((a) => { const h = siteHazards(a.site_id); return <p key={a.site_id} className="small" style={{ margin: '0 0 4px' }}>{a.name}: {h?.highest ? `${h.highest.label}, ${h.highest.levelWord.toLowerCase()} (highest)` : 'no hazard level from Credibl'}</p> })}
        </Fold>
      )}

      {exp && (
        <Fold id="producer-export" data-testid="producer-export">
          <header><h2>Export controls</h2><span className="badge b-ok">{crediblBadgeOf('C-08')}</span></header>
          <p className="small" style={{ margin: 0 }}>{countryLabel(p.country)}: {exportText(exp)}</p>
        </Fold>
      )}

      {p.sites.map((a) => { const rec = siteRecord(a.site_id, a); return <OwnershipChain key={a.site_id} chain={chainOf(rec.asset, rec.detailStored)} /> })}

      <Fold id="producer-not-credibl" data-testid="producer-not-credibl">
        <header><h2>Not held by Credibl</h2></header>
        <dl className="kv small">
          <dt>Quote</dt><dd data-testid="producer-quote">{NO_QUOTE}</dd>
          <dt>Qualification</dt><dd data-testid="producer-qual">{NOT_ASSESSED}</dd>
          <dt>Logistics rating</dt><dd data-testid="producer-logistics">{NOT_ASSESSED}</dd>
        </dl>
      </Fold>
    </div>
  )
}
