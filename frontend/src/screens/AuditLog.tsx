import { Fold } from '../components/Fold'
import { InfoTip } from '../components/InfoTip'
import { useMemo, useState } from 'react'
import { DataTable } from '../components/DataTable'
import { formatTime } from '../components/ui'
import { useAuth } from '../auth/AuthContext'
import { reportWriteError } from '../prototype/net'
import { AREAS, auditCsv, isTampered, simulateEdit, undoSimulatedEdit, useAuditReady, useAuditRows, useIntegrity, verifyChain, type Integrity } from '../prototype/audit'

export function AuditLog() {
  const all = useAuditRows()
  const ready = useAuditReady()
  const { can } = useAuth()
  const demoTamper = import.meta.env.VITE_DEMO_TAMPER === '1' && can('feed.simulate')
  const chain = useIntegrity()
  const [checked, setChecked] = useState<Integrity | null>(null)
  const [area, setArea] = useState('any')
  const [who, setWho] = useState('')
  const [text, setText] = useState('')

  const rows = useMemo(() => all.filter((r) =>
    (area === 'any' || r.area === area)
    && (!who.trim() || r.by.toLowerCase().includes(who.trim().toLowerCase()))
    && (!text.trim() || `${r.action} ${r.detail}`.toLowerCase().includes(text.trim().toLowerCase()))), [all, area, who, text])
  const people = new Set(all.map((r) => r.by)).size
  const hasFilters = area !== 'any' || Boolean(who.trim()) || Boolean(text.trim())
  const exportShown = () => {
    const blob = new Blob([auditCsv(rows)], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'audit-log.csv'
    a.click()
  }
  // The heading waits until an event aborted by the previous navigation has been written, so the log the
  // test reads is the log the server has.
  // the log arrives from the server after the page opens; a blank page tells the person nothing
  if (!ready) return <div className="page"><div className="card empty" role="status" data-testid="store-loading" data-store="audit">Loading the audit log…</div></div>

  return (
    <div className="page audit-page">
      <div className="page-head access-page-head">
        <span className="access-page-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3" />
            <rect x="9" y="3" width="6" height="4" rx="1" />
            <path d="M8 11h8M8 15h8M8 19h4" />
          </svg>
        </span>
        <div className="access-page-heading">
          <h1>Audit Log <InfoTip id="auditHeading" /></h1>
          <p>Who changed what and when. Nothing can be edited or deleted, and any other change is detected.</p>
        </div>
      </div>

      <div className="grid tiles audit-stats">
        <div className="tile audit-stat"><div className="audit-stat-copy"><h3>Events recorded <InfoTip id="tEvents" /></h3><div className="sub">across {new Set(all.map((r) => r.area)).size} {new Set(all.map((r) => r.area)).size === 1 ? 'area' : 'areas'}</div></div><div className="big">{all.length}</div></div>
        <div className="tile audit-stat"><div className="audit-stat-copy"><h3>People <InfoTip id="tPeople" /></h3><div className="sub">named on at least one event</div></div><div className="big">{people}</div></div>
        <div className="tile audit-stat"><div className="audit-stat-copy"><h3>Integrity <InfoTip id="tIntegrity" /></h3><div className="sub">{(checked ?? chain).ok ? `${(checked ?? chain).checked} events chained` : `breaks at one event`}</div></div><div className="big">{(checked ?? chain).ok ? 'Intact' : 'Broken'}</div></div>
        <div className="tile audit-stat"><div className="audit-stat-copy"><h3>Showing <InfoTip id="tShowing" /></h3><div className="sub">after the filters below</div></div><div className="big">{rows.length}</div></div>
      </div>

      <Fold id="tamper" className="audit-integrity-card" state={(checked ?? chain).ok ? 'Intact' : 'Broken'}>
        <header className="audit-integrity-header">
          <div className="audit-section-heading">
            <span className="access-section-icon audit-integrity-icon" aria-hidden="true">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" />
              </svg>
            </span>
            <div className="audit-integrity-heading">
              <h2>Tamper evidence <InfoTip id="secTamper" /></h2>
              <span className="muted small">Check that no audit event has been altered or removed</span>
            </div>
          </div>
        </header>
        <p className="muted small audit-integrity-copy">Each event&apos;s SHA-256 seal links its content to the event before it. Verify the log checks the chain and identifies the first mismatch if a record has changed or is missing. This detects tampering; it does not prevent it.</p>
        <div className="row audit-integrity-actions">
          <button className="btn primary" onClick={() => { verifyChain().then(setChecked).catch(reportWriteError) }}>Verify the log</button>
          {demoTamper && (isTampered()
            ? <button className="btn" onClick={() => { void undoSimulatedEdit().then(() => setChecked(null)) }}>Undo the simulated edit</button>
            : <button className="btn" onClick={() => { void simulateEdit().then(() => setChecked(null)) }}>Demonstrate: edit a record outside the app</button>)}
        </div>
        {checked && (checked.ok
          ? <p className="audit-integrity-result is-intact small" role="status">Verified: all {checked.checked} events match their seals, in order. Nothing has been changed or removed.</p>
          : <p className="audit-integrity-result is-broken small" role="alert">The chain is broken after {checked.checked} events: the event recorded {checked.brokenAt?.slice(0, 19).replace('T', ' ')} {checked.reason}.</p>)}
      </Fold>

      <section className="card audit-table-card" aria-labelledby="audit-events-title">
        <header className="audit-table-header">
          <div className="audit-section-heading">
            <span className="access-section-icon" aria-hidden="true">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" />
              </svg>
            </span>
            <h2 id="audit-events-title">Audit events</h2>
          </div>
          <span className="badge b-neutral" role="status">Showing {rows.length} of {all.length}</span>
        </header>
        <div className="table-filters audit-filter-toolbar" role="search" aria-label="Filter audit events">
          <div className="field audit-filter-field"><label htmlFor="au-area">Area</label>
            <select id="au-area" value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="any">Any</option>{AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select></div>
          <div className="field audit-filter-field"><label htmlFor="au-who">Who</label><input id="au-who" type="search" value={who} onChange={(e) => setWho(e.target.value)} placeholder="Filter by person" /></div>
          <div className="field audit-filter-field"><label htmlFor="au-text">What changed</label><input id="au-text" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Filter actions or details" /></div>
          <div className="audit-filter-actions">
            <button type="button" className="btn table-filter-clear" disabled={!hasFilters} onClick={() => { setArea('any'); setWho(''); setText('') }}>Reset filters</button>
            <button type="button" className="btn primary" onClick={exportShown}>Export shown (CSV)</button>
          </div>
        </div>
        <div className="table-wrap">
          <DataTable className="audit-events-table" aria-label="Audit events" noFilterBar hidePagerUpTo={0} fixedPageSize={10} pagerPosition="top">
            <thead><tr><th>When</th><th data-filter>Who</th><th data-info="auditArea" data-filter>Area</th><th data-info="whatChanged">What changed</th><th>Detail</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}><td className="small">{formatTime(r.at)}</td><td>{r.by}</td><td><span className="badge b-neutral">{r.area}</span></td><td>{r.action}</td><td className="small">{r.detail || <span className="muted">–</span>}</td></tr>
              ))}
            </tbody>
          </DataTable>
          {!rows.length && <p className="audit-empty-state" role="status">No events match these filters.</p>}
        </div>
      </section>
    </div>
  )
}
