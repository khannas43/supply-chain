import { useSyncExternalStore } from 'react'
import { auditRecord } from './audit'
import {
  DEFAULT_REQUIREMENT, DEFAULT_WEIGHTS, DIMS, compare, confidenceOf, quoteOf, taxonomyVersionInForce, type Dim, type Requirement,
} from './data'
import { getSettingsSnapshot } from './settings'
import { useDecision } from './pack'

// Saved comparisons: a past comparison kept with its inputs, results, rules and decision, so it can be reopened at a renewal and
// compared with what the same inputs give today (SC-10). A saved result is a record of that day; it is never recalculated in place.
// Phase 2 candidate. Prototype: kept in this browser.
export interface SavedRow { id: string; name: string; country: string; rank: number; overall: number; dims: Record<Dim, number>; total: number; indicative: boolean; confidence: string }
export interface SavedOut { name: string; status: string; reasons: string[] }
export interface SavedPack { version: number; issuedAt: string; reviewedBy: string; recommended: string }
export interface Saved {
  id: string; name: string; savedAt: string; savedBy: string
  requirement: Requirement; weights: Record<Dim, number>; selected: string[]
  ranked: SavedRow[]; notRanked: SavedOut[]
  rules: ReturnType<typeof getSettingsSnapshot> & { taxonomyVersion?: number | null }
  commodity?: string // the commodity it was about; older saves are tungsten
  pack: SavedPack | null // the latest issued pack when this was saved
}

/** Work out a comparison as it stands now, in the shape that is saved. */
export function snapshot(ids: string[], weights: Record<Dim, number>, requirement: Requirement) {
  const r = compare(ids, weights, requirement)
  const ranked: SavedRow[] = r.ranked.map((a, i) => ({
    id: a.supplier.id, name: a.supplier.name, country: a.supplier.country, rank: i + 1, overall: a.overall!,
    dims: Object.fromEntries(DIMS.map((d) => [d.id, a.dims[d.id] as number])) as Record<Dim, number>,
    total: a.landed.total, indicative: a.landed.indicative, confidence: confidenceOf(a.landed, a.coverage, !!quoteOf(a.supplier)?.fx),
  }))
  const notRanked: SavedOut[] = [...r.excluded, ...r.review, ...r.insufficient].map((a) => ({ name: a.supplier.name, status: a.status, reasons: a.reasons }))
  return { ranked, notRanked }
}

const seed = (): Saved[] => {
  const ids = ['A', 'B', 'C', 'E', 'L']
  const { ranked, notRanked } = snapshot(ids, DEFAULT_WEIGHTS, DEFAULT_REQUIREMENT)
  return [{
    id: 'seed-1', name: 'APT renewal, first shortlist (example)', savedAt: '2026-11-20T10:30:00.000Z', savedBy: 'Procurement Manager',
    requirement: { ...DEFAULT_REQUIREMENT, decision: 'renewal' }, weights: { ...DEFAULT_WEIGHTS }, selected: ids, ranked, notRanked,
    rules: { greenBelow: 2.5, redAbove: 3.5, minCoveragePct: 70, priceGoodPct: 95, priceBadPct: 115, defaultWeights: { ...DEFAULT_WEIGHTS }, weightMin: 0, weightMax: 100, limit: 10, lastChange: 'proposed defaults, no changes' },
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
export const useSaved = () => useSyncExternalStore(subscribe, () => state)

export function saveComparison(name: string, ids: string[], weights: Record<Dim, number>, requirement: Requirement, by: string, pack: SavedPack | null): string | null {
  const n = name.trim()
  if (!n) return 'Give the comparison a name.'
  if (ids.length < 1) return 'There is nothing to save yet.'
  if (state.some((s) => s.name.toLowerCase() === n.toLowerCase())) return `A saved comparison called “${n}” already exists.`
  const { ranked, notRanked } = snapshot(ids, weights, requirement)
  if (!ranked.length) return 'No supplier is ranked, so there is no result to save.'
  const at = new Date().toISOString()
  emit([{ id: `s-${at}`, name: n, savedAt: at, savedBy: by, requirement: { ...requirement }, weights: { ...weights }, selected: [...ids], ranked, notRanked, rules: { ...getSettingsSnapshot(), taxonomyVersion: taxonomyVersionInForce() }, pack, commodity: 'tungsten' }, ...state])
  auditRecord('Saved comparisons', `Comparison saved: ${n}`, `${ranked.length} ranked, leader ${ranked[0].name}`, by)
  return null
}

/** The latest issued pack, for recording next to a saved comparison. */
export function usePackForSave(): SavedPack | null {
  const { packs } = useDecision()
  const p = packs[packs.length - 1]
  return p ? { version: p.version, issuedAt: p.issuedAt, reviewedBy: p.reviewedBy, recommended: p.data.recommendation.name } : null
}
