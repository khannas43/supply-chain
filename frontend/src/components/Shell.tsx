import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { SCREENS } from '../screens/registry'
import { useApp } from './AppContext'
import { EvidenceDrawer } from './EvidenceDrawer'
import { UserMenu } from './UserMenu'
import { NavLink as Link } from 'react-router-dom'
import { useWatch } from '../prototype/watch'

export function Shell() {
  const { user, canView } = useAuth()
  const { commodity, setCommodity } = useApp()
  const visible = SCREENS.filter((s) => !s.hidden && !s.noMenu && canView(s.id))
  const [reportsOpen, setReportsOpen] = useState(true)

  return (
    <div className="shell">
      <nav className="nav" aria-label="Main">
        <div className="brand">Supply Chain Risk</div>
        {(['Product', 'Reports', 'Support'] as const).map((g) => {
          const items = visible.filter((s) => s.group === g)
          if (!items.length) return null
          const link = (s: (typeof items)[number], sub = false) => (
            <NavLink key={s.id} to={s.path} className={({ isActive }) => (isActive ? 'active' : '') + (sub ? ' sub' : '')}>
              {s.label}
            </NavLink>
          )
          if (g === 'Reports') {
            return (
              <div key={g} style={{ display: 'contents' }}>
                <button className="nav-parent" aria-expanded={reportsOpen} aria-controls="reports-menu" onClick={() => setReportsOpen(!reportsOpen)}>
                  <span>Reports</span><span aria-hidden="true">{reportsOpen ? '▾' : '▸'}</span>
                </button>
                {reportsOpen && <div id="reports-menu" className="submenu">{items.map((s) => link(s, true))}</div>}
              </div>
            )
          }
          return (
            <div key={g} style={{ display: 'contents' }}>
              {g === 'Support' && <h3 className="group">Support</h3>}
              {items.map((s) => link(s))}
            </div>
          )
        })}
      </nav>
      <div className="main">
        <header className="topbar">
          <div className="seg" role="group" aria-label="Commodity">
            {(['tungsten'] as const).filter((c) => !user.scope || user.scope.includes(c)).map((c) => (
              <button key={c} aria-pressed={commodity === c} onClick={() => setCommodity(c)}>
                {c[0].toUpperCase() + c.slice(1)}
              </button>
            ))}
          </div>
          <span className="spacer" />
          {canView('MS19') && <Bell />}
          <UserMenu />
        </header>
        <Outlet />
      </div>
      <EvidenceDrawer />
    </div>
  )
}

// notifications for watched suppliers: the count of unseen changes, linking to the watchlist
function Bell() {
  const { notices } = useWatch()
  return (
    <Link to="/watchlist" className="bell" aria-label={notices.length ? `${notices.length} unseen changes to watched suppliers` : 'Watchlist, no unseen changes'} title="Watchlist">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
      {notices.length > 0 && <span className="bell-count">{notices.length}</span>}
    </Link>
  )
}
