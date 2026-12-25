import { InfoTip } from '../components/InfoTip'
import { Fold } from '../components/Fold'
import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { DataStrip } from '../components/DataStrip'
import { PageHead } from '../components/ui'
import { ROLE_LABEL, SCREEN_VIEW, type Role } from '../auth/roles'
import { ALL_COMMODITIES, CHANNELS, addCustomer, addUser, checkAccess, isLive, moveUser, setActive, setEntitlement, setPerson, useAccess, type Channel } from '../prototype/access'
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
  const [nu, setNu] = useState({ username: '', name: '', role: 'analyst' as Role, customerId: 'pilot' })
  const [chk, setChk] = useState<{ who: string; commodity: string; channel: Channel }>({ who: 'executive.viewer', commodity: 'tungsten', channel: 'export' })
  const verdict = checkAccess(chk.who, chk.commodity, chk.channel)
  const addPerson = () => {
    const err = addUser(nu.username, nu.name, nu.role, nu.customerId, user.name)
    setError(err ? { who: 'newuser', message: err } : null)
    if (!err) setNu({ ...nu, username: '', name: '' })
  }
  const toggle = (username: string, active: boolean) => {
    const err = setActive(username, active, user.name)
    setError(err ? { who: username, message: err } : null)
  }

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
      <DataStrip><span className="badge b-neutral" title="PRD v4: customer and commodity entitlements are Phase 2; in the MVP access is limited to the named team (open query CQ-34)">Phase 2 candidate</span> Sign-in roles come from the company’s identity provider. Customer and commodity assignments are recorded and checked here, and the commodities each person sees follow them.</DataStrip>

      <Fold id="customers" need={!!error && error.who !== 'newuser'}>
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
      </Fold>

      <Fold id="users" need={!!error}>
        <header><h2>Users</h2><span className="muted small">{state.people.length} users</span></header>
        <div className="table-wrap">
          <DataTable className="edit-grid" aria-label="Users" editable>
            <thead><tr><th>User id</th><th>Name</th><th>Customer</th><th data-filter>Role</th><th data-info="commodityScope">Commodity scope</th><th data-info="account">Account</th></tr></thead>
            <tbody>
              {state.people.map((p) => (
                <tr key={p.username}>
                  <td className="mono">{p.username}{p.invited && <span className="badge b-warn" style={{ marginLeft: 6 }}>Invited</span>}</td><td>{p.name}</td>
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
                  <td>
                    <span className={`badge ${p.active === false ? 'b-bad' : 'b-ok'}`}>{p.active === false ? 'Disabled' : 'Active'}</span>{' '}
                    <button className="btn" disabled={!manage} aria-label={`${p.active === false ? 'Enable' : 'Disable'} ${p.username}`} onClick={() => toggle(p.username, p.active === false)}>{p.active === false ? 'Enable' : 'Disable'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
        {manage && (
          <div className="row" style={{ marginTop: 10, paddingTop: 12, borderTop: '1px solid var(--border)', alignItems: 'flex-end' }}>
            <div className="field"><label htmlFor="nu-id">New user id</label><input id="nu-id" value={nu.username} placeholder="first.last" onChange={(e) => { setNu({ ...nu, username: e.target.value }); setError(null) }} /></div>
            <div className="field"><label htmlFor="nu-name">Name</label><input id="nu-name" value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} /></div>
            <div className="field"><label htmlFor="nu-role">Role</label><select id="nu-role" value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value as Role })}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></div>
            <div className="field"><label htmlFor="nu-cust">Customer</label><select id="nu-cust" value={nu.customerId} onChange={(e) => setNu({ ...nu, customerId: e.target.value })}>{state.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <button className="btn" onClick={addPerson}>Add user</button>
          </div>
        )}
        {error?.who === 'newuser' && <p className="bad-text small" role="alert">{error.message}</p>}
        <p className="muted small" style={{ marginBottom: 0 }}>A role or scope change applies to that person the next time their screens load: their menu, the screens they can open and their commodities change. A disabled account is refused at sign-in. You cannot change your own role or disable your own account. A user added here is recorded as invited; in the live product the account is created in the identity provider and an invitation is sent.</p>
      </Fold>

      <Fold id="check-access">
        <header><h2>Check access</h2><span className="muted small">The same rule applies on screens, exports, alerts and the API</span></header>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field"><label htmlFor="ck-who">User</label><select id="ck-who" value={chk.who} onChange={(e) => setChk({ ...chk, who: e.target.value })}>{state.people.map((p) => <option key={p.username} value={p.username}>{p.name}</option>)}</select></div>
          <div className="field"><label htmlFor="ck-com">Commodity</label><select id="ck-com" value={chk.commodity} onChange={(e) => setChk({ ...chk, commodity: e.target.value })}>{ALL_COMMODITIES.map((c) => <option key={c} value={c}>{cap(c)}</option>)}</select></div>
          <div className="field"><label htmlFor="ck-ch">Way in</label><select id="ck-ch" value={chk.channel} onChange={(e) => setChk({ ...chk, channel: e.target.value as Channel })}>{CHANNELS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
        </div>
        <p className={verdict.allowed ? 'ok-text' : 'bad-text'} role="status" id="ck-result" style={{ margin: '10px 0 0' }}><strong>{verdict.allowed ? 'Allowed' : 'Refused'}.</strong> {verdict.reason}</p>
        <p className="muted small" style={{ marginBottom: 0 }}>Refusals on a real export or alert are recorded on the Audit log. In the build the rule is applied on the server, so a request that bypasses the screens is refused the same way.</p>
      </Fold>

      <Fold id="effective-access">
        <header><h2>Effective access <InfoTip id="secAccess" /></h2><span className="muted small">What each user can open, from their role, customer and scope</span></header>
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th>User id</th><th>Customer</th><th data-filter>Role</th><th>Commodities</th><th data-info="screens">Screens</th><th data-info="lastChanged">Last changed</th></tr></thead>
            <tbody>
              {state.people.map((p) => {
                const c = state.customers.find((x) => x.id === p.customerId)
                return (
                  <tr key={p.username}>
                    <td className="mono">{p.username}</td><td>{customerName(p.customerId)}</td><td>{ROLE_LABEL[p.role]}{p.active === false && <span className="badge b-bad" style={{ marginLeft: 6 }}>Disabled</span>}</td>
                    <td className="small">{(p.scope ?? c?.commodities ?? []).map(cap).join(', ')}</td>
                    <td className="small">{screensFor(p.role).length} of {menu.length}: {screensFor(p.role).join(', ')}</td>
                    <td className="small">{p.changed ? new Date(p.changed).toLocaleString('en-GB') : <span className="muted">Not changed</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </DataTable>
        </div>
      </Fold>
    </div>
  )
}
