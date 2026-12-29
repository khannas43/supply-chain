import { useSyncExternalStore } from 'react'

// Light, Dark or System. System is the default; explicit choices stay in this browser only.
// The same logic runs once, before first paint, in index.html (so the page never flashes the wrong theme); keep the two in step.
export type ThemeChoice = 'light' | 'dark' | 'system'
export type ThemeResolved = 'light' | 'dark'
export const THEME_KEY = 'proto.theme.v1'

const query = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null)

export function readChoice(): ThemeChoice {
  try { const v = localStorage.getItem(THEME_KEY); if (v === 'light' || v === 'dark' || v === 'system') return v } catch { /* storage unavailable: System */ }
  return 'system'
}
export const resolve = (c: ThemeChoice): ThemeResolved => (c === 'system' ? (query()?.matches ? 'dark' : 'light') : c)

const inForce = (): ThemeResolved => resolve(readChoice())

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
/** The theme in force now ('light' or 'dark'); changes when the choice or the system setting changes. */
export const useResolvedTheme = (): ThemeResolved => { useSyncExternalStore(subscribe, () => version); return inForce() }
