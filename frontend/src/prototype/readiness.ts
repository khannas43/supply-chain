import { useSyncExternalStore } from 'react'

// Delivery readiness for the Credibl integration and the other inputs the MVP depends on.
// These are dependencies, not end-user features (workbook, Enhancement Review). Status is set by the delivery team.
export type ReadyStatus = 'awaiting' | 'received' | 'confirmed' | 'blocked'
export const STATUS_LABEL: Record<ReadyStatus, string> = { awaiting: 'Awaiting Credibl', received: 'Received, not yet checked', confirmed: 'Confirmed', blocked: 'Blocked' }

export interface ReadyItem { id: string; area: string; item: string; needed: string; ref: string; owner: string; status: ReadyStatus; note: string; by?: string; at?: string }
export interface ReadyLog { at: string; by: string; item: string; from: string; to: string }

const base = (id: string, area: string, item: string, needed: string, ref: string, owner = 'Credibl'): ReadyItem =>
  ({ id, area, item, needed, ref, owner, status: 'awaiting', note: '' })

export const READINESS: ReadyItem[] = [
  base('payloads', 'Sprint 1', 'Sample payloads for each data product', 'Real field names fix the mapping; the prototype field names are assumptions.', 'CR-02 to CR-10'),
  base('sandbox', 'Sprint 1', 'Sandbox access and credentials', 'Gates the start of the backend integration.', 'CR-02 to CR-10'),
  base('history', 'Data scope', 'Historical data scope', 'How far back each product goes; needed for the 24-month price line and trend views.', 'CR-02 to CR-10'),
  base('pagination', 'API', 'Pagination', 'Sets how collection runs page through registry-sized results.', 'CR-02 to CR-10'),
  base('ratelimit', 'API', 'Rate limits', 'Sets the freshness schedule and retry policy.', 'CR-02 to CR-10'),
  base('sla', 'API', 'Service level and support', 'What happens, and who is told, when the API is unavailable.', 'CR-02 to CR-10'),
  base('coverage', 'Registry', 'Supplier and asset registry coverage, with coordinates', 'Decides whether the supplier map and emerging-supplier list are credible.', 'CR-10'),
  base('taxonomy', 'Taxonomy', 'Taxonomy mapping (Level 1 and Level 2)', 'Maps Credibl indicators to the four scoring dimensions.', 'CR-04'),
  base('rmi', 'Knock-out rule', 'RMI conformant smelter list', 'The RMI knock-out cannot be tested on real data without it. Owner and licence are also open.', 'CR-08, N6', 'Credibl / client'),
  base('rights', 'Licensing', 'Data rights and permitted display and export', 'Confirm before client-facing exports are accepted.', 'CR-11', 'Credibl'),
]

const KEY = 'proto.readiness.v1'
interface State { items: ReadyItem[]; log: ReadyLog[] }
const load = (): State => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (v && Array.isArray(v.items) && Array.isArray(v.log)) {
      // keep newly added checklist items, keep saved status for those already known
      const saved = new Map<string, ReadyItem>(v.items.map((i: ReadyItem) => [i.id, i]))
      return { items: READINESS.map((i) => ({ ...i, ...(saved.get(i.id) ? { status: saved.get(i.id)!.status, note: saved.get(i.id)!.note, by: saved.get(i.id)!.by, at: saved.get(i.id)!.at } : {}) })), log: v.log }
    }
  } catch { /* storage unavailable: defaults */ }
  return { items: READINESS.map((i) => ({ ...i })), log: [] }
}
let state = load()
const listeners = new Set<() => void>()
const emit = () => { try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ } listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export function updateReadiness(id: string, patch: { status?: ReadyStatus; note?: string }, by: string) {
  const old = state.items.find((i) => i.id === id)
  if (!old) return
  const at = new Date().toISOString()
  const next = { ...old, ...patch, by, at }
  const log = patch.status && patch.status !== old.status ? [{ at, by, item: old.item, from: STATUS_LABEL[old.status], to: STATUS_LABEL[patch.status] }, ...state.log].slice(0, 200) : state.log
  state = { items: state.items.map((i) => (i.id === id ? next : i)), log }
  emit()
}

export const useReadiness = () => useSyncExternalStore(subscribe, () => state)
