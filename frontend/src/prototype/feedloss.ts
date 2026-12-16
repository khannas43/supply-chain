import { useSyncExternalStore } from 'react'
import { PRODUCT_BY_ID, isDelivered } from '../data/products'

// A demonstration of feed loss (NFR-08): an admin marks one Credibl feed as lost, and everywhere that feed is used the screen shows its
// last-known values with a Stale marker and the date they are from, while every other screen keeps working. Nothing is hidden or
// shown as current. Prototype: a switch in this browser. In the build, the loss is detected from the feed itself.
// Kept free of other imports (apart from the product table) on purpose, so any screen or module can read it.
// The products the platform pulls on a schedule (C-01 is reference data and C-09 has no pull specification yet). Names and delivery come from the
// product table, so a feed is never listed as live when its product has not been delivered.
export interface Feed { code: string; label: string; delivered: boolean }
export const FEEDS: Feed[] = ['C-02', 'C-03', 'C-04', 'C-05', 'C-07', 'C-08', 'C-10', 'C-11', 'C-12']
  .map((code) => ({ code, label: PRODUCT_BY_ID[code]?.name ?? code, delivered: isDelivered(code) }))
/** The feeds that can be demonstrated as lost: a feed that was never delivered cannot be lost. */
export const LOSABLE_FEEDS: Feed[] = FEEDS.filter((f) => f.delivered)
export interface Loss { since: string; by: string }

const KEY = 'proto.feedloss.v1'
const load = (): Record<string, Loss> => {
  // only a delivered feed can be lost; a loss saved for a product that was never delivered is ignored
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([code]) => isDelivered(code))) as Record<string, Loss> } catch { /* none */ }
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
