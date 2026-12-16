import { useSyncExternalStore } from 'react'
import { DEMO_USERS } from '../auth/demoUsers'
import { ROLE_LABEL, SCREEN_VIEW, type Role, type ScreenId } from '../auth/roles'
import { auditRecord } from './audit'
import { publishedPacks } from './packs'

// Which commodities each customer may see, and each user's role and commodity scope inside that entitlement (PF-04, PF-06).
// Prototype: an assignment made here applies to that person the next time their session is built (their menu, screens and commodities
// change), and an account can be disabled. Data is kept in this browser; in the build the same changes are made in Keycloak.
export interface Customer { id: string; name: string; commodities: string[] }
export interface Person { username: string; name: string; role: Role; scope: string[] | null; customerId: string; changed: string | null; active?: boolean; invited?: boolean } // scope null = every entitled commodity
interface State { customers: Customer[]; people: Person[] }

export const ALL_COMMODITIES = ['tungsten', 'wheat']
export const isLive = (c: string) => c === 'tungsten' || publishedPacks().some((p) => p.id === c)

const seed = (): State => ({
  customers: [{ id: 'pilot', name: 'Pilot client', commodities: ['tungsten'] }],
  people: [
    ...DEMO_USERS.map((u): Person => ({ username: u.username, name: u.name, role: u.role, scope: u.scope ? ['tungsten'] : null, customerId: 'pilot', changed: null })),
    { username: 'risk.analyst.b', name: 'Risk Analyst B', role: 'analyst', scope: null, customerId: 'pilot', changed: null },
    { username: 'tungsten.analyst', name: 'Tungsten Analyst', role: 'analyst', scope: ['tungsten'], customerId: 'pilot', changed: null },
  ],
})
const KEY = 'proto.access.v1'
const load = (): State => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (v && Array.isArray(v.customers) && Array.isArray(v.people)) return v } catch { /* seed */ }
  return seed()
}
let state = load()
const listeners = new Set<() => void>()
const emit = (next: State) => {
  state = next
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const getAccess = () => state
export const useAccess = () => useSyncExternalStore(subscribe, () => state)

const scopeText = (p: { scope: string[] | null }) => (p.scope ? p.scope.join(', ') + ' only' : 'all entitled commodities')

/** A user's scope can never go beyond what their customer is entitled to. */
export function scopeProblem(customerId: string, scope: string[] | null): string | null {
  const c = state.customers.find((x) => x.id === customerId)
  if (!c) return 'Unknown customer.'
  if (scope && scope.length === 0) return 'Choose at least one commodity, or leave the scope open to every entitled commodity.'
  const over = (scope ?? []).filter((x) => !c.commodities.includes(x))
  return over.length ? `${over.join(', ')} ${over.length > 1 ? 'are' : 'is'} not in ${c.name}'s entitlement.` : null
}

export function setEntitlement(customerId: string, commodities: string[], by: string): string | null {
  const c = state.customers.find((x) => x.id === customerId)
  if (!c) return 'Unknown customer.'
  if (!commodities.length) return 'A customer needs at least one commodity.'
  const stuck = state.people.filter((p) => p.customerId === customerId && p.scope && p.scope.some((s) => !commodities.includes(s)))
  if (stuck.length) return `${stuck.map((p) => p.username).join(', ')} ${stuck.length > 1 ? 'are' : 'is'} scoped to a commodity you are removing. Change their scope first.`
  emit({ ...state, customers: state.customers.map((x) => (x.id === customerId ? { ...x, commodities } : x)) })
  auditRecord('Access', `${c.name}: entitlement changed`, `${c.commodities.join(', ')} → ${commodities.join(', ')}`, by)
  return null
}

export function setPerson(username: string, role: Role, scope: string[] | null, by: string): string | null {
  const p = state.people.find((x) => x.username === username)
  if (!p) return 'Unknown user.'
  if (p.name === by && p.role !== role) return 'You cannot change your own role. Ask another administrator.'
  const problem = scopeProblem(p.customerId, scope)
  if (problem) return problem
  if (p.role === role && JSON.stringify(p.scope) === JSON.stringify(scope)) return null
  const at = new Date().toISOString()
  emit({ ...state, people: state.people.map((x) => (x.username === username ? { ...x, role, scope, changed: at } : x)) })
  auditRecord('Access', `${username}: access changed`, `${ROLE_LABEL[p.role]}, ${scopeText(p)} → ${ROLE_LABEL[role]}, ${scopeText({ scope })}`, by)
  return null
}
export const scopeLabel = scopeText

export function addCustomer(name: string, commodities: string[], by: string): string | null {
  const n = name.trim()
  if (!n) return 'Give the customer a name.'
  if (state.customers.some((c) => c.name.toLowerCase() === n.toLowerCase())) return `A customer called “${n}” already exists.`
  if (!commodities.length) return 'A customer needs at least one commodity.'
  const id = n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `customer-${state.customers.length + 1}`
  emit({ ...state, customers: [...state.customers, { id, name: n, commodities }] })
  auditRecord('Access', `${n}: customer added`, `Entitled to ${commodities.join(', ')}`, by)
  return null
}

/** Move a user to another customer. Their scope must fit that customer's entitlement, so one customer's users never reach another's commodities. */
export function moveUser(username: string, customerId: string, by: string): string | null {
  const p = state.people.find((x) => x.username === username)
  const to = state.customers.find((c) => c.id === customerId)
  if (!p || !to) return 'Unknown user or customer.'
  const problem = scopeProblem(customerId, p.scope)
  if (problem) return `${problem} Change ${username}'s scope first.`
  if (p.customerId === customerId) return null
  const from = state.customers.find((c) => c.id === p.customerId)
  emit({ ...state, people: state.people.map((x) => (x.username === username ? { ...x, customerId, changed: new Date().toISOString() } : x)) })
  auditRecord('Access', `${username}: moved to another customer`, `${from?.name ?? p.customerId} → ${to.name}`, by)
  return null
}

// ---- the assignment that applies to a signed-in person (PF-04, PF-06) ----
const find = (u: { username?: string; name: string }) => state.people.find((p) => p.username === u.username) ?? state.people.find((p) => p.name === u.name)
/** Apply what Users and entitlements says about this person on top of what the sign-in gave. A disabled account has no role. */
export function applyAssignment<T extends { username?: string; name: string; roles: Role[]; scope: never[] | string[] | null }>(u: T, people: Person[]): T & { disabled?: boolean } {
  const p = people.find((x) => x.username === u.username) ?? people.find((x) => x.name === u.name)
  if (!p) return u
  if (p.active === false) return { ...u, roles: [], disabled: true }
  return { ...u, roles: [p.role], scope: (p.scope ?? u.scope) as T['scope'] }
}
export const assignmentOf = find

export function setActive(username: string, active: boolean, by: string): string | null {
  const p = state.people.find((x) => x.username === username)
  if (!p) return 'Unknown user.'
  if (p.name === by && !active) return 'You cannot disable your own account.'
  if ((p.active !== false) === active) return null
  emit({ ...state, people: state.people.map((x) => (x.username === username ? { ...x, active, changed: new Date().toISOString() } : x)) })
  auditRecord('Access', `${username}: account ${active ? 'enabled' : 'disabled'}`, active ? 'Can sign in again' : 'Sign-in is refused until enabled again', by)
  return null
}

export function addUser(username: string, name: string, role: Role, customerId: string, by: string): string | null {
  const u = username.trim().toLowerCase()
  const n = name.trim()
  if (!/^[a-z][a-z0-9._-]{2,30}$/.test(u)) return 'The user id needs 3 to 31 characters: letters, digits, dot, dash or underscore, starting with a letter.'
  if (!n) return 'Give the user a name.'
  if (state.people.some((p) => p.username === u)) return `A user called “${u}” already exists.`
  if (!state.customers.some((c) => c.id === customerId)) return 'Choose a customer.'
  emit({ ...state, people: [...state.people, { username: u, name: n, role, scope: null, customerId, changed: new Date().toISOString(), invited: true }] })
  auditRecord('Access', `${u}: user added`, `${ROLE_LABEL[role]} at ${state.customers.find((c) => c.id === customerId)?.name}; invitation recorded`, by)
  return null
}

// ---- one rule for every way in: screen, export, alert and API (NFR-02) ----
export type Channel = 'screen' | 'export' | 'alert' | 'api'
export const CHANNELS: { id: Channel; label: string; screen: ScreenId }[] = [
  { id: 'screen', label: 'Open a screen', screen: 'MS11' },
  { id: 'export', label: 'Export a decision pack', screen: 'MS06' },
  { id: 'alert', label: 'Receive a watchlist notification', screen: 'MS19' },
  { id: 'api', label: 'Read the data through the API', screen: 'MS11' },
]
export interface Access { allowed: boolean; reason: string }
export function checkAccess(username: string, commodity: string, channel: Channel): Access {
  const p = state.people.find((x) => x.username === username)
  const ch = CHANNELS.find((c) => c.id === channel)!
  if (!p) return { allowed: false, reason: 'Unknown user.' }
  if (p.active === false) return { allowed: false, reason: 'The account is disabled.' }
  const c = state.customers.find((x) => x.id === p.customerId)
  if (!c?.commodities.includes(commodity)) return { allowed: false, reason: `${c?.name ?? 'The customer'} is not entitled to ${commodity}.` }
  if (p.scope && !p.scope.includes(commodity)) return { allowed: false, reason: `${p.name} is scoped to ${p.scope.join(', ')} only.` }
  if (!SCREEN_VIEW[ch.screen].includes(p.role)) return { allowed: false, reason: `${ROLE_LABEL[p.role]} cannot ${ch.label.toLowerCase()}.` }
  return { allowed: true, reason: `${ROLE_LABEL[p.role]} at ${c.name}, entitled to ${commodity}.` }
}
/** The same check, with a refusal written to the audit log. */
export function enforce(u: { username?: string; name: string }, commodity: string, channel: Channel): Access {
  const p = find(u)
  if (!p) return { allowed: true, reason: 'Not a listed user.' }
  const r = checkAccess(p.username, commodity, channel)
  if (!r.allowed) auditRecord('Access', `Refused: ${CHANNELS.find((c) => c.id === channel)!.label.toLowerCase()}`, `${p.username}, ${commodity}: ${r.reason}`, p.name)
  return r
}
