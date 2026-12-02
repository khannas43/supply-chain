import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { PageHead } from '../components/ui'
import { ROLE_LABEL, SCREEN_VIEW, type Role } from '../auth/roles'
import { RepresentativeBadge } from '../prototype/parts'
import { ALL_COMMODITIES, addCustomer, isLive, moveUser, setEntitlement, setPerson, useAccess } from '../prototype/access'
import { usePacks } from '../prototype/packs'
import { SCREENS } from './registry'

const ROLES = Object.keys(ROLE_LABEL) as Role[]
const OPEN = '__all__'

export function Access() {
  const { user, can } = useAuth()
  const state = useAccess()
  usePacks() // a commodity can be granted once its pack is published
  const manage = can('access.manage')
  const [error, setError] = useState<{ who: string; message: string } | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string[]>>({})
  const [saved, setSaved] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [newCommodities, setNewCommodities] = useState<string[]>(['tungsten'])

  const menu = SCREENS.filter((s) => !s.hidden && !s.noMenu)
  const screensFor = (role: Role) => menu.filter((s) => SCREEN_VIEW[s.id].includes(role)).map((s) => s.label)
  const customerName = (id: string) => state.customers.find((c) => c.id === id)?.name ?? id
  const cap = (c: string) => c[0].toUpperCase() + c.slice(1)

  const picked = (id: string, current: string[]) => drafts[id] ?? current
  const saveEntitlement = (id: string, current: string[]) => {
    const err = setEntitlement(id, picked(id, current), user.name)
    setError(err ? { who: id, message: err } : null)
    setSaved(err ? null : id)
  }
  const add = () => {
    const err = addCustomer(newName, newCommodities, user.name)
    setError(err ? { who: 'new', message: err } : null)
    if (!err) { setNewName(''); setNewCommodities(['tungsten']) }
  }
  const change = (username: string, role: Role, scope: string | null) => {
    const err = setPerson(username, role, scope === OPEN || scope === null ? null : [scope], user.name)
    setError(err ? { who: username, message: err } : null)
  }
  const move = (username: string, customerId: string) => {
    const err = moveUser(username, customerId, user.name)
    setError(err ? { who: username, message: err } : null)
  }

  return (
    <div className="page">
      <PageHead title="Users and entitlements">
        Which commodities each customer may see, and each user's role and commodity scope within it.
      </PageHead>
      <div className="row"><RepresentativeBadge /><span className="badge b-neutral" title="PRD v4: customer and commodity entitlements arrive in Phase 2; in the MVP access is limited to the named team (open query CQ-34)">Phase 2 candidate</span><span className="muted small">Prototype: assignments are recorded and checked here, and the commodities each person sees follow them. PRD v4 puts entitlements in Phase 2. Real sign-in roles still come from Keycloak.</span></div>

      <section className="card">
        <header><h2>Customers and their entitlement</h2><span className="muted small">{state.customers.length} {state.customers.length === 1 ? 'customer' : 'customers'}</span></header>
        {state.customers.map((c) => {
          const sel = picked(c.id, c.commodities)
          return (
            <div key={c.id} className="cust-ent" style={{ padding: '10px 0', borderTop: '1px solid var(--border)' }}>
              <div className="row" role="group" aria-label={`Commodities ${c.name} may see`}>
                <strong style={{ minWidth: 150 }}>{c.name}</strong>
                {ALL_COMMODITIES.map((k) => (
                  <label key={k} className="row" style={{ gap: 6 }} title={isLive(k) ? undefined : 'Publish this commodity pack first'}>
                    <input type="checkbox" aria-label={`${cap(k)} for ${c.name}`} checked={sel.includes(k)} disabled={!manage || !isLive(k)}
                      onChange={(e) => { setDrafts({ ...drafts, [c.id]: e.target.checked ? [...sel, k] : sel.filter((x) => x !== k) }); setSaved(null) }} />
                    {cap(k)}{!isLive(k) && <span className="muted small"> (pack not published)</span>}
                  </label>
                ))}
                <button className="btn primary" onClick={() => saveEntitlement(c.id, c.commodities)} aria-label={`Save entitlement for ${c.name}`} disabled={!manage || JSON.stringify([...sel].sort()) === JSON.stringify([...c.commodities].sort())}>Save entitlement</button>
              </div>
              {error?.who === c.id && <p className="bad-text small" role="alert" style={{ margin: '6px 0 0' }}>{error.message}</p>}
              {saved === c.id && <p className="ok-text small" role="status" style={{ margin: '6px 0 0' }}>Saved and recorded in the audit log.</p>}
            </div>
          )
        })}
        {manage && (
          <div className="row" style={{ marginTop: 8, paddingTop: 12, borderTop: '1px solid var(--border)', alignItems: 'flex-end' }}>
            <div className="field"><label htmlFor="cu-name">Add a customer</label><input id="cu-name" value={newName} placeholder="Customer name" onChange={(e) => { setNewName(e.target.value); setError(null) }} /></div>
            {ALL_COMMODITIES.filter(isLive).map((k) => (
              <label key={k} className="row" style={{ gap: 6 }}>
                <input type="checkbox" aria-label={`${cap(k)} for the new customer`} checked={newCommodities.includes(k)} onChange={(e) => setNewCommodities(e.target.checked ? [...newCommodities, k] : newCommodities.filter((x) => x !== k))} />{cap(k)}
              </label>
            ))}
            <button className="btn" onClick={add}>Add customer</button>
          </div>
        )}
        {error?.who === 'new' && <p className="bad-text small" role="alert">{error.message}</p>}
        <p className="muted small" style={{ marginBottom: 0 }}>A user's scope can never go beyond their customer's entitlement, and one customer's users never reach another's commodities. A commodity can be granted once its pack is published on Commodity packs.</p>
      </section>

      <section className="card">
        <header><h2>Users</h2><span className="muted small">{state.people.length} users</span></header>
        <div className="table-wrap">
          <table className="edit-grid" aria-label="Users">
            <thead><tr><th>User id</th><th>Name</th><th>Customer</th><th>Role</th><th>Commodity scope</th></tr></thead>
            <tbody>
              {state.people.map((p) => (
                <tr key={p.username}>
                  <td className="mono">{p.username}</td><td>{p.name}</td>
                  <td>
                    <select aria-label={`Customer of ${p.username}`} value={p.customerId} disabled={!manage || state.customers.length < 2} onChange={(e) => move(p.username, e.target.value)}>
                      {state.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </td>
                  <td>
                    <select aria-label={`Role of ${p.username}`} value={p.role} disabled={!manage} onChange={(e) => change(p.username, e.target.value as Role, p.scope ? p.scope[0] : OPEN)}>
                      {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </select>
                  </td>
                  <td>
                    <select aria-label={`Commodity scope of ${p.username}`} value={p.scope ? p.scope[0] : OPEN} disabled={!manage} onChange={(e) => change(p.username, p.role, e.target.value)}>
                      <option value={OPEN}>All entitled commodities</option>
                      {ALL_COMMODITIES.map((c) => <option key={c} value={c}>{cap(c)} only</option>)}
                    </select>
                    {error?.who === p.username && <div className="bad-text small" role="alert">{error.message}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <header><h2>Effective access</h2><span className="muted small">What each user can open, from their role, customer and scope</span></header>
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th>User id</th><th>Customer</th><th>Role</th><th>Commodities</th><th>Screens</th><th>Last changed</th></tr></thead>
            <tbody>
              {state.people.map((p) => {
                const c = state.customers.find((x) => x.id === p.customerId)
                return (
                  <tr key={p.username}>
                    <td className="mono">{p.username}</td><td>{customerName(p.customerId)}</td><td>{ROLE_LABEL[p.role]}</td>
                    <td className="small">{(p.scope ?? c?.commodities ?? []).map(cap).join(', ')}</td>
                    <td className="small">{screensFor(p.role).length} of {menu.length}: {screensFor(p.role).join(', ')}</td>
                    <td className="small">{p.changed ? new Date(p.changed).toLocaleString('en-GB') : <span className="muted">Not changed</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </DataTable>
        </div>
      </section>
    </div>
  )
}
