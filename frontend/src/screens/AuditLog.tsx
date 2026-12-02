import { useMemo, useState } from 'react'
import { DataTable } from '../components/DataTable'
import { PageHead, formatTime } from '../components/ui'
import { AREAS, useAuditRows } from '../prototype/audit'
import { RepresentativeBadge } from '../prototype/parts'

export function AuditLog() {
  const all = useAuditRows()
  const [area, setArea] = useState('any')
  const [who, setWho] = useState('')
  const [text, setText] = useState('')

  const rows = useMemo(() => all.filter((r) =>
    (area === 'any' || r.area === area)
    && (!who.trim() || r.by.toLowerCase().includes(who.trim().toLowerCase()))
    && (!text.trim() || `${r.action} ${r.detail}`.toLowerCase().includes(text.trim().toLowerCase()))), [all, area, who, text])
  const people = new Set(all.map((r) => r.by)).size

  return (
    <div className="page">
      <PageHead title="Audit log">
        Who changed what and when, across settings, quotes, decisions, packs and access. Records cannot be edited here.
      </PageHead>
      <div className="row"><RepresentativeBadge /><span className="muted small">Prototype: the records are kept in this browser. In the build they move to a table that rejects edits and deletes.</span></div>

      <div className="grid tiles">
        <div className="tile"><h3>Events recorded</h3><div className="big">{all.length}</div><div className="sub">across {new Set(all.map((r) => r.area)).size} {new Set(all.map((r) => r.area)).size === 1 ? 'area' : 'areas'}</div></div>
        <div className="tile"><h3>People</h3><div className="big">{people}</div><div className="sub">named on at least one event</div></div>
        <div className="tile"><h3>Showing</h3><div className="big">{rows.length}</div><div className="sub">after the filters below</div></div>
      </div>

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
          <DataTable>
            <thead><tr><th>When</th><th>Who</th><th>Area</th><th>What changed</th><th>Detail</th></tr></thead>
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
