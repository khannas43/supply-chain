import { useSyncExternalStore } from 'react'
import { OFFLINE_PROTOTYPE, onRescope, enqueue, latest, loadLive, nextId, prepareWrite, registerStore, saveLive, syncStore } from './net'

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
const STORE = 'readiness'
interface State { items: ReadyItem[]; log: ReadyLog[] }
const catalogue = (): ReadyItem[] => READINESS.map((i) => ({ ...i }))
const mergeItems = (saved: ReadyItem[]): ReadyItem[] => {
  const known = new Map(saved.map((i) => [i.id, i]))
  return READINESS.map((i) => ({ ...i, ...(known.get(i.id) ? { status: known.get(i.id)!.status, note: known.get(i.id)!.note, by: known.get(i.id)!.by, at: known.get(i.id)!.at } : {}) }))
}
function load(): State {
  const take = (v: Partial<State> | null): State | null => (v && Array.isArray(v.items) && Array.isArray(v.log) ? { items: mergeItems(v.items), log: v.log } : null)
  if (OFFLINE_PROTOTYPE) {
    try { return take(JSON.parse(localStorage.getItem(KEY) ?? 'null')) ?? { items: catalogue(), log: [] } } catch { return { items: catalogue(), log: [] } }
  }
  return take(loadLive<State>(STORE)) ?? { items: catalogue(), log: [] }
}
let state = load()
let baseline: State = { items: state.items.map((i) => ({ ...i })), log: [...state.log] }
const listeners = new Set<() => void>()
type Remote = State & { version: number }
function show(next: State) {
  state = next
  if (OFFLINE_PROTOTYPE) { try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ } }
  else saveLive(STORE, state)
  listeners.forEach((l) => l())
}
const reflects = (remote: Remote) => JSON.stringify(mergeItems(remote.items)) === JSON.stringify(state.items) && JSON.stringify(remote.log) === JSON.stringify(state.log)
registerStore<Remote>(STORE, { getPath: '/readiness', reflects, resend: () => true })
onRescope(() => { state = load(); baseline = { items: state.items.map((i) => ({ ...i })), log: [...state.log] }; listeners.forEach((l) => l()) })
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export async function refreshReadiness() {
  await syncStore<Remote>(STORE, '/readiness', reflects, (remote) => {
    if (remote.version === 0) return
    baseline = { items: mergeItems(remote.items), log: remote.log }
    show(baseline)
  })
}

function emit(next: State) {
  const refused = prepareWrite()
  if (refused) return
  if (OFFLINE_PROTOTYPE) { show(next); baseline = { items: next.items.map((i) => ({ ...i })), log: [...next.log] }; return }
  const id = nextId(STORE)
  show(next)
  enqueue<Remote>(STORE, id, { method: 'PUT', path: '/readiness', body: { items: next.items, log: next.log } }, '/readiness', {
    adopt: (saved) => {
      baseline = { items: mergeItems(saved.items), log: saved.log }
      if (latest(STORE, id)) show(baseline)
    },
    restore: (remote) => {
      const got = remote && remote.version > 0 ? { items: mergeItems(remote.items), log: remote.log } : { items: baseline.items.map((i) => ({ ...i })), log: [...baseline.log] }
      baseline = got
      show(got)
    },
  })
}

export function updateReadiness(id: string, patch: { status?: ReadyStatus; note?: string }, by: string) {
  const old = state.items.find((i) => i.id === id)
  if (!old) return
  const at = new Date().toISOString()
  const next = { ...old, ...patch, by, at }
  const log = patch.status && patch.status !== old.status ? [{ at, by, item: old.item, from: STATUS_LABEL[old.status], to: STATUS_LABEL[patch.status] }, ...state.log].slice(0, 200) : state.log
  emit({ items: state.items.map((i) => (i.id === id ? next : i)), log })
}

export const useReadiness = () => useSyncExternalStore(subscribe, () => state)
