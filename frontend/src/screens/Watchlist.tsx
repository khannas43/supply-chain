import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { PageHead, formatTime } from '../components/ui'
import { SUPPLIERS, SUPPLIER_BY_ID } from '../prototype/data'
import { RepresentativeBadge } from '../prototype/parts'
import { FIELD_LABEL, acknowledge, snapOf, unwatch, useWatch, watch } from '../prototype/watch'

export function Watchlist() {
  const { user, can } = useAuth()
  const { watched, notices } = useWatch()
  const editor = can('watch.edit')
  const [add, setAdd] = useState('')
  const ids = Object.keys(watched)
  const choices = SUPPLIERS.filter((s) => !(s.id in watched))

  return (
    <div className="page">
      <PageHead title="Watchlist and notifications">
        Suppliers you want to hear about. Any change to a watched supplier shows here, and in the bell at the top right.
      </PageHead>
      <div className="row"><RepresentativeBadge /><span className="badge b-neutral">Phase 2 candidate</span><span className="muted small">Prototype: changes come from what you do in the app. A live Credibl feed would add its own changes in the build.</span></div>

      <section className="card">
        <header><h2>Notifications</h2><span className={notices.length ? 'badge b-warn' : 'muted small'}>{notices.length ? `${notices.length} unseen` : 'Nothing new'}</span></header>
        {notices.length === 0 ? (
          <div className="empty">{ids.length ? 'No change to a watched supplier since you last looked.' : 'You are not watching any supplier yet.'} To see one, watch a supplier, then load a quote on <Link to="/data">Data & quotes</Link>, record a qualification in <Link to="/master">Supplier master</Link> or change a rule on <Link to="/configuration">Configuration</Link>, and come back.</div>
        ) : (
          <div className="table-wrap">
            <DataTable>
              <thead><tr><th>Supplier</th><th>What changed</th><th>From</th><th>To</th><th><span className="sr-only">Mark as seen</span></th></tr></thead>
              <tbody>
                {notices.map((n) => (
                  <tr key={`${n.supplierId}-${n.field}`}>
                    <td><Link to={`/suppliers/${n.supplierId}`}>{n.supplier}</Link></td><td>{FIELD_LABEL[n.field]}</td>
                    <td className="small">{n.from}</td><td className="small"><strong>{n.to}</strong></td>
                    <td>{editor && <button className="btn" onClick={() => acknowledge(n.supplierId, user.name)} aria-label={`Mark the changes to ${n.supplier} as seen`}>Mark as seen</button>}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
      </section>

      <section className="card">
        <header><h2>Watched suppliers</h2><span className="muted small">{ids.length} watched</span></header>
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th>Supplier</th><th>Watching since</th><th>By</th><th>Headline</th><th>Qualification (APT)</th><th>Quote</th><th>Changes</th><th><span className="sr-only">Stop</span></th></tr></thead>
            <tbody>
              {ids.map((id) => {
                const s = SUPPLIER_BY_ID[id]
                const now = snapOf(s)
                const count = notices.filter((n) => n.supplierId === id).length
                return (
                  <tr key={id}>
                    <td><Link to={`/suppliers/${id}`}>{s.name}</Link><div className="muted small">{s.country}</div></td>
                    <td className="small">{formatTime(watched[id].since)}</td><td>{watched[id].by}</td>
                    <td>{now.headline}</td><td>{now.qualification}</td><td className="small">{now.quote}</td>
                    <td>{count ? <span className="badge b-warn">{count} unseen</span> : <span className="muted">None</span>}</td>
                    <td>{editor && <button className="btn" onClick={() => unwatch(id, user.name)} aria-label={`Stop watching ${s.name}`}>Stop watching</button>}</td>
                  </tr>
                )
              })}
              {!ids.length && <tr><td colSpan={8} className="empty">Nothing watched yet.</td></tr>}
            </tbody>
          </DataTable>
        </div>
        {editor ? (
          <div className="row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
            <div className="field"><label htmlFor="wl-add">Watch a supplier</label>
              <select id="wl-add" value={add} onChange={(e) => setAdd(e.target.value)}>
                <option value="">Choose a supplier…</option>{choices.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.country})</option>)}
              </select></div>
            <button className="btn primary" disabled={!add} onClick={() => { watch(add, user.name); setAdd('') }}>Watch</button>
          </div>
        ) : <p className="muted small">Your role can read the watchlist but not change it.</p>}
        <p className="muted small" style={{ marginBottom: 0 }}>A change is any difference in headline rating, sanctions or RMI status, qualification, quote, data completeness or supplier record since you last marked it as seen.</p>
      </section>
    </div>
  )
}
