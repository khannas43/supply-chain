import { useMemo, useState } from 'react'
import { DataTable } from '../components/DataTable'
import { Link, useNavigate } from 'react-router-dom'
import { PageHead, Tabs } from '../components/ui'
import {
  CONFIG, SUPPLIERS, qualFor, completeness, coverageOf, hasCoords, registryCompleteness, dashboardRatings, headline, isEmerging,
} from '../prototype/data'
import { DataValue } from '../components/DataValue'
import { STAGE_LABELS } from '../data/stage'
import { SANCTIONS_PRODUCT } from '../data/products'
import { FigureLine } from '../components/FigureLine'
import { registryMatch } from '../data/credibl/registry'
import { WhyButton, WhyLine, SupplierWhyPanel, dimWhy, supplierWhy } from '../prototype/why'
import { Coverage, DataBasisNote, QualBadge, RagBadge, RegistryMatch, RepresentativeBadge, SanctionsBadge, SanctionsFlagChip, StandInBadge } from '../prototype/parts'
import { MapLegend, SupplierMap } from '../prototype/SupplierMap'
import { useSelection } from '../prototype/selection'


const uniq = (xs: string[]) => [...new Set(xs)].sort()
const ANY = 'any'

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
  const { selected, limit, toggle, clear, atLimit, requirement } = useSelection()
  const navigate = useNavigate()
  const [view, setView] = useState<'list' | 'map'>('list')
  const [f, setF] = useState({ q: '', country: ANY, stage: ANY, emerging: ANY, form: ANY, asset: ANY, rating: ANY, sanctions: ANY, capacity: ANY, qual: ANY, data: ANY })
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }))

  const rows = useMemo(() => {
    const list = SUPPLIERS.filter((s) => {
      if (f.q && !`${s.name} ${s.country}`.toLowerCase().includes(f.q.toLowerCase())) return false
      if (f.country !== ANY && s.country !== f.country) return false
      if (f.stage !== ANY && s.stage !== f.stage) return false
      if (f.emerging !== ANY && (f.emerging === 'yes') !== isEmerging(s)) return false
      if (f.form !== ANY && !s.forms.includes(f.form)) return false
      if (f.asset !== ANY && s.assetType !== f.asset) return false
      if (f.rating !== ANY && headline(s) !== f.rating) return false
      if (f.sanctions !== ANY && s.sanctions !== f.sanctions) return false
      if (f.qual !== ANY && qualFor(s, requirement.form) !== f.qual) return false
      if (f.data === 'enough' && completeness(s) < CONFIG.minCoverage) return false
      if (f.data === 'short' && completeness(s) >= CONFIG.minCoverage) return false
      if (f.capacity === 'covers' && !(s.capacityT != null && s.capacityT >= requirement.volumeT)) return false
      if (f.capacity === 'below' && !(s.capacityT != null && s.capacityT < requirement.volumeT)) return false
      if (f.capacity === 'undisclosed' && s.capacityT != null) return false
      return true
    })
    return [...list].sort((a, b) => a.name.localeCompare(b.name)) // the table sorts any column from here
  }, [f, requirement.volumeT, requirement.form])

  const flagged = SUPPLIERS.filter((s) => s.sanctions !== 'clear' || s.rmi === 'not_conformant').length
  const emerging = SUPPLIERS.filter(isEmerging)

  return (
    <div className="page">
      <PageHead title="Supplier dashboard">
        Every tungsten producer, refiner and project in the registry, with indicative ratings. Select suppliers to compare.
      </PageHead>
      <div className="row"><RepresentativeBadge /><span className="muted small">Prototype for buyer review. Logistics rating, qualification and the sanctions filter arrive in Sprint 2 and are shown so the layout can be judged; ratings are indicative until quotes are loaded. Switch between the list and the map below.</span></div>

      <DataBasisNote />
      <div className="grid tiles">
        <div className="tile"><h3>Suppliers in registry</h3><div className="big">{SUPPLIERS.length}</div><div className="sub">{rows.length} match the filters</div></div>
        <div className="tile"><h3>Emerging suppliers</h3><div className="big">{emerging.length}</div><div className="sub">Asset at exploration, development or ramp-up stage (definition to be confirmed with Credibl)</div></div>
        <div className="tile"><h3>Sanctions or RMI flags</h3><div className="big">{flagged}</div><div className="sub">Shown as a flag. A flagged supplier stays in the ranking</div></div>
        <div className="tile">
          <h3>Selected for comparison</h3>
          <div className={selected.length > limit ? 'big bad-text' : 'big'}>{selected.length} <span className="muted" style={{ fontSize: 14, fontWeight: 400 }}>of {limit}</span></div>
          {selected.length > limit && <div className="small bad-text" role="alert">Over the limit by {selected.length - limit}; remove suppliers to compare.</div>}
          <div className="row">
            <Link to="/requirement" className="btn primary">Continue</Link>
            <button className="btn" onClick={clear} disabled={!selected.length}>Clear</button>
            <Link to="/configuration" className="small" title="The limit is a setting">Change limit</Link>
          </div>
        </div>
      </div>

      <section className="card">
        <div className="filters">
          <div className="field"><label>Search</label><input value={f.q} onChange={(e) => set('q')(e.target.value)} placeholder="Name or country" /></div>
          <Filter label="Country" value={f.country} onChange={set('country')} options={uniq(SUPPLIERS.map((s) => s.country)).map((c) => [c, c])} />
          <Filter label="Stage" value={f.stage} onChange={set('stage')} options={STAGE_LABELS.map((c) => [c, c])} />
          <Filter label="Emerging" value={f.emerging} onChange={set('emerging')} options={[['yes', 'Emerging only'], ['no', 'Established only']]} />
          <Filter label="Product form" value={f.form} onChange={set('form')} options={uniq(SUPPLIERS.flatMap((s) => s.forms)).map((c) => [c, c])} />
          <Filter label="Asset type" value={f.asset} onChange={set('asset')} options={['Mine', 'Refinery', 'Project'].map((c) => [c, c])} />
          <Filter label="Headline rating" value={f.rating} onChange={set('rating')} options={[['green', 'Green'], ['amber', 'Amber'], ['red', 'Red'], ['insufficient', 'Insufficient data'], ['unknown', 'Unknown']]} />
          <Filter label="Sanctions" value={f.sanctions} onChange={set('sanctions')} options={[['clear', 'Clear'], ['review', 'Possible match or not yet screened'], ['match', 'Match']]} />
          <Filter label={`Capacity vs ${requirement.volumeT} t required`} value={f.capacity} onChange={set('capacity')} options={[['covers', 'Covers volume'], ['below', 'Below volume'], ['undisclosed', 'Not reported']]} />
          <Filter label={`Qualification (${requirement.form})`} value={f.qual} onChange={set('qual')} options={[['qualified', 'Qualified'], ['pending', 'Pending'], ['not_qualified', 'Not qualified'], ['unknown', 'Unknown']]} />
          <Filter label="Data completeness" value={f.data} onChange={set('data')} options={[['enough', `At least ${Math.round(CONFIG.minCoverage * 100)}% (can be ranked)`], ['short', `Under ${Math.round(CONFIG.minCoverage * 100)}% (insufficient data)`]]} />
          <div className="field"><label>&nbsp;</label><button className="btn" onClick={() => setF({ q: '', country: ANY, stage: ANY, emerging: ANY, form: ANY, asset: ANY, rating: ANY, sanctions: ANY, capacity: ANY, qual: ANY, data: ANY })}>Reset filters</button></div>
        </div>
      </section>

      <div className="row"><Tabs tabs={[{ id: 'list', label: 'List' }, { id: 'map', label: 'Map' }]} value={view} onChange={setView} /><span className="muted small">{rows.length} of {SUPPLIERS.length} suppliers, following the filters above</span></div>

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

      {view === 'list' && <section className="card">
        <div className="table-wrap">
          <DataTable>
            <thead>
              <tr>
                <th><span className="sr-only">Select</span></th>
                <th>Supplier</th><th>Country</th>
                <th>Asset and stage</th>
                <th>Capacity (t/yr)<div><span className="badge b-sim" title="A client candidate has no matching registry record, so its capacity is a representative value">Representative (client candidate)</span></div></th>
                <th>Qualification ({requirement.form})</th><th>Sanctions <StandInBadge product={SANCTIONS_PRODUCT} /></th>
                <th>Supply security</th><th>Logistics</th><th>Geo & regulatory</th>
                <th>Headline</th><th>Data</th>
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
                        aria-label={`Select ${s.name} for comparison`} title={blocked ? `Limit of ${limit} suppliers reached` : undefined} />
                    </td>
                    <td>
                      <Link to={`/suppliers/${s.id}`}>{s.name}</Link>
                      {isEmerging(s) && <> <span className="badge b-live" title="Emerging supplier">Emerging</span></>}
                      <SanctionsFlagChip s={s} />
                    </td>
                    <td>{s.country}</td>
                    <td>{s.assetType}<div className="muted small">{s.stage}</div></td>
                    <td>{registryMatch(s) ? <FigureLine f={registryMatch(s)!.capacity} /> : <DataValue figure={{ ...registryCompleteness(s).capacity, unit: undefined }} format={(n) => n.toLocaleString('en-GB')} />}</td>
                    <td><QualBadge value={qualFor(s, requirement.form)} /></td>
                    <td><SanctionsBadge value={s.sanctions} /></td>
                    <td><RagBadge rating={r.security} /><WhyLine text={dimWhy(s, 'security', false)} id={`${s.id}-security`} /></td>
                    <td><RagBadge rating={r.logistics} /><WhyLine text={dimWhy(s, 'logistics', false)} id={`${s.id}-logistics`} /></td>
                    <td><RagBadge rating={r.geo} /><WhyLine text={dimWhy(s, 'geo', false)} id={`${s.id}-geo`} /></td>
                    <td><RagBadge rating={headline(s)} /><WhyLine text={supplierWhy(s).line} id={`${s.id}-headline`} /><WhyButton title={`Why ${s.name} is rated this way`} id={s.id}><SupplierWhyPanel s={s} /></WhyButton></td>
                    <td>
                      <span className="bar" title={`${Math.round(completeness(s) * 100)}% of metrics have data`}><i style={{ width: `${completeness(s) * 48}px` }} />{Math.round(completeness(s) * 100)}%</span>
                      <div><Coverage {...coverageOf(s)} /></div>
                      <div><span className="muted small">Registry (C-05): </span><RegistryMatch s={s} /></div>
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
    </div>
  )
}
