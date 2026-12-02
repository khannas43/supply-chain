import { useSyncExternalStore } from 'react'
import { useMaster } from './master'
import { useDecision } from './pack'
import { useQuotes } from './quotes'
import { useReadiness } from './readiness'
import { useReview } from './review'
import { useSettings } from './settings'

// The audit trail the Audit log screen reads. New areas (commodity packs, taxonomy, access) write here; the older screens keep their
// own histories, which are read in alongside. The app has no way to edit or delete an event: this module only appends.
// Prototype: the events are kept in this browser. In the build phase they move to an append-only table.
export interface AuditRow { id: string; at: string; by: string; area: string; action: string; detail: string }

const KEY = 'proto.audit.v1'
// what the pilot set-up looked like on 9 November, so the log is not empty on a fresh browser (representative)
const SEED: AuditRow[] = [
  { id: 'seed-3', at: '2026-11-09T09:20:00.000Z', by: 'Platform Admin', area: 'Access', action: 'Pilot client: entitlement set', detail: 'none → tungsten' },
  { id: 'seed-2', at: '2026-11-09T09:10:00.000Z', by: 'Risk Analyst A', area: 'Taxonomy', action: 'Taxonomy version 1 published', detail: 'Illustrative taxonomy for the pilot (drafted by Platform Admin)' },
  { id: 'seed-1', at: '2026-11-09T09:00:00.000Z', by: 'Platform Admin', area: 'Commodity packs', action: 'Tungsten: version 1 published', detail: 'Initial pack for the pilot' },
]
const load = (): AuditRow[] => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (Array.isArray(v)) return v } catch { /* none yet */ }
  return SEED
}
let events = load()
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export function auditRecord(area: string, action: string, detail: string, by: string) {
  const at = new Date().toISOString()
  events = [{ id: `${at}#${events.length}`, at, by, area, action, detail }, ...events].slice(0, 1000)
  try { localStorage.setItem(KEY, JSON.stringify(events)) } catch { /* ignore */ }
  listeners.forEach((l) => l())
}

const useEvents = () => useSyncExternalStore(subscribe, () => events)

export const AREAS = ['Settings', 'Quotes', 'Credibl readiness', 'Decision', 'Supplier master', 'Data review', 'Commodity packs', 'Taxonomy', 'Access', 'Credibl feeds'] as const

/** Every recorded change, newest first: the central events plus the history each older screen keeps. */
export function useAuditRows(): AuditRow[] {
  const central = useEvents()
  const settings = useSettings()
  const quotes = useQuotes()
  const readiness = useReadiness()
  const decision = useDecision()
  const master = useMaster()
  const review = useReview()

  const rows: AuditRow[] = [...central]
  settings.log.forEach((e, i) => rows.push({ id: `s${i}${e.at}`, at: e.at, by: e.by, area: 'Settings', action: e.setting, detail: `${e.from} → ${e.to}` }))
  quotes.log.forEach((e, i) => rows.push({ id: `q${i}${e.at}`, at: e.at, by: e.by, area: 'Quotes', action: e.note ?? 'Quotes loaded', detail: e.file === '–' ? '' : `${e.file}: ${e.accepted} accepted, ${e.rejected} rejected` }))
  readiness.log.forEach((e, i) => rows.push({ id: `r${i}${e.at}`, at: e.at, by: e.by, area: 'Credibl readiness', action: e.item, detail: `${e.from} → ${e.to}` }))
  const d = decision.draft
  if (d.recordedBy && d.recordedAt) rows.push({ id: `d-sub${d.recordedAt}`, at: d.recordedAt, by: d.recordedBy, area: 'Decision', action: 'Recommendation submitted for review', detail: d.rationale })
  if (d.review) rows.push({ id: `d-rev${d.review.at}`, at: d.review.at, by: d.review.by, area: 'Decision', action: d.review.outcome === 'confirmed' ? 'Review confirmed' : 'Returned for changes', detail: d.review.comment })
  decision.packs.forEach((p) => rows.push({ id: `d-pack${p.version}`, at: p.issuedAt, by: p.issuedBy, area: 'Decision', action: `Pack version ${p.version} issued`, detail: `Reviewed by ${p.reviewedBy}` }))
  Object.entries(master.records).forEach(([id, r]) => r.versions.forEach((v) => rows.push({ id: `m${id}${v.version}`, at: v.at, by: v.by, area: 'Supplier master', action: `${id}: version ${v.version}`, detail: v.changes.join('; ') })))
  review.items.forEach((it) => it.events.forEach((e, i) => rows.push({ id: `v${it.id}${i}`, at: e.at, by: e.by, area: 'Data review', action: `${it.id}: ${e.action}`, detail: e.detail })))
  return rows.sort((a, b) => b.at.localeCompare(a.at))
}
