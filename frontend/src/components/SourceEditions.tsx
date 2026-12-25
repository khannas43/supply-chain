import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Fold } from './Fold'
import { DataTable } from './DataTable'
import { FigureLine } from './FigureLine'
import { corrections, editions, revisionYears } from '../data/credibl/editions'
import { shortChecksum } from '../data/credibl/versions'
import { fmtDate } from '../prototype/data'
import { crediblBadge } from '../data/credibl/store'

const years = (y: number[]) => (y.length ? (y.length === 1 ? String(y[0]) : `${y[0]} to ${y[y.length - 1]}`) : 'None')
const kt = (v: string | null) => (v == null ? 'Not reported' : `${Number(v).toLocaleString('en-GB')} t W`)

/** The USGS editions the supplier holds, the one in use marked, and the figures a newer edition replaced. REAL: C-02 editions and the 2021 country list. */
export function SourceEditions() {
  const ed = editions()
  const years_ = revisionYears()
  const [year, setYear] = useState(years_[0])
  const [q, setQ] = useState('')
  const co = corrections(year)
  const rows = co.rows.filter((r) => r.name.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <Fold id="source-editions" data-testid="source-editions">
      <header><h2>Source editions and corrections</h2><span className="badge b-ok" title="The editions list and the 2021 country list (C-02)">{crediblBadge('C-02')}</span></header>
      <div className="table-wrap">
        <DataTable noFilterBar>
          <thead><tr><th data-info="edition">Edition</th><th data-info="covers">Covers years</th><th data-info="released">Released</th><th data-info="loaded">Loaded</th><th data-info="corrections">Corrections</th><th data-info="checksum">Checksum</th><th data-info="editionStatus" data-filter>Status</th></tr></thead>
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
      <h3 style={{ fontSize: 14, margin: '12px 0 4px' }}>Past figures revised by USGS</h3>
      <p className="muted small">USGS revises past years in each new edition. This shows what the earlier edition said and what the newer one says.</p>
      <div className="row" style={{ marginBottom: 6 }}>
        <label htmlFor="f-rev-year" className="small">Year</label>
        <select id="f-rev-year" value={co.year} onChange={(e) => setYear(Number(e.target.value))}>{years_.map((y) => <option key={y} value={y}>{y}</option>)}</select>
        <label htmlFor="f-rev-country" className="small">Country</label>
        <input id="f-rev-country" type="search" value={q} placeholder="Search a country" onChange={(e) => setQ(e.target.value)} />
      </div>
      {co.rows.length === 0 && <p className="muted" data-testid="revision-none">No mine production figure for {co.year} was revised.</p>}
      {co.rows.length > 0 && rows.length === 0 && <p className="muted">No revised figure for that country in {co.year}.</p>}
      <div className="table-wrap" hidden={rows.length === 0}>
        <DataTable noFilterBar>
          <thead><tr><th data-info="country" data-filter>Country</th><th data-info="earlier">Earlier edition said</th><th data-info="now">Now</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.code ?? r.name} data-testid={`correction-${r.code ?? 'other'}`}>
                <td>{r.code ? <Link to={`/market/country/${r.code}`}>{r.name}</Link> : r.name}</td>
                <td>{kt(r.was.value)} <span className="muted small">({r.was.edition})</span></td>
                <td><FigureLine f={r.now} /></td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </div>
    </Fold>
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
