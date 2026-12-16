import { useSyncExternalStore } from 'react'
import { auditRecord } from './audit'
import { FEEDS, lostCodes } from './feedloss'

// Credibl connection (PF-02): how each product is pulled, how its fields map onto the platform's own, and what happened on the last pull.
// Prototype: a pull is simulated with representative counts and illustrative payloads, because the Credibl sandbox, authentication and
// real payloads are not yet available (CQ-21, CQ-22). A feed marked as lost on Data & quotes fails its pull and keeps its last-known values.
export interface FeedSpec { endpoint: string; schedule: string; fields: [string, string][]; sample: Record<string, unknown>; records: number; quarantined: number }
export const SPECS: Record<string, FeedSpec> = {
  'C-02': { endpoint: '/v1/supply/country-reserves', schedule: 'Monthly', fields: [['iso3', 'Country'], ['year', 'Period'], ['mine_output_t', 'Mine output (t)'], ['reserves_t', 'Reserves (t)']], sample: { iso3: 'CHN', year: 2025, mine_output_t: 67000, reserves_t: 2400000 }, records: 62, quarantined: 1 },
  'C-03': { endpoint: '/v1/trade/flows', schedule: 'Monthly', fields: [['reporter', 'Importer'], ['partner', 'Exporter'], ['hs6', 'Trade code'], ['qty_kg', 'Quantity (t)'], ['period', 'Month']], sample: { reporter: 'DEU', partner: 'CHN', hs6: '284180', qty_kg: 412000, period: '2025-09' }, records: 1840, quarantined: 12 },
  'C-04': { endpoint: '/v1/prices/references', schedule: 'Daily', fields: [['series', 'Price series'], ['date', 'Date'], ['usd_per_mtu', 'Price (USD per mtu)']], sample: { series: 'APT-EU', date: '2026-11-28', usd_per_mtu: 428.5 }, records: 31, quarantined: 0 },
  'C-05': { endpoint: '/v1/registry/producers', schedule: 'Weekly', fields: [['producer_id', 'Producer'], ['site', 'Site'], ['country', 'Country'], ['capacity_t', 'Capacity (t)']], sample: { producer_id: 'P-0412', site: 'Site 3', country: 'VNM', capacity_t: 4800 }, records: 214, quarantined: 4 },
  'C-07': { endpoint: '/v1/risk/country-scores', schedule: 'Weekly', fields: [['iso3', 'Country'], ['dimension', 'Risk dimension'], ['score', 'Score (1 to 5)']], sample: { iso3: 'RUS', dimension: 'geopolitical', score: 4.2 }, records: 96, quarantined: 0 },
  'C-08': { endpoint: '/v1/controls/exports', schedule: 'Weekly', fields: [['iso3', 'Country'], ['measure', 'Measure'], ['effective', 'In force from']], sample: { iso3: 'CHN', measure: 'Export licence for tungsten products', effective: '2025-02-04' }, records: 18, quarantined: 0 },
  'C-10': { endpoint: '/v1/trade/tariffs', schedule: 'Weekly', fields: [['importer', 'Importer'], ['hs6', 'Trade code'], ['rate_pct', 'Duty (%)']], sample: { importer: 'USA', hs6: '284180', rate_pct: 25 }, records: 140, quarantined: 2 },
  'C-11': { endpoint: '/v1/logistics/routes', schedule: 'Daily', fields: [['route', 'Route'], ['chokepoint', 'Chokepoint'], ['delay_days', 'Delay (days)']], sample: { route: 'Shanghai to Rotterdam', chokepoint: 'Suez Canal', delay_days: 6 }, records: 44, quarantined: 0 },
  'C-12': { endpoint: '/v1/hazards/sites', schedule: 'Daily', fields: [['site_id', 'Site'], ['hazard', 'Hazard'], ['severity', 'Severity']], sample: { site_id: 'S-0071', hazard: 'Flood', severity: 'moderate' }, records: 57, quarantined: 1 },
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
