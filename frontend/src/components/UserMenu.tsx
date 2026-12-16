import { STANDALONE, resetDemoData } from '../api/standalone'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { ROLE_LABEL } from '../auth/roles'
import { THEME_CHOICES, setChoice, useThemeChoice } from '../theme'

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')

// Top right of every page: who is signed in, with a menu to switch to another demo account or sign out.
export function UserMenu() {
  const { mode, user, switchOptions, switchUser, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [sure, setSure] = useState(false) // the reset asks for a second click, so it is never done by accident
  const root = useRef<HTMLDivElement>(null)
  const theme = useThemeChoice()

  useEffect(() => {
    if (!open) { setSure(false); return }
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); root.current?.querySelector<HTMLButtonElement>('.user-trigger')?.focus() } }
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  const current = (key: string) => key === user.username || key === user.id
  const pick = async (key: string) => {
    if (current(key)) { setOpen(false); return }
    setBusy(key)
    try { await switchUser(key) } finally { setBusy(null); setOpen(false) }
  }

  return (
    <div className="devrole user-menu" ref={root}>
      <button type="button" className="user-trigger" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
        <span className="who"><strong>{user.name}</strong><span className="muted"> · {user.roles.map((r) => ROLE_LABEL[r]).join(', ')}{user.scope ? ` · ${user.scope.join(', ')} only` : ''}</span></span>
        <span className="caret" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="user-pop" role="menu" aria-label="Switch user">
          <div className="user-pop-head">Switch user</div>
          {switchOptions.map((o) => (
            <button key={o.key} type="button" role="menuitemradio" aria-checked={current(o.key)} className="user-opt" disabled={busy != null} onClick={() => pick(o.key)}>
              <span className="avatar sm" aria-hidden="true">{initials(o.name)}</span>
              <span className="opt-text"><span>{o.name}</span><span className="muted small">{ROLE_LABEL[o.role]}{o.scope ? ` · ${o.scope}` : ''}</span></span>
              <span className="tick" aria-hidden="true">{busy === o.key ? '…' : current(o.key) ? '✓' : ''}</span>
            </button>
          ))}
          <div className="user-pop-sep" />
          <div className="user-pop-head" id="theme-head">Theme</div>
          <div role="group" aria-labelledby="theme-head" data-testid="theme-options">
            {THEME_CHOICES.map((t) => (
              <button key={t.key} type="button" role="menuitemradio" aria-checked={theme === t.key} data-theme-option={t.key} className="user-opt" onClick={() => setChoice(t.key)}>
                <span className="opt-text"><span>{t.label}</span>{t.key === 'system' && <span className="muted small">Follows this device</span>}</span>
                <span className="tick" aria-hidden="true">{theme === t.key ? '✓' : ''}</span>
              </button>
            ))}
          </div>
          {(mode === 'keycloak' || STANDALONE) && (
            <>
              <div className="user-pop-sep" />
              <button type="button" role="menuitem" className="user-opt signout" onClick={() => { setOpen(false); signOut() }}>{STANDALONE ? 'Choose another persona' : 'Sign out'}</button>
              {STANDALONE && (
                <button type="button" role="menuitem" className="user-opt signout" title="Forgets every change made in this browser and starts again" onClick={() => (sure ? resetDemoData() : setSure(true))}>
                  {sure ? 'Click again to reset everything' : 'Reset demo data'}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
