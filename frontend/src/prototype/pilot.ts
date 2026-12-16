import { useSyncExternalStore } from 'react'
import { DEMO_USERS } from '../auth/demoUsers'
import { CAPABILITY, SCREEN_VIEW, type Role } from '../auth/roles'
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

/** The prototype's material-change rule (BR-26 is open): a re-score matters when the rating band changes or the overall score moves by at least `minDelta`.
 *  A setting, shown on the screen as "Prototype rule, to be approved by the client", and copied into every saved event record. */
export interface MaterialRule { bandChange: boolean; minDelta: number; label: string }
export const DEFAULT_RULE: MaterialRule = { bandChange: true, minDelta: 0.5, label: 'Prototype rule, to be approved by the client' }

/** RiskEvent for a simulated event. Always `simulated: true`: the label travels with it into every screen, alert, pack and export. */
export interface SimEvent {
  event_id: string; version: number; kind: 'simulated_disruption'; simulated: true
  supplier_id: string; supplier: string; plant_id: string; product_id: string
  severity_pct: number; duration_months: number
  occurred_at: string; source: string; licence: string; quality: string
  /** The material-change rule in force when the event was recorded. */
  rule: MaterialRule
  by: string
}
/** EventImpact: one affected plant and product, the inputs it used and the result. A missing input gives `exposure_t: null` with the inputs listed in `missing`: never zero. */
export interface EventImpact {
  impact_id: string; event_id: string; event_version: number; customer_id: string
  plant_id: string; plant: string; product_id: string; product: string
  inputs: { volume_t: number | null; inventory_t: number | null; demand_t: number | null; lines_at_plant: number }
  missing: string[]
  exposure_t: number | null; uncovered_t: number | null; demand_share_pct: number | null
  rule_version: string; confidence: string
}

/** ScoreRun for an event: a new score for the selected supplier next to the ORIGINAL decision snapshot, which is read and never written. */
export interface ScoreRun {
  score_run_id: string; event_id: string; event_version: number; decision_id: string; decision_name: string; decision_owner: string
  supplier_id: string; supplier: string; simulated: true
  original: { overall: number; rating: string; dims: Record<string, number> }
  rescored: { overall: number; rating: string; dims: Record<string, number> }
  delta: number
  material: boolean
  /** Which threshold was crossed, in words: a change of rating band, a move of at least the minimum, both, or neither. */
  crossed: string[]
  rule: MaterialRule
  computed_at: string
}

/** MitigationAction: linked event > impact > action. Statuses are the prototype's (BR-28 is open): Open, In progress, Closed. Closure needs an evidence note and records who and when. */
export const ACTION_STATUSES = ['Open', 'In progress', 'Closed'] as const
export type ActionStatus = (typeof ACTION_STATUSES)[number]
export interface MitigationAction {
  action_id: string; event_id: string; event_version: number; impact_id: string; customer_id: string
  decision_id: string | null; decision_name: string | null
  plant: string; product: string
  title: string; owner: string; due: string; status: ActionStatus; evidence: string
  created_by: string; created_at: string
  closed_by: string | null; closed_at: string | null
  simulated: true
}

interface State { watches: Watch[]; changes: ChangeEvent[]; notifications: Notification[]; events: SimEvent[]; impacts: EventImpact[]; rule: MaterialRule; scoreRuns: ScoreRun[]; actions: MitigationAction[] }
const KEY = 'proto.pilot.v1'
const load = (): State => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (v && Array.isArray(v.watches)) return { watches: v.watches, changes: v.changes ?? [], notifications: v.notifications ?? [], events: v.events ?? [], impacts: v.impacts ?? [], rule: v.rule ?? DEFAULT_RULE, scoreRuns: v.scoreRuns ?? [], actions: v.actions ?? [] } } catch { /* none */ }
  return { watches: [], changes: [], notifications: [], events: [], impacts: [], rule: DEFAULT_RULE, scoreRuns: [], actions: [] }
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
/** Who may own a mitigation action: a person with a current account, in the customer and commodity scope, whose role may edit mitigation (Annex E). Checked again when the action is added. */
export function mitigationOwners(): string[] {
  return getAccess().people.filter((p) => { const e = entitlementOf(p.name); return e.ok && !!e.role && CAPABILITY['mitigation.edit'].includes(e.role as Role) }).map((p) => p.name)
}

// ---- the simulated risk event: exposure from the client's own assumptions ----
export const EXPOSURE_RULE_VERSION = 'pilot.exposure.0 (prototype)'
export const SIM_SOURCE = 'Simulator (labelled, pilot)'

/** Exposure for one plant and product. Affected tonnes = contract volume to the plant x severity x duration (months / 12), split equally across the product lines the plant
 *  makes. Uncovered = affected less the stock held at the plant. Any missing input gives "Incomplete: missing <inputs>" and no number: never zero. */
export function exposureFor(inputs: EventImpact['inputs'], severityPct: number, durationMonths: number) {
  const missing: string[] = []
  if (inputs.volume_t == null) missing.push('contract volume')
  if (inputs.inventory_t == null) missing.push('plant inventory')
  if (inputs.demand_t == null) missing.push('product demand')
  if (missing.length) return { missing, exposure_t: null, uncovered_t: null, demand_share_pct: null, confidence: 'Not rated: inputs missing' }
  const affected = (inputs.volume_t! * (severityPct / 100) * (durationMonths / 12)) / Math.max(1, inputs.lines_at_plant)
  const uncovered = Math.max(0, affected - inputs.inventory_t! / Math.max(1, inputs.lines_at_plant))
  const round1 = (n: number) => Math.round(n * 10) / 10
  return { missing, exposure_t: round1(affected), uncovered_t: round1(uncovered), demand_share_pct: round1((affected / inputs.demand_t!) * 100), confidence: 'Low: representative inputs' }
}

/** Record (or correct) a simulated event. The same identity with the same inputs is the same event (idempotent); the same identity with changed inputs is a new version. */
export function recordSimEvent(e: Omit<SimEvent, 'event_id' | 'version' | 'kind' | 'simulated' | 'occurred_at' | 'source' | 'licence' | 'quality' | 'rule'>, impacts: Omit<EventImpact, 'impact_id' | 'event_id' | 'event_version' | 'customer_id'>[]): { event: SimEvent; created: boolean } {
  const id = `sim:${e.supplier_id}:${e.plant_id}:${e.product_id}`
  const prev = state.events.filter((x) => x.event_id === id).sort((a, b) => b.version - a.version)[0]
  if (prev && prev.severity_pct === e.severity_pct && prev.duration_months === e.duration_months) return { event: prev, created: false }
  const ev: SimEvent = { ...e, event_id: id, version: (prev?.version ?? 0) + 1, kind: 'simulated_disruption', simulated: true, occurred_at: nowIso(), source: SIM_SOURCE, licence: 'None: simulated, not source data', quality: 'Simulated', rule: { ...state.rule } }
  const imp: EventImpact[] = impacts.map((i) => ({ ...i, impact_id: `i-${uid()}`, event_id: id, event_version: ev.version, customer_id: CUSTOMER }))
  emit({ ...state, events: [ev, ...state.events], impacts: [...imp, ...state.impacts] })
  auditRecord('Risk event', `Simulated event recorded: ${e.supplier} (version ${ev.version})`, `Simulated; severity ${e.severity_pct}%, ${e.duration_months} months; ${imp.length} impact${imp.length === 1 ? '' : 's'}; ${imp.filter((i) => i.missing.length).length} incomplete`, e.by)
  return { event: ev, created: true }
}
export const impactsOf = (eventId: string, version: number) => state.impacts.filter((i) => i.event_id === eventId && i.event_version === version)

const q = (v: string | number | null) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }
/** The event and its impacts as CSV. The first line and a column on every row say it is simulated. An incomplete row has no exposure figure, never 0. */
export function eventCsv(e: SimEvent, impacts: EventImpact[]): string {
  const L: string[] = []
  L.push(q('SIMULATED EVENT: not a real incident. Representative inputs.'))
  L.push([q('Event'), q(e.event_id), q(`version ${e.version}`), q(`Supplier: ${e.supplier}`), q(`Recorded ${e.occurred_at}`), q(`Rule: ${e.rule.label}; band change ${e.rule.bandChange ? 'yes' : 'no'}; minimum move ${e.rule.minDelta}`)].join(','))
  L.push(['Simulated', 'Plant', 'Product', 'Contract volume (t/yr)', 'Plant inventory (t)', 'Product demand (t/yr)', 'Exposure (t)', 'Not covered by stock (t)', 'Share of product demand (%)', 'Status', 'Rule version', 'Confidence'].map(q).join(','))
  for (const i of impacts) L.push(['Simulated', i.plant, i.product, i.inputs.volume_t ?? 'Not supplied', i.inputs.inventory_t ?? 'Not supplied', i.inputs.demand_t ?? 'Not supplied', i.exposure_t ?? '', i.uncovered_t ?? '', i.demand_share_pct ?? '', i.missing.length ? `Incomplete: missing ${i.missing.join(', ')}` : 'Complete', i.rule_version, i.confidence].map(q).join(','))
  return L.join('\n')
}

export function setRule(rule: Pick<MaterialRule, 'bandChange' | 'minDelta'>, by: string) {
  emit({ ...state, rule: { ...state.rule, ...rule } })
  auditRecord('Risk event', 'Material-change rule changed (prototype rule)', `band change ${rule.bandChange ? 'on' : 'off'}; minimum move ${rule.minDelta}`, by)
}
export const addScoreRuns = (runs: ScoreRun[]) => emit({ ...state, scoreRuns: [...runs, ...state.scoreRuns] })
export const scoreRunsOf = (eventId: string, version: number) => state.scoreRuns.filter((r) => r.event_id === eventId && r.event_version === version)

// ---- mitigation ----
export const actionsOf = (eventId: string, version: number) => state.actions.filter((a) => a.event_id === eventId && a.event_version === version)
export function addAction(a: { impact: EventImpact; title: string; owner: string; due: string; by: string }): string | null {
  if (!a.title.trim()) return 'Describe the action.'
  if (!a.owner) return 'Choose an owner.'
  if (!mitigationOwners().includes(a.owner)) return 'That person cannot own a mitigation action now: no current entitlement, or a role that cannot edit mitigation.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.due) || Number.isNaN(Date.parse(a.due))) return 'Give a due date.'
  const run = state.scoreRuns.find((r) => r.event_id === a.impact.event_id && r.event_version === a.impact.event_version)
  const act: MitigationAction = {
    action_id: `a-${uid()}`, event_id: a.impact.event_id, event_version: a.impact.event_version, impact_id: a.impact.impact_id, customer_id: CUSTOMER,
    decision_id: run?.decision_id ?? null, decision_name: run?.decision_name ?? null, plant: a.impact.plant, product: a.impact.product,
    title: a.title.trim(), owner: a.owner, due: a.due, status: 'Open', evidence: '', created_by: a.by, created_at: nowIso(), closed_by: null, closed_at: null, simulated: true,
  }
  emit({ ...state, actions: [act, ...state.actions] })
  auditRecord('Risk event', `Mitigation action added (simulated): ${act.title}`, `${act.plant}, ${act.product}; owner ${act.owner}; due ${act.due}; event ${act.event_id} version ${act.event_version}`, a.by)
  return null
}
export function updateAction(id: string, patch: { status?: ActionStatus; evidence?: string }, by: string): string | null {
  const cur = state.actions.find((x) => x.action_id === id)
  if (!cur) return 'No such action.'
  if (cur.status === 'Closed') return 'A closed action is a record and is not changed.'
  const status = patch.status ?? cur.status
  const evidence = patch.evidence ?? cur.evidence
  if (status === 'Closed') {
    if (!evidence.trim()) return 'Closing an action needs an evidence note.'
    emit({ ...state, actions: state.actions.map((x) => (x.action_id === id ? { ...x, status, evidence: evidence.trim(), closed_by: by, closed_at: nowIso() } : x)) })
    auditRecord('Risk event', `Mitigation action closed (simulated): ${cur.title}`, `closed by ${by}; evidence: ${evidence.trim()}`, by)
    return null
  }
  emit({ ...state, actions: state.actions.map((x) => (x.action_id === id ? { ...x, status, evidence } : x)) })
  if (status !== cur.status) auditRecord('Risk event', `Mitigation action ${status.toLowerCase()} (simulated): ${cur.title}`, `owner ${cur.owner}`, by)
  return null
}

/** What goes into an issued decision pack: each simulated event (latest version) with its impacts, re-score and actions, all marked Simulated. */
export interface PackEvent {
  event_id: string; version: number; supplier: string; simulated: true; occurred_at: string; severity_pct: number; duration_months: number; rule: string
  impacts: { plant: string; product: string; exposure: string }[]
  rescores: { decision: string; original: string; rescored: string; material: boolean; crossed: string }[]
  actions: MitigationAction[]
}
export function packEvents(): PackEvent[] {
  const latest = new Map<string, SimEvent>()
  for (const e of state.events) { const c = latest.get(e.event_id); if (!c || e.version > c.version) latest.set(e.event_id, e) }
  return [...latest.values()].map((e) => ({
    event_id: e.event_id, version: e.version, supplier: e.supplier, simulated: true as const, occurred_at: e.occurred_at, severity_pct: e.severity_pct, duration_months: e.duration_months, rule: e.rule.label,
    impacts: impactsOf(e.event_id, e.version).map((i) => ({ plant: i.plant, product: i.product, exposure: i.missing.length ? `Incomplete: missing ${i.missing.join(', ')}` : `${i.exposure_t} t affected, ${i.uncovered_t} t not covered by stock` })),
    rescores: state.scoreRuns.filter((r) => r.event_id === e.event_id && r.event_version === e.version).map((r) => ({ decision: r.decision_name, original: r.original.rating, rescored: r.rescored.rating, material: r.material, crossed: r.crossed.join('; ') || 'none' })),
    actions: actionsOf(e.event_id, e.version),
  }))
}
