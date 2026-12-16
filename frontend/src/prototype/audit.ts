import { useEffect, useSyncExternalStore } from 'react'
import { ApiError, api, getApiActor } from '../api/client'
import type { Identity } from '../data/types'
import { useMaster } from './master'
import { useDecision } from './pack'
import { useQuotes } from './quotes'
import { useReadiness } from './readiness'
import { useReview } from './review'
import { useSettings } from './settings'
import { DISCONNECT, OFFLINE_PROTOTYPE, onRescope, markUp, prepareWrite, reportWriteError } from './net'

// The audit trail the Audit log screen reads. When the API is up, that screen reads one table.
// The offline prototype still keeps events in this browser and merges the older per-store logs.
export interface AuditRow { id: string; at: string; by: string; area: string; action: string; detail: string; prev?: string; hash?: string }

// The offline prototype uses a short hash to show the behaviour. The server seals with SHA-256.
function hashOf(s: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677) }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0')
}
const sealOf = (r: AuditRow, prev: string) => hashOf(`${prev}|${r.id}|${r.at}|${r.by}|${r.area}|${r.action}|${r.detail}`)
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
const SEED: AuditRow[] = [
  { id: 'seed-3', at: '2026-11-09T09:20:00.000Z', by: 'Platform Admin', area: 'Access', action: 'Pilot client: entitlement set', detail: 'none → tungsten' },
  { id: 'seed-2', at: '2026-11-09T09:10:00.000Z', by: 'Risk Analyst A', area: 'Taxonomy', action: 'Taxonomy version 1 published', detail: 'Illustrative taxonomy for the pilot (drafted by Platform Admin)' },
  { id: 'seed-1', at: '2026-11-09T09:00:00.000Z', by: 'Platform Admin', area: 'Commodity packs', action: 'Tungsten: version 1 published', detail: 'Initial pack for the pilot' },
]
const load = (): AuditRow[] => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (Array.isArray(v)) return v } catch { /* none yet */ }
  return SEED
}
let events: AuditRow[] = OFFLINE_PROTOTYPE ? seal(load()) : []
let tampered: { id: string; original: string } | null = null
let serverRows: AuditRow[] = []
let integrity: Integrity = { ok: true, checked: 0 }
let settled = OFFLINE_PROTOTYPE
// another person, customer or commodity must not see the previous scope's rows while the new ones load
onRescope(() => { serverRows = []; integrity = { ok: true, checked: 0 }; settled = false; listeners.forEach((l) => l()) })
let pending: Promise<void> = Promise.resolve()
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const emit = () => listeners.forEach((l) => l())

// A navigation aborts an in-flight fetch (net::ERR_ABORTED), keepalive included. The event is written
// here first, so the next page can send it, and a second arrival of the same id is the same event.
const OUTBOX = 'proto.audit.outbox.v1'
interface OutboxItem { clientId: string; area: string; action: string; detail: string; actor: Identity }
const readBox = (): OutboxItem[] => {
  try { const v = JSON.parse(sessionStorage.getItem(OUTBOX) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}
const writeBox = (items: OutboxItem[]) => {
  try { if (items.length) sessionStorage.setItem(OUTBOX, JSON.stringify(items)); else sessionStorage.removeItem(OUTBOX) } catch { /* ignore */ }
}
const drop = (clientId: string) => writeBox(readBox().filter((item) => item.clientId !== clientId))

function deliver(item: OutboxItem): Promise<void> {
  return api.post('/audit', { area: item.area, action: item.action, detail: item.detail, clientId: item.clientId }, true, item.actor).then(() => {
    drop(item.clientId)
    markUp()
  }, (error) => {
    // A refused event will not succeed on a retry. An abort or a dropped connection will.
    if (!(error instanceof ApiError) || error.status !== 0) drop(item.clientId)
    reportWriteError(error)
  })
}
const track = (job: Promise<void>) => { pending = pending.then(() => job) }

function flushKeepalive() {
  for (const item of readBox()) {
    try {
      void fetch('/api/audit', {
        method: 'POST', keepalive: true,
        headers: {
          'Content-Type': 'application/json', Accept: 'application/json',
          'X-Actor-Id': item.actor.id, 'X-Actor-Name': item.actor.name, 'X-Actor-Role': item.actor.role,
          ...(item.actor.scope?.length ? { 'X-Actor-Scope': item.actor.scope.join(',') } : {}),
        },
        body: JSON.stringify({ area: item.area, action: item.action, detail: item.detail, clientId: item.clientId }),
      })
    } catch { /* the next page sends whatever is still in the outbox */ }
  }
}
if (!OFFLINE_PROTOTYPE && typeof window !== 'undefined') {
  // Reissue unacked events as the document goes away. beforeunload cannot await a promise; Playwright
  // also accepts the dialog and continues. The outbox is what makes the next page finish the write.
  window.addEventListener('beforeunload', (event) => {
    if (!readBox().length) return
    flushKeepalive()
    event.preventDefault()
    event.returnValue = ''
  })
  window.addEventListener('pagehide', flushKeepalive)
  for (const item of readBox()) track(deliver(item))
}

async function refresh() {
  await pending
  try {
    const [list, check] = await Promise.all([
      api.get<{ rows: AuditRow[] }>('/audit/log?limit=1000'),
      api.get<{ ok: boolean; checked: number; broken_at: string | null; reason: string | null }>('/audit/verify'),
    ])
    serverRows = list.rows
    integrity = { ok: check.ok, checked: check.checked, brokenAt: check.broken_at ?? undefined, reason: check.reason ?? undefined }
    markUp()
  } catch (error) {
    reportWriteError(error)
  } finally {
    settled = true
    emit()
  }
}

export function auditRecord(area: string, action: string, detail: string, by: string) {
  if (!OFFLINE_PROTOTYPE) {
    if (prepareWrite()) { reportWriteError(new ApiError(DISCONNECT, 0)); return }
    const who = getApiActor()
    if (!who) { reportWriteError(new ApiError('Sign in to make changes', 401)); return }
    const item: OutboxItem = { clientId: crypto.randomUUID(), area, action, detail, actor: who }
    writeBox([...readBox(), item])
    settled = false
    track(deliver(item))
    return
  }
  const at = new Date().toISOString()
  const row: AuditRow = { id: `${at}#${events.length}`, at, by, area, action, detail }
  const prev = events[0]?.hash ?? 'start'
  events = [{ ...row, prev, hash: sealOf(row, prev) }, ...events].slice(0, 1000)
  try { localStorage.setItem(KEY, JSON.stringify(events)) } catch { /* ignore */ }
  emit()
}

const useEvents = () => useSyncExternalStore(subscribe, () => events, () => events)
const useServer = () => useSyncExternalStore(subscribe, () => serverRows, () => serverRows)
const useChain = () => useSyncExternalStore(subscribe, () => integrity, () => integrity)
export const useAuditReady = () => useSyncExternalStore(subscribe, () => settled, () => settled)

export const AREAS = ['Settings', 'Quotes', 'Credibl readiness', 'Decision', 'Supplier master', 'Data review', 'Commodity packs', 'Taxonomy', 'Access', 'Credibl feeds', 'Performance check'] as const

/** Every recorded change, newest first. Online this is the one server table. */
export function useAuditRows(): AuditRow[] {
  const central = useEvents()
  const settings = useSettings()
  const quotes = useQuotes()
  const readiness = useReadiness()
  const decision = useDecision()
  const master = useMaster()
  const review = useReview()
  const server = useServer()
  useEffect(() => { if (!OFFLINE_PROTOTYPE) void refresh() }, [])
  if (!OFFLINE_PROTOTYPE) return server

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

function verifyLocal(rows: AuditRow[]): Integrity {
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]
    const prev = rows[i + 1]?.hash ?? 'start'
    if (r.prev !== prev && i < rows.length - 1) return { ok: false, checked: rows.length - 1 - i, brokenAt: r.id, reason: 'an earlier event was removed or replaced' }
    if (r.hash !== sealOf(r, r.prev ?? prev)) return { ok: false, checked: rows.length - 1 - i, brokenAt: r.id, reason: 'its content differs from when it was recorded' }
  }
  return { ok: true, checked: rows.length }
}

/** Re-compute the chain. Online this asks the server, which walks the same way. */
export function verifyChain(rows?: AuditRow[]): Promise<Integrity> {
  if (OFFLINE_PROTOTYPE || rows) return Promise.resolve(verifyLocal(rows ?? events))
  return api.get<{ ok: boolean; checked: number; broken_at: string | null; reason: string | null }>('/audit/verify').then((r) => (
    { ok: r.ok, checked: r.checked, brokenAt: r.broken_at ?? undefined, reason: r.reason ?? undefined }
  ))
}
export const useIntegrity = (): Integrity => {
  const local = useEvents()
  const stored = useChain()
  return OFFLINE_PROTOTYPE ? verifyLocal(local) : stored
}

export const isTampered = () => OFFLINE_PROTOTYPE ? tampered != null : serverRows.some((r) => r.detail === 'EDITED OUTSIDE THE APP')

export async function simulateEdit() {
  if (OFFLINE_PROTOTYPE) {
    if (tampered || events.length < 2) return
    const i = 1
    tampered = { id: events[i].id, original: events[i].detail }
    events = events.map((e, k) => (k === i ? { ...e, detail: 'EDITED OUTSIDE THE APP' } : e))
    try { localStorage.setItem(KEY, JSON.stringify(events)) } catch { /* ignore */ }
    emit()
    return
  }
  try {
    await api.post('/test/audit-tamper', {})
    await refresh()
  } catch (error) {
    reportWriteError(error)
  }
}
export async function undoSimulatedEdit() {
  if (OFFLINE_PROTOTYPE) {
    if (!tampered) return
    const t = tampered
    tampered = null
    events = events.map((e) => (e.id === t.id ? { ...e, detail: t.original } : e))
    try { localStorage.setItem(KEY, JSON.stringify(events)) } catch { /* ignore */ }
    emit()
    return
  }
  try {
    await api.post('/test/audit-undo', {})
    await refresh()
  } catch (error) {
    reportWriteError(error)
  }
}
export const auditCsv = (rows: AuditRow[]) => ['When,Who,Area,What changed,Detail', ...rows.map((r) => [r.at, r.by, r.area, r.action, r.detail].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','))].join('\n')
