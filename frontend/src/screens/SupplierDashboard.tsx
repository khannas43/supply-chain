import { InfoTip } from '../components/InfoTip'
import { useMemo, useState } from 'react'
import { DataTable } from '../components/DataTable'
import { Link, useNavigate } from 'react-router-dom'
import { PageHead, Tabs } from '../components/ui'
import {
  CONFIG, SUPPLIERS, sanctionsShownAsUnavailable, qualFor, completeness, coverageOf, hasCoords, registryCompleteness, dashboardRatings, headline, isEmerging,
} from '../prototype/data'
import { DataValue } from '../components/DataValue'
import { STAGE_LABELS } from '../data/stage'
import { SANCTIONS_PRODUCT } from '../data/products'
import { FigureLine } from '../components/FigureLine'
import { registryMatch } from '../data/credibl/registry'
import { ProducerScoreNote } from '../components/ProducerScore'
import { WhyButton, WhyLine, SupplierWhyPanel, supplierWhy } from '../prototype/why'
import { Coverage, DataBasisNote, QualBadge, RagBadge, RegistryMatch, SanctionsBadge, SanctionsFlagChip, StandInBadge } from '../prototype/parts'
import { MapLegend, SupplierMap } from '../prototype/SupplierMap'
import { useSelection } from '../prototype/selection'
import { formatSelectionCount } from '../prototype/settings'
import { BestBadge, BestBanner, BestOnly, SharedFilterFields, Showing, passesShared, ratingKeyOf, sanctionsKeyOf, useScreenFilters } from '../prototype/filters'
import { useBest } from '../prototype/filters'
import { useC09 } from '../data/credibl/c09'
import { DataStrip } from '../components/DataStrip'
import { ProducerFilters, ProducerTable, passesProducer } from '../components/ProducerViews'
import { countryLabel, crediblProducers, ensureProducers } from '../data/credibl/producers'
import { useExtras } from '../data/credibl/extras'


const uniq = (xs: string[]) => [...new Set(xs)].sort()
const ANY = 'any'
const INITIAL = { source: ANY, q: '', country: ANY, stage: ANY, emerging: ANY, form: ANY, asset: ANY, rating: ANY, sanctions: ANY, capacity: ANY, qual: ANY, data: ANY, best: false, band: ANY, psanc: ANY, hazard: ANY, exports: ANY }
/** The supplier filters behind "More filters". */
const MORE = ['emerging', 'form', 'capacity', 'data', 'best'] as const
function Filter({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="field">
      <label>{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value={ANY}>All</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  )
}

export function SupplierDashboard() {
  useC09() // a screening result or a decision changes the flags shown here
  useExtras()
  const producers = useMemo(() => ensureProducers(), [crediblProducers().length])
  const { selected, limit, toggle, clear, atLimit, addMany, requirement } = useSelection()
  const navigate = useNavigate()
  const [view, setView] = useState<'list' | 'map'>('list')
  const [more, setMore] = useState(false)
  const [addMsg, setAddMsg] = useState<string | null>(null)
  const [f, patch, reset] = useScreenFilters('supplier-dashboard', INITIAL)  // kept for the session, cleared at sign-out
  const set = (k: keyof typeof INITIAL) => (v: string) => patch({ [k]: v })
  // the best choice and each supplier's status come from every supplier in the registry, never from the rows the filters leave
  const { best, status } = useBest(SUPPLIERS.map((s) => s.id))
  const filtersOn = (Object.keys(INITIAL) as (keyof typeof INITIAL)[]).some((k) => f[k] !== INITIAL[k])

  const rows = useMemo(() => {
    const list = SUPPLIERS.filter((s) => {
      if (f.source === 'credibl') return false
      if (f.q && !`${s.name} ${s.country}`.toLowerCase().includes(f.q.toLowerCase())) return false
      if (f.country !== ANY && s.country !== f.country) return false
      if (f.stage !== ANY && s.stage !== f.stage) return false
      if (f.emerging !== ANY && (f.emerging === 'yes') !== isEmerging(s)) return false
      if (f.form !== ANY && !s.forms.includes(f.form)) return false
      if (f.asset !== ANY && s.assetType !== f.asset) return false
      if (!passesShared(f, { rating: ratingKeyOf(status.get(s.id) ?? 'insufficient', headline(s)), sanctions: sanctionsKeyOf(s), isBest: best.ids.includes(s.id) })) return false
      if (f.qual !== ANY && qualFor(s, requirement.form) !== f.qual) return false
      if (f.data === 'enough' && completeness(s) < CONFIG.minCoverage) return false
      if (f.data === 'short' && completeness(s) >= CONFIG.minCoverage) return false
      if (f.capacity === 'covers' && !(s.capacityT != null && s.capacityT >= requirement.volumeT)) return false
      if (f.capacity === 'below' && !(s.capacityT != null && s.capacityT < requirement.volumeT)) return false
      if (f.capacity === 'undisclosed' && s.capacityT != null) return false
      return true
    })
    return [...list].sort((a, b) => a.name.localeCompare(b.name)) // the table sorts any column from here
  }, [f, requirement.volumeT, requirement.form, best, status, SUPPLIERS.length])

  // Search, country, stage and asset type act on both tables; Credibl's producers also have filters of their own, for Credibl's own fields.
  const producerRows = f.source === 'rep' ? [] : producers.filter((p) => {
    if (f.q && !`${p.company} ${p.countries.map(countryLabel).join(' ')}`.toLowerCase().includes(f.q.toLowerCase())) return false
    if (f.country !== ANY && !p.countries.map(countryLabel).includes(f.country)) return false
    if (f.stage !== ANY && !p.stages.includes(f.stage)) return false
    if (f.asset !== ANY && !p.sites.some((a) => a.asset_type === f.asset.toLowerCase())) return false
    return passesProducer(p, f)
  })
  const moreUsed = MORE.filter((k) => f[k] !== INITIAL[k]).length
  const flagged = SUPPLIERS.filter((s) => s.sanctions !== 'clear' || s.rmi === 'not_conformant').length
  const emerging = SUPPLIERS.filter(isEmerging)

  return (
    <div className="page">
      <PageHead title="Supplier dashboard">
        Every tungsten producer, refiner and project in the registry, with indicative ratings. Select suppliers to compare.
      </PageHead>
      <DataStrip credibl={['C-05', 'C-07', 'C-09', 'C-08', 'C-12']} representative={['suppliers', 'quotes']}>Credibl’s producers are listed first-hand below the representative suppliers; ratings for the representative ones are indicative until the client loads its own quotes. Switch between the list and the map below.</DataStrip>

      <DataBasisNote />
      <div className="grid tiles">
        <div className="tile"><h3>Suppliers in registry <InfoTip id="tInRegistry" /></h3><div className="big">{SUPPLIERS.length}</div><div className="sub">{rows.length} match the filters</div></div>
        {producers.length > 0 && <div className="tile" data-testid="tile-credibl-producers"><h3>Credibl producers <InfoTip id="tProducers" /></h3><div className="big">{producers.length}</div><div className="sub">{producerRows.length} match the filters. Real operating companies from Credibl’s registry</div></div>}
        <div className="tile"><h3>Emerging suppliers <InfoTip id="tEmerging" /></h3><div className="big">{emerging.length}</div><div className="sub">Asset at exploration, development or ramp-up stage (definition to be confirmed with Credibl)</div></div>
        <div className="tile"><h3>Sanctions or RMI flags <InfoTip id="tFlags" /></h3><div className="big">{flagged}</div><div className="sub">Shown as a flag. A flagged supplier stays in the ranking</div></div>
        <div className="tile">
          <h3>Selected for comparison <InfoTip id="tSelected" /></h3>
          <div className={limit != null && selected.length > limit ? 'big bad-text' : 'big'} data-testid="dash-selected-count">{formatSelectionCount(selected.length, limit)}</div>
          {limit != null && selected.length > limit && <div className="small bad-text" role="alert">Over the cap by {selected.length - limit}; remove suppliers to compare.</div>}
          <div className="row">
            <Link to="/requirement" className="btn primary">Continue</Link>
            <button className="btn" onClick={clear} disabled={!selected.length}>Clear</button>
            <button
              className="btn"
              data-testid="add-all-shown"
              disabled={!rows.filter((s) => !selected.includes(s.id)).length && !producerRows.filter((p) => !selected.includes(p.id)).length}
              onClick={() => {
                const r = addMany([...rows.map((s) => s.id), ...producerRows.map((p) => p.id)].filter((id) => !selected.includes(id)))
                setAddMsg(r.leftOut > 0 ? `${r.added} added; ${r.leftOut} left out because the cap was reached.` : r.added ? `${r.added} added.` : null)
              }}
            >
              Add all shown ({[...rows.map((s) => s.id), ...producerRows.map((p) => p.id)].filter((id) => !selected.includes(id)).length})
            </button>
            <Link to="/configuration" className="small" title="The cap is a setting">Change cap</Link>
          </div>
          {addMsg && <div className="small muted" role="status">{addMsg}</div>}
        </div>
      </div>

      <section className="card">
        <div className="filters" data-testid="shared-filters">
          <div className="field"><label>Search</label><input value={f.q} onChange={(e) => set('q')(e.target.value)} placeholder="Name or country" /></div>
          <Filter label="Country" value={f.country} onChange={set('country')} options={uniq([...SUPPLIERS.map((s) => s.country), ...producers.flatMap((p) => p.countries.map(countryLabel))]).map((c) => [c, c])} />
          <Filter label="Stage" value={f.stage} onChange={set('stage')} options={STAGE_LABELS.map((c) => [c, c])} />
          <Filter label="Asset type" value={f.asset} onChange={set('asset')} options={['Mine', 'Refinery', 'Project'].map((c) => [c, c])} />
          <Filter label="Source" value={f.source} onChange={set('source')} options={[['credibl', 'Credibl producers'], ['rep', 'Representative suppliers']]} />
          <div className="field"><label>&nbsp;</label><button className="btn" onClick={reset}>Reset filters</button></div>
        </div>
      </section>

      <div className="row"><Tabs tabs={[{ id: 'list', label: 'List' }, { id: 'map', label: 'Map' }]} value={view} onChange={setView} /><Showing shown={rows.length} total={SUPPLIERS.length} active={filtersOn} onReset={reset} withReset={false} /></div>
      <BestBanner best={best} setText={`Among the ${best.rankedCount} ranked of ${SUPPLIERS.length} in the registry`} visibleIds={rows.map((s) => s.id)} onReset={reset} />

      {f.source !== 'credibl' && <section className="card" data-testid="supplier-filters">
        <header><h2>Representative suppliers</h2><button type="button" className="btn" data-testid="more-filters" aria-expanded={more} onClick={() => setMore(!more)}>More filters{moreUsed ? ` (${moreUsed} in use)` : ''}</button></header>
        <div className="filters">
          <SharedFilterFields f={f} set={patch} noBest />
          <Filter label={`Qualification (${requirement.form})`} value={f.qual} onChange={set('qual')} options={[['qualified', 'Qualified'], ['pending', 'Pending'], ['not_qualified', 'Not qualified'], ['unknown', 'Unknown']]} />
        </div>
        <div className="filters" data-testid="more-panel" hidden={!more} style={{ marginTop: 10 }}>
          <Filter label="Emerging" value={f.emerging} onChange={set('emerging')} options={[['yes', 'Emerging only'], ['no', 'Established only']]} />
          <Filter label="Product form" value={f.form} onChange={set('form')} options={uniq(SUPPLIERS.flatMap((s) => s.forms)).map((c) => [c, c])} />
          <Filter label={`Capacity vs ${requirement.volumeT} t required`} value={f.capacity} onChange={set('capacity')} options={[['covers', 'Covers volume'], ['below', 'Below volume'], ['undisclosed', 'Not reported']]} />
          <Filter label="Data completeness" value={f.data} onChange={set('data')} options={[['enough', `At least ${Math.round(CONFIG.minCoverage * 100)}% (can be ranked)`], ['short', `Under ${Math.round(CONFIG.minCoverage * 100)}% (insufficient data)`]]} />
          <BestOnly f={f} set={patch} />
        </div>
      </section>}

      {view === 'map' && (
        <section className="card">
          {rows.length ? <SupplierMap suppliers={rows} onOpen={(id) => navigate(`/suppliers/${id}`)} /> : <div className="empty">No supplier matches these filters.</div>}
          <MapLegend />
          <p className="muted small" style={{ marginBottom: 0 }}>
            {rows.filter((s) => !hasCoords(s)).length > 0 && <>{rows.filter((s) => !hasCoords(s)).length} of these suppliers have no recorded site coordinates and are not on the map; they are in the list. </>}
            The map is an optional view. It is a candidate story, not yet approved for the MVP (open query CQ-18).
          </p>
        </section>
      )}

      {view === 'list' && f.source !== 'credibl' && <section className="card" data-testid="representative-suppliers">
        <div className="table-wrap">
          <DataTable noFilterBar columnsKey="suppliers" className="stick2 fit">
            <thead>
              <tr>
                <th><span className="sr-only">Select</span></th>
                <th data-info="supplier">Supplier</th><th data-info="headline" className="col-headline" data-col="headline" data-col-label="Headline">Headline</th><th data-info="supplierCountry" data-col="country" data-col-label="Country" data-filter>Country</th>
                <th data-info="asset" data-col="asset" data-col-label="Asset and stage">Asset and stage</th>
                <th data-info="capacity" data-col="capacity" data-col-label="Capacity">Capacity (t/yr)<div><span className="badge b-sim" title="Representative (client candidate): a client candidate has no matching registry record, so its capacity is a representative value">Representative</span></div></th>
                <th data-info="qualification" data-col="qualification" data-col-label="Qualification">Qualification ({requirement.form})</th><th data-info="sanctions" data-col="sanctions" data-col-label="Sanctions">Sanctions <StandInBadge product={SANCTIONS_PRODUCT} /></th>
                <th data-info="security" data-col="security" data-col-label="Supply security" data-col-off>Supply security</th><th data-info="logistics" data-col="logistics" data-col-label="Logistics" data-col-off>Logistics</th><th data-info="geo" data-col="geo" data-col-label="Geo & regulatory" data-col-off>Geo & regulatory</th>
                <th data-info="data" data-col="data" data-col-label="Data" data-col-off>Data</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const r = dashboardRatings(s)
                const on = selected.includes(s.id)
                const blocked = !on && atLimit
                return (
                  <tr key={s.id} className={on ? 'sel' : ''}>
                    <td>
                      <input type="checkbox" checked={on} disabled={blocked} onChange={() => toggle(s.id)}
                        aria-label={`Select ${s.name} for comparison`} title={blocked ? `Cap of ${limit} suppliers reached` : undefined} />
                    </td>
                    <td>
                      <Link to={`/suppliers/${s.id}`}>{s.name}</Link>
                      {best.ids.includes(s.id) && <> <BestBadge best={best} id={s.id} /></>}
                      {isEmerging(s) && <> <span className="badge b-live" title="Emerging supplier">Emerging</span></>}
                      <SanctionsFlagChip s={s} />
                    </td>
                    <td className="col-headline"><RagBadge rating={headline(s)} /> <WhyButton title={`Why ${s.name} is rated this way`} id={s.id}><SupplierWhyPanel s={s} /></WhyButton><WhyLine text={supplierWhy(s).line} id={`${s.id}-headline`} /></td>
                    <td>{s.country}</td>
                    <td>{s.assetType}<div className="muted small">{s.stage}</div></td>
                    <td>{registryMatch(s) ? <FigureLine f={registryMatch(s)!.capacity} /> : <DataValue figure={{ ...registryCompleteness(s).capacity, unit: undefined }} format={(n) => n.toLocaleString('en-GB')} />}</td>
                    <td><QualBadge value={qualFor(s, requirement.form)} /></td>
                    <td><SanctionsBadge value={s.sanctions} s={s} />{!s.c09Flag && s.sanctions !== 'clear' && !sanctionsShownAsUnavailable() && !s.note?.startsWith('Added in the Supplier Master') && <> <span className="badge b-sim" data-testid={`sanc-simulated-${s.id}`} title="An invented sanctions status for the demonstration, not a Credibl result">Simulated</span></>}</td>
                    <td><RagBadge rating={r.security} /></td>
                    <td><RagBadge rating={r.logistics} /></td>
                    <td><RagBadge rating={r.geo} /></td>
                    <td>
                      <span className="bar" title={`${Math.round(completeness(s) * 100)}% of metrics have data`}><i style={{ width: `${completeness(s) * 48}px` }} />{Math.round(completeness(s) * 100)}%</span>
                      <div><Coverage {...coverageOf(s)} /></div>
                      <div><span className="muted small">Registry (C-05): </span><RegistryMatch s={s} /></div>
                      <ProducerScoreNote s={s} />
                    </td>
                  </tr>
                )
              })}
              {!rows.length && <tr><td colSpan={12} className="empty">No supplier matches these filters.</td></tr>}
            </tbody>
          </DataTable>
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>
          Ratings: green below {CONFIG.greenBelow}, red above {CONFIG.redAbove} on a 1 to 5 scale where 1 is most favourable. Headline is the worst of the three. “Unknown” means no data and “Insufficient data” means fewer than {Math.round(CONFIG.minCoverage * 100)}% of applicable metrics have data; neither is ever a good score.
          Open a supplier for the source and date behind each item.
        </p>
      </section>}
      {view === 'list' && f.source !== 'rep' && producers.length > 0 && <ProducerTable rows={producerRows} all={producers.length} filters={<ProducerFilters f={f} set={patch} />} />}
      {view === 'map' && f.source !== 'rep' && producers.length > 0 && <p className="muted small" data-testid="cr-map-note">The map shows the representative suppliers. Credibl’s {producers.length} producers are in the list view.</p>}
    </div>
  )
}
