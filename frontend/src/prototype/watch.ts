import { useEffect, useSyncExternalStore } from 'react'
import { addWatch, isWatchedBy, recordChange, removeWatch, usePilot, watchersOf } from './pilot'
import { auditRecord } from './audit'
import { SUPPLIER_BY_ID, completeness, headline, qualFor, quoteOf, RATING_LABEL, withDataBasis, type Supplier } from './data'
import { currentVersion, recordOf, useMaster } from './master'
import { useQuotes } from './quotes'
import { FLAG_WORD, entitiesLoaded, registryVersion, useC09 } from '../data/credibl/c09'
import { bandOf, countryLabel, isCrediblProducer, producerById, sanctionsOf } from '../data/credibl/producers'
import { producerScoresStored } from '../data/credibl/risk'
import { useSettings } from './settings'

// Watchlist: suppliers someone wants to hear about. A watched supplier's headline rating, sanctions status, qualification, quote and
// record are compared with how they stood when it was last acknowledged; each difference is a notification (NFR-10, Phase 2 candidate).
// Prototype: the changes come from what a user can do in the app (load a quote, record a qualification, change a rule, edit the
// supplier record). A live feed would add changes from Credibl in the build phase. Kept in this browser.
export interface Snap { headline: string; sanctions: string; rmi: string; qualification: string; quote: string; data: string; record: string; /** Credibl's registry version when this was taken, or empty when none is stored (older snapshots have none). */ registry?: string }
export interface Watched { since: string; by: string; snap?: Snap; producer?: ProducerWatch }
// A Credibl producer has no quote, qualification or headline: only what Credibl says is compared. null: that product is switched off or not loaded, so there
// is nothing to compare; "not reported": the product is there and gives no value.
export type ProducerField = 'band' | 'screening' | 'stage' | 'capacity'
export type ProducerValues = Record<ProducerField, string | null>
export interface ProducerWatch { name: string; country: string; values: ProducerValues }
const NOT_REPORTED = 'not reported'
const NOTHING: ProducerValues = { band: null, screening: null, stage: null, capacity: null }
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

export function producerValues(id: string): ProducerValues {
  const p = producerById(id)
  if (!p) return NOTHING
  const band = bandOf(p)
  const caps = p.sites.map((a) => ({ name: a.name, v: a.capacity.value == null ? null : Number(a.capacity.value) }))
  const known = caps.filter((c) => c.v != null && Number.isFinite(c.v))
  const screened = entitiesLoaded() ? sanctionsOf(p) : null
  return {
    // the band as its colour word, never a number
    band: !producerScoresStored(p.sites.map((a) => a.site_id)) ? null : !band || band.rating === 'insufficient' || band.rating === 'unknown' ? NOT_REPORTED : RATING_LABEL[band.rating],
    screening: !screened ? null : screened.entity && screened.flag !== 'not_screened' ? FLAG_WORD[screened.flag] : NOT_REPORTED,
    stage: p.stages.length ? p.stages.join(', ') : NOT_REPORTED,
    capacity: known.length ? known.map((c) => `${p.sites.length > 1 ? `${c.name}: ` : ''}${c.v!.toLocaleString('en-GB')} t WO₃ per year`).join('; ') : NOT_REPORTED,
  }
}
export const PRODUCER_FIELDS: ProducerField[] = ['band', 'screening', 'stage', 'capacity']

export const FIELD_LABEL: Record<keyof Snap | ProducerField, string> = {
  band: 'Producer band', screening: 'Sanctions result', stage: 'Stage', capacity: 'Capacity',
  headline: 'Headline rating', sanctions: 'Sanctions status', rmi: 'RMI smelter status', qualification: `Qualification (${FORM})`,
  quote: 'Quote', data: 'Data completeness', record: 'Supplier record', registry: 'Supplier data (Credibl registry)',
}

/** Where each kind of change comes from, so a notification always names its source. */
export const SOURCE_OF: Record<keyof Snap | ProducerField, string> = {
  band: 'Credibl risk scores (C-07)', screening: 'Credibl sanctions screening (C-09)', stage: 'Credibl producer registry (C-05)', capacity: 'Credibl producer registry (C-05)',
  headline: 'Scoring rules and supplier data in this app', sanctions: 'Sanctions screening (C-09, stand-in)', rmi: 'RMI conformant smelter list',
  qualification: 'Supplier Master, recorded by the delivery team', quote: 'Client quote file', data: 'Supplier data completeness', record: 'Supplier Master record', registry: 'Credibl registry publications (C-05), interim until C-06',
}
export interface Notice { supplierId: string; supplier: string; field: keyof Snap | ProducerField; from: string; to: string; source: string; observedAt: string | null }

/** The name to show, whether or not the registry that holds the producer is loaded. */
export const watchedName = (id: string) => SUPPLIER_BY_ID[id]?.name ?? state.watched[id]?.producer?.name ?? id
export const watchedCountry = (id: string) => SUPPLIER_BY_ID[id]?.country ?? state.watched[id]?.producer?.country ?? ''
// how a watched supplier or producer stands now, to be compared with later
const baseline = (id: string, before?: Watched): Pick<Watched, 'snap' | 'producer'> => {
  if (!isCrediblProducer(id)) return { snap: snapOf(SUPPLIER_BY_ID[id]) }
  const now = producerValues(id); const p = producerById(id)
  const was = before?.producer?.values ?? NOTHING
  return { producer: { name: p?.company ?? before?.producer?.name ?? id, country: p ? countryLabel(p.country) : before?.producer?.country ?? '',
    values: Object.fromEntries(PRODUCER_FIELDS.map((f) => [f, now[f] ?? was[f]])) as ProducerValues } } // a product that is off keeps the last value known
}

export const watchedIds = () => Object.keys(state.watched)
export const isWatched = (id: string) => id in state.watched

export function watch(id: string, by: string) {
  addWatch(id, by) // a person's own watch (SupplierWatch): who is told, rechecked at delivery
  if (isWatched(id)) return
  emit({ watched: { ...state.watched, [id]: { since: new Date().toISOString(), by, ...baseline(id) } } })
  auditRecord('Watchlist', `${watchedName(id)}: watching`, '', by)
}
export function unwatch(id: string, by: string) {
  removeWatch(id, by)
  // the supplier stays on the list while someone else still follows it
  if (watchersOf(id).length > 0) { auditRecord('Watchlist', `${watchedName(id)}: stopped watching`, `still followed by ${watchersOf(id).length}`, by); return }
  const name = watchedName(id)
  const { [id]: _gone, ...rest } = state.watched
  emit({ watched: rest })
  auditRecord('Watchlist', `${name}: stopped watching`, '', by)
}
export { isWatchedBy }
/** Mark a supplier's changes as seen: from now on it is compared with how it stands today. */
export function acknowledge(id: string, by: string) {
  const w = state.watched[id]
  if (!w) return
  emit({ watched: { ...state.watched, [id]: { ...w, ...baseline(id, w) } } })
  auditRecord('Watchlist', `${watchedName(id)}: changes marked as seen`, '', by)
}

/** Everything that has changed for a watched supplier since it was last acknowledged. */
export function useWatch() {
  const s = useWatchState()
  useMaster(); useQuotes(); useSettings(); useC09() // re-check when any of these change
  const pilot = usePilot()
  const notices: Notice[] = []
  const seenAt = (id: string, f: string, from: string, to: string) => pilot.changes.find((c) => c.event_id === `chg:${id}:${f}:${from}>${to}`)?.observed_at ?? null
  const unset: string[] = [] // a producer watched before a product was loaded: take its first value as the starting point, silently
  for (const [id, w] of Object.entries(s.watched)) {
    if (isCrediblProducer(id)) {
      const now = producerValues(id); const was = w.producer?.values ?? NOTHING
      if (PRODUCER_FIELDS.some((f) => was[f] == null && now[f] != null)) unset.push(id)
      for (const f of PRODUCER_FIELDS) {
        const from = was[f]; const to = now[f]
        if (from == null || to == null || from === to) continue // off or not loaded, then or now, is never a change
        notices.push({ supplierId: id, supplier: watchedName(id), field: f, from, to, source: SOURCE_OF[f], observedAt: seenAt(id, f, from, to) })
      }
      continue
    }
    const snap = w.snap; if (!snap || !SUPPLIER_BY_ID[id]) continue
    const now = snapOf(SUPPLIER_BY_ID[id])
    for (const f of Object.keys(now) as (keyof Snap)[]) {
      if (f === 'registry' && (!snap.registry || !now.registry)) continue // no version stored then or now: nothing to say
      if (snap[f] !== now[f]) notices.push({ supplierId: id, supplier: SUPPLIER_BY_ID[id].name, field: f, from: snap[f] ?? '', to: f === 'registry' ? `Supplier data updated by Credibl (${now[f]})` : now[f] ?? '', source: SOURCE_OF[f], observedAt: seenAt(id, f, snap[f] ?? '', now[f] ?? '') })
    }
  }
  const unsetKey = unset.map((id) => `${id}:${JSON.stringify(producerValues(id))}`).join('|')
  useEffect(() => {
    if (!unset.length) return
    const next = { ...state.watched }
    for (const id of unset) {
      const w = next[id]; const now = producerValues(id); const was = w.producer?.values ?? NOTHING
      const p = baseline(id, w).producer!
      next[id] = { ...w, snap: undefined, producer: { ...p, values: Object.fromEntries(PRODUCER_FIELDS.map((f) => [f, was[f] ?? now[f]])) as ProducerValues } }
    }
    emit({ watched: next })
  }, [unsetKey]) // eslint-disable-line react-hooks/exhaustive-deps
  // every change is recorded once with its source and the time it was first seen, and each current watcher is notified (idempotent on the event identity)
  const key = notices.map((n) => `${n.supplierId}:${n.field}:${n.from}>${n.to}`).join('|')
  useEffect(() => { for (const n of notices) recordChange({ supplier_id: n.supplierId, supplier: n.supplier, field: n.field, field_label: FIELD_LABEL[n.field], from: n.from, to: n.to, source: n.source }) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return { watched: s.watched, notices }
}
