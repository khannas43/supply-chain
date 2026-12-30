import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react'
import { DemoUsers } from './DemoUsers'

export const PREFILL_KEY = 'login.prefill' // set when the user menu sends someone back here to sign in as another account

const Icon = ({ children }: { children: React.ReactNode }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)

// The signed-out page: a theme-aware background with a centred sign-in card and the demo accounts below it.
export function SignIn({ onSubmit, error }: {
  onSubmit: (username: string, password: string) => Promise<void>
  error: string | null
}) {
  const [username, setUsername] = useState(() => {
    try { return sessionStorage.getItem(PREFILL_KEY) ?? '' } catch { return '' } // read only here: React runs initialisers twice in development
  })
  useEffect(() => { try { sessionStorage.removeItem(PREFILL_KEY) } catch { /* ignore */ } }, [])
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [shown, setShown] = useState(false)
  const [caps, setCaps] = useState(false)
  const [tries, setTries] = useState(0) // changes on each failed attempt, so the card shakes again

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || !username.trim() || !password) return
    setBusy(true)
    try { await onSubmit(username.trim(), password) } finally { setBusy(false); setTries((n) => n + 1) }
  }
  const capsCheck = (e: KeyboardEvent) => setCaps(e.getModifierState?.('CapsLock') ?? false)

  return (
    <div className="login-page">
      <main className="login-main">
        <div className="login-brand" aria-hidden="true">
          <svg width="30" height="30" viewBox="0 0 32 32" fill="none">
            <path d="M16 3l11 6.3v12.4L16 28 5 21.7V9.3L16 3z" fill="var(--brand-1)" />
            <path d="M16 3l11 6.3L16 15.6 5 9.3 16 3z" fill="var(--brand-2)" />
            <path d="M16 15.6V28L5 21.7V9.3l11 6.3z" fill="var(--brand-3)" />
          </svg>
        </div>
        <h1 className="sr-only">Sign in</h1>
        <p className="login-sub">Sign in to compare commodity suppliers on landed cost and risk.</p>

        <form className="login-box" onSubmit={submit} aria-label="Sign in" key={error ? tries : 'ok'} data-failed={error ? 'true' : undefined}>
          {error && <div className="login-error" role="alert"><Icon><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></Icon><span>{error}</span></div>}
          <div className="field">
            <label htmlFor="login-user">User name</label>
            <div className="input-icon">
              <span className="lead" aria-hidden="true"><Icon><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></Icon></span>
              <input id="login-user" name="username" autoComplete="username" autoFocus={!username} placeholder="for example risk.analyst.a" value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="login-pass">Password</label>
            <div className="input-icon pass-wrap">
              <span className="lead" aria-hidden="true"><Icon><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></Icon></span>
              <input id="login-pass" name="password" type={shown ? 'text' : 'password'} autoComplete="current-password" autoFocus={!!username} value={password}
                onChange={(e) => setPassword(e.target.value)} onKeyUp={capsCheck} onKeyDown={capsCheck} onBlur={() => setCaps(false)} />
              <button type="button" className="eye" onClick={() => setShown((v) => !v)} aria-pressed={shown} aria-label={shown ? 'Hide password' : 'Show password'} title={shown ? 'Hide password' : 'Show password'}>
                <Icon><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" /><circle cx="12" cy="12" r="3" />{shown && <line x1="3" y1="3" x2="21" y2="21" />}</Icon>
              </button>
            </div>
            {caps && <span className="login-caps" role="status">Caps Lock is on</span>}
          </div>
          <button type="submit" id="login-submit" className="login-submit" data-ready={username.trim() && password ? 'true' : 'false'} disabled={busy || !username.trim() || !password}>
            {busy && <span className="spinner" aria-hidden="true" />}{busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="login-users">
          <DemoUsers onPick={(u, p) => { setUsername(u); if (p) setPassword(p); setShown(false); setTimeout(() => document.getElementById(p ? 'login-submit' : 'login-pass')?.focus(), 0) }} />
        </div>
        <p className="login-foot">Prototype with representative data. Access depends on your role.</p>
      </main>
    </div>
  )
}
