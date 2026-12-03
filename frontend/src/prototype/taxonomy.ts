import { useSyncExternalStore } from 'react'
import { auditRecord } from './audit'
import { METRICS, setTaxonomyMap, type Dim, type MetricId } from './data'

// The shared risk taxonomy: Level 1 (common to every commodity), Level 2 (common risks beneath it) and the commodity-specific indicators
// that feed them (PF-03). A taxonomy change is drafted by one person and published by a different one (maker and checker).
// Prototype: the structure is illustrative, for specialist validation (CQ-20); versions are kept in this browser.
export interface TaxRow { code: string; level1: string; level2: string; indicator: string; metric: MetricId | 'price' | ''; source: string; owner: string } // metric '' = not yet tied to scored data
export interface TaxVersion { v: number; at: string; by: string; approvedBy: string; note: string; rows: TaxRow[] }
interface State { versions: TaxVersion[]; draft: TaxRow[] | null; draftBy: string | null; draftNote: string }

export const LEVEL1 = ['Price and total cost', 'Supply security', 'Logistics', 'Geopolitical and regulatory risk']
export const L1_DIMENSION: Record<string, 'price' | 'security' | 'logistics' | 'geo'> = {
  'Price and total cost': 'price', 'Supply security': 'security', Logistics: 'logistics', 'Geopolitical and regulatory risk': 'geo',
}
export const OWNERS = ['Procurement specialist', 'Supply specialist', 'Logistics specialist', 'Geopolitical specialist']

const L2: Record<string, [string, string]> = { // metric id -> Level 1, Level 2
  sec_conc: ['Supply security', 'Origin concentration'],
  sec_cap: ['Supply security', 'Capacity and continuity'],
  log_route: ['Logistics', 'Route and chokepoints'],
  log_lead: ['Logistics', 'Delivery lead time'],
  geo_conflict: ['Geopolitical and regulatory risk', 'Conflict and instability'],
  geo_export: ['Geopolitical and regulatory risk', 'Export controls'],
  geo_tariff: ['Geopolitical and regulatory risk', 'Tariffs and trade measures'],
  geo_hazard: ['Geopolitical and regulatory risk', 'Physical hazard'],
}
const OWNER_OF: Record<string, string> = { 'Price and total cost': OWNERS[0], 'Supply security': OWNERS[1], Logistics: OWNERS[2], 'Geopolitical and regulatory risk': OWNERS[3] }
const CODE = { 'Price and total cost': 'PRC', 'Supply security': 'SEC', Logistics: 'LOG', 'Geopolitical and regulatory risk': 'GEO' } as Record<string, string>

const seedRows = (): TaxRow[] => {
  const n: Record<string, number> = {}
  const code = (l1: string) => `TX-${CODE[l1]}-${String((n[l1] = (n[l1] ?? 0) + 1)).padStart(2, '0')}`
  return [
    { code: code('Price and total cost'), level1: 'Price and total cost', level2: 'Landed cost', indicator: 'Total landed cost per tonne against the reference price', metric: 'price', source: 'Client quote, C-04', owner: OWNER_OF['Price and total cost'] },
    ...METRICS.map((m): TaxRow => {
      const [l1, l2] = L2[m.id]
      return { code: code(l1), level1: l1, level2: l2, indicator: m.label, metric: m.id, source: m.product, owner: OWNER_OF[l1] }
    }),
  ]
}

const KEY = 'proto.taxonomy.v1'
const seed = (): State => ({ versions: [{ v: 1, at: '2026-11-09T09:00:00.000Z', by: 'Platform Admin', approvedBy: 'Risk Analyst A', note: 'Illustrative taxonomy for the pilot', rows: seedRows() }], draft: null, draftBy: null, draftNote: '' })
const load = (): State => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (v && Array.isArray(v.versions) && v.versions.length) return v } catch { /* seed */ }
  return seed()
}
let state = load()
applyPublished(state.versions[0].rows, state.versions[0].v)
const listeners = new Set<() => void>()
// the published version is the one that scores suppliers
function applyPublished(rows: TaxRow[], version: number) {
  const map: Record<string, { dim: Dim; l2: string }> = {}
  for (const r of rows) if (r.metric && r.metric !== 'price') map[r.metric] = { dim: L1_DIMENSION[r.level1], l2: r.level2 }
  setTaxonomyMap(map, version)
}
const emit = (next: State) => {
  state = next
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ }
  applyPublished(state.versions[0].rows, state.versions[0].v)
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useTaxonomy = () => useSyncExternalStore(subscribe, () => state)

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))

export function taxProblems(rows: TaxRow[]): string[] {
  const out: string[] = []
  if (rows.some((r) => !r.level2.trim() || !r.indicator.trim() || !r.owner.trim())) out.push('Every row needs a Level 2 risk, an indicator and an owner.')
  if (new Set(rows.map((r) => r.code)).size !== rows.length) out.push('Two rows have the same code.')
  for (const l1 of LEVEL1) if (!rows.some((r) => r.level1 === l1)) out.push(`“${l1}” has no indicators beneath it.`)
  const used = rows.map((r) => r.metric).filter((m) => m && m !== 'price')
  if (new Set(used).size !== used.length) out.push('A scored metric can feed only one indicator.')
  for (const l1 of LEVEL1) if (L1_DIMENSION[l1] !== 'price' && !rows.some((r) => r.level1 === l1 && r.metric)) out.push(`“${l1}” needs at least one scored metric, or no supplier could be rated on it.`)
  return out
}

export function startTaxDraft(by: string) {
  if (state.draft) return
  emit({ ...state, draft: clone(state.versions[0].rows), draftBy: by, draftNote: '' })
}
export function saveTaxDraft(rows: TaxRow[], note: string) { emit({ ...state, draft: clone(rows), draftNote: note }) }
export function discardTaxDraft(by: string) {
  if (!state.draft) return
  emit({ ...state, draft: null, draftBy: null, draftNote: '' })
  auditRecord('Taxonomy', 'Taxonomy draft discarded', '', by)
}
/** Publish the draft as the next version. Whoever drafted it cannot publish it. */
export function publishTaxonomy(note: string, by: string): string[] {
  if (!state.draft) return ['There is no draft to publish.']
  if (state.draftBy === by) return ['You drafted this change, so a different team member must publish it.']
  const problems = taxProblems(state.draft)
  if (!note.trim()) problems.push('Say what changed.')
  if (problems.length) return problems
  const v = state.versions[0].v + 1
  emit({ versions: [{ v, at: new Date().toISOString(), by: state.draftBy ?? by, approvedBy: by, note: note.trim(), rows: state.draft }, ...state.versions], draft: null, draftBy: null, draftNote: '' })
  auditRecord('Taxonomy', `Taxonomy version ${v} published`, `${note.trim()} (drafted by ${state.draftBy ?? 'unknown'})`, by)
  return []
}
export const nextCode = (rows: TaxRow[], level1: string) => {
  const used = rows.filter((r) => r.level1 === level1).length + 1
  return `TX-${CODE[level1] ?? 'XX'}-${String(used).padStart(2, '0')}`
}

export const METRIC_CHOICES = ['', ...METRICS.map((m) => m.id)]
export const metricLabel = (id: string) => METRICS.find((m) => m.id === id)?.label ?? ''
