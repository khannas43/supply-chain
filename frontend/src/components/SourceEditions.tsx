import { Link } from 'react-router-dom'
import { DataTable } from './DataTable'
import { FigureLine } from './FigureLine'
import { corrections, editions } from '../data/credibl/editions'
import { shortChecksum } from '../data/credibl/versions'
import { fmtDate } from '../prototype/data'
import { crediblBadge } from '../data/credibl/store'

const years = (y: number[]) => (y.length ? (y.length === 1 ? String(y[0]) : `${y[0]} to ${y[y.length - 1]}`) : 'None')
const kt = (v: string | null) => (v == null ? 'Not reported' : `${Number(v).toLocaleString('en-GB')} t W`)

/** The USGS editions the supplier holds, the one in use marked, and the figures a newer edition replaced. REAL: C-02 editions and the 2021 country list. */
export function SourceEditions() {
  const ed = editions()
  const co = corrections()
  return (
    <section className="card" data-testid="source-editions">
      <header><h2>Source editions and corrections</h2><span className="badge b-ok" title="The editions list and the 2021 country list (C-02)">{crediblBadge('C-02')}</span></header>
      <div className="table-wrap">
        <DataTable>
          <thead><tr><th>Edition</th><th>Covers years</th><th>Released</th><th>Loaded</th><th>Corrections</th><th>Checksum</th><th>Status</th></tr></thead>
          <tbody>
            {ed.rows.map((r) => (
              <tr key={r.edition} data-testid={`edition-${r.edition}`}>
                <td><strong>{r.edition}</strong></td>
                <td>{years(r.coversYears)}</td>
                <td>{fmtDate(r.releasedOn)}</td>
                <td>{fmtDate(r.loadedOn)}</td>
                <td>{r.corrections}</td>
                <td><code title={r.checksum}>{shortChecksum(r.checksum)}</code><details className="figure-details"><summary>Details</summary><span className="muted small figure-details-body">{r.checksum}</span></details></td>
                <td>{r.edition === ed.inUse ? <span className="badge b-ok">In use</span> : <span className="badge b-neutral">Superseded</span>}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </div>
      <p className="muted small">Each year’s figures come from the newest edition that reports that year. An edition lists how many figures it corrected, not which ones; the figures below are the ones the supplier marks as replaced.</p>
      <h3 style={{ fontSize: 14, margin: '12px 0 4px' }}>Figures replaced by a newer edition, mine production {co.year}</h3>
      <div className="table-wrap">
        <DataTable>
          <thead><tr><th>Country</th><th>Earlier edition said</th><th>Now</th></tr></thead>
          <tbody>
            {co.rows.map((r) => (
              <tr key={r.code ?? r.name} data-testid={`correction-${r.code ?? 'other'}`}>
                <td>{r.code ? <Link to={`/market/country/${r.code}`}>{r.name}</Link> : r.name}</td>
                <td>{kt(r.was.value)} <span className="muted small">({r.was.edition})</span></td>
                <td><FigureLine f={r.now} /></td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </div>
    </section>
  )
}

/** A correction note for one country, or nothing: shown on the country view. */
export function CorrectionNote({ code }: { code: string }) {
  const c = corrections()
  const r = c.rows.find((x) => x.code === code)
  if (!r) return null
  return (
    <p className="notice info" role="note" data-testid="correction-note">
      Corrected: for {r.year}, {r.was.edition} said {kt(r.was.value)} mined; a newer edition replaced it with {r.now.value == null ? 'no figure' : kt(r.now.value)} ({r.now.source?.release ?? 'a later edition'}).
    </p>
  )
}
