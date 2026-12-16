import { Link } from 'react-router-dom'
import { DataTable } from '../components/DataTable'
import { FigureLine } from '../components/FigureLine'
import { reserveYears } from '../data/credibl/supply'
import { COMTRADE_NOTE, countryName, importDependency, productLabel } from '../data/credibl/trade'
import { useC07Numbers } from '../prototype/c07'
import { Chart, axisStyle } from '../components/Chart'
import { PageHead } from '../components/ui'
import { fmtDate, ratingOf } from '../prototype/data'
import { DataValue } from '../components/DataValue'
import { FreshnessNote } from '../components/FreshnessNote'
import { SourceLine } from '../components/SourceLine'
import {
  COUNTRY_RISK, FLOWS, HHI, PRICES, PRICE_UNIT, RISK_COLS, RISK_COLUMN, SHARES, SRC, SUPPLY, TOP3_SHARE, TOTAL_PRODUCTION, TOTAL_RESERVES, countryOverall, type Src,
} from '../prototype/market'
import { RagBadge, RepresentativeBadge } from '../prototype/parts'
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
  const active = useActiveCommodity()
  const packs = usePacks()
  const pack = active !== 'tungsten' ? packs.find((p) => p.id === active && p.versions.length > 0) : undefined
  if (pack) return <CommodityBasic pack={pack} />
  return <TungstenMarket />
}

const RY = reserveYears()
const DEP = importDependency()

function TungstenMarket() {
  const showScores = useC07Numbers() // the licence tier, or a delivery-team role
  const last = PRICES[PRICES.length - 1].eurPerT
  const yearAgo = PRICES[PRICES.length - 13].eurPerT
  const change = last / yearAgo - 1
  const china = SHARES[0].share

  return (
    <div className="page">
      <PageHead title="Market overview">
        Tungsten supply, trade, price and country risk behind the purchase. Read-only; every figure shows its source and date.
      </PageHead>
      <div className="row"><RepresentativeBadge /><span className="muted small">Prototype for buyer review: invented figures shaped like the Credibl data products. Many sources are monthly or annual, so this is a purchasing view, not real-time monitoring.</span></div>

      <div className="grid tiles">
        <div className="tile"><h3>World mine supply</h3><div className="big">{TOTAL_PRODUCTION.toFixed(0)} kt</div><div className="sub">tungsten content, latest year</div><div><FreshnessNote product={SRC.supply.product} asOf={SRC.supply.asOf} /></div></div>
        <div className="tile"><h3>Largest producer</h3><div className="big">{pct(china)}</div><div className="sub">China’s share of mine supply</div><div><FreshnessNote product={SRC.supply.product} asOf={SRC.supply.asOf} /></div></div>
        <div className="tile"><h3>Top-three share</h3><div className="big">{pct(TOP3_SHARE)}</div><div className="sub">HHI {HHI.toLocaleString('en-GB')} (a lower bound; 10,000 = one supplier)</div><div><FreshnessNote product={SRC.supply.product} asOf={SRC.supply.asOf} /></div></div>
        <div className="tile"><h3>Price proxy <span className="badge b-neutral">trend only</span></h3><div className="big">EUR {last.toLocaleString('en-GB')}/t</div><div className="sub">{change >= 0 ? '+' : ''}{(change * 100).toFixed(0)}% over 12 months. EU import unit value, per tonne of product; not a benchmark price.</div><div><FreshnessNote product={SRC.price.product} asOf={SRC.price.asOf} /></div></div>
      </div>

      <section className="card" data-testid="reserve-years">
        <header><h2>Years of reserves by country, {RY.year}</h2><span className="badge b-ok" title="Real USGS figures served by the data supplier's country product (C-02)">Real data: C-02</span></header>
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th>Country</th><th>Reserves</th><th>Mine production, {RY.year}</th><th>Years of reserves</th></tr></thead>
            <tbody>
              {RY.rows.map((r) => (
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
      </section>

      <section className="card" data-testid="import-dependency">
        <header><h2>Import dependency, {productLabel(DEP.product)}, {DEP.year}</h2><span className="badge b-ok" title="Real 2025 figures worked out by the data supplier from UN Comtrade">Real data: C-03</span></header>
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th>Importer</th><th>Imports</th><th>Largest source</th><th>Share from it</th><th>Concentration (HHI)</th><th>Share with no named source</th></tr></thead>
            <tbody>
              {DEP.rows.map((r) => (
                <tr key={r.country}>
                  <td><Link to={`/market/country/${r.country}`}>{countryName(r.country)}</Link></td>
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
        <p className="muted small" style={{ marginBottom: 0 }}>{COMTRADE_NOTE} HHI is on the 0 to 10,000 scale (10,000 = one source). Dataset {DEP.meta.dataset_version}.</p>
      </section>

      <div className="grid two">
        <section className="card">
          <header><h2>Mine production by country</h2><span className="muted small">kt tungsten content</span></header>
          <Chart height={280} label={`Mine production by country in kilotonnes: ${SUPPLY.map((s) => `${s.country} ${s.productionKt}`).join(', ')}`} build={(t) => ({
            grid: { left: 110, right: 40, top: 8, bottom: 24 }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
            xAxis: { type: 'value', axisLabel: { color: t.muted }, splitLine: { lineStyle: { color: t.grid } } },
            yAxis: { type: 'category', inverse: true, data: SUPPLY.map((s) => s.country), ...axisStyle(t) },
            series: [{ type: 'bar', data: SUPPLY.map((s) => s.productionKt), itemStyle: { color: t.series[0], borderRadius: [0, 4, 4, 0] }, barMaxWidth: 20, label: { show: true, position: 'right', color: t.muted, formatter: '{c}' } }],
          })} />
          <SourceNote s={SRC.supply} feeds="C-02" />
        </section>
        <section className="card">
          <header><h2>Reserves by country</h2><span className="muted small">kt tungsten content, {TOTAL_RESERVES.toLocaleString('en-GB')} kt in total</span></header>
          <Chart height={280} label={`Reserves by country in kilotonnes: ${SUPPLY.map((s) => `${s.country} ${s.reservesKt}`).join(', ')}`} build={(t) => ({
            grid: { left: 110, right: 50, top: 8, bottom: 24 }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
            xAxis: { type: 'value', axisLabel: { color: t.muted }, splitLine: { lineStyle: { color: t.grid } } },
            yAxis: { type: 'category', inverse: true, data: SUPPLY.map((s) => s.country), ...axisStyle(t) },
            series: [{ type: 'bar', data: SUPPLY.map((s) => s.reservesKt), itemStyle: { color: t.series[2], borderRadius: [0, 4, 4, 0] }, barMaxWidth: 20, label: { show: true, position: 'right', color: t.muted, formatter: '{c}' } }],
          })} />
          <SourceNote s={SRC.supply} feeds="C-02" />
        </section>
      </div>

      <section className="card">
        <header><h2>Price proxy, 24 months <span className="badge b-neutral">trend only</span></h2><span className="muted small">{PRICE_UNIT}, monthly. Shows direction and volatility.</span></header>
        <Chart height={260} label={`Monthly price proxy from ${monthLabel(PRICES[0].month)} to ${monthLabel(PRICES[23].month)}, ${PRICES[0].eurPerT} to ${last} euro per tonne of product. Trend only, not a benchmark.`} build={(t) => ({
          grid: { left: 56, right: 16, top: 12, bottom: 28 }, tooltip: { trigger: 'axis', valueFormatter: (v: unknown) => `EUR ${Number(v).toLocaleString('en-GB')}/t` },
          xAxis: { type: 'category', data: PRICES.map((p) => monthLabel(p.month)), ...axisStyle(t) },
          yAxis: { type: 'value', scale: true, axisLabel: { color: t.muted, formatter: (v: number) => `${v / 1000}k` }, splitLine: { lineStyle: { color: t.grid } } },
          series: [{ type: 'line', data: PRICES.map((p) => p.eurPerT), smooth: true, showSymbol: false, lineStyle: { width: 2.5, color: t.series[0] }, areaStyle: { color: t.series[0], opacity: 0.08 } }],
        })} />
        <p className="small" style={{ marginBottom: 6 }}>APT benchmark price: <DataValue figure={{ value: null, unit: 'USD per tonne', state: 'not_licensed', displayClass: 'free' }} />. <span className="muted">The proxy is therefore not compared with any reference price.</span></p>
        <SourceNote s={SRC.price} feeds="C-04" />
      </section>

      <div className="grid two">
        <section className="card">
          <header><h2>Main trade flows</h2><span className="muted small">kt tungsten content, exporter to importer</span></header>
          <div className="table-wrap">
            <DataTable>
              <thead><tr><th>Exporter</th><th>Importer</th><th>Volume (kt)</th></tr></thead>
              <tbody>
                {FLOWS.map((f) => (
                  <tr key={`${f.from}-${f.to}`}><td>{f.from}</td><td>{f.to}</td>
                    <td><span className="bar"><i style={{ width: `${f.kt * 18}px` }} />{f.kt.toFixed(1)}</span></td></tr>
                ))}
              </tbody>
            </DataTable>
          </div>
          <SourceNote s={SRC.trade} feeds="C-03" />
        </section>

        <section className="card">
          <header><h2>Current risk by country</h2><span className="muted small">{showScores ? '1 = most favourable' : 'Ratings only: green, amber or red'}</span></header>
          {!showScores && <div className="notice info" role="note">The licence tier for displaying Credibl World Monitor scores to clients is not confirmed, so numeric scores are withheld for your role and only the ratings show. The delivery team (Data Steward, Platform Admin) sees the numbers. <Link to="/configuration">Display tier setting</Link> · <Link to="/sources">Licences</Link></div>}
          <div className="table-wrap">
            <DataTable className="rank">
              <thead><tr><th>Country</th>{RISK_COLS.map((c) => <th key={c}>{c}
                {c === 'Conflict' && <div><span className="badge b-neutral" title="Annual baseline: updated once a year, so it does not change between releases">Annual baseline</span></div>}
                {!RISK_COLUMN[c].available && <div><span className="badge b-neutral" title={`${RISK_COLUMN[c].note}: supplied by product ${RISK_COLUMN[c].product}, which is not delivered yet`}>Not available · {RISK_COLUMN[c].product}</span></div>}
              </th>)}<th>Overall</th></tr></thead>
              <tbody>
                {COUNTRY_RISK.map((c) => {
                  const o = countryOverall(c.scores)
                  return (
                    <tr key={c.country}>
                      <td>{c.country}</td>
                      {c.scores.map((v, i) => {
                        const col = RISK_COLS[i], def = RISK_COLUMN[col]
                        // the product is not delivered: say so and say which one will supply it
                        if (!def.available) return <td key={i} className="na" title={`${def.note}: not available until product ${def.product} is delivered`}><div style={{ padding: '8px 4px', textAlign: 'center' }}><span className="muted">Not available</span><div className="muted small">{def.product}</div></div></td>
                        if (v == null) return <td key={i} className="na" title={`${def.note}: the source has no figure for ${c.country}`}><div style={{ padding: '8px 4px', textAlign: 'center' }}><span className="muted">Not reported</span></div></td>
                        const r = ratingOf(v)
                        return <td key={i} className={`heat heat-${r}`} title={`${col}: ${r}`}><div style={{ padding: '8px 0', textAlign: 'center' }}><strong>{showScores ? v.toFixed(1) : r[0].toUpperCase() + r.slice(1)}</strong></div></td>
                      })}
                      <td>
                        <RagBadge rating={o.rating} score={showScores ? o.score : undefined} />
                        <div className="muted small">{o.withData} of {o.applicable} indicators{o.partial && o.withData > 0 && ' · partial indicators'}</div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </DataTable>
          </div>
          <p className="muted small">Conflict uses an annual baseline that changes once a year; each source shows its own as-of date and how far behind it usually is. Ownership exposure is not screened. Export, Tariff and Route show “not available” until their products (C-08, C-10, C-11) are delivered, and are left out of the overall rating, which is labelled partial. A figure the source does not have shows “not reported”, never 0 and never a good score.</p>
          <SourceNote s={SRC.risk} feeds="C-07 C-08 C-10 C-11" />
        </section>
      </div>

      <div className="row"><Link to="/suppliers" className="btn primary">Go to the supplier dashboard</Link><span className="muted small">Producers, refiners and projects behind these countries, with indicative ratings.</span></div>
    </div>
  )
}
