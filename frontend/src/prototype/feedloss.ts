import { useSyncExternalStore } from 'react'

// A demonstration of feed loss (NFR-08): an admin marks one Credibl feed as lost, and everywhere that feed is used the screen shows its
// last-known values with a Stale marker and the date they are from, while every other screen keeps working. Nothing is hidden or
// shown as current. Prototype: a switch in this browser. In the build, the loss is detected from the feed itself.
// Kept free of other imports on purpose, so any screen or module can read it.
export const FEEDS = [
  { code: 'C-02', label: 'Country supply and reserves' }, { code: 'C-03', label: 'Trade flows' }, { code: 'C-04', label: 'Price references' },
  { code: 'C-05', label: 'Producer and asset registry' }, { code: 'C-07', label: 'Country risk scores' }, { code: 'C-08', label: 'Export controls' },
  { code: 'C-10', label: 'Tariffs and trade measures' }, { code: 'C-11', label: 'Route and chokepoints' }, { code: 'C-12', label: 'Site hazards' },
]
export interface Loss { since: string; by: string }

const KEY = 'proto.feedloss.v1'
const load = (): Record<string, Loss> => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (v && typeof v === 'object') return v } catch { /* none */ }
  return {}
}
let lost = load()
const listeners = new Set<() => void>()
const emit = (next: Record<string, Loss>) => {
  lost = next
  try { localStorage.setItem(KEY, JSON.stringify(lost)) } catch { /* ignore */ }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useFeedLoss = () => useSyncExternalStore(subscribe, () => lost)

export const loseFeed = (code: string, by: string) => { if (!(code in lost)) emit({ ...lost, [code]: { since: new Date().toISOString(), by } }) }
export const restoreFeed = (code: string) => { const { [code]: _gone, ...rest } = lost; emit(rest) }

/** The loss that affects a product, if any. A product string can name several feeds, such as "C-02 / C-07". */
export function lossOf(product: string): ({ code: string } & Loss) | null {
  for (const code of product.match(/C-\d{2}/g) ?? []) if (code in lost) return { code, ...lost[code] }
  return null
}
export const lostCodes = () => Object.keys(lost)
