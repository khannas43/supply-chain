import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { PageHead } from '../components/ui'
import { useAccess } from '../prototype/access'
import { SUPPLIERS, completeness, headline, type Rating } from '../prototype/data'
import { RepresentativeBadge } from '../prototype/parts'
import { latest, usePacks } from '../prototype/packs'
import { useReview } from '../prototype/review'
import { setActiveCommodity } from '../prototype/commodity'
import { useWatch } from '../prototype/watch'
import { useSelection } from '../prototype/selection'

const cap = (c: string) => c[0].toUpperCase() + c.slice(1)

// The commodities this user may see: the customer's entitlement, narrowed by the user's own scope.
export function useMyCustomer(): string {
  const { user } = useAuth()
  const { customers, people } = useAccess()
  const person = people.find((p) => p.username === user.username) ?? people.find((p) => p.name === user.name)
  return (customers.find((c) => c.id === person?.customerId) ?? customers[0])?.id ?? 'pilot'
}

export function useEntitled(): string[] {
  const { user } = useAuth()
  const { customers, people } = useAccess()
  // the person's own record, matched by sign-in name, gives their customer and scope; a user not listed there gets the first customer
  const person = people.find((p) => p.username === user.username) ?? people.find((p) => p.name === user.name)
  const customer = customers.find((c) => c.id === person?.customerId) ?? customers[0]
  let list = customer?.commodities ?? ['tungsten']
  if (user.scope) list = list.filter((c) => user.scope!.includes(c as never))
  if (person?.scope) list = list.filter((c) => person.scope!.includes(c))
  return list
}

export function Portfolio() {
  useSelection() // re-draw when the data basis changes: the ratings below follow it
  const entitled = useEntitled()
  const packs = usePacks()
  const review = useReview()
  const { watched, notices } = useWatch()
  const open = review.items.filter((i) => i.state === 'open').length

  const rows = entitled.map((c) => {
    const pack = packs.find((p) => p.id === c)
    const suppliers = c === 'tungsten' ? SUPPLIERS : []
    const count = (r: Rating) => suppliers.filter((s) => headline(s) === r).length
    return {
      commodity: c, pack: pack && latest(pack) ? `v${latest(pack)!.v}` : 'Not published', level: pack?.level === 'basic' ? 'Basic pack' : 'Full pack',
      suppliers: suppliers.length, green: count('green'), amber: count('amber'), red: count('red'), insufficient: count('insufficient'), unknown: count('unknown'),
      data: suppliers.length ? Math.round((suppliers.reduce((a, s) => a + completeness(s), 0) / suppliers.length) * 100) : null,
      watched: c === 'tungsten' ? Object.keys(watched).length : 0, unseen: c === 'tungsten' ? notices.length : 0,
    }
  })

  return (
    <div className="page">
      <PageHead title="Portfolio overview">
        Your entitled commodities side by side: supplier ratings, data quality and what needs attention.
      </PageHead>
      <div className="row"><RepresentativeBadge /><span className="badge b-neutral">Phase 2 candidate</span><span className="muted small">Only tungsten has data in the prototype. A second commodity appears here once the customer is entitled to it on Users and entitlements.</span></div>

      {entitled.length < 2 && (
        <div className="notice info" role="note">You are entitled to one commodity, so you land on its overview. A portfolio is shown first when you are entitled to two or more. <Link to="/market">Open the {cap(entitled[0] ?? 'tungsten')} overview</Link>.</div>
      )}

      <div className="grid tiles">
        <div className="tile"><h3>Commodities</h3><div className="big">{entitled.length}</div><div className="sub">in your entitlement</div></div>
        <div className="tile"><h3>Suppliers rated</h3><div className="big">{rows.reduce((a, r) => a + r.suppliers, 0)}</div><div className="sub">across the portfolio</div></div>
        <div className="tile"><h3>Need attention</h3><div className="big">{open + rows.reduce((a, r) => a + r.unseen, 0)}</div><div className="sub">{open} review items, {rows.reduce((a, r) => a + r.unseen, 0)} watchlist changes</div></div>
      </div>

      <section className="card">
        <header><h2>By commodity</h2></header>
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th>Commodity</th><th>Pack</th><th>Suppliers</th><th>Green</th><th>Amber</th><th>Red</th><th>Insufficient data</th><th>Unknown</th><th>Data completeness</th><th>Watched</th><th><span className="sr-only">Open</span></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.commodity}>
                  <td><strong>{cap(r.commodity)}</strong></td>
                  <td className="small">{r.level}, {r.pack}</td>
                  <td>{r.suppliers || <span className="muted">No data yet</span>}</td>
                  <td>{r.suppliers ? <span className="badge b-ok">{r.green}</span> : '–'}</td><td>{r.suppliers ? <span className="badge b-warn">{r.amber}</span> : '–'}</td>
                  <td>{r.suppliers ? <span className="badge b-bad">{r.red}</span> : '–'}</td><td>{r.suppliers ? r.insufficient : '–'}</td><td>{r.suppliers ? r.unknown : '–'}</td>
                  <td>{r.data == null ? '–' : `${r.data}%`}</td><td>{r.watched}{r.unseen > 0 && <span className="badge b-warn" style={{ marginLeft: 6 }}>{r.unseen} unseen</span>}</td>
                  <td>{r.commodity === 'tungsten' || packs.some((p) => p.id === r.commodity && p.versions.length > 0) ? <Link className="btn" to="/market" onClick={() => setActiveCommodity(r.commodity)}>Open overview</Link> : <span className="muted small">Pack not published</span>}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>Ratings are each supplier's headline, the worst of its three risk dimensions. Only commodities you are entitled to are listed; others never appear here.</p>
      </section>
    </div>
  )
}
