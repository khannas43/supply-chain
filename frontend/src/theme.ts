import { useSyncExternalStore } from 'react'

// Light, Dark or System. The choice is kept in this browser only (localStorage), never in the URL and never sent to the server.
// The same logic runs once, before first paint, in index.html (so the page never flashes the wrong theme); keep the two in step.
export type ThemeChoice = 'light' | 'dark' | 'system'
export type ThemeResolved = 'light' | 'dark'
export const THEME_KEY = 'proto.theme.v1'
export const THEME_CHOICES: { key: ThemeChoice; label: string }[] = [
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'system', label: 'System' },
]

const query = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null)

export function readChoice(): ThemeChoice {
  try { const v = localStorage.getItem(THEME_KEY); if (v === 'light' || v === 'dark' || v === 'system') return v } catch { /* storage unavailable: Dark */ }
  return 'dark'
}
export const resolve = (c: ThemeChoice): ThemeResolved => (c === 'system' ? (query()?.matches ? 'dark' : 'light') : c)

// The signed-out page is always Dark, whatever is saved; the saved choice is only used once there is a session and is never changed here.
/** Whether this tab already has a session: a stored sign-in, the demo's persona, or the ?as= shortcut of the dev and demo builds. */
export function hasSession(): boolean {
  try {
    if (new URLSearchParams(window.location.search).has('as')) return true
    for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i) ?? ''; if (k === 'proto.persona' || k.startsWith('oidc.user:')) return true }
  } catch { /* storage unavailable: signed out */ }
  return false
}
let signedOut = typeof window !== 'undefined' && !hasSession()
const inForce = (): ThemeResolved => (signedOut ? 'dark' : resolve(readChoice()))
/** Told by the sign-in code: true while there is no session. */
export function setSignedOut(v: boolean) {
  if (v === signedOut) return
  signedOut = v
  applyTheme(); emit()
}

let version = 0
const listeners = new Set<() => void>()
const emit = () => { version++; listeners.forEach((l) => l()) }

export function applyTheme() {
  const c = readChoice(); const r = inForce(); const e = document.documentElement
  e.dataset.theme = r; e.dataset.themeChoice = c; e.style.colorScheme = r
}

export function setChoice(c: ThemeChoice) {
  try { localStorage.setItem(THEME_KEY, c) } catch { /* the choice then lasts for this page only */ }
  applyTheme(); emit()
}

/** Called once at start-up: applies the saved choice, and follows the operating system (live) and other tabs. */
export function initTheme() {
  applyTheme()
  query()?.addEventListener('change', () => { applyTheme(); emit() })
  window.addEventListener('storage', (e) => { if (e.key === THEME_KEY || e.key === null) { applyTheme(); emit() } })
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useThemeChoice = (): ThemeChoice => { useSyncExternalStore(subscribe, () => version); return readChoice() }
/** The theme in force now ('light' or 'dark'); changes when the choice or the system setting changes. */
export const useResolvedTheme = (): ThemeResolved => { useSyncExternalStore(subscribe, () => version); return inForce() }
