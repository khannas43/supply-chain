import { Fold } from '../components/Fold'
import { InfoTip } from '../components/InfoTip'
import { Link, useParams } from 'react-router-dom'
import { DataTable } from '../components/DataTable'
import { PageHead } from '../components/ui'
import {
  CONFIG, DIMS, SANCTIONS_KNOCKOUT_NOTE, sanctionsShownAsUnavailable, qualEdited, qualFor, siteEditedFields, siteOf, SUPPLIER_BY_ID, completeness, coverageOf, dashboardRatings, registryCompleteness, fmtDate, headline, isEmerging, ratingOf, dimensionScore,
} from '../prototype/data'
import { type Origin, REPRESENTATIVE_SOURCE } from '../prototype/provenance'
import { OwnershipChain, NoRegistryChain } from '../components/OwnershipChain'
import { FigureLine } from '../components/FigureLine'
import { ExportLine, SiteHazardsCard } from '../components/ExtrasViews'
import { chainOf, locationText, registryMatch, siteRecord } from '../data/credibl/registry'
import { ProducerScoreNote } from '../components/ProducerScore'
import { DataValue } from '../components/DataValue'
import { WhyButton, WhyLine, SupplierWhyPanel, dimWhy, supplierWhy } from '../prototype/why'
import { CostBuildUp, Coverage, MetricTable, OriginBadge, RegistryMatch, QualBadge, RagBadge, DataBasisNote, SanctionsBadge, SanctionsFlagChip, StandInBadge, rmiLabel } from '../prototype/parts'
import { SANCTIONS_PRODUCT } from '../data/products'
import { useSelection } from '../prototype/selection'
import { useAuth } from '../auth/AuthContext'
import { unwatch, useWatch, watch } from '../prototype/watch'
import { SanctionsBlock } from '../components/SanctionsBlock'
import { screeningOf, useC09 } from '../data/credibl/c09'
import { ProducerProfile } from '../components/ProducerViews'
import { isCrediblProducer } from '../data/credibl/producers'
import { C09Badge } from '../prototype/parts'
import { DataStrip, SectionLabel } from '../components/DataStrip'

/** A hand-set sanctions status (suppliers D and N) is an invented value for the demonstration: it reads Simulated, never a Credibl result. */
const simulatedSanctions = (s: { sanctions: string; note?: string; c09Flag?: string }) => !s.c09Flag && s.sanctions !== 'clear' && !s.note?.startsWith('Added in the Supplier Master')

const REGISTRY = { source: 'Credibl producer and asset registry (C-05)', asOf: '2026-07-28' }

export function SupplierProfile() {
  const { id = '' } = useParams()
  return isCrediblProducer(id) ? <ProducerProfile id={id} /> : <RepresentativeProfile />
}

function RepresentativeProfile() {
  const { id = '' } = useParams()
  const { selected, add, remove, limit, atLimit, requirement } = useSelection()
  const { user, can } = useAuth()
  const { watched } = useWatch()
  useC09()
  const s = SUPPLIER_BY_ID[id]
  if (!s) {
    return (
      <div className="page">
        <PageHead title="Supplier not found">There is no supplier with this identifier in the registry.</PageHead>
        <div><Link to="/suppliers" className="btn">Back to the supplier dashboard</Link></div>
      </div>
    )
  }
  const site = siteOf(s)
  const on = selected.includes(s.id)
  const r = dashboardRatings(s)
  const comp = Math.round(completeness(s) * 100)
  const reg0 = registryCompleteness(s)

  // a field the delivery team entered by hand in the Supplier Master is "collected by the delivery team", not Credibl's
  const edited = siteEditedFields(s)
  // Only a real C-05 record is credited to the firm. A client candidate with no registry match carries representative values, labelled as such.
  const match = registryMatch(s)
  const rec = match ? siteRecord(match.site_id, match) : null
  const chain = rec ? chainOf(rec.asset, rec.detailStored) : null
  const regOrigin: Origin = chain ? 'credibl' : 'representative'
  const reg = (field: 'site' | 'owner' | 'timeline'): Origin => (edited.includes(field) ? 'manual' : regOrigin)
  const regSource = chain ? REGISTRY.source : 'Representative values for a client candidate: no registry match'
  const NR = <span className="muted">Not reported</span>
  const rows: { item: string; value: React.ReactNode; source: string; asOf: string | null; origin: Origin }[] = [
    { item: 'Asset type and stage', value: <>{s.assetType}, {s.stage.toLowerCase()}{isEmerging(s) && <> <span className="badge b-live">Emerging</span></>}</>, source: regSource, asOf: REGISTRY.asOf, origin: regOrigin },
    { item: 'Origin', value: chain ? <>{chain.site}, {s.country} {locationText(chain.location) ? <span className="muted small">({locationText(chain.location)})</span> : <span className="muted small">Location: not reported</span>}</> : <>{site.site}, {s.country} {Number.isFinite(site.lat) ? <span className="muted small">({site.lat.toFixed(2)}, {site.lon.toFixed(2)})</span> : <span className="muted small">Location: <DataValue figure={reg0.location} /></span>}</>, source: regSource, asOf: REGISTRY.asOf, origin: edited.includes('site') || edited.includes('lat') || edited.includes('lon') ? 'manual' : regOrigin },
    { item: 'Capacity', value: chain ? <FigureLine f={chain.capacity} /> : <DataValue figure={{ ...reg0.capacity, unit: 't APT-equivalent per year' }} format={(n) => n.toLocaleString('en-GB')} />, source: 'Company filings and technical reports (listed producers only)', asOf: s.capacityT != null ? '2026-07-28' : null , origin: regOrigin },
    ...(chain ? (chain.mineLife ? [{ item: 'Mine life', value: <FigureLine f={chain.mineLife} />, source: 'Producer and asset registry (C-05)', asOf: null, origin: regOrigin }] : []) : reg0.mineLife ? [{ item: 'Mine life', value: <DataValue figure={reg0.mineLife} />, source: 'Company filings and technical reports (listed producers only)', asOf: reg0.mineLife.state === 'missing' ? null : REGISTRY.asOf, origin: regOrigin }] : []),
    { item: 'Timeline', value: site.timeline, source: regSource, asOf: REGISTRY.asOf , origin: reg('timeline') },
    { item: 'Ownership', value: <>{chain ? (chain.owner?.name ?? NR) : reg0.owner.state === 'missing' ? <DataValue figure={reg0.owner} /> : site.owner} <span className="muted small">Ownership exposure: not screened</span></>, source: regSource, asOf: REGISTRY.asOf , origin: reg('owner') },
    { item: 'Product forms', value: s.forms.join(', '), source: regSource, asOf: REGISTRY.asOf , origin: regOrigin },
    { item: `Qualification (${requirement.form})`, value: <><QualBadge value={qualFor(s, requirement.form)} />{qualEdited(s, requirement.form) && <span className="muted small"> recorded in the Supplier Master</span>}</>, source: 'Client Engineering/Quality Lead, recorded in the Supplier Master', asOf: qualFor(s, requirement.form) === 'unknown' ? null : '2026-11-12' , origin: 'client' },
    s.c09Flag
      ? { item: 'Sanctions screening', value: <><C09Badge id={s.id} flag={s.c09Flag} /> <span className="muted small">Ownership: not screened</span></>, source: 'Credibl C-09: US, UK and EU lists, named entities only', asOf: screeningOf(s.id)?.checkedAt?.slice(0, 10) ?? null, origin: 'credibl' as Origin }
      : { item: 'Sanctions screening', value: <><SanctionsBadge value={s.sanctions} /> <StandInBadge product={SANCTIONS_PRODUCT} />{simulatedSanctions(s) && <> <span className="badge b-sim" data-testid="sanc-simulated" title="An invented sanctions status for the demonstration, not a Credibl result">Simulated</span></>}{sanctionsShownAsUnavailable() && <div className="muted small">{SANCTIONS_KNOCKOUT_NOTE}</div>}</>, source: 'Supplier screening (C-09), named entities only', asOf: '2026-11-24' , origin: 'stand_in' as Origin },
    { item: 'RMI smelter status', value: rmiLabel(s.rmi), source: 'RMI conformant smelter list (owner and licence to be confirmed)', asOf: s.rmi === 'unknown' ? null : '2026-10-31' , origin: 'third_party' },
  ]

  return (
    <div className="page">
      <div className="row small"><Link to="/suppliers">← Supplier dashboard</Link></div>
      <PageHead title={s.name}>
        {s.country} · {s.assetType}, {s.stage.toLowerCase()}
        {s.note ? `. ${s.note}` : ''}
      </PageHead>
      <div className="row">
        {isEmerging(s) && <span className="badge b-live">Emerging supplier</span>}
        <RagBadge rating={headline(s)} />
        <SanctionsFlagChip s={s} />
        <span className="muted small" data-testid="why-profile-headline">{supplierWhy(s).line}</span>
        <WhyButton title={`Why ${s.name} is rated this way`} id={s.id}><SupplierWhyPanel s={s} /></WhyButton>
        <span className="muted small">· Registry (C-05)</span>{chain ? <span className={`badge ${chain.completeness.status === 'complete' ? 'b-ok' : 'b-warn'}`} title={chain.completeness.missing.length ? `The registry does not report: ${chain.completeness.missing.join(', ')}` : 'The registry reports every field that applies'}>{chain.completeness.status === 'complete' ? 'Complete' : 'Partial'}</span> : <><RegistryMatch s={s} /><OriginBadge o="representative" /></>}
        <span style={{ flex: 1 }} />
        {can('watch.edit') && (s.id in watched
          ? <button className="btn" onClick={() => unwatch(s.id, user.name)}>Stop watching</button>
          : <button className="btn" onClick={() => watch(s.id, user.name)}>Watch this supplier</button>)}
        {on
          ? <button className="btn" onClick={() => remove(s.id)}>Remove from comparison</button>
          : <button className="btn primary" onClick={() => add(s.id)} disabled={atLimit} title={atLimit ? `Cap of ${limit} suppliers reached` : undefined}>Add to comparison</button>}
        {on && <Link to="/comparison" className="btn">Open comparison</Link>}
      </div>

      <DataStrip credibl={match ? ['C-05', 'C-07', 'C-09', 'C-08', 'C-12'] : ['C-09', 'C-08']} representative={['identity', 'quotes', 'qualification']}>Each section below carries its own label. {match ? 'The registry record, producer band, sanctions, site hazards and export-control line are Credibl’s.' : 'This supplier has no registry match, so the registry sections are empty and the rest is representative.'}</DataStrip>
      <DataBasisNote />
      <div className="grid tiles">
        {([['Supply security', r.security], ['Logistics', r.logistics], ['Geopolitical and regulatory', r.geo]] as const).map(([label, rating]) => (
          <div className="tile" key={label}><h3>{label} <InfoTip id={label === 'Supply security' ? 'security' : label === 'Logistics' ? 'logistics' : 'geo'} /></h3><div style={{ margin: '4px 0' }}><RagBadge rating={rating} /></div><WhyLine text={dimWhy(s, label === 'Supply security' ? 'security' : label === 'Logistics' ? 'logistics' : 'geo')} id={`profile-${label === 'Supply security' ? 'security' : label === 'Logistics' ? 'logistics' : 'geo'}`} /><div className="sub">Indicative; 1 = most favourable, green below {CONFIG.greenBelow}, red above {CONFIG.redAbove}</div></div>
        ))}
        <div className="tile"><h3>Data completeness <InfoTip id="completeness" /></h3><div className="big">{comp}%</div><div className="sub"><Coverage {...coverageOf(s)} /> have data. Ranking needs {Math.round(CONFIG.minCoverage * 100)}%.</div></div>
      </div>

      <Fold id="status">
        <header><h2>Status, origin and ownership</h2><SectionLabel representative="identity, qualification" />{chain && <SectionLabel credibl="C-05" />}<span className="muted small">Unknown fields stay unknown</span></header>
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th>Item</th><th>Value</th><th data-info="suppliedBy">Supplied by</th><th data-info="sourceOf" data-filter>Source</th><th data-info="asOfDate">As of</th></tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.item}>
                  <td>{x.item}</td><td>{x.value}</td><td><OriginBadge o={x.origin} /></td><td className="small">{x.origin === 'representative' ? REPRESENTATIVE_SOURCE : x.source}</td>
                  <td className="small">{x.origin === 'representative' ? <span className="muted">Not applicable</span> : x.asOf ? fmtDate(x.asOf) : <span className="badge b-neutral">No date: unknown</span>}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
        <p className="muted small">Supplied by: Credibl (its data products), Stand-in (invented values where the score does not use a Credibl result, shown for layout only), Client (their quotes and qualification decisions), Collected by the delivery team (entered by hand in the Supplier Master, overriding the registry), Third party (for example the RMI list).</p>
        <p className="muted small" style={{ marginBottom: 0 }}>{chain ? 'Capacity and mine life come from the registry record and company filings; a field the company does not publish reads Not reported. Supplier-specific commercial fields come from the client or labelled representative data.' : 'This candidate has no registry match, so its capacity, mine life, ownership and risk metrics are representative values for a client candidate. Supplier-specific commercial fields come from the client or labelled representative data.'}</p>
      </Fold>

      <div className="row"><SectionLabel credibl="C-08" /><ExportLine country={s.country} /></div>
      <SanctionsBlock supplierId={s.id} name={s.name} />
      <SiteHazardsCard s={s} />
      {chain ? <OwnershipChain chain={chain} /> : <NoRegistryChain />}
      {match && <Fold id="producer-risk" data-testid="producer-risk"><header><h2>Producer risk (C-07)</h2><SectionLabel credibl="C-07" /></header><ProducerScoreNote s={s} detail /></Fold>}

      <Fold id="risk-profile">
        <header><h2>Risk profile</h2><SectionLabel representative="suppliers" /><span className="muted small">Average per dimension: {DIMS.filter((d) => d.id !== 'price').map((d) => `${d.short} ${dimensionScore(s, d.id, requirement.volumeT)?.toFixed(1) ?? '–'}`).join(' · ')}</span></header>
        {DIMS.filter((d) => d.id !== 'price').map((d) => {
          const v = dimensionScore(s, d.id, requirement.volumeT)
          return (
            <div key={d.id} style={{ marginBottom: 14 }}>
              <div className="row" style={{ marginBottom: 6 }}><strong>{d.label}</strong><RagBadge rating={ratingOf(v)} score={v} /></div>
              <MetricTable s={s} dim={d.id} />
            </div>
          )
        })}
      </Fold>

      <div className="row"><SectionLabel representative="quotes" /></div>
      <CostBuildUp s={s} />
      <p className="muted small" style={{ marginTop: -8 }}>
        Cost for the current requirement ({requirement.volumeT} t {requirement.form}); <Link to="/requirement">edit the requirement</Link>.
      </p>
    </div>
  )
}
