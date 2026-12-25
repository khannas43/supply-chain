import { Fold } from '../components/Fold'
import { useState, type ReactNode } from 'react'
import { useC09 } from '../data/credibl/c09'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { DataStrip } from '../components/DataStrip'
import { PageHead, formatTime } from '../components/ui'
import { SUPPLIERS, SUPPLIER_BY_ID } from '../prototype/data'
import { SanctionsFlagChip } from '../prototype/parts'
import { FIELD_LABEL, acknowledge, isWatchedBy, producerValues, snapOf, unwatch, useWatch, watch, watchedCountry, watchedName } from '../prototype/watch'
import { countryLabel, crediblProducers, ensureProducers, isCrediblProducer } from '../data/credibl/producers'
import { usePilot, watchersOf } from '../prototype/pilot'
import { ROLE_LABEL, type Role } from '../auth/roles'

/** A section with nothing in it is one line, not a card. */
function Line({ testid, title, children }: { testid: string; title: string; children: ReactNode }) {
  return <p className="small" data-testid={testid} style={{ margin: 0 }}><strong>{title}:</strong> <span className="muted">{children}</span></p>
}

export function Watchlist() {
  useC09() // C-09 loads after first paint; this screen follows it
  const { user, can } = useAuth()
  const { watched, notices } = useWatch()
  const pilot = usePilot()
  const editor = can('watch.edit')
  const [add, setAdd] = useState('')
  const ids = Object.keys(watched)
  ensureProducers()
  const producers = crediblProducers().filter((p) => !(p.id in watched))
  const choices = SUPPLIERS.filter((s) => !(s.id in watched))
  const watchesProducer = ids.some(isCrediblProducer)
  // the strip names only what is on the page: the watched suppliers, and anything listed that came from a simulated event
  const simulated = pilot.notifications.some((n) => n.simulated) || [...notices, ...pilot.changes].some((n) => /simulat/i.test(n.source))

  return (
    <div className="page">
      <PageHead title="Watchlist and notifications">
        Suppliers you want to hear about. Any change to a watched supplier shows here, and in the bell at the top right.
      </PageHead>
      <DataStrip credibl={watchesProducer ? ['C-05', 'C-07', 'C-09'] : ids.length ? ['C-09'] : []} representative={ids.some((id) => !isCrediblProducer(id)) ? ['suppliers'] : []} simulated={simulated ? ['risk event changes'] : []}>Changes come from what you do in the app and from the simulated event on Risk event and mitigation. Notices are in-app only.</DataStrip>

      <Fold id="watch-add" data-testid="watch-add">
        <header><h2>Watch a supplier</h2></header>
        {editor ? (
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field"><label htmlFor="wl-add">Watch a supplier</label>
              <select id="wl-add" value={add} onChange={(e) => setAdd(e.target.value)}>
                <option value="">Choose a supplier…</option>{choices.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.country})</option>)}
                {producers.length > 0 && <optgroup label="Credibl producers">{producers.map((p) => <option key={p.id} value={p.id}>{p.company} ({countryLabel(p.country)})</option>)}</optgroup>}
              </select></div>
            <button className="btn primary" disabled={!add} onClick={() => { watch(add, user.name); setAdd('') }}>Watch</button>
          </div>
        ) : <p className="muted small">Your role can read the watchlist but not change it.</p>}
        <p className="muted small" style={{ marginBottom: 0 }} data-testid="watch-definition">A change is any difference in headline rating, sanctions or RMI status, qualification, quote, data completeness or supplier record since you last marked it as seen. For a Credibl producer it is its producer band, sanctions result, stage or capacity.</p>
      </Fold>

      {!ids.length ? (
        <Line testid="watched" title="Watched suppliers">Nothing watched yet.</Line>
      ) : (
        <Fold id="watched" state={`${ids.length} watched`} data-testid="watched">
          <header><h2>Watched suppliers</h2><span className="muted small">{ids.length} watched</span></header>
          <div className="table-wrap">
            <DataTable>
              <thead><tr><th data-info="watchSupplier">Supplier</th><th data-info="since">Watching since</th><th data-info="by" data-filter>By</th><th data-info="watchHeadline">Headline</th><th data-info="watchQual">Qualification (APT)</th><th data-info="watchQuote">Quote</th><th data-info="watchedBy">Watched by</th><th data-info="changes">Changes</th><th><span className="sr-only">Stop</span></th></tr></thead>
              <tbody>
                {ids.map((id) => {
                  const s = SUPPLIER_BY_ID[id]
                  const producer = isCrediblProducer(id)
                  const now = !producer && s ? snapOf(s) : null
                  const values = producer ? producerValues(id) : null
                  const name = watchedName(id)
                  const count = notices.filter((n) => n.supplierId === id).length
                  return (
                    <tr key={id}>
                      <td>{s ? <Link to={`/suppliers/${id}`}>{name}</Link> : name}<div className="muted small">{watchedCountry(id)}</div>{s && <SanctionsFlagChip s={s} />}
                        {values && <div className="muted small" data-testid={`producer-now-${id}`}>{!s ? 'Credibl’s registry is not loaded.' : `Band ${values.band ?? 'not loaded'} · sanctions ${(values.screening ?? 'not loaded').toLowerCase()} · ${values.stage ?? 'stage not loaded'} · capacity ${values.capacity ?? 'not loaded'}`}</div>}</td>
                      <td className="small">{formatTime(watched[id].since)}</td><td>{watched[id].by}</td>
                      <td>{now ? now.headline : <span className="muted">None held</span>}</td><td>{now ? now.qualification : <span className="muted">None held</span>}</td><td className="small">{now ? now.quote : <span className="muted">None held</span>}</td>
                      <td className="small" data-testid={`watchers-${id}`}>{watchersOf(id).length ? watchersOf(id).map((w) => w.user).join(', ') : <span className="muted">Team watch (no named follower)</span>}</td>
                      <td>{count ? <span className="badge b-warn">{count} unseen</span> : <span className="muted">None</span>}</td>
                      <td>{editor && (isWatchedBy(id, user.name)
                        ? <button className="btn" onClick={() => unwatch(id, user.name)} aria-label={`Stop watching ${name}`}>Stop watching</button>
                        : <button className="btn" onClick={() => watch(id, user.name)} aria-label={`Follow ${name}`}>Follow</button>)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </DataTable>
          </div>
        </Fold>
      )}

      {notices.length === 0 ? (
        <Line testid="notifications" title="Notifications">{ids.length ? 'No change to a watched supplier since you last looked.' : 'You are not watching any supplier yet.'} To see one, load a quote on <Link to="/data">Data & quotes</Link> or record a qualification in <Link to="/master">Supplier master</Link>.</Line>
      ) : (
        <Fold id="notifications" need={notices.length > 0 && 'unseen'} state={`${notices.length} unseen`} data-testid="notifications">
          <header><h2>Notifications</h2><span className={notices.length ? 'badge b-warn' : 'muted small'}>{notices.length ? `${notices.length} unseen` : 'Nothing new'}</span></header>
            <div className="table-wrap">
              <DataTable>
                <thead><tr><th data-info="watchSupplier">Supplier</th><th data-info="changed">What changed</th><th data-info="from">From</th><th data-info="to">To</th><th data-info="source" data-filter>Source</th><th data-info="seen">Seen</th><th><span className="sr-only">Mark as seen</span></th></tr></thead>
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
        </Fold>
      )}

      {pilot.changes.length === 0 ? (
        <Line testid="change-log" title="Changes recorded">No change has been recorded yet.</Line>
      ) : (
        <Fold id="change-log" data-testid="change-log">
          <header><h2>Changes recorded</h2><span className="muted small">{pilot.changes.length} so far, each with its source and the time it was first seen</span></header>
            <div className="table-wrap"><DataTable>
              <thead><tr><th data-info="watchSupplier">Supplier</th><th data-info="changed">What changed</th><th data-info="from">From</th><th data-info="to">To</th><th data-info="source" data-filter>Source</th><th data-info="firstSeen">First seen</th></tr></thead>
              <tbody>{pilot.changes.map((c) => (
                <tr key={c.event_id}><td>{c.supplier}</td><td>{c.field_label}</td><td className="small">{c.from}</td><td className="small">{c.to}</td><td className="small">{c.source}</td><td className="small">{formatTime(c.observed_at)}</td></tr>
              ))}</tbody>
            </DataTable></div>
          <p className="muted small" style={{ marginBottom: 0 }}>Each change has a stable identity (supplier, field, old value, new value); seeing the same change again does not create a second record.</p>
        </Fold>
      )}

      {pilot.notifications.length === 0 ? (
        <Line testid="delivery-log" title="Delivery of notifications">Nothing has been sent yet.</Line>
      ) : (
        <Fold id="delivery-log" data-testid="delivery-log">
          <header><h2>Delivery of notifications</h2><span className="muted small">In-app only in the pilot</span></header>
            <div className="table-wrap"><DataTable>
              <thead><tr><th data-info="recipient">Recipient</th><th data-info="event">Event</th><th data-info="why">Why</th><th data-info="delivery">Delivery</th><th data-info="checked">Checked</th></tr></thead>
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
          <p className="muted small" style={{ marginBottom: 0 }}>Role, customer, commodity scope and account state are checked again at the moment of delivery. A person without current entitlement is sent nothing, and the row says so.</p>
        </Fold>
      )}
    </div>
  )
}
