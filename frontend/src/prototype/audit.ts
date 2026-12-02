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
export interface AuditRow { id: string; at: string; by: string; area: string; action: string; detail: string; prev?: string; hash?: string }

// Each recorded event carries a hash of its own content and of the event before it, so an edit or removal anywhere breaks the chain and
// Verify shows where. The build phase uses SHA-256 in an append-only table; this prototype uses a short hash to show the behaviour.
function hashOf(s: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677) }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0')
}
const sealOf = (r: AuditRow, prev: string) => hashOf(`${prev}|${r.id}|${r.at}|${r.by}|${r.area}|${r.action}|${r.detail}`)
/** Give every event its place in the chain; events saved before the chain existed are sealed in order, oldest first. */
function seal(rows: AuditRow[]): AuditRow[] {
  const out = [...rows]
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i].hash) continue
    const prev = out[i + 1]?.hash ?? 'start'
    out[i] = { ...out[i], prev, hash: sealOf(out[i], prev) }
  }
  return out
}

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
let events = seal(load())
let tampered: { id: string; original: string } | null = null
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export function auditRecord(area: string, action: string, detail: string, by: string) {
  const at = new Date().toISOString()
  const row: AuditRow = { id: `${at}#${events.length}`, at, by, area, action, detail }
  const prev = events[0]?.hash ?? 'start'
  events = [{ ...row, prev, hash: sealOf(row, prev) }, ...events].slice(0, 1000)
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

export interface Integrity { ok: boolean; checked: number; brokenAt?: string; reason?: string }
/** Re-compute the chain and report the first event that no longer matches. */
export function verifyChain(rows: AuditRow[] = events): Integrity {
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]
    const prev = rows[i + 1]?.hash ?? 'start'
    if (r.prev !== prev && i < rows.length - 1) return { ok: false, checked: rows.length - 1 - i, brokenAt: r.id, reason: 'an earlier event was removed or replaced' }
    if (r.hash !== sealOf(r, r.prev ?? prev)) return { ok: false, checked: rows.length - 1 - i, brokenAt: r.id, reason: 'its content differs from when it was recorded' }
  }
  return { ok: true, checked: rows.length }
}
export const useIntegrity = (): Integrity => { const e = useEvents(); return verifyChain(e) }

// A demonstration for the client: change one stored event the way someone with access to the browser's storage could, so Verify catches it.
export const isTampered = () => tampered != null
export function simulateEdit() {
  if (tampered || events.length < 2) return
  const i = 1
  tampered = { id: events[i].id, original: events[i].detail }
  events = events.map((e, k) => (k === i ? { ...e, detail: 'EDITED OUTSIDE THE APP' } : e))
  try { localStorage.setItem(KEY, JSON.stringify(events)) } catch { /* ignore */ }
  listeners.forEach((l) => l())
}
export function undoSimulatedEdit() {
  if (!tampered) return
  const t = tampered
  tampered = null
  events = events.map((e) => (e.id === t.id ? { ...e, detail: t.original } : e))
  try { localStorage.setItem(KEY, JSON.stringify(events)) } catch { /* ignore */ }
  listeners.forEach((l) => l())
}
export const auditCsv = (rows: AuditRow[]) => ['When,Who,Area,What changed,Detail', ...rows.map((r) => [r.at, r.by, r.area, r.action, r.detail].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','))].join('\n')
