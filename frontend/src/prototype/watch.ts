import { useEffect, useSyncExternalStore } from 'react'
import { addWatch, isWatchedBy, recordChange, removeWatch, usePilot, watchersOf } from './pilot'
import { auditRecord } from './audit'
import { SUPPLIER_BY_ID, completeness, headline, qualFor, quoteOf, RATING_LABEL, withDataBasis, type Supplier } from './data'
import { currentVersion, recordOf, useMaster } from './master'
import { useQuotes } from './quotes'
import { registryVersion } from '../data/credibl/c09'
import { useSettings } from './settings'

// Watchlist: suppliers someone wants to hear about. A watched supplier's headline rating, sanctions status, qualification, quote and
// record are compared with how they stood when it was last acknowledged; each difference is a notification (NFR-10, Phase 2 candidate).
// Prototype: the changes come from what a user can do in the app (load a quote, record a qualification, change a rule, edit the
// supplier record). A live feed would add changes from Credibl in the build phase. Kept in this browser.
export interface Snap { headline: string; sanctions: string; rmi: string; qualification: string; quote: string; data: string; record: string; /** Credibl's registry version when this was taken, or empty when none is stored (older snapshots have none). */ registry?: string }
export interface Watched { since: string; by: string; snap: Snap }
interface State { watched: Record<string, Watched> }

const FORM = 'APT'
const KEY = 'proto.watch.v1'
const load = (): State => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (v && v.watched) return v } catch { /* none */ }
  return { watched: {} }
}
let state = load()
const listeners = new Set<() => void>()
const emit = (next: State) => {
  state = next
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const useWatchState = () => useSyncExternalStore(subscribe, () => state)

const QUAL_LABEL: Record<string, string> = { qualified: 'Qualified', pending: 'Pending', not_qualified: 'Not qualified', unknown: 'Unknown' }
const money = (n: number | undefined) => (n == null ? 'No quote' : `USD ${Math.round(n).toLocaleString('en-GB')} per t`)

// Taken on the demonstration basis whatever the screen shows, so choosing a different data basis is never reported as a change in the supplier.
export const snapOf = (s: Supplier): Snap => withDataBasis('demonstration', () => snapNow(s))
function snapNow(s: Supplier): Snap {
  const q = quoteOf(s)
  return {
    headline: RATING_LABEL[headline(s)], sanctions: s.sanctions, rmi: s.rmi, qualification: QUAL_LABEL[qualFor(s, FORM)],
    quote: money(q?.priceUsdPerT) + (q?.missing?.length ? ` (${q.missing.join(', ')} unknown)` : ''),
    data: `${Math.round(completeness(s) * 100)}%`, record: `Record version ${currentVersion(recordOf(s.id))}`,
    registry: registryText(),
  }
}

/** Interim, until C-06: the registry's published version number, from the stored C-05 publications (a poll that is not allowed shows nothing). */
const registryText = () => { const n = registryVersion(); return n == null ? '' : `registry version ${n}` }

export const FIELD_LABEL: Record<keyof Snap, string> = {
  headline: 'Headline rating', sanctions: 'Sanctions status', rmi: 'RMI smelter status', qualification: `Qualification (${FORM})`,
  quote: 'Quote', data: 'Data completeness', record: 'Supplier record', registry: 'Supplier data (Credibl registry)',
}

/** Where each kind of change comes from, so a notification always names its source. */
export const SOURCE_OF: Record<keyof Snap, string> = {
  headline: 'Scoring rules and supplier data in this app', sanctions: 'Sanctions screening (C-09, stand-in)', rmi: 'RMI conformant smelter list',
  qualification: 'Supplier Master, recorded by the delivery team', quote: 'Client quote file', data: 'Supplier data completeness', record: 'Supplier Master record', registry: 'Credibl registry publications (C-05), interim until C-06',
}
export interface Notice { supplierId: string; supplier: string; field: keyof Snap; from: string; to: string; source: string; observedAt: string | null }

export const watchedIds = () => Object.keys(state.watched)
export const isWatched = (id: string) => id in state.watched

export function watch(id: string, by: string) {
  addWatch(id, by) // a person's own watch (SupplierWatch): who is told, rechecked at delivery
  if (isWatched(id)) return
  emit({ watched: { ...state.watched, [id]: { since: new Date().toISOString(), by, snap: snapOf(SUPPLIER_BY_ID[id]) } } })
  auditRecord('Watchlist', `${SUPPLIER_BY_ID[id].name}: watching`, '', by)
}
export function unwatch(id: string, by: string) {
  removeWatch(id, by)
  // the supplier stays on the list while someone else still follows it
  if (watchersOf(id).length > 0) { auditRecord('Watchlist', `${SUPPLIER_BY_ID[id].name}: stopped watching`, `still followed by ${watchersOf(id).length}`, by); return }
  const { [id]: _gone, ...rest } = state.watched
  emit({ watched: rest })
  auditRecord('Watchlist', `${SUPPLIER_BY_ID[id].name}: stopped watching`, '', by)
}
export { isWatchedBy }
/** Mark a supplier's changes as seen: from now on it is compared with how it stands today. */
export function acknowledge(id: string, by: string) {
  const w = state.watched[id]
  if (!w) return
  emit({ watched: { ...state.watched, [id]: { ...w, snap: snapOf(SUPPLIER_BY_ID[id]) } } })
  auditRecord('Watchlist', `${SUPPLIER_BY_ID[id].name}: changes marked as seen`, '', by)
}

/** Everything that has changed for a watched supplier since it was last acknowledged. */
export function useWatch() {
  const s = useWatchState()
  useMaster(); useQuotes(); useSettings() // re-check when any of these change
  const pilot = usePilot()
  const notices: Notice[] = []
  for (const [id, w] of Object.entries(s.watched)) {
    const now = snapOf(SUPPLIER_BY_ID[id])
    for (const f of Object.keys(FIELD_LABEL) as (keyof Snap)[]) {
      if (f === 'registry' && (!w.snap.registry || !now.registry)) continue // no version stored then or now: nothing to say
      if (w.snap[f] !== now[f]) {
        const ev = pilot.changes.find((c) => c.event_id === `chg:${id}:${f}:${w.snap[f]}>${now[f]}`)
        notices.push({ supplierId: id, supplier: SUPPLIER_BY_ID[id].name, field: f, from: w.snap[f] ?? '', to: f === 'registry' ? `Supplier data updated by Credibl (${now[f]})` : now[f] ?? '', source: SOURCE_OF[f], observedAt: ev?.observed_at ?? null })
      }
    }
  }
  // every change is recorded once with its source and the time it was first seen, and each current watcher is notified (idempotent on the event identity)
  const key = notices.map((n) => `${n.supplierId}:${n.field}:${n.from}>${n.to}`).join('|')
  useEffect(() => { for (const n of notices) recordChange({ supplier_id: n.supplierId, supplier: n.supplier, field: n.field, field_label: FIELD_LABEL[n.field], from: n.from, to: n.to, source: n.source }) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return { watched: s.watched, notices }
}
