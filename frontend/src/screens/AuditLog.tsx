import { Fold } from '../components/Fold'
import { InfoTip } from '../components/InfoTip'
import { useMemo, useState } from 'react'
import { DataTable } from '../components/DataTable'
import { DataStrip } from '../components/DataStrip'
import { PageHead, formatTime } from '../components/ui'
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
  // The heading waits until an event aborted by the previous navigation has been written, so the log the
  // test reads is the log the server has.
  // the log arrives from the server after the page opens; a blank page tells the person nothing
  if (!ready) return <div className="page"><div className="card empty" role="status" data-testid="store-loading" data-store="audit">Loading the audit log…</div></div>

  return (
    <div className="page">
      <PageHead title="Audit log">
        Who changed what and when. Nothing can be edited or deleted, and any other change is detected.
      </PageHead>
      <DataStrip >Records are kept on the server in a table that rejects edits and deletes, each sealed to the one before with SHA-256. The demo build keeps them in the browser.</DataStrip>

      <div className="grid tiles">
        <div className="tile"><h3>Events recorded <InfoTip id="tEvents" /></h3><div className="big">{all.length}</div><div className="sub">across {new Set(all.map((r) => r.area)).size} {new Set(all.map((r) => r.area)).size === 1 ? 'area' : 'areas'}</div></div>
        <div className="tile"><h3>People <InfoTip id="tPeople" /></h3><div className="big">{people}</div><div className="sub">named on at least one event</div></div>
        <div className="tile"><h3>Integrity <InfoTip id="tIntegrity" /></h3><div className="big">{(checked ?? chain).ok ? 'Intact' : 'Broken'}</div><div className="sub">{(checked ?? chain).ok ? `${(checked ?? chain).checked} events chained` : `breaks at one event`}</div></div>
        <div className="tile"><h3>Showing <InfoTip id="tShowing" /></h3><div className="big">{rows.length}</div><div className="sub">after the filters below</div></div>
      </div>

      <Fold id="tamper">
        <header><h2>Tamper evidence <InfoTip id="secTamper" /></h2><span className="muted small">Each event is sealed with the one before it</span></header>
        <p className="muted small" style={{ marginTop: 0 }}>The app has no way to edit or delete an event, and every event carries a seal built from its own content and the event before it. If a record were changed or removed some other way, Verify shows the first event that no longer matches.</p>
        <div className="row">
          <button className="btn primary" onClick={() => { verifyChain().then(setChecked).catch(reportWriteError) }}>Verify the log</button>
          <button className="btn" onClick={() => {
            const blob = new Blob([auditCsv(rows)], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'audit-log.csv'; a.click()
          }}>Export what is shown (CSV)</button>
          {demoTamper && (isTampered()
            ? <button className="btn" onClick={() => { void undoSimulatedEdit().then(() => setChecked(null)) }}>Undo the simulated edit</button>
            : <button className="btn" onClick={() => { void simulateEdit().then(() => setChecked(null)) }}>Demonstrate: edit a record outside the app</button>)}
        </div>
        {checked && (checked.ok
          ? <p className="ok-text small" role="status" style={{ margin: '8px 0 0' }}>Verified: all {checked.checked} events match their seals, in order. Nothing has been changed or removed.</p>
          : <p className="bad-text small" role="alert" style={{ margin: '8px 0 0' }}>The chain is broken after {checked.checked} events: the event recorded {checked.brokenAt?.slice(0, 19).replace('T', ' ')} {checked.reason}.</p>)}
      </Fold>

      <section className="card">
        <div className="filters">
          <div className="field"><label htmlFor="au-area">Area</label>
            <select id="au-area" value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="any">Any</option>{AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select></div>
          <div className="field"><label htmlFor="au-who">Who</label><input id="au-who" value={who} onChange={(e) => setWho(e.target.value)} placeholder="Name contains" /></div>
          <div className="field"><label htmlFor="au-text">What changed</label><input id="au-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Text contains" /></div>
          <div className="field"><label>&nbsp;</label><button className="btn" onClick={() => { setArea('any'); setWho(''); setText('') }}>Reset filters</button></div>
        </div>
        <div className="table-wrap">
          <DataTable noFilterBar>
            <thead><tr><th>When</th><th data-filter>Who</th><th data-info="auditArea" data-filter>Area</th><th data-info="whatChanged">What changed</th><th>Detail</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}><td className="small">{formatTime(r.at)}</td><td>{r.by}</td><td><span className="badge b-neutral">{r.area}</span></td><td>{r.action}</td><td className="small">{r.detail || <span className="muted">–</span>}</td></tr>
              ))}
              {!rows.length && <tr><td colSpan={5} className="empty">No events match these filters.</td></tr>}
            </tbody>
          </DataTable>
        </div>
      </section>
    </div>
  )
}
