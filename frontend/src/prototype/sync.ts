import { useSyncExternalStore } from 'react'
import { auditRecord } from './audit'
import { FEEDS, lostCodes } from './feedloss'

// Credibl connection (PF-02): how each product is pulled, how its fields map onto the platform's own, and what happened on the last pull.
// Delivered products use draft v0.1 paths from backend/app/credibl/products.py. Undelivered products have no path in that draft.
export interface FeedSpec {
  endpoint: string | null
  schedule: string | null
  fields: [string, string][]
  sample: Record<string, unknown> | null
  records: number
  quarantined: number
  note?: string
}

const NONE: FeedSpec = { endpoint: null, schedule: null, fields: [], sample: null, records: 0, quarantined: 0, note: 'No pull demonstration for this product: there is no illustrative payload.' }

export const SPECS: Record<string, FeedSpec> = {
  'C-02': {
    endpoint: '/v1/commodities/tungsten/countries', schedule: 'Annual',
    fields: [['country', 'Country'], ['name', 'Name'], ['mined', 'Mine output'], ['reserves', 'Reserves'], ['share', 'Share of world supply']],
    sample: { country: 'CN', name: 'China', year: 2025, mined: { value: '67000', unit: 't_w' }, reserves: { value: '2500000', unit: 't_w' } },
    records: 62, quarantined: 1,
  },
  'C-03': {
    endpoint: '/v1/commodities/tungsten/trade/coverage', schedule: 'Monthly (lagged)',
    fields: [['country', 'Reporter'], ['latest_month', 'Latest reported month'], ['usual_delay_months', 'Usual delay'], ['stale', 'Stale']],
    sample: { country: 'CN', latest_month: { month: '2024-12' }, usual_delay_months: { value: '8.5', unit: 'months' }, stale: true },
    records: 1840, quarantined: 12,
  },
  'C-04': {
    endpoint: '/v1/commodities/tungsten/prices', schedule: 'Monthly',
    fields: [['series', 'Price series'], ['kind', 'Kind'], ['currency', 'Currency'], ['per', 'Per'], ['fit_for', 'Fit for'], ['status', 'Status']],
    sample: { series: 'eu_import_uv_ferro_tungsten', kind: 'proxy', currency: 'EUR', per: 't_product', fit_for: ['trend', 'volatility'], status: 'available' },
    records: 31, quarantined: 0,
  },
  'C-05': {
    endpoint: '/v1/commodities/tungsten/sites', schedule: 'Annual',
    fields: [['site_id', 'Site'], ['name', 'Name'], ['country', 'Country'], ['stage', 'Stage'], ['completeness', 'Completeness']],
    sample: { site_id: 'gb-hemerdon', name: 'Hemerdon', country: 'GB', stage: 'producing' },
    records: 214, quarantined: 4,
  },
  'C-07': {
    endpoint: '/v1/commodities/tungsten/scores/countries', schedule: 'Monthly',
    fields: [['subject', 'Country'], ['rating', 'Rating'], ['methodology_version', 'Methodology'], ['month', 'Month']],
    sample: { subject: { id: 'CN', name: 'China' }, rating: 'amber', methodology_version: 'c07.1', month: '2026-11' },
    records: 96, quarantined: 0,
  },
  'C-08': NONE,
  'C-10': NONE,
  'C-11': NONE,
  'C-12': NONE,
}

export interface Pull { at: string; ok: boolean; fetched: number; mapped: number; quarantined: number; note: string }
interface State { lastGood: Record<string, Pull>; attempt: Record<string, Pull> }
const KEY = 'proto.sync.v1'
const SEED_AT = '2026-11-30T06:00:00.000Z'
const seed = (): State => {
  const good: Record<string, Pull> = {}
  for (const f of FEEDS) { const s = SPECS[f.code]; good[f.code] = { at: SEED_AT, ok: true, fetched: s.records, mapped: s.records - s.quarantined, quarantined: s.quarantined, note: 'All records mapped' } }
  return { lastGood: good, attempt: { ...good } }
}
const load = (): State => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (v && v.lastGood && v.attempt) return v } catch { /* seed */ } return seed() }
let state = load()
const listeners = new Set<() => void>()
const emit = (next: State) => { state = next; try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ } listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useSync = () => useSyncExternalStore(subscribe, () => state)

/** Pull every feed once. A feed that is down fails, keeps its last-known values and the others carry on. */
export function runSync(by: string): { ok: number; failed: number } {
  const at = new Date().toISOString()
  const down = new Set(lostCodes())
  const lastGood = { ...state.lastGood }, attempt = { ...state.attempt }
  let ok = 0, failed = 0
  for (const f of FEEDS) {
    if (!f.delivered) continue // nothing to pull until the firm delivers it
    const s = SPECS[f.code]
    if (down.has(f.code)) {
      failed++
      attempt[f.code] = { at, ok: false, fetched: 0, mapped: 0, quarantined: 0, note: `No response; last-known values from ${state.lastGood[f.code]?.at.slice(0, 10)} kept` }
    } else {
      ok++
      const p: Pull = { at, ok: true, fetched: s.records, mapped: s.records - s.quarantined, quarantined: s.quarantined, note: s.quarantined ? `${s.quarantined} record${s.quarantined === 1 ? '' : 's'} sent to the quarantine` : 'All records mapped' }
      lastGood[f.code] = p; attempt[f.code] = p
    }
  }
  emit({ lastGood, attempt })
  auditRecord('Credibl feeds', 'Credibl pull run', `${ok} feeds pulled, ${failed} failed${failed ? ' (last-known values kept)' : ''}`, by)
  return { ok, failed }
}
