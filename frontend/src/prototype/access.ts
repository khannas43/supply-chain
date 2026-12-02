import { useSyncExternalStore } from 'react'
import { DEMO_USERS } from '../auth/demoUsers'
import { ROLE_LABEL, type Role } from '../auth/roles'
import { auditRecord } from './audit'
import { publishedPacks } from './packs'

// Which commodities each customer may see, and each user's role and commodity scope inside that entitlement (PF-04, PF-06).
// Prototype: this records and checks assignments so they can be reviewed. Real sign-in roles and scope still come from Keycloak,
// and the data is kept in this browser; connecting the two is build-phase work.
export interface Customer { id: string; name: string; commodities: string[] }
export interface Person { username: string; name: string; role: Role; scope: string[] | null; customerId: string; changed: string | null } // scope null = every entitled commodity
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
