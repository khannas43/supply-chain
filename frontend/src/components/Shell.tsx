import { useEffect, useState } from 'react'
import { clearWriteError, useConnection } from '../prototype/net'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { MENU, PERSONA, PERSONA_PRIORITY, SCREENS } from '../screens/registry'
import { EvidenceDrawer } from './EvidenceDrawer'
import { UserMenu } from './UserMenu'
import { StoryBar } from './StoryMode'
import { Header } from './Header'
import { NavLink as Link } from 'react-router-dom'
import { useWatch } from '../prototype/watch'
import { FEEDS, useFeedLoss } from '../prototype/feedloss'
import { HAS_DATA, useActiveCommodity } from '../prototype/commodity'
import { CrediblGate } from './CrediblGate'
import { setChoice, useResolvedTheme } from '../theme'

export function Shell() {
  const { user, canView } = useAuth()
  const { pathname } = useLocation()
  const byId = new Map(SCREENS.map((x) => [x.id, x]))

  // the persona: the highest of the user's roles, which decides which groups come first
  const role = PERSONA_PRIORITY.find((r) => user.roles.includes(r)) ?? 'viewer'
  const persona = PERSONA[role]
  const groups = persona.order.map((id) => MENU.find((g) => g.id === id)!).filter(Boolean)
    .map((g) => ({ ...g, items: g.screens.map((id) => byId.get(id)!).filter((x) => x && !x.hidden && !x.noMenu && canView(x.id)) }))
    .filter((g) => g.items.length > 0)

  // the group holding the page you are on is always open; the first group for this persona starts open; the rest start closed
  const current = groups.find((g) => g.items.some((x) => pathname === x.path || pathname.startsWith(x.path + '/')))?.id
  const [open, setOpen] = useState<Record<string, boolean>>({})
  useEffect(() => { if (current) setOpen((o) => (o[current] ? o : { ...o, [current]: true })) }, [current])
  useEffect(() => { clearWriteError() }, [pathname])
  const isOpen = (id: string) => open[id] ?? (id === current || (!current && id === groups[0]?.id))

  return (
    <CrediblGate>
    <div className="shell">
      <nav className="nav" aria-label="Main">
        <div className="brand">
          <svg width="26" height="26" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <path d="M16 3l11 6.3v12.4L16 28 5 21.7V9.3L16 3z" fill="var(--brand-1)" /><path d="M16 3l11 6.3L16 15.6 5 9.3 16 3z" fill="var(--brand-2)" /><path d="M16 15.6V28L5 21.7V9.3l11 6.3z" fill="var(--brand-3)" />
          </svg>
          <span>Supply Chain Risk</span>
        </div>
        <div className="nav-content">
          {groups.map((g) => (
            <div key={g.id} className="nav-group">
              <button className="nav-parent" aria-expanded={isOpen(g.id)} aria-controls={`menu-${g.id}`} onClick={() => setOpen((o) => ({ ...o, [g.id]: !isOpen(g.id) }))}>
                <span>{g.label}</span><span aria-hidden="true">{isOpen(g.id) ? '▾' : '▸'}</span>
              </button>
              <div id={`menu-${g.id}`} className="submenu" hidden={!isOpen(g.id)}>
                {g.items.map((x) => (
                  <NavLink key={x.id} to={x.path} className={({ isActive }) => (isActive ? 'active sub' : 'sub')}>{x.label}</NavLink>
                ))}
              </div>
            </div>
          ))}
        </div>
      </nav>
      <div className="main">
        <header className="topbar">
          <Header />
          <span className="spacer" />
          {canView('MS19') && <Bell />}
          <ThemeToggle />
          <UserMenu />
        </header>
        <div className="main-content">
          <StoryBar />
          <ConnectionBanner />
          <FeedBanner />
          <CommodityBanner path={pathname} />
          <Outlet />
        </div>
      </div>
      <EvidenceDrawer />
    </div>
    </CrediblGate>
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

function ThemeToggle() {
  const theme = useResolvedTheme()
  const next = theme === 'dark' ? 'light' : 'dark'
  return (
    <button type="button" className="theme-toggle" aria-label={`Switch to ${next} theme`} aria-pressed={theme === 'dark'} title={`Switch to ${next} theme`} data-testid="theme-toggle" onClick={() => setChoice(next)}>
      {theme === 'dark' ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.985 12.486A9 9 0 1 1 11.514 3.015a7 7 0 0 0 9.471 9.471Z" />
        </svg>
      )}
    </button>
  )
}

// The server is the source of truth once someone is signed in. A dead API or an expired sign-in is said here, not hidden.
function ConnectionBanner() {
  const { down, writeError } = useConnection()
  return (
    <>
      {down && <div className="notice feed-banner" role="status">Not connected: changes are not being saved</div>}
      {writeError && !down && <div className="notice" role="alert">{writeError}</div>}
    </>
  )
}

// shown on every screen while a feed is lost, so last-known values are never mistaken for current ones
function FeedBanner() {
  const lost = useFeedLoss()
  const codes = Object.keys(lost)
  if (!codes.length) return null
  return (
    <div className="notice feed-banner" role="status">
      <strong>{codes.length === 1 ? 'A data feed is lost' : `${codes.length} data feeds are lost`}</strong>: {codes.map((c) => `${c} ${FEEDS.find((f) => f.code === c)?.label ?? ''}`.trim()).join(', ')}.
      Values from {codes.length === 1 ? 'it' : 'them'} are last-known and marked stale. Everything else keeps working.
    </div>
  )
}

// the product screens work on tungsten data; if another commodity is chosen, say so rather than show tungsten under its name
const TUNGSTEN_SCREENS = ['/suppliers', '/requirement', '/data', '/comparison', '/stress', '/decision', '/saved', '/watchlist']
function CommodityBanner({ path }: { path: string }) {
  const c = useActiveCommodity()
  if (HAS_DATA.includes(c) || !TUNGSTEN_SCREENS.some((p) => path === p || path.startsWith(p + '/'))) return null
  return <div className="notice info feed-banner" role="status"><strong>{c[0].toUpperCase() + c.slice(1)} has no supplier data yet.</strong> This screen still shows tungsten. Choose Tungsten in the Commodity menu to work on it.</div>
}
