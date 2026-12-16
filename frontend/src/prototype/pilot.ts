import { useSyncExternalStore } from 'react'
import { DEMO_USERS } from '../auth/demoUsers'
import { SCREEN_VIEW } from '../auth/roles'
import { auditRecord } from './audit'
import { getAccess } from './access'

// The Phase 1 pilot path: watched supplier > source change or labelled simulated event > exposure > re-score > notification > mitigation closure.
// The records mirror the Design Document entities (SupplierWatch, RiskEvent, EventImpact, MitigationAction, Notification) so the build can map them.
// Everything here is invented prototype data and is labelled: "Representative" for pilot inputs, "Simulated" for an event. Kept in this browser.
export const CUSTOMER = 'pilot'
export const COMMODITY = 'tungsten'

/** SupplierWatch: a customer-scoped watch by one person. Current entitlement is required to receive anything (checked at delivery). */
export interface Watch { watch_id: string; customer_id: string; commodity: string; supplier_id: string; user: string; since: string }

/** RiskEvent for a source change: a stable identity, so a repeated observation is the same event (idempotent). Simulated events add their own fields in the risk event module. */
export interface ChangeEvent { event_id: string; version: number; kind: 'source_change'; supplier_id: string; supplier: string; field: string; field_label: string; from: string; to: string; source: string; observed_at: string; simulated: false }

export type DeliveryState = 'Delivered in-app' | 'Suppressed: no current entitlement'
/** Notification: one per recipient and event, with the entitlement check as it stood at delivery. */
export interface Notification {
  notification_id: string; event_id: string; customer_id: string; commodity: string; recipient: string; recipient_role: string | null
  /** Why the person was told: watching the supplier, or being the owner of the decision the event affects. */
  reason: 'watcher' | 'decision_owner'
  decision_id: string | null; simulated: boolean; title: string
  delivery: DeliveryState; checked_at: string; check: string
}

interface State { watches: Watch[]; changes: ChangeEvent[]; notifications: Notification[] }
const KEY = 'proto.pilot.v1'
const load = (): State => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (v && Array.isArray(v.watches)) return { watches: v.watches, changes: v.changes ?? [], notifications: v.notifications ?? [] } } catch { /* none */ }
  return { watches: [], changes: [], notifications: [] }
}
let state = load()
const listeners = new Set<() => void>()
const emit = (next: State) => { state = next; try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ } listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const usePilot = () => useSyncExternalStore(subscribe, () => state)
export const pilotState = () => state
export const setPilotState = (fn: (s: State) => State) => emit(fn(state))

// ---- entitlement, rechecked at every delivery ----
export interface Entitlement { ok: boolean; reason: string; role: string | null }
/** Whether a person may be sent a notice about this commodity right now: the account is active, the customer is entitled, the commodity is in the person's scope,
 *  and the role may open the Watchlist screen (Annex E). Read from the current access records, never from what was true when the watch was made. */
export function entitlementOf(name: string, commodity = COMMODITY): Entitlement {
  const a = getAccess()
  const p = a.people.find((x) => x.name === name)
  if (!p) return { ok: false, reason: 'no current account', role: null }
  if (p.active === false) return { ok: false, reason: 'account disabled', role: p.role }
  const c = a.customers.find((x) => x.id === p.customerId)
  if (!c || !c.commodities.includes(commodity)) return { ok: false, reason: 'customer not entitled to the commodity', role: p.role }
  if (p.scope && !p.scope.includes(commodity)) return { ok: false, reason: 'commodity not in the person’s scope', role: p.role }
  if (!SCREEN_VIEW.MS19.includes(p.role)) return { ok: false, reason: `role ${p.role} has no access to the Watchlist`, role: p.role }
  return { ok: true, reason: `active ${p.role}, customer entitled, ${commodity} in scope`, role: p.role }
}

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
const nowIso = () => new Date().toISOString()

export const watchersOf = (supplierId: string) => state.watches.filter((w) => w.supplier_id === supplierId)
export const isWatchedBy = (supplierId: string, user: string) => state.watches.some((w) => w.supplier_id === supplierId && w.user === user)

export function addWatch(supplierId: string, user: string) {
  if (isWatchedBy(supplierId, user)) return
  emit({ ...state, watches: [...state.watches, { watch_id: `w-${uid()}`, customer_id: CUSTOMER, commodity: COMMODITY, supplier_id: supplierId, user, since: nowIso() }] })
}
export function removeWatch(supplierId: string, user: string) {
  emit({ ...state, watches: state.watches.filter((w) => !(w.supplier_id === supplierId && w.user === user)) })
}

/** Record a source change once (its identity is the supplier, the field and the two values), and notify each current watcher after rechecking entitlement. */
export function recordChange(c: Omit<ChangeEvent, 'event_id' | 'version' | 'kind' | 'observed_at' | 'simulated'>): ChangeEvent | null {
  const id = `chg:${c.supplier_id}:${c.field}:${c.from}>${c.to}`
  if (state.changes.some((x) => x.event_id === id)) return null // the same observation again: idempotent
  const ev: ChangeEvent = { ...c, event_id: id, version: 1, kind: 'source_change', observed_at: nowIso(), simulated: false }
  const notes = watchersOf(c.supplier_id).map((w) => deliver(ev.event_id, w.user, 'watcher', null, false, `${c.supplier}: ${c.field_label} changed`))
  emit({ ...state, changes: [ev, ...state.changes], notifications: [...notes, ...state.notifications] })
  auditRecord('Watchlist', `${c.supplier}: ${c.field_label} changed`, `${c.from} to ${c.to}; source ${c.source}; ${notes.length} notification${notes.length === 1 ? '' : 's'}`, 'System')
  return ev
}

/** Build one notification: the entitlement is checked now, and the result is kept with it. A person without current entitlement gets nothing delivered. */
export function deliver(eventId: string, recipient: string, reason: Notification['reason'], decisionId: string | null, simulated: boolean, title: string): Notification {
  const e = entitlementOf(recipient)
  return { notification_id: `n-${uid()}`, event_id: eventId, customer_id: CUSTOMER, commodity: COMMODITY, recipient, recipient_role: e.role, reason, decision_id: decisionId, simulated, title,
    delivery: e.ok ? 'Delivered in-app' : 'Suppressed: no current entitlement', checked_at: nowIso(), check: e.reason }
}
export const addNotifications = (list: Notification[]) => emit({ ...state, notifications: [...list, ...state.notifications] })
export const demoNames = () => DEMO_USERS.map((u) => u.name)
