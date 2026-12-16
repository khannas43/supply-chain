import { useSyncExternalStore } from 'react'
import { auditRecord } from './audit'
import {
  DEFAULT_REQUIREMENT, DEFAULT_WEIGHTS, DIMS, compare, confidenceOf, quoteOf, taxonomyVersionInForce, withDataBasis, type DataBasis, type Dim, type PriceBasis, type PriceReference, type Requirement,
} from './data'
import { getSettingsSnapshot } from './settings'
import { riskStamp, type RiskStamp } from '../data/credibl/risk'
import { useDecision } from './pack'

// Saved comparisons: a past comparison kept with its inputs, results, rules and decision, so it can be reopened at a renewal and
// compared with what the same inputs give today (SC-10). A saved result is a record of that day; it is never recalculated in place.
// Part of the pilot path: the saved snapshot is what a simulated event is re-scored against and never changes. Prototype: kept in this browser.
export interface SavedRow { id: string; name: string; country: string; rank: number; overall: number; dims: Record<Dim, number>; total: number; indicative: boolean; confidence: string }
export interface SavedOut { name: string; status: string; reasons: string[] }
export interface SavedPack { version: number; issuedAt: string; reviewedBy: string; recommended: string }
export type SavedReference = Pick<PriceReference, 'basis' | 'used' | 'usdPerT' | 'label' | 'detail' | 'quotes'> & { notice?: string; asOf?: string; source?: string } // notice, asOf and source are absent on older saves
export interface Saved {
  id: string; name: string; savedAt: string; savedBy: string
  requirement: Requirement; weights: Record<Dim, number>; selected: string[]
  ranked: SavedRow[]; notRanked: SavedOut[]
  priceReference?: SavedReference // what the price score was measured against; older saves used the placeholder and did not record it
  dataBasis?: DataBasis // whether stand-in values were allowed into the scores; older saves included them and did not record it
  riskScores?: RiskStamp // the C-07 method, release and score revisions in force when it was saved; older saves did not record them
  rules: ReturnType<typeof getSettingsSnapshot> & { taxonomyVersion?: number | null }
  commodity?: string // the commodity it was about; older saves are tungsten
  customerId?: string // who owns it; older saves belong to the first customer
  shared?: boolean // visible to everyone at the same customer who may see the commodity, not only the person who saved it
  pack: SavedPack | null // the latest issued pack when this was saved
}

/** Work out a comparison as it stands now, in the shape that is saved. */
export const snapshot = (ids: string[], weights: Record<Dim, number>, requirement: Requirement, basis: PriceBasis = 'client', dataBasis: DataBasis = 'demonstration') =>
  withDataBasis(dataBasis, () => snapshotNow(ids, weights, requirement, basis))

function snapshotNow(ids: string[], weights: Record<Dim, number>, requirement: Requirement, basis: PriceBasis) {
  const r = compare(ids, weights, requirement, undefined, basis)
  const ranked: SavedRow[] = r.ranked.map((a, i) => ({
    id: a.supplier.id, name: a.supplier.name, country: a.supplier.country, rank: i + 1, overall: a.overall!,
    dims: Object.fromEntries(DIMS.map((d) => [d.id, a.dims[d.id] as number])) as Record<Dim, number>,
    total: a.landed.total, indicative: a.landed.indicative, confidence: confidenceOf(a.landed, a.coverage, !!quoteOf(a.supplier)?.fx),
  }))
  const notRanked: SavedOut[] = [...r.excluded, ...r.review, ...r.insufficient].map((a) => ({ name: a.supplier.name, status: a.status, reasons: a.reasons }))
  const { basis: b, used, usdPerT, label, detail, quotes, notice, asOf, source } = r.reference
  return { ranked, notRanked, priceReference: { basis: b, used, usdPerT, label, detail, quotes, notice, asOf, source } as SavedReference }
}

const seed = (): Saved[] => {
  const ids = ['A', 'B', 'C', 'E', 'L']
  const { ranked, notRanked, priceReference } = snapshot(ids, DEFAULT_WEIGHTS, DEFAULT_REQUIREMENT)
  return [{
    id: 'seed-1', name: 'APT renewal, first shortlist (example)', savedAt: '2026-11-20T10:30:00.000Z', savedBy: 'Procurement Manager', customerId: 'pilot', shared: true, // the example is shared so every demo user can open it
   
    requirement: { ...DEFAULT_REQUIREMENT, decision: 'renewal' }, weights: { ...DEFAULT_WEIGHTS }, selected: ids, ranked, notRanked, priceReference, dataBasis: 'demonstration',
    rules: { taxonomyVersion: 1, greenBelow: 2.5, redAbove: 3.5, minCoveragePct: 70, priceGoodPct: 95, priceBadPct: 115, defaultWeights: { ...DEFAULT_WEIGHTS }, weightMin: 0, weightMax: 100, limit: 10, lastChange: 'proposed defaults, no changes' },
    pack: null,
  }]
}

const KEY = 'proto.saved.v1'
const load = (): Saved[] => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (Array.isArray(v) && v.length) return v } catch { /* seed */ }
  return seed()
}
let state = load()
const listeners = new Set<() => void>()
const emit = (next: Saved[]) => {
  state = next
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const getSaved = () => state
export const useSaved = () => useSyncExternalStore(subscribe, () => state)

export function saveComparison(name: string, ids: string[], weights: Record<Dim, number>, requirement: Requirement, by: string, pack: SavedPack | null, customerId = 'pilot', shared = false, basis: PriceBasis = 'client', dataBasis: DataBasis = 'demonstration'): string | null {
  const n = name.trim()
  if (!n) return 'Give the comparison a name.'
  if (ids.length < 1) return 'There is nothing to save yet.'
  if (state.some((s) => s.name.toLowerCase() === n.toLowerCase())) return `A saved comparison called “${n}” already exists.`
  const { ranked, notRanked, priceReference } = snapshot(ids, weights, requirement, basis, dataBasis)
  if (!ranked.length) return 'No supplier is ranked, so there is no result to save.'
  const at = new Date().toISOString()
  emit([{ id: `s-${at}`, name: n, savedAt: at, savedBy: by, requirement: { ...requirement }, weights: { ...weights }, selected: [...ids], ranked, notRanked, priceReference, dataBasis, riskScores: riskStamp(), rules: { ...getSettingsSnapshot(), taxonomyVersion: taxonomyVersionInForce() }, pack, commodity: 'tungsten', customerId, shared }, ...state])
  auditRecord('Saved comparisons', `Comparison saved: ${n}`, `${ranked.length} ranked, leader ${ranked[0].name}`, by)
  return null
}

/** The latest issued pack, for recording next to a saved comparison. */
export function usePackForSave(): SavedPack | null {
  const { packs } = useDecision()
  const p = packs[packs.length - 1]
  return p ? { version: p.version, issuedAt: p.issuedAt, reviewedBy: p.reviewedBy, recommended: p.data.recommendation.name } : null
}

/** Share a saved comparison with the rest of the customer's team, or take it back. Only the person who saved it can change this. */
export function setShared(id: string, shared: boolean, by: string): string | null {
  const s = state.find((x) => x.id === id)
  if (!s) return 'Unknown comparison.'
  if (s.savedBy !== by) return `Only ${s.savedBy} can change who sees this comparison.`
  if (!!s.shared === shared) return null
  emit(state.map((x) => (x.id === id ? { ...x, shared } : x)))
  auditRecord('Saved comparisons', `${shared ? 'Shared with the customer' : 'Made private'}: ${s.name}`, shared ? 'Visible to the customer\'s team' : 'Visible only to the person who saved it', by)
  return null
}
/** What one person may see: their own, plus the shared ones of their customer, for commodities they are entitled to. */
export const visibleTo = (s: Saved, who: string, customerId: string, entitled: string[]) =>
  entitled.includes(s.commodity ?? 'tungsten') && (s.savedBy === who || (!!s.shared && (s.customerId ?? 'pilot') === customerId))
