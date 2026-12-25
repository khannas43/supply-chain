import { useEffect, useState } from 'react'
import { Fold } from '../components/Fold'
import { exportControl } from '../data/credibl/extras'
import { getScreenFilters, setScreenFilters } from '../prototype/filterStore'
import { Link } from 'react-router-dom'
import { DataTable } from '../components/DataTable'
import { ExportCell, exportHead } from '../components/ExtrasViews'
import { present, useExtras } from '../data/credibl/extras'
import { FigureLine } from '../components/FigureLine'
import { seriesCatalogue } from '../data/credibl/price'
import { RiskTrend } from '../components/RiskTrend'
import { EvidenceStrip } from '../components/EvidenceStrip'
import { SourceEditions } from '../components/SourceEditions'
import { reserveYears } from '../data/credibl/supply'
import { COMTRADE_NOTE, countryName, dependencyProducts, dependencyWaiting, importDependency, useDependencies, isCountryCode, partnerIndex, partnersFor, productLabel, usePartners } from '../data/credibl/trade'
import { useC07Numbers } from '../prototype/c07'
import { refreshSettings } from '../prototype/settings'
import { Chart, axisStyle } from '../components/Chart'
import { InfoTip } from '../components/InfoTip'
import { PageHead } from '../components/ui'
import { DataStrip } from '../components/DataStrip'
import { CONFIG, RATING_LABEL, fmtDate, ratingOf } from '../prototype/data'
import { DataValue } from '../components/DataValue'
import { FreshnessNote } from '../components/FreshnessNote'
import { SourceLine } from '../components/SourceLine'
import { PRICE_UNIT, SRC, SUPPLY, type Src } from '../prototype/market'
import { RagBadge } from '../prototype/parts'
import { WhyButton, WhyLine, countryWhy } from '../prototype/why'
import { isDelivered } from '../data/products'
import { missingText } from '../data/credibl/envelope'
import { percentText, shownValue } from '../data/credibl/adapt'
import type { CFigure } from '../data/credibl/envelope'
import { priceSeries, PRICE_BENCHMARK_NOTE, ferroVolatility, BENCHMARK_VOLATILITY_NOTE } from '../data/credibl/price'
import { RISK_INDICATORS, confidenceLine, countryRisks, methodologyRecord, riskFor } from '../data/credibl/risk'
import { concentration } from '../data/credibl/supply'
import { crediblBadge, crediblWord } from '../data/credibl/store'
import { productState, stateWords } from '../data/wording'
import { lossOf, useFeedLoss } from '../prototype/feedloss'
import { useActiveCommodity } from '../prototype/commodity'
import { usePacks } from '../prototype/packs'
import { CommodityBasic } from './CommodityBasic'

function SourceNote({ s, feeds }: { s: Src; feeds: string }) {
  useFeedLoss()
  const lost = lossOf(feeds)
  return (
    <SourceLine source={s.source} product={s.product} asOf={s.asOf} refreshed={s.refreshed} licence={s.licence}>
      {lost && <> <span className="badge b-bad">Feed {lost.code} lost since {fmtDate(lost.since.slice(0, 10))}: last-known values as of {fmtDate(s.asOf)}</span></>}
    </SourceLine>
  )
}

const pct = (x: number) => `${(x * 100).toFixed(0)}%`
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' })

export function Market() {
  useExtras() // C-08 arrives after first paint
  const active = useActiveCommodity()
  const packs = usePacks()
  const pack = active !== 'tungsten' ? packs.find((p) => p.id === active && p.versions.length > 0) : undefined
  if (pack) return <CommodityBasic pack={pack} />
  return <TungstenMarket />
}

const monthEnd = (m: string) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)); return d.toISOString().slice(0, 10) }
const changeText = (f: { value: string | null }) => percentText(f.value ?? '', true) ?? 'no change figure'
const num = (f: CFigure) => { const v = shownValue(f); return v == null ? null : Number(v) }

function TungstenMarket() {
  useEffect(() => { void refreshSettings() }, [])
  const showScores = useC07Numbers() // false unless the server sends C-07 numbers (C07_SHOW_NUMBERS)
  const RY = reserveYears()
  const CONC = concentration(RY.year)
  const PRICES = priceSeries()
  const RISK = countryRisks()
  const METHOD = methodologyRecord()
  const VOL = ferroVolatility()
  const RISK_ROWS: { code: string | null; name: string }[] = [
    ...RY.rows.map((r) => ({ code: r.code, name: r.name })),
    ...RISK.rows.filter((r) => !RY.rows.some((x) => x.code === r.code)).map((r) => ({ code: r.code, name: r.name })),
  ]
  const world = num(CONC.worldTotal)
  const top = RY.rows.find((r) => !r.residual)
  const lastApt = [...PRICES[0].months].reverse().find((m) => shownValue(m.price) != null)
  const lastFerro = [...PRICES[1].months].reverse().find((m) => shownValue(m.price) != null)
  const chartRows = SUPPLY.filter((s) => s.productionKt != null)
  const resRows = SUPPLY.filter((s) => s.reservesKt != null)
  const resMissing = SUPPLY.filter((s) => s.reservesKt == null).map((s) => s.country)
  const priceMonths = [...new Set(PRICES.flatMap((s) => s.months.map((m) => m.month)))].sort()
  const asOf = (s: Src) => s.asOf
  // Filters for the three country tables. Kept for the session, never saved or put in a pack. An empty box and "Any" show every row.
  const [flt, setFlt] = useState(() => getScreenFilters('market', { reserves: '', importers: '', risk: '', rating: 'any', measure: false }))
  const setF = (patch: Partial<typeof flt>) => setFlt((cur) => { const next = { ...cur, ...patch }; setScreenFilters('market', next); return next })
  // Trade: the products and the year are whatever Credibl answered.
  const depProducts = dependencyProducts()
  const [depPick, setDepPick] = useState('apt')
  const DEP = importDependency(depPick)
  const INDEX = partnerIndex()
  const flowProducts = [...new Set(INDEX.map((r) => r.product))]
  const [flowPick, setFlowPick] = useState('apt')
  const flowProduct = flowProducts.includes(flowPick) ? flowPick : flowProducts[0] ?? ''
  useDependencies(dependencyWaiting(depPick) || dependencyWaiting(flowProduct))
  const withDetail = INDEX.filter((r) => r.product === flowProduct).map((r) => r.country)
  const flowDep = depProducts.includes(flowProduct) ? importDependency(flowProduct) : null
  const tonnesOf = (code: string) => { const r = flowDep?.rows.find((x) => x.country === code); return (r && num(r.imports_t)) ?? -1 }
  const importers = [...withDetail].sort((a, b) => tonnesOf(b) - tonnesOf(a) || a.localeCompare(b))
  const [importerPick, setImporter] = useState('')
  const importer = importers.includes(importerPick) ? importerPick : importers[0] ?? ''
  usePartners(importer && !dependencyWaiting(flowProduct) ? [importer] : [])
  const flow = partnersFor(importer).find((l) => l.product === flowProduct)
  const has = (name: string, q: string) => !q.trim() || name.toLowerCase().includes(q.trim().toLowerCase())
  const ratingKey = (code: string | null) => { const r = riskFor(code); return !r ? 'none' : r.raw == null ? 'insufficient' : ratingOf(r.raw) }
  const riskRows = RISK_ROWS.filter((c) => has(c.name, flt.risk) && (flt.rating === 'any' || ratingKey(c.code) === flt.rating)
    && (!flt.measure || exportControl(c.code).kind === 'in_force'))
  const shownCount = (n: number, all: number, noun: string) => (n === all ? null : <span className="muted small" data-testid="filter-count">Showing {n} of {all} {noun}</span>)

  return (
    <div className="page">
      <PageHead title="Market overview">
        Tungsten supply, trade, price and country risk behind the purchase. Read-only; every figure shows its source and date.
      </PageHead>
      <DataStrip credibl={['C-02', 'C-03', 'C-04', 'C-07', 'C-08']}>Supply, trade and price are the data supplier’s real figures (USGS, UN Comtrade, Eurostat). {crediblWord('C-07') === 'Sample' ? 'Country risk is a saved sample answer from the data supplier.' : `Country risk is the data supplier’s ${crediblWord('C-07')} answer.`} Many sources are monthly or annual, so this is a purchasing view, not real-time monitoring.</DataStrip>

      <EvidenceStrip products={['C-02', 'C-03', 'C-04', 'C-07']} />

      <div className="grid tiles">
        <div className="tile" data-testid="tile-world"><h3>World mine supply <InfoTip id="worldSupply" /></h3><div className="big">{world == null ? 'Not reported' : `${(world / 1000).toFixed(0)} kt`}</div><div className="sub">tungsten content, {CONC.year}</div><div><FreshnessNote product={SRC.supply.product} asOf={asOf(SRC.supply)} /></div><FigureLine f={CONC.worldTotal} compact /></div>
        <div className="tile" data-testid="tile-top1"><h3>Largest producer <InfoTip id="top1" /></h3><div className="big">{num(CONC.top1) == null ? 'Not reported' : pct(num(CONC.top1)!)}</div><div className="sub">{top?.name}’s share of mine supply</div><div><FreshnessNote product={SRC.supply.product} asOf={asOf(SRC.supply)} /></div><FigureLine f={CONC.top1} compact /></div>
        <div className="tile" data-testid="tile-top3"><h3>Top-three share <InfoTip id="top3" /></h3><div className="big">{pct(num(CONC.top3)!)}</div><div className="sub">HHI <InfoTip id="hhi" /> {num(CONC.hhiLow)?.toLocaleString('en-GB')} to {num(CONC.hhiHigh)?.toLocaleString('en-GB')} (low to high; 10,000 = one supplier)</div><div><FreshnessNote product={SRC.supply.product} asOf={asOf(SRC.supply)} /></div><FigureLine f={CONC.top3} compact /></div>
        <div className="tile" data-testid="tile-price"><h3>Price proxy, APT <span className="badge b-neutral">trend only</span> <InfoTip id="priceProxy" /></h3>
          <div className="big">{lastApt ? `EUR ${num(lastApt.price)!.toLocaleString('en-GB')}/t` : 'Not reported'}</div>
          <div className="sub">{PRICES[0].label}{lastApt ? `, ${monthLabel(lastApt.month)}` : ''}. {lastApt ? `${num(lastApt.traded_tonnes)!.toLocaleString('en-GB')} t traded. ` : ''}{lastApt && lastApt.change.value == null ? `No change figure: ${missingText(lastApt.change.missing_reason).toLowerCase()}.` : lastApt ? `${changeText(lastApt.change)} on the month, on ${num(lastApt.traded_tonnes)!.toLocaleString('en-GB')} t traded.` : ''}</div>
          {lastApt && <div><FreshnessNote product={SRC.price.product} asOf={monthEnd(lastApt.month)} /></div>}
          {lastApt && <FigureLine f={lastApt.price} />}
          {lastFerro && <div className="sub small" style={{ marginTop: 6 }} data-testid="tile-price-ferro">Not APT: ferro-tungsten, EUR {num(lastFerro.price)!.toLocaleString('en-GB')}/t, {monthLabel(lastFerro.month)}{lastFerro.change.value != null ? `, ${changeText(lastFerro.change)} on the month on ${num(lastFerro.traded_tonnes)!.toLocaleString('en-GB')} t traded` : ''}. Trend only.</div>}
        </div>
      </div>

      <Fold id="reserve-years" data-testid="reserve-years">
        <header><h2>Years of reserves by country, {RY.year}</h2><span className="badge b-ok" title="USGS figures served by the data supplier's country product (C-02)">{crediblBadge('C-02')}</span></header>
        <div className="row" style={{ marginBottom: 6 }}>
          <label htmlFor="f-reserves" className="small">Country</label>
          <input id="f-reserves" type="search" value={flt.reserves} placeholder="Search a country" onChange={(e) => setF({ reserves: e.target.value })} />
          {shownCount(RY.rows.filter((r) => has(r.name, flt.reserves)).length, RY.rows.length, 'countries')}
        </div>
        <div className="table-wrap">
          <DataTable noFilterBar>
            <thead><tr><th data-info="country" data-filter>Country</th><th data-info="reserves">Reserves</th><th data-info="production">Mine production, {RY.year}</th><th data-info="yearsLeft">Years of reserves</th></tr></thead>
            <tbody>
              {RY.rows.filter((r) => has(r.name, flt.reserves)).map((r) => (
                <tr key={r.code ?? r.name}>
                  <td>{r.code ? <Link to={`/market/country/${r.code}`}>{r.name}</Link> : r.name}</td>
                  <td><FigureLine f={r.reserves} compact /></td>
                  <td><FigureLine f={r.production} compact /></td>
                  <td>{r.residual ? <span className="muted">Not applicable</span> : <FigureLine f={r.yearsLeft} compact />}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>Years of reserves is the reserves divided by the {RY.year} mine production, worked out by the data supplier (formula c02.years_left). A missing figure is shown as missing, never as zero. Dataset {RY.meta.dataset_version}.</p>
      </Fold>

      <SourceEditions />

      <Fold id="import-dependency" data-testid="import-dependency">
        <header><h2>Import dependency, {productLabel(DEP.product)}, {DEP.year}</h2><span className="badge b-ok" title={`${DEP.year} figures worked out by the data supplier from UN Comtrade`}>{crediblBadge('C-03')}</span></header>
        <div className="row" style={{ marginBottom: 6 }}>
          <label htmlFor="f-dep-product" className="small">Product</label>
          <select id="f-dep-product" value={DEP.product} onChange={(e) => setDepPick(e.target.value)}>{depProducts.map((p) => <option key={p} value={p}>{productLabel(p)}</option>)}</select>
          <label htmlFor="f-importers" className="small">Importer</label>
          <input id="f-importers" type="search" value={flt.importers} placeholder="Search an importer" onChange={(e) => setF({ importers: e.target.value })} />
          {shownCount(DEP.rows.filter((r) => has(r.label, flt.importers)).length, DEP.rows.length, 'importers')}
        </div>
        {DEP.rows.length === 0 ? <p className="muted" data-testid="dependency-empty">{dependencyWaiting(DEP.product) ? 'Loading the importers…' : missingText(DEP.reason ?? undefined)}</p> : (
          <div className="table-wrap">
            <DataTable noFilterBar>
              <thead><tr><th data-info="importer">Importer</th><th data-info="imports">Imports</th><th data-info="topSource">Largest source</th><th data-info="topShare">Share from it</th><th data-info="sourceHhi">Concentration (HHI)</th><th data-info="withheld">Share with no named source</th></tr></thead>
              <tbody>
                {DEP.rows.filter((r) => has(r.label, flt.importers)).map((r) => (
                  <tr key={r.country}>
                    <td>{isCountryCode(r.country) ? <Link to={`/market/country/${r.country}`}>{r.label}</Link> : r.label}</td>
                    <td><FigureLine f={r.imports_t} compact /></td>
                    <td>{r.top_source ? countryName(r.top_source) : <span className="muted">Not named</span>}</td>
                    <td><FigureLine f={r.top_share} compact /></td>
                    <td><FigureLine f={r.source_hhi} compact /></td>
                    <td><FigureLine f={r.withheld_share} compact /></td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
        <p className="muted small" style={{ marginBottom: 0 }}>{COMTRADE_NOTE} HHI is on the 0 to 10,000 scale (10,000 = one source). Dataset {DEP.meta.dataset_version}.</p>
      </Fold>

      <div className="grid two">
        <Fold id="production">
          <header><h2>Mine production by country</h2><span className="badge b-ok">{crediblBadge('C-02')}</span><span className="muted small">kt tungsten content, {RY.year}</span></header>
          <Chart height={300} label={`Mine production by country in kilotonnes, ${RY.year}: ${chartRows.map((s) => `${s.country} ${s.productionKt}`).join(', ')}`} build={(t) => ({
            grid: { left: 110, right: 40, top: 8, bottom: 24 }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
            xAxis: { type: 'value', axisLabel: { color: t.muted }, splitLine: { lineStyle: { color: t.grid } } },
            yAxis: { type: 'category', inverse: true, data: chartRows.map((s) => s.country), ...axisStyle(t) },
            series: [{ type: 'bar', data: chartRows.map((s) => s.productionKt), itemStyle: { color: t.series[0], borderRadius: [0, 4, 4, 0] }, barMaxWidth: 20, label: { show: true, position: 'right', color: t.muted, formatter: '{c}' } }],
          })} />
          <SourceNote s={SRC.supply} feeds="C-02" />
        </Fold>
        <Fold id="reserves">
          <header><h2>Reserves by country</h2><span className="badge b-ok">{crediblBadge('C-02')}</span><span className="muted small">kt tungsten content, {RY.year}</span></header>
          <Chart height={300} label={`Reserves by country in kilotonnes: ${resRows.map((s) => `${s.country} ${s.reservesKt}`).join(', ')}`} build={(t) => ({
            grid: { left: 110, right: 50, top: 8, bottom: 24 }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
            xAxis: { type: 'value', axisLabel: { color: t.muted }, splitLine: { lineStyle: { color: t.grid } } },
            yAxis: { type: 'category', inverse: true, data: resRows.map((s) => s.country), ...axisStyle(t) },
            series: [{ type: 'bar', data: resRows.map((s) => s.reservesKt), itemStyle: { color: t.series[2], borderRadius: [0, 4, 4, 0] }, barMaxWidth: 20, label: { show: true, position: 'right', color: t.muted, formatter: '{c}' } }],
          })} />
          {resMissing.length > 0 && <p className="muted small" style={{ margin: '4px 0' }}>No reserves figure from the source for {resMissing.join(', ')}: not shown, and not counted as zero.</p>}
          <SourceNote s={SRC.supply} feeds="C-02" />
        </Fold>
      </div>

      <Fold id="price-proxy" data-testid="price-proxy">
        <header><h2>Price proxy <span className="badge b-neutral">trend only</span></h2><span className="muted small">{PRICE_UNIT}, monthly. {Math.max(...PRICES.map((s) => s.months.length))} {Math.max(...PRICES.map((s) => s.months.length)) === 1 ? 'month is' : 'months are'} held per series, so it shows direction only.</span></header>
        <Chart height={240} label={`Monthly price proxy, euro per tonne of product: ${PRICES.map((s) => `${s.label}: ${s.months.map((m) => `${m.month} ${shownValue(m.price) ?? 'no price'}`).join(', ')}`).join('; ')}. Trend only, not a benchmark.`} build={(t) => ({
          grid: { left: 64, right: 16, top: 28, bottom: 28 }, legend: { top: 0, textStyle: { color: t.muted } }, tooltip: { trigger: 'axis', valueFormatter: (v: unknown) => (v == null ? 'No price' : `EUR ${Number(v).toLocaleString('en-GB')}/t`) },
          xAxis: { type: 'category', data: priceMonths.map(monthLabel), ...axisStyle(t) },
          yAxis: { type: 'value', scale: true, axisLabel: { color: t.muted, formatter: (v: number) => `${v / 1000}k` }, splitLine: { lineStyle: { color: t.grid } } },
          series: PRICES.map((s, i) => ({ name: s.label, type: 'line', connectNulls: false, showSymbol: true, data: priceMonths.map((m) => { const x = s.months.find((r) => r.month === m); const v = x ? shownValue(x.price) : null; return v == null ? null : Number(v) }), lineStyle: { width: 2.5, color: t.series[i] }, itemStyle: { color: t.series[i] } })),
        })} />
        <div className="table-wrap">
          <DataTable noFilterBar>
            <thead><tr><th data-info="series">Series</th><th data-info="month">Month</th><th data-info="price">Price (EUR per t)</th><th data-info="change">Change on the month</th><th data-info="traded">Traded (t)</th></tr></thead>
            <tbody>
              {PRICES.flatMap((s) => s.months.map((m) => (
                <tr key={`${s.id}-${m.month}`}>
                  <td>{s.label}</td><td>{monthLabel(m.month)}</td>
                  <td><FigureLine f={m.price} compact /></td>
                  <td><FigureLine f={m.change} compact /></td>
                  <td><FigureLine f={m.traded_tonnes} compact /></td>
                </tr>
              )))}
            </tbody>
          </DataTable>
        </div>
        <p className="small" style={{ marginBottom: 6 }}>APT benchmark price: <DataValue figure={{ value: null, unit: 'USD per tonne', state: 'not_licensed', displayClass: 'free' }} />. <span className="muted">{PRICE_BENCHMARK_NOTE} A month with under 10 tonnes imported has no price (“thin trade”).</span></p>
        <div data-testid="price-volatility" className="small" style={{ marginBottom: 6 }}>
          <strong>Volatility, ferro-tungsten</strong> <InfoTip id="volatility" /> <span className="badge b-neutral">trend only</span>
          {' '}<FigureLine f={VOL.volatility} />
          <span className="muted"> {VOL.from && VOL.to ? `Window ${VOL.from} to ${VOL.to}, ${VOL.months} months with a price.` : 'Window not stated.'} Trend and volatility only.</span>
          <div className="muted">{BENCHMARK_VOLATILITY_NOTE}.</div>
        </div>
        <SourceNote s={SRC.price} feeds="C-04" />
        <h3 style={{ fontSize: 14, margin: '12px 0 4px' }}>Every price series the data supplier lists</h3>
        <div className="table-wrap" data-testid="price-catalogue">
          <DataTable noFilterBar>
            <thead><tr><th data-info="series">Series</th><th data-info="kind" data-filter>Kind</th><th data-info="seriesStatus" data-filter>Status</th><th data-info="latest">Latest price</th></tr></thead>
            <tbody>
              {seriesCatalogue().map((r) => (
                <tr key={r.id} data-testid={`series-${r.id}`}>
                  <td>{r.id.replace(/_/g, ' ')}<div className="muted small">{r.basis}</div></td>
                  <td>{r.kind === 'proxy' ? 'Proxy' : 'Benchmark'}{r.fitFor.length > 0 && <div className="muted small">Fit for {r.fitFor.join(' and ')}</div>}</td>
                  <td>{r.status === 'available' ? 'Available' : r.kind === 'benchmark' ? <span data-testid={`series-listed-${r.id}`}>Listed by Credibl, no figures (licence needed)</span> : 'Not covered'}</td>
                  <td><FigureLine f={r.latest} /></td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      </Fold>

      <div className="grid two">
        <Fold id="trade-flows" data-testid="trade-flows">
          <header><h2>Main trade flows</h2><span className="badge b-ok" title={`${flow?.year ?? DEP.year} figures worked out by the data supplier from UN Comtrade`}>{crediblBadge('C-03')}</span></header>
          {!flowProduct ? <p className="muted" data-testid="flows-empty">{missingText(DEP.reason ?? undefined)}</p> : (
            <>
              <div className="row" style={{ marginBottom: 6 }}>
                <label htmlFor="f-flow-product" className="small">Product</label>
                <select id="f-flow-product" value={flowProduct} onChange={(e) => setFlowPick(e.target.value)}>{flowProducts.map((p) => <option key={p} value={p}>{productLabel(p)}</option>)}</select>
                <label htmlFor="f-flow-importer" className="small">Importer</label>
                <select id="f-flow-importer" value={importer} onChange={(e) => setImporter(e.target.value)}>{importers.map((c) => <option key={c} value={c}>{countryName(c)}</option>)}</select>
                {flowDep && importers.length < flowDep.rows.length && <span className="muted small" data-testid="flow-coverage">Partner detail for {importers.length} of {flowDep.rows.length} importers</span>}
              </div>
              <div className="table-wrap">
                <DataTable noFilterBar>
                  <thead><tr><th data-info="exporter">Exporter</th><th data-info="importer">Importer</th><th data-info="product" data-filter>Product</th><th data-info="tonnes">Tonnes W</th><th data-info="share">Share</th></tr></thead>
                  <tbody>
                    {!flow && <tr><td colSpan={5} className="empty">Loading the partner list…</td></tr>}
                    {flow?.rows.filter((r) => r.partner != null).map((r) => (
                      <tr key={`${flow.country}-${flow.product}-${r.partner}`}><td>{r.name}</td><td>{countryName(flow.country)}</td><td>{productLabel(flow.product)}</td><td><FigureLine f={r.tungsten_t} compact /></td><td><FigureLine f={r.share} compact /></td></tr>
                    ))}
                  </tbody>
                </DataTable>
              </div>
            </>
          )}
          <p className="muted small">Every named source of the importer picked, largest first{flow ? `, ${flow.year}` : ''}. Partner lists are stored for {new Set(INDEX.map((r) => r.country)).size} importing countries. {COMTRADE_NOTE}</p>
          <SourceNote s={SRC.trade} feeds="C-03" />
        </Fold>
      </div>

      <div>
        <Fold id="risk-card" data-testid="risk-card">
          <header><h2>Current risk by country</h2><span className="badge b-ok">{crediblBadge('C-07')}</span><span className="muted small">{showScores ? '1 = most favourable' : 'Ratings only: green, amber or red'}</span></header>
          {!showScores && <div className="notice info" role="note">Credibl asks for bands only until a display licence is confirmed, so every role sees the band and no number. <Link to="/configuration">Display tier setting</Link> · <Link to="/sources">Licences</Link></div>}
          <div className="row" style={{ margin: '6px 0' }}>
            <label htmlFor="f-risk" className="small">Country</label>
            <input id="f-risk" type="search" value={flt.risk} placeholder="Search a country" onChange={(e) => setF({ risk: e.target.value })} />
            <label htmlFor="f-rating" className="small">Rating</label>
            <select id="f-rating" value={flt.rating} onChange={(e) => setF({ rating: e.target.value })}>
              <option value="any">Any</option><option value="green">Green</option><option value="amber">Amber</option><option value="red">Red</option><option value="insufficient">Insufficient data</option><option value="none">No C-07 sample</option>
            </select>
            {present.c08() && <label className="small"><input id="f-measure" type="checkbox" checked={flt.measure} onChange={(e) => setF({ measure: e.target.checked })} /> Export measure in force</label>}
            {shownCount(riskRows.length, RISK_ROWS.length, 'countries')}
          </div>
          {riskRows.length === 0 && <p className="muted" data-testid="risk-none">No country matches these filters.</p>}
          <div className="table-wrap">
            <DataTable noFilterBar className="rank">
              <thead><tr><th data-info="country" data-filter>Country</th>{RISK_INDICATORS.map((c) => <th key={c.id} data-info={c.id}>{c.label}
                {c.id === 'organised_violence' && <div><span className="badge b-neutral" title="Annual baseline: updated once a year, so it does not change between releases">Annual baseline</span></div>}
                {!isDelivered(c.product) && <div>{productState(c.product) === 'connected'
                  ? <span className="badge b-neutral" title={`${c.note}: ${c.product} is connected, but it is not part of the score yet`}>Not in the score · {c.product}</span>
                  : <span className="badge b-neutral" title={`${c.note}: supplied by product ${c.product}`}>{stateWords(c.product).split(',')[0]} · {c.product}</span>}</div>}
              </th>)}<th data-info="overall">Overall</th>{exportHead()}</tr></thead>
              <tbody>
                {riskRows.map((c) => {
                  const risk = riskFor(c.code)
                  if (!risk) {
                    return (
                      <tr key={c.code ?? c.name} data-testid={`risk-${c.code ?? 'other'}`}>
                        <td>{c.name}</td>
                        <td colSpan={RISK_INDICATORS.length + 1} className="na"><span className="muted">No C-07 sample</span>{c.code == null && <span className="muted small"> (a group of countries, not a country)</span>}</td>
                        <ExportCell code={c.code ?? null} />
                      </tr>
                    )
                  }
                  const rating = risk.raw == null ? 'insufficient' as const : ratingOf(risk.raw)
                  return (
                    <tr key={c.code ?? c.name} data-testid={`risk-${risk.code}`}>
                      <td>{c.name}</td>
                      {risk.cells.map((cell, i) => {
                        const def = RISK_INDICATORS[i]
                        // the product is not used in the score: say why and which one it is
                        if (!isDelivered(def.product)) { const connected = productState(def.product) === 'connected'; return <td key={i} className="na" title={connected ? `${def.note}: not part of the score yet` : `${def.note}: ${stateWords(def.product)}`}><div style={{ padding: '8px 4px', textAlign: 'center' }}><span className="muted">{connected ? 'Not in score' : 'Not available'}</span><div className="muted small">{def.product}</div></div></td> }
                        if (cell.band == null) return <td key={i} className="na" title={`${def.note}: ${missingText(cell.missingReason ?? undefined)}`}><div style={{ padding: '8px 4px', textAlign: 'center' }}><span className="muted">Not reported</span><div className="muted small">{missingText(cell.missingReason ?? undefined)}</div></div></td>
                        const r = ratingOf(cell.band)
                        return <td key={i} className={`heat heat-${r}`} title={`${def.label}: ${r}`}><div style={{ padding: '8px 0', textAlign: 'center' }}><strong>{showScores ? cell.band.toFixed(1) : r[0].toUpperCase() + r.slice(1)}</strong></div></td>
                      })}
                      <td>
                        <RagBadge rating={rating} score={showScores ? risk.raw : undefined} band={showScores ? undefined : risk.band} />
                        {confidenceLine(risk) && <div className="muted small" data-testid={`risk-conf-${risk.code}`}>{confidenceLine(risk)}</div>}
                        <RiskTrend code={risk.code} numbers={showScores} />
                        <WhyLine text={countryWhy(risk.cells.map((cl, i) => ({ label: RISK_INDICATORS[i].label, band: isDelivered(RISK_INDICATORS[i].product) ? cl.band : null })), risk.raw, risk.withData, risk.applicable)} id={`country-${risk.code}`} />
                        {risk.state !== 'insufficient_data' && risk.cells.some((_x, i) => !isDelivered(RISK_INDICATORS[i].product)) && <div className="muted small">Partial indicators</div>}
                        <WhyButton title={`Why ${c.name} is rated this way`} id={`country-${risk.code}`}>
                          <p style={{ marginTop: 0 }}><strong>{countryWhy(risk.cells.map((cl, i) => ({ label: RISK_INDICATORS[i].label, band: isDelivered(RISK_INDICATORS[i].product) ? cl.band : null })), risk.raw, risk.withData, risk.applicable)}</strong></p>
                          <p className="muted small">Ratings: green below {CONFIG.greenBelow}, red above {CONFIG.redAbove} on a scale where 1 is most favourable. A country needs enough indicators with data to be rated.</p>
                          <DataTable noFilterBar><thead><tr><th data-info="indicator">Indicator</th><th data-info="indicatorRating" data-filter>Rating</th><th data-info="indicatorScore">Score</th></tr></thead><tbody>{risk.cells.map((cl, i) => { const def = RISK_INDICATORS[i]; const ok = isDelivered(def.product) && cl.band != null; return <tr key={def.id}><td>{def.label}</td><td>{!isDelivered(def.product) ? `Not available (${def.product})` : cl.band == null ? 'Not reported' : RATING_LABEL[ratingOf(cl.band)]}</td><td>{ok && showScores ? cl.band!.toFixed(1) : ok ? <span className="muted small">Rating only for your role</span> : 'Not supplied'}</td></tr> })}</tbody></DataTable>
                        </WhyButton>
                      </td>
                      <ExportCell code={risk.code} />
                    </tr>
                  )
                })}
              </tbody>
            </DataTable>
          </div>
          <p className="muted small"><strong>China’s score is understated:</strong> its export controls on tungsten are not in the score yet{present.c08() ? ` (C-08 ${crediblWord('C-08')} is connected and its measures are shown, but it is not part of the score)` : ' (no C-08 answer is stored here)'}. Conflict uses an annual baseline that changes once a year; each source shows its own as-of date and how far behind it usually is. {present.c08() ? 'Export controls are left out of the overall rating, which is labelled partial.' : 'Export controls show “not available” here and are left out of the overall rating, which is labelled partial.'} A figure the source does not have shows “not reported”, never 0 and never a good score. A country the sample does not cover shows “No C-07 sample”. Where the supplier says there is too little data (the United Kingdom and South Korea), the table shows “Insufficient data” as delivered.</p>
          <p className="muted small" data-testid="risk-method">Methodology {METHOD.version} ({METHOD.status}) · revision {METHOD.revision ?? 'not stated'} · release {METHOD.release ?? 'not stated'} · dataset {METHOD.datasetVersion}. Trend lines are a 12-month history, stored for China and Russia only; the other countries read “No history sample”.</p>
          <SourceNote s={SRC.risk} feeds="C-07 C-08" />
        </Fold>
      </div>

      <div className="row"><Link to="/suppliers" className="btn primary">Go to the supplier dashboard</Link><span className="muted small">Producers, refiners and projects behind these countries, with indicative ratings.</span></div>
    </div>
  )
}
