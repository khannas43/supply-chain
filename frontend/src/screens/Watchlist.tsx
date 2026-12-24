import { useState } from 'react'
import { useC09 } from '../data/credibl/c09'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { PageHead, formatTime } from '../components/ui'
import { SUPPLIERS, SUPPLIER_BY_ID } from '../prototype/data'
import { RepresentativeBadge, SanctionsFlagChip } from '../prototype/parts'
import { FIELD_LABEL, acknowledge, isWatchedBy, snapOf, unwatch, useWatch, watch } from '../prototype/watch'
import { usePilot, watchersOf } from '../prototype/pilot'
import { ROLE_LABEL, type Role } from '../auth/roles'

export function Watchlist() {
  useC09() // C-09 loads after first paint; this screen follows it
  const { user, can } = useAuth()
  const { watched, notices } = useWatch()
  const pilot = usePilot()
  const editor = can('watch.edit')
  const [add, setAdd] = useState('')
  const ids = Object.keys(watched)
  const choices = SUPPLIERS.filter((s) => !(s.id in watched))

  return (
    <div className="page">
      <PageHead title="Watchlist and notifications">
        Suppliers you want to hear about. Any change to a watched supplier shows here, and in the bell at the top right.
      </PageHead>
      <div className="row"><RepresentativeBadge /><span className="muted small">Pilot: changes come from what you do in the app and from the labelled simulated event on Risk event and mitigation. A live source feed adds its own changes in the build. Notices are in-app only.</span></div>

      <section className="card">
        <header><h2>Notifications</h2><span className={notices.length ? 'badge b-warn' : 'muted small'}>{notices.length ? `${notices.length} unseen` : 'Nothing new'}</span></header>
        {notices.length === 0 ? (
          <div className="empty">{ids.length ? 'No change to a watched supplier since you last looked.' : 'You are not watching any supplier yet.'} To see one, watch a supplier, then load a quote on <Link to="/data">Data & quotes</Link>, record a qualification in <Link to="/master">Supplier master</Link> or change a rule on <Link to="/configuration">Configuration</Link>, and come back.</div>
        ) : (
          <div className="table-wrap">
            <DataTable>
              <thead><tr><th>Supplier</th><th>What changed</th><th>From</th><th>To</th><th>Source</th><th>Seen</th><th><span className="sr-only">Mark as seen</span></th></tr></thead>
              <tbody>
                {notices.map((n) => (
                  <tr key={`${n.supplierId}-${n.field}`}>
                    <td><Link to={`/suppliers/${n.supplierId}`}>{n.supplier}</Link></td><td>{FIELD_LABEL[n.field]}</td>
                    <td className="small">{n.from}</td><td className="small"><strong>{n.to}</strong></td><td className="small">{n.source}</td><td className="small">{n.observedAt ? formatTime(n.observedAt) : 'Just now'}</td>
                    <td>{editor && <button className="btn" onClick={() => acknowledge(n.supplierId, user.name)} aria-label={`Mark the changes to ${n.supplier} as seen`}>Mark as seen</button>}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
      </section>

      <section className="card" data-testid="change-log">
        <header><h2>Changes recorded</h2><span className="muted small">{pilot.changes.length} so far, each with its source and the time it was first seen</span></header>
        {pilot.changes.length === 0 ? <div className="empty">No change has been recorded yet.</div> : (
          <div className="table-wrap"><DataTable>
            <thead><tr><th>Supplier</th><th>What changed</th><th>From</th><th>To</th><th>Source</th><th>First seen</th></tr></thead>
            <tbody>{pilot.changes.map((c) => (
              <tr key={c.event_id}><td>{c.supplier}</td><td>{c.field_label}</td><td className="small">{c.from}</td><td className="small">{c.to}</td><td className="small">{c.source}</td><td className="small">{formatTime(c.observed_at)}</td></tr>
            ))}</tbody>
          </DataTable></div>
        )}
        <p className="muted small" style={{ marginBottom: 0 }}>Each change has a stable identity (supplier, field, old value, new value); seeing the same change again does not create a second record.</p>
      </section>

      <section className="card" data-testid="delivery-log">
        <header><h2>Delivery of notifications</h2><span className="muted small">In-app only in the pilot</span></header>
        {pilot.notifications.length === 0 ? <div className="empty">Nothing has been sent yet.</div> : (
          <div className="table-wrap"><DataTable>
            <thead><tr><th>Recipient</th><th>Event</th><th>Why</th><th>Delivery</th><th>Checked</th></tr></thead>
            <tbody>{pilot.notifications.map((n) => (
              <tr key={n.notification_id} data-testid="delivery-row">
                <td>{n.recipient}{n.recipient_role && <div className="muted small">{ROLE_LABEL[n.recipient_role as Role] ?? n.recipient_role}</div>}</td>
                <td>{n.simulated && <span className="badge b-sim" title="This notice is about a simulated event">Simulated</span>} {n.title}</td>
                <td className="small">{n.reason === 'decision_owner' ? 'Owner of the original decision' : 'Watching the supplier'}</td>
                <td>{n.delivery === 'Delivered in-app' ? <span className="badge b-ok">{n.delivery}</span> : <span className="badge b-warn" title={n.check}>{n.delivery}</span>}</td>
                <td className="small">{formatTime(n.checked_at)}<div className="muted">{n.check}</div></td>
              </tr>
            ))}</tbody>
          </DataTable></div>
        )}
        <p className="muted small" style={{ marginBottom: 0 }}>Role, customer, commodity scope and account state are checked again at the moment of delivery. A person without current entitlement is sent nothing, and the row says so.</p>
      </section>

      <section className="card">
        <header><h2>Watched suppliers</h2><span className="muted small">{ids.length} watched</span></header>
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th>Supplier</th><th>Watching since</th><th>By</th><th>Headline</th><th>Qualification (APT)</th><th>Quote</th><th>Watched by</th><th>Changes</th><th><span className="sr-only">Stop</span></th></tr></thead>
            <tbody>
              {ids.map((id) => {
                const s = SUPPLIER_BY_ID[id]
                const now = snapOf(s)
                const count = notices.filter((n) => n.supplierId === id).length
                return (
                  <tr key={id}>
                    <td><Link to={`/suppliers/${id}`}>{s.name}</Link><div className="muted small">{s.country}</div><SanctionsFlagChip s={s} /></td>
                    <td className="small">{formatTime(watched[id].since)}</td><td>{watched[id].by}</td>
                    <td>{now.headline}</td><td>{now.qualification}</td><td className="small">{now.quote}</td>
                    <td className="small" data-testid={`watchers-${id}`}>{watchersOf(id).length ? watchersOf(id).map((w) => w.user).join(', ') : <span className="muted">Team watch (no named follower)</span>}</td>
                    <td>{count ? <span className="badge b-warn">{count} unseen</span> : <span className="muted">None</span>}</td>
                    <td>{editor && (isWatchedBy(id, user.name)
                      ? <button className="btn" onClick={() => unwatch(id, user.name)} aria-label={`Stop watching ${s.name}`}>Stop watching</button>
                      : <button className="btn" onClick={() => watch(id, user.name)} aria-label={`Follow ${s.name}`}>Follow</button>)}</td>
                  </tr>
                )
              })}
              {!ids.length && <tr><td colSpan={9} className="empty">Nothing watched yet.</td></tr>}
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
        <p className="muted small" style={{ marginBottom: 0 }} data-testid="watch-definition">A change is any difference in headline rating, sanctions or RMI status, qualification, quote, data completeness or supplier record since you last marked it as seen.</p>
      </section>
    </div>
  )
}
