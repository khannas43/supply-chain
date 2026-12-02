import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { PageHead } from '../components/ui'
import { ROLE_LABEL, SCREEN_VIEW, type Role } from '../auth/roles'
import { RepresentativeBadge } from '../prototype/parts'
import { ALL_COMMODITIES, isLive, scopeLabel, setEntitlement, setPerson, useAccess } from '../prototype/access'
import { usePacks } from '../prototype/packs'
import { SCREENS } from './registry'

const ROLES = Object.keys(ROLE_LABEL) as Role[]
const OPEN = '__all__'

export function Access() {
  const { user, can } = useAuth()
  const state = useAccess()
  usePacks() // a commodity can be granted once its pack is published
  const manage = can('access.manage')
  const customer = state.customers[0]
  const [error, setError] = useState<{ who: string; message: string } | null>(null)
  const [picked, setPicked] = useState<string[]>(customer.commodities)
  const [saved, setSaved] = useState(false)

  const menu = SCREENS.filter((s) => !s.hidden && !s.noMenu)
  const screensFor = (role: Role) => menu.filter((s) => SCREEN_VIEW[s.id].includes(role)).map((s) => s.label)

  const saveEntitlement = () => {
    const err = setEntitlement(customer.id, picked, user.name)
    setError(err ? { who: 'customer', message: err } : null)
    setSaved(!err)
  }
  const change = (username: string, role: Role, scope: string | null) => {
    const err = setPerson(username, role, scope === OPEN || scope === null ? null : [scope], user.name)
    setError(err ? { who: username, message: err } : null)
  }

  return (
    <div className="page">
      <PageHead title="Users and entitlements">
        Which commodities each customer may see, and each user's role and commodity scope within it.
      </PageHead>
      <div className="row"><RepresentativeBadge /><span className="badge b-neutral" title="PRD v4: customer and commodity entitlements arrive in Phase 2; in the MVP access is limited to the named team (open query CQ-34)">Phase 2 candidate</span><span className="muted small">Prototype: assignments are recorded and checked here so they can be reviewed. PRD v4 puts entitlements in Phase 2. Real sign-in roles still come from Keycloak.</span></div>

      <section className="card">
        <header><h2>Customer entitlement</h2><span className="muted small">{customer.name}</span></header>
        <div className="row" role="group" aria-label={`Commodities ${customer.name} may see`}>
          {ALL_COMMODITIES.map((c) => (
            <label key={c} className="row" style={{ gap: 6 }} title={isLive(c) ? undefined : 'Publish this commodity pack first'}>
              <input type="checkbox" checked={picked.includes(c)} disabled={!manage || !isLive(c)}
                onChange={(e) => { setPicked(e.target.checked ? [...picked, c] : picked.filter((x) => x !== c)); setSaved(false) }} />
              {c[0].toUpperCase() + c.slice(1)}{!isLive(c) && <span className="muted small"> (pack not published)</span>}
            </label>
          ))}
          <button className="btn primary" onClick={saveEntitlement} disabled={!manage || JSON.stringify([...picked].sort()) === JSON.stringify([...customer.commodities].sort())}>Save entitlement</button>
        </div>
        {error?.who === 'customer' && <p className="bad-text small" role="alert">{error.message}</p>}
        {saved && <p className="ok-text small" role="status">Saved and recorded in the audit log.</p>}
        <p className="muted small" style={{ marginBottom: 0 }}>A user's scope can never go beyond this entitlement. A commodity can be granted once its pack is published on Commodity packs.</p>
      </section>

      <section className="card">
        <header><h2>Users</h2><span className="muted small">{state.people.length} users</span></header>
        <div className="table-wrap">
          <table className="edit-grid" aria-label="Users">
            <thead><tr><th>User id</th><th>Name</th><th>Role</th><th>Commodity scope</th></tr></thead>
            <tbody>
              {state.people.map((p) => (
                <tr key={p.username}>
                  <td className="mono">{p.username}</td><td>{p.name}</td>
                  <td>
                    <select aria-label={`Role of ${p.username}`} value={p.role} disabled={!manage} onChange={(e) => change(p.username, e.target.value as Role, p.scope ? p.scope[0] : OPEN)}>
                      {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </select>
                  </td>
                  <td>
                    <select aria-label={`Commodity scope of ${p.username}`} value={p.scope ? p.scope[0] : OPEN} disabled={!manage} onChange={(e) => change(p.username, p.role, e.target.value)}>
                      <option value={OPEN}>All entitled commodities</option>
                      {ALL_COMMODITIES.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)} only</option>)}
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
        <header><h2>Effective access</h2><span className="muted small">What each user can open, from their role and scope</span></header>
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th>User id</th><th>Role</th><th>Commodities</th><th>Screens</th><th>Last changed</th></tr></thead>
            <tbody>
              {state.people.map((p) => (
                <tr key={p.username}>
                  <td className="mono">{p.username}</td><td>{ROLE_LABEL[p.role]}</td>
                  <td className="small">{p.scope ? scopeLabel(p) : customer.commodities.map((c) => c[0].toUpperCase() + c.slice(1)).join(', ')}</td>
                  <td className="small">{screensFor(p.role).length} of {menu.length}: {screensFor(p.role).join(', ')}</td>
                  <td className="small">{p.changed ? new Date(p.changed).toLocaleString('en-GB') : <span className="muted">Not changed</span>}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      </section>
    </div>
  )
}
