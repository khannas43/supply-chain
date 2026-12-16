import { Link, useParams } from 'react-router-dom'
import { DataTable } from '../components/DataTable'
import { FigureLine } from '../components/FigureLine'
import { PageHead } from '../components/ui'
import { reserveYearsFor, reserveYears } from '../data/credibl/supply'

// Country view: one country's supply figures from the supplier's country product (C-02). Real USGS figures. Later items add partners, editions and risk.
export function Country() {
  const { code = '' } = useParams()
  const ry = reserveYears()
  const row = reserveYearsFor(code.toUpperCase())
  if (!row) {
    return (
      <div className="page">
        <PageHead title="Country view">No supply record for this country in the data supplier’s country product.</PageHead>
        <div className="empty">Nothing is shown rather than a guess. <Link to="/market">Back to Market overview</Link></div>
      </div>
    )
  }
  return (
    <div className="page">
      <PageHead title={row.name}>Mine production, reserves and years of reserves for {ry.year}. Real USGS figures served by the data supplier’s country product (C-02).</PageHead>
      <div className="row small"><Link to="/market">Back to Market overview</Link></div>
      <section className="card" data-testid="country-reserve-years">
        <header><h2>Years of reserves</h2><span className="muted small">{ry.year}</span></header>
        <DataTable>
          <thead><tr><th>Figure</th><th>Value</th></tr></thead>
          <tbody>
            <tr><td>Reserves</td><td><FigureLine f={row.reserves} label="reserves" /></td></tr>
            <tr><td>Mine production, {row.year}</td><td><FigureLine f={row.production} label="production" /></td></tr>
            <tr><td>Years of reserves</td><td><FigureLine f={row.yearsLeft} label="years-left" /></td></tr>
          </tbody>
        </DataTable>
        <p className="muted small" style={{ marginBottom: 0 }}>Years of reserves is the reserves divided by the mine production for {row.year}, worked out by the data supplier. It assumes production stays at that level and takes no account of new finds or of recycling.</p>
        {row.note && <p className="small">USGS note (copied from the source, shown as plain text): {row.note}</p>}
      </section>
    </div>
  )
}
