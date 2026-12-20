import { useSyncExternalStore } from 'react'
import { auditRecord } from './audit'
import { formShare } from './reference'
import { CONFIG, DEFAULT_WEIGHTS, METRICS, type Dim } from './data'

// Commodity packs: what the platform needs to serve a commodity, held as configuration so a new commodity needs no code change (PF-01, NFR-09).
// Prototype: representative content, kept in this browser. Tungsten is configured in full; the proposed second commodity at a basic level.
export interface FormRow { form: string; hs: string; note: string }
export interface UnitRow { from: string; to: string; factor: number }
export interface SourceRow { name: string; product: string; role: string }
export interface RiskRow { name: string; dimension: string; indicator: string }
export interface ThresholdRow { dimension: string; green: number; red: number }
export interface ScenarioRow { name: string; severity: number; months: number }
export interface PackContent {
  forms: FormRow[]; units: UnitRow[]; sources: SourceRow[]; risks: RiskRow[]; thresholds: ThresholdRow[]
  weights: Record<Dim, number>; scenarios: ScenarioRow[]
}
export interface PackVersion { v: number; at: string; by: string; note: string; content: PackContent }
export interface Pack {
  id: string; name: string; level: 'full' | 'basic'; proposed: boolean
  versions: PackVersion[] // published versions, newest first
  draft: PackContent | null; draftBy: string | null
}

export const DIMENSION_OPTIONS = ['security', 'logistics', 'geo']
export const SOURCE_ROLES = ['Registry', 'Price', 'Trade', 'Risk', 'Reference']

const tungsten = (): PackContent => ({
  forms: [
    { form: 'APT', hs: '2841.80', note: 'Ammonium paratungstate' },
    { form: 'WO3', hs: '2825.90', note: 'Tungsten trioxide' },
    { form: 'FeW', hs: '7202.80', note: 'Ferrotungsten' },
  ],
  units: [
    { from: 'kg', to: 't', factor: 0.001 },
    // the content of APT comes from the C-01 reference layer; with no value there, the row is left out
    ...(formShare('apt') ? [{ from: 'APT (t)', to: 'WO3 (t)', factor: formShare('apt')!.fraction }] : []),
  ],
  sources: [
    { name: 'Credibl producer and asset registry', product: 'C-05', role: 'Registry' },
    { name: 'Monthly APT reference price', product: 'C-04', role: 'Price' },
    { name: 'UN Comtrade trade flows', product: 'C-03', role: 'Trade' },
    { name: 'USGS and BGS country supply', product: 'C-02', role: 'Reference' },
    { name: 'Credibl country risk indicators', product: 'C-07', role: 'Risk' },
  ],
  risks: METRICS.map((m) => ({ name: m.label, dimension: m.dim, indicator: m.product })),
  thresholds: [
    { dimension: 'security', green: CONFIG.greenBelow, red: CONFIG.redAbove },
    { dimension: 'logistics', green: CONFIG.greenBelow, red: CONFIG.redAbove },
    { dimension: 'geo', green: CONFIG.greenBelow, red: CONFIG.redAbove },
  ],
  weights: { ...DEFAULT_WEIGHTS },
  scenarios: [{ name: 'China export-licence tightening', severity: 50, months: 6 }],
})

// the proposed second commodity, at the basic level that proves configuration without a full risk model
const wheat = (): PackContent => ({
  forms: [{ form: 'Milling wheat', hs: '1001.99', note: 'Grade to be agreed' }],
  units: [{ from: 'bushel', to: 't', factor: 0.0272155 }],
  sources: [{ name: 'Commodity reference data', product: 'C-01', role: 'Reference' }],
  risks: [
    { name: 'Origin concentration', dimension: 'security', indicator: 'C-02' },
    { name: 'Export restrictions', dimension: 'geo', indicator: 'C-08' },
  ],
  thresholds: [
    { dimension: 'security', green: 2.5, red: 3.5 },
    { dimension: 'logistics', green: 2.5, red: 3.5 },
    { dimension: 'geo', green: 2.5, red: 3.5 },
  ],
  weights: { price: 25, security: 25, logistics: 25, geo: 25 },
  scenarios: [],
})

const seed = (): Pack[] => [
  { id: 'tungsten', name: 'Tungsten', level: 'full', proposed: false, draft: null, draftBy: null,
    versions: [{ v: 1, at: '2026-11-09T09:00:00.000Z', by: 'Platform Admin', note: 'Initial pack for the pilot', content: tungsten() }] },
  { id: 'wheat', name: 'Wheat (proposed)', level: 'basic', proposed: true, draft: wheat(), draftBy: 'Platform Admin', versions: [] },
]

const KEY = 'proto.packs.v1'
const load = (): Pack[] => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (Array.isArray(v) && v.length) return v } catch { /* seed */ }
  return seed()
}
let state = load()
const listeners = new Set<() => void>()
const emit = (next: Pack[]) => {
  state = next
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const usePacks = () => useSyncExternalStore(subscribe, () => state)
export const publishedPacks = () => state.filter((p) => p.versions.length > 0)

/** After C-01 is hydrated, put the APT conversion on the tungsten pack if the seed ran before the answer was in. */
export function applyCrediblConversion() {
  const share = formShare('apt')
  if (!share) return
  const p = state.find((x) => x.id === 'tungsten')
  const content = p?.versions[0]?.content
  if (!p || !content || content.units.some((u) => u.from === 'APT (t)' && u.to === 'WO3 (t)')) return
  const units = [...content.units, { from: 'APT (t)', to: 'WO3 (t)', factor: share.fraction }]
  emit(state.map((x) => (x.id === 'tungsten' ? { ...x, versions: x.versions.map((v, i) => (i === 0 ? { ...v, content: { ...v.content, units } } : v)) } : x)))
}

const patch = (id: string, fn: (p: Pack) => Pack) => emit(state.map((p) => (p.id === id ? fn(p) : p)))
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))

export const latest = (p: Pack): PackVersion | undefined => p.versions[0]

export function packProblems(c: PackContent): string[] {
  const out: string[] = []
  if (!c.forms.length) out.push('Add at least one product form with its trade code.')
  if (c.forms.some((f) => !f.form.trim() || !f.hs.trim())) out.push('Every product form needs a name and a trade code.')
  if (c.units.some((u) => !u.from.trim() || !u.to.trim() || !(u.factor > 0))) out.push('Every unit conversion needs both units and a factor above zero.')
  if (!c.risks.length) out.push('Add at least one risk indicator.')
  if (c.risks.some((r) => !r.name.trim() || !DIMENSION_OPTIONS.includes(r.dimension))) out.push('Every risk indicator needs a name and a dimension.')
  if (c.thresholds.some((t) => !(t.green < t.red) || t.green < 1 || t.red > 5)) out.push('Each threshold needs green below red, between 1 and 5.')
  const total = Object.values(c.weights).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
  if (total !== 100) out.push(`Weightings total ${total}%; they must total 100%.`)
  if (c.scenarios.some((s) => !s.name.trim() || !(s.severity >= 0 && s.severity <= 100) || !(s.months > 0))) out.push('Every scenario needs a name, a severity from 0 to 100 and a duration above zero.')
  return out
}

export function startDraft(id: string, by: string) {
  patch(id, (p) => (p.draft ? p : { ...p, draft: clone(latest(p)!.content), draftBy: by }))
}
export function saveDraft(id: string, content: PackContent, by: string) {
  patch(id, (p) => ({ ...p, draft: clone(content), draftBy: p.draftBy ?? by }))
}
export function discardDraft(id: string, by: string) {
  const p = state.find((x) => x.id === id)
  if (!p || !p.versions.length) return // a pack that was never published keeps its draft
  patch(id, (x) => ({ ...x, draft: null, draftBy: null }))
  auditRecord('Commodity packs', `${p.name}: draft discarded`, '', by)
}
export function publish(id: string, note: string, by: string): string[] {
  const p = state.find((x) => x.id === id)
  if (!p?.draft) return ['There is no draft to publish.']
  const problems = packProblems(p.draft)
  if (!note.trim()) problems.push('Say what changed.')
  if (problems.length) return problems
  const v = (latest(p)?.v ?? 0) + 1
  patch(id, (x) => ({ ...x, draft: null, draftBy: null, versions: [{ v, at: new Date().toISOString(), by, note: note.trim(), content: clone(x.draft!) }, ...x.versions] }))
  auditRecord('Commodity packs', `${p.name}: version ${v} published`, note.trim(), by)
  return []
}
export function createPack(name: string, template: 'tungsten' | 'basic', by: string): string | null {
  const n = name.trim()
  if (!n) return 'Give the pack a name.'
  if (state.some((p) => p.name.toLowerCase() === n.toLowerCase())) return `A pack called “${n}” already exists.`
  const id = n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `pack-${state.length + 1}`
  emit([...state, { id, name: n, level: template === 'tungsten' ? 'full' : 'basic', proposed: true, versions: [], draft: template === 'tungsten' ? tungsten() : wheat(), draftBy: by }])
  auditRecord('Commodity packs', `${n}: pack created`, `Started from the ${template === 'tungsten' ? 'full tungsten' : 'basic'} template`, by)
  return null
}
