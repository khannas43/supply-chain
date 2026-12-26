import { Fold } from '../components/Fold'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { DataTable } from '../components/DataTable'
import { FigureLine } from '../components/FigureLine'
import { CorrectionNote } from '../components/SourceEditions'
import { PageHead } from '../components/ui'
import { reserveYearsFor, reserveYears } from '../data/credibl/supply'
import { COMTRADE_NOTE, countryName, dependencyFor, dependencyProductsFor, importDependency, partnerIndex, partnersFor, productLabel, useDependencies, usePartners } from '../data/credibl/trade'
import { crediblBadge, crediblWord } from '../data/credibl/store'
import { missingText } from '../data/credibl/envelope'
import { toFigure } from '../data/credibl/adapt'
import { showFigure } from '../data/figure'

// Country view: one country's figures from the data supplier's products, each with its source. Real data: C-02 supply (USGS) and C-03 trade
// (derived from UN Comtrade). A country a product does not cover says so; nothing is filled in.
export function Country() {
  const { code: raw = '' } = useParams()
  const code = raw.toUpperCase()
  const ry = reserveYears()
  const supply = reserveYearsFor(code)
  useDependencies()
  const products = dependencyProductsFor(code)
  const [picked, setPicked] = useState('')
  const product = products.includes(picked) ? picked : products[0] ?? 'apt'
  const dep = dependencyFor(code, product)
  usePartners([code])
  const lists = partnersFor(code)
  const dependency = importDependency(product)
  if (!supply && !dep && !partnerIndex().some((r) => r.country === code)) {
    return (
      <div className="page">
        <PageHead title="Country view">No record for this country in the data supplier’s supply or trade products.</PageHead>
        <div className="empty">Nothing is shown rather than a guess. <Link to="/market">Back to Market overview</Link></div>
      </div>
    )
  }
  return (
    <div className="page">
      <PageHead title={supply?.name ?? countryName(code)}>Supply and trade figures for this country from the data supplier. {crediblBadge('C-02')} (USGS) and C-03 (derived from UN Comtrade).</PageHead>
      <div className="row small"><Link to="/market">Back to Market overview</Link></div>

      <Fold id="country-reserve-years" data-testid="country-reserve-years">
        <header><h2>Years of reserves</h2><span className="muted small">{ry.year}</span></header>
        {supply ? (
          <>
            <DataTable>
              <thead><tr><th data-info="figure">Figure</th><th data-info="figureValue">Value</th></tr></thead>
              <tbody>
                <tr><td>Reserves</td><td><FigureLine f={supply.reserves} label="reserves" /></td></tr>
                <tr><td>Mine production, {supply.year}</td><td><FigureLine f={supply.production} label="production" /></td></tr>
                <tr><td>Years of reserves</td><td><FigureLine f={supply.yearsLeft} label="years-left" /></td></tr>
              </tbody>
            </DataTable>
            <p className="muted small" style={{ marginBottom: 0 }}>Years of reserves is the reserves divided by the mine production for {supply.year}, worked out by the data supplier. It assumes production stays at that level and takes no account of new finds or of recycling.</p>
            {supply.note && <p className="small">USGS note (copied from the source, shown as plain text): {supply.note}</p>}
          </>
        ) : <div className="empty">No C-02 supply record for this country.</div>}
        <CorrectionNote code={code} />
      </Fold>

      <Fold id="country-dependency" data-testid="country-dependency">
        <header><h2>Import dependency, {productLabel(dependency.product)}</h2><span className="muted small">{dependency.year}</span></header>
        {products.length > 1 && (
          <div className="row" style={{ marginBottom: 6 }}>
            <label htmlFor="f-dep-product" className="small">Product</label>
            <select id="f-dep-product" value={product} onChange={(e) => setPicked(e.target.value)}>{products.map((p) => <option key={p} value={p}>{productLabel(p)}</option>)}</select>
          </div>
        )}
        {dep ? (
          <DataTable>
            <thead><tr><th data-info="figure">Figure</th><th data-info="figureValue">Value</th></tr></thead>
            <tbody>
              <tr><td>Imports</td><td><FigureLine f={dep.imports_t} label="imports" /></td></tr>
              <tr><td>Largest source</td><td>{dep.top_source ? <strong>{countryName(dep.top_source)}</strong> : <span className="muted">Not named: the country withheld its sources</span>}</td></tr>
              <tr><td>Share from the largest source</td><td><FigureLine f={dep.top_share} label="top-share" /></td></tr>
              <tr><td>Source concentration (HHI)</td><td><FigureLine f={dep.source_hhi} label="hhi" /></td></tr>
              <tr><td>Share with no named source</td><td><FigureLine f={dep.withheld_share} label="withheld" /></td></tr>
            </tbody>
          </DataTable>
        ) : <div className="empty">{dependency.reason ? missingText(dependency.reason) : `No C-03 import-dependency figure for this country in ${crediblWord('C-03') === 'Sample' ? 'the sample' : "Credibl's answer"}.`}</div>}
        <p className="muted small" style={{ marginBottom: 0 }}>{COMTRADE_NOTE}</p>
      </Fold>

      {lists.map((l) => (
        <Fold id={`partners:${l.direction}-${l.product}`} key={`${l.direction}-${l.product}`} data-testid="country-partners">
          <header><h2>{l.direction === 'imports' ? 'Imports' : 'Exports'} of {productLabel(l.product)} by partner</h2><span className="muted small">{l.year} · total {showFigure(toFigure(l.total)).text}</span></header>
          <div className="small" style={{ marginBottom: 8 }}>Total: <FigureLine f={l.total} compact /></div>
          <div className="table-wrap">
            <DataTable>
              <thead><tr><th data-info="rank">#</th><th data-info="exporter">Partner</th><th data-info="tonnes">Tonnes W</th><th data-info="share">Share</th></tr></thead>
              <tbody>
                {l.rows.map((r) => (
                  <tr key={`${r.partner ?? r.name}`}>
                    <td>{r.rank ?? <span className="muted">–</span>}</td>
                    <td>{r.name}{r.partner == null && <div className="muted small">{r.withheld ? 'The partner was withheld' : 'No single country code'}</div>}</td>
                    <td><FigureLine f={r.tungsten_t} compact /></td>
                    <td><FigureLine f={r.share} compact /></td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
          <p className="muted small" style={{ marginBottom: 0 }}>{COMTRADE_NOTE} Tonnes of tungsten use the C-01 content figures; concentrate tonnes are approximate.</p>
        </Fold>
      ))}
    </div>
  )
}
