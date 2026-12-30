import { InfoTip } from '../components/InfoTip'
import { useRef, useState, type KeyboardEvent } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { ROLE_LABEL, SCREEN_VIEW, type Role } from '../auth/roles'
import { ALL_COMMODITIES, CHANNELS, addCustomer, addUser, checkAccess, isLive, moveUser, setActive, setEntitlement, setPerson, useAccess, type Channel } from '../prototype/access'
import { usePacks } from '../prototype/packs'
import { SCREENS } from './registry'

const ROLES = Object.keys(ROLE_LABEL) as Role[]
const OPEN = '__all__'
const ACCESS_TABS = [
  { id: 'customers', label: 'Customers and Their Entitlement' },
  { id: 'users', label: 'Users' },
  { id: 'check-access', label: 'Check Access' },
  { id: 'effective-access', label: 'Effective Access' },
] as const
type AccessTab = (typeof ACCESS_TABS)[number]['id']

function AccessTabIcon({ tab }: { tab: AccessTab }) {
  return (
    <span className="access-tab-icon" aria-hidden="true">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {tab === 'customers' && <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></>}
        {tab === 'users' && <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>}
        {tab === 'check-access' && <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></>}
        {tab === 'effective-access' && <><rect x="4" y="12" width="4" height="8" rx="1" /><rect x="10" y="8" width="4" height="12" rx="1" /><rect x="16" y="4" width="4" height="16" rx="1" /></>}
      </svg>
    </span>
  )
}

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
  const [selectedCustomerName, setSelectedCustomerName] = useState<string | null>(null)
  const [customerQuery, setCustomerQuery] = useState('')
  const [addingCustomer, setAddingCustomer] = useState(false)
  const [nu, setNu] = useState({ username: '', name: '', role: 'analyst' as Role, customerId: 'pilot' })
  const newUserDialog = useRef<HTMLDialogElement>(null)
  const [chk, setChk] = useState<{ who: string; commodity: string; channel: Channel }>({ who: 'executive.viewer', commodity: 'tungsten', channel: 'export' })
  const [activeTab, setActiveTab] = useState<AccessTab>('customers')
  const verdict = checkAccess(chk.who, chk.commodity, chk.channel)
  const addPerson = () => {
    const err = addUser(nu.username, nu.name, nu.role, nu.customerId, user.name)
    setError(err ? { who: 'newuser', message: err } : null)
    if (!err) {
      setNu({ ...nu, username: '', name: '' })
      newUserDialog.current?.close()
    }
  }
  const openNewUserDialog = () => {
    setError(null)
    newUserDialog.current?.showModal()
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
  const selectedCustomer = state.customers.find((c) => c.name === selectedCustomerName) ?? state.customers[0]
  const selectedCommodities = selectedCustomer ? picked(selectedCustomer.id, selectedCustomer.commodities) : []
  const filteredCustomers = state.customers.filter((c) => c.name.toLowerCase().includes(customerQuery.trim().toLowerCase()))

  const saveEntitlement = (id: string, current: string[]) => {
    const err = setEntitlement(id, picked(id, current), user.name)
    setError(err ? { who: id, message: err } : null)
    setSaved(err ? null : id)
  }
  const add = () => {
    const name = newName.trim()
    const err = addCustomer(newName, newCommodities, user.name)
    setError(err ? { who: 'new', message: err } : null)
    if (!err) {
      setSelectedCustomerName(name)
      setCustomerQuery('')
      setNewName('')
      setNewCommodities(['tungsten'])
      setAddingCustomer(false)
    }
  }
  const change = (username: string, role: Role, scope: string | null) => {
    const err = setPerson(username, role, scope === OPEN || scope === null ? null : [scope], user.name)
    setError(err ? { who: username, message: err } : null)
  }
  const move = (username: string, customerId: string) => {
    const err = moveUser(username, customerId, user.name)
    setError(err ? { who: username, message: err } : null)
  }
  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = -1
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % ACCESS_TABS.length
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index + ACCESS_TABS.length - 1) % ACCESS_TABS.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = ACCESS_TABS.length - 1
    if (next >= 0) {
      event.preventDefault()
      const tab = ACCESS_TABS[next]
      setActiveTab(tab.id)
      document.getElementById(`access-tab-${tab.id}`)?.focus()
    }
  }

  return (
    <div className="page">
      <div className="page-head access-page-head">
        <span className="access-page-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
        </span>
        <div className="access-page-heading">
          <h1>Users and Entitlements<InfoTip id="accessHeading" /></h1>
          <p>Which commodities each customer may see, and each user's role and commodity scope within it.</p>
        </div>
      </div>

      <div className="access-tabs" role="tablist" aria-label="Users and entitlement sections">
        {ACCESS_TABS.map((tab, index) => {
          const detail = tab.id === 'customers'
            ? `${state.customers.length} ${state.customers.length === 1 ? 'customer' : 'customers'}`
            : tab.id === 'users'
              ? `${state.people.length} users`
              : tab.id === 'check-access'
                ? 'The same rule applies on screens, exports, alerts and the API'
                : 'What each user can open, from their role, customer and scope'
          return (
            <button
              key={tab.id}
              id={`access-tab-${tab.id}`}
              type="button"
              role="tab"
              className="access-tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`access-panel-${tab.id}`}
              tabIndex={activeTab === tab.id ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              <AccessTabIcon tab={tab.id} />
              <span className="access-tab-copy">
                <span className="access-tab-label">{tab.label}</span>
                <span className="muted small">{detail}</span>
              </span>
            </button>
          )
        })}
      </div>

      <section id="access-panel-customers" className="card access-panel" role="tabpanel" aria-labelledby="access-tab-customers" tabIndex={activeTab === 'customers' ? 0 : -1} hidden={activeTab !== 'customers'}>
        <header className="access-panel-title">
          <div className="access-section-title">
            <span className="access-section-icon" aria-hidden="true">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" />
              </svg>
            </span>
            <h2>Customers and Their Entitlement</h2>
          </div>
          <span className="badge b-neutral">{state.customers.length} {state.customers.length === 1 ? 'customer' : 'customers'}</span>
        </header>
        <div className="customer-entitlement-layout">
          <aside className="customer-sidebar" aria-label="Customer selection">
            <h3>Customers ({state.customers.length})</h3>
            <label className="sr-only" htmlFor="access-customer-search">Search customers</label>
            <input id="access-customer-search" type="search" placeholder="Search customers..." value={customerQuery} onChange={(e) => setCustomerQuery(e.target.value)} />
            <div className="customer-options">
              {filteredCustomers.map((c) => (
                <button key={c.id} type="button" className="customer-option" aria-pressed={selectedCustomer?.id === c.id} onClick={() => { setSelectedCustomerName(c.name); setError(null); setSaved(null) }}>
                  <span className="customer-option-mark" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" />
                    </svg>
                  </span>
                  <span className="customer-option-copy">
                    <strong>{c.name}</strong>
                    <span className="muted small">{c.commodities.map(cap).join(', ') || 'No commodities assigned'}</span>
                  </span>
                  <span className="customer-option-more" aria-hidden="true">›</span>
                </button>
              ))}
              {filteredCustomers.length === 0 && <p className="muted small customer-empty">No customers match your search.</p>}
            </div>
            {manage && !addingCustomer && (
              <button type="button" className="btn customer-add-trigger" onClick={() => { setAddingCustomer(true); setError(null) }}>+ Add customer</button>
            )}
            {manage && addingCustomer && (
              <div className="customer-add-form">
                <div className="field">
                  <label htmlFor="cu-name">Customer name</label>
                  <input id="cu-name" value={newName} placeholder="e.g. Northstar Manufacturing" onChange={(e) => { setNewName(e.target.value); setError(null) }} />
                </div>
                <fieldset className="customer-add-commodities">
                  <legend>Initial commodities</legend>
                  {ALL_COMMODITIES.filter(isLive).map((k) => (
                    <label key={k} className="row">
                      <input type="checkbox" checked={newCommodities.includes(k)} onChange={(e) => setNewCommodities(e.target.checked ? [...newCommodities, k] : newCommodities.filter((x) => x !== k))} />{cap(k)}
                    </label>
                  ))}
                </fieldset>
                {error?.who === 'new' && <p className="bad-text small" role="alert">{error.message}</p>}
                <div className="row">
                  <button type="button" className="btn primary" onClick={add}>Add customer</button>
                  <button type="button" className="btn" onClick={() => { setAddingCustomer(false); setError(null) }}>Cancel</button>
                </div>
              </div>
            )}
          </aside>
          <div className="customer-detail">
            {selectedCustomer ? (
              <>
                <div className="customer-detail-title">
                  <span className="customer-detail-icon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
                    </svg>
                  </span>
                  <div><h3>{selectedCustomer.name}</h3><span className="muted small">Choose the commodities this customer may access.</span></div>
                </div>
                <div className="customer-detail-actions">
                  <div className="customer-commodity-list" role="group" aria-label={`Commodities ${selectedCustomer.name} may see`}>
                    {ALL_COMMODITIES.map((k) => (
                      <label key={k} className="customer-commodity" title={isLive(k) ? undefined : 'Publish this commodity pack first'}>
                        <input type="checkbox" aria-label={`${cap(k)} for ${selectedCustomer.name}`} checked={selectedCommodities.includes(k)} disabled={!manage || !isLive(k)}
                          onChange={(e) => { setDrafts({ ...drafts, [selectedCustomer.id]: e.target.checked ? [...selectedCommodities, k] : selectedCommodities.filter((x) => x !== k) }); setSaved(null) }} />
                        <span>{cap(k)}</span>
                        {!isLive(k) && <span className="badge b-neutral">Not published</span>}
                      </label>
                    ))}
                  </div>
                  <button className="btn primary customer-save" onClick={() => saveEntitlement(selectedCustomer.id, selectedCustomer.commodities)} disabled={!manage || JSON.stringify([...selectedCommodities].sort()) === JSON.stringify([...selectedCustomer.commodities].sort())}>
                    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" /><path d="M17 21v-8H7v8M7 3v5h8" /></svg>
                    Save entitlement
                  </button>
                </div>
                {error?.who === selectedCustomer.id && <p className="bad-text small" role="alert">{error.message}</p>}
                {saved === selectedCustomer.id && <p className="ok-text small" role="status">Saved and recorded in the audit log.</p>}
                <div className="customer-note">
                  <span className="customer-note-icon" aria-hidden="true">i</span>
                  <p>A user's scope can never go beyond their customer's entitlement, and one customer's users never reach another's commodities. A commodity can be granted once its pack is published on Commodity packs.</p>
                </div>
              </>
            ) : <p className="muted">No customers yet. Add a customer to configure commodity access.</p>}
          </div>
        </div>
      </section>

      <section id="access-panel-users" className="card access-panel" role="tabpanel" aria-labelledby="access-tab-users" tabIndex={activeTab === 'users' ? 0 : -1} hidden={activeTab !== 'users'}>
        {manage && (
          <dialog ref={newUserDialog} className="story-dialog access-add-user-dialog" aria-labelledby="access-add-user-title">
            <header className="access-add-user-dialog-header">
              <h2 id="access-add-user-title" style={{ fontSize: "18px" }}>Add User</h2>
              <button type="button" className="btn" aria-label="Close add user dialog" onClick={() => newUserDialog.current?.close()}>Close</button>
            </header>
            <form className="access-add-user-form" onSubmit={(event) => { event.preventDefault(); addPerson() }}>
              <div className="field"><label htmlFor="nu-id">New user id</label><input id="nu-id" value={nu.username} placeholder="first.last" onChange={(e) => { setNu({ ...nu, username: e.target.value }); setError(null) }} /></div>
              <div className="field"><label htmlFor="nu-name">Name</label><input id="nu-name" value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} /></div>
              <div className="field"><label htmlFor="nu-role">Role</label><select id="nu-role" value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value as Role })}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></div>
              <div className="field"><label htmlFor="nu-cust">Customer</label><select id="nu-cust" value={nu.customerId} onChange={(e) => setNu({ ...nu, customerId: e.target.value })}>{state.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              {error?.who === 'newuser' && <p className="bad-text small access-add-user-error" role="alert">{error.message}</p>}
              <div className="access-add-user-actions">
                <button type="button" className="btn" onClick={() => newUserDialog.current?.close()}>Cancel</button>
                <button type="submit" className="btn primary">Add User</button>
              </div>
            </form>
          </dialog>
        )}
        <header className="access-panel-title">
          <div className="access-section-title">
            <AccessTabIcon tab="users" />
            <h2>Users</h2>
          </div>
        </header>
        <div className="table-wrap">
          <DataTable className="edit-grid access-data-table" aria-label="Users" editable hidePagerUpTo={0} fixedPageSize={10} pagerPosition="top" filterAction={manage && <button type="button" className="btn primary" onClick={openNewUserDialog}>Add user</button>}>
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
        <p className="muted small" style={{ marginBottom: 0 }}>A role or scope change applies to that person the next time their screens load: their menu, the screens they can open and their commodities change. A disabled account is refused at sign-in. You cannot change your own role or disable your own account. A user added here is recorded as invited; in the live product the account is created in the identity provider and an invitation is sent.</p>
      </section>

      <section id="access-panel-check-access" className="card access-panel" role="tabpanel" aria-labelledby="access-tab-check-access" tabIndex={activeTab === 'check-access' ? 0 : -1} hidden={activeTab !== 'check-access'}>
        <header className="access-panel-title check-access-title">
          <div>
            <div className="access-section-title">
              <span className="access-section-icon check-access-icon" aria-hidden="true">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" />
                </svg>
              </span>
              <h2>Check Access</h2>
            </div>
            <p className="muted small">Verify what a user can do for a selected commodity. The result updates as you change the inputs.</p>
          </div>
          <span className="access-live-label"><span aria-hidden="true" />Live check</span>
        </header>
        <div className="access-check-fields">
          <div className="field">
            <label htmlFor="ck-who">User</label>
            <select id="ck-who" value={chk.who} onChange={(e) => setChk({ ...chk, who: e.target.value })}>{state.people.map((p) => <option key={p.username} value={p.username}>{p.name}</option>)}</select>
          </div>
          <div className="field">
            <label htmlFor="ck-com">Commodity</label>
            <select id="ck-com" value={chk.commodity} onChange={(e) => setChk({ ...chk, commodity: e.target.value })}>{ALL_COMMODITIES.map((c) => <option key={c} value={c}>{cap(c)}</option>)}</select>
          </div>
          <div className="field">
            <label htmlFor="ck-ch">Action</label>
            <select id="ck-ch" value={chk.channel} onChange={(e) => setChk({ ...chk, channel: e.target.value as Channel })}>{CHANNELS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
          </div>
        </div>
        <div className={`access-verdict ${verdict.allowed ? 'is-allowed' : 'is-refused'}`} role="status" aria-live="polite" id="ck-result">
          <span className="access-verdict-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {verdict.allowed ? <path d="m5 12 4 4L19 6" /> : <><path d="m18 6-12 12" /><path d="m6 6 12 12" /></>}
            </svg>
          </span>
          <div>
            <strong>{verdict.allowed ? 'Access granted' : 'Access denied'}</strong>
            <p>{verdict.reason}</p>
          </div>
        </div>
        <p className="access-check-footnote">Refusals on a real export or alert are recorded on the Audit log. In the build the rule is applied on the server, so a request that bypasses the screens is refused the same way.</p>
      </section>

      <section id="access-panel-effective-access" className="card access-panel" role="tabpanel" aria-labelledby="access-tab-effective-access" tabIndex={activeTab === 'effective-access' ? 0 : -1} hidden={activeTab !== 'effective-access'}>
        <header className="access-panel-title">
          <div className="access-section-title">
            <AccessTabIcon tab="effective-access" />
            <h2>Effective Access <InfoTip id="secAccess" /></h2>
          </div>
        </header>
        <div className="table-wrap">
          <DataTable className="access-data-table" hidePagerUpTo={0} fixedPageSize={10} pagerPosition="top">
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
      </section>
    </div>
  )
}
