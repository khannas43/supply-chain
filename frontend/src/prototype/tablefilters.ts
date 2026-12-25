// The search and pick lists of each table: kept for the tab's session and forgotten at sign-out. A filter only hides rows.
export interface TableFilter { q: string; picks: Record<string, string> }
export const NO_FILTER: TableFilter = { q: '', picks: {} }
const KEY = 'proto.tablefilters.v1'
const stored = new Map<string, TableFilter>()
const listeners = new Set<() => void>()
let version = 0
const emit = () => { version += 1; listeners.forEach((l) => l()) }
try { for (const [k, v] of Object.entries(JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Record<string, TableFilter>)) stored.set(k, v) } catch { /* private mode or bad value */ }
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(Object.fromEntries(stored))) } catch { /* private mode */ } }

export const subscribeFilters = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const filtersVersion = () => version
export const tableFilter = (key: string) => stored.get(key) ?? NO_FILTER
export const filterOn = (f: TableFilter) => f.q.trim() !== '' || Object.values(f.picks).some(Boolean)
export function setTableFilter(key: string, next: TableFilter) {
  if (filterOn(next) || next.q) stored.set(key, next); else stored.delete(key)
  save(); emit()
}
export function clearTableFilters() { stored.clear(); try { sessionStorage.removeItem(KEY) } catch { /* private mode */ } emit() }
