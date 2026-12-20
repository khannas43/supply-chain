import { isDelivered } from '../data/products'
import { THEME_KEY } from '../theme'
import { FEEDS, lostCodes } from '../prototype/feedloss'
import type { DeadData, ExternalValue, QuarantineData, QueueData, RunData, SourceHealth } from './types'

// Standalone demo: no server and no database. Everything the API would answer for the few server-backed screens (Source health, the
// evidence drawer) is answered here from representative sample data, kept in this browser. Switched on at build time with
// VITE_STANDALONE=1 (npm run dev:demo, npm run build:demo); a normal build never uses it.
export const STANDALONE = import.meta.env.VITE_STANDALONE === '1'

// ---- a small synchronous SHA-256, so the sample payloads carry a real checksum ----
const K = Array.from({ length: 64 }, (_, i) => {
  let n = 2, c = 0
  while (c <= i) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break } if (p) { if (c === i) break; c++ } n++ }
  return Math.floor((Math.cbrt(n) % 1) * 2 ** 32) >>> 0
})
export function sha256(text: string): string {
  const bytes = new TextEncoder().encode(text)
  const l = bytes.length
  const padded = new Uint8Array(((l + 9 + 63) >> 6) << 6)
  padded.set(bytes); padded[l] = 0x80
  new DataView(padded.buffer).setUint32(padded.length - 4, l * 8, false)
  new DataView(padded.buffer).setUint32(padded.length - 8, Math.floor((l * 8) / 2 ** 32), false)
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n))
  const w = new Uint32Array(64)
  for (let o = 0; o < padded.length; o += 64) {
    const dv = new DataView(padded.buffer, o, 64)
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(i * 4, false)
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }
    let [a, b, c, d, e, f, g, h] = H
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0
  }
  return H.map((x) => x.toString(16).padStart(8, '0')).join('')
}

// ---- sample data (representative; not from Credibl) ----
const HOUR = 3_600_000
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString()
const FEED_POLICY: Record<string, number> = { 'C-02': 800, 'C-03': 800, 'C-04': 36, 'C-05': 200, 'C-07': 200, 'C-08': 200, 'C-10': 200, 'C-11': 36, 'C-12': 36 }
const FEED_AGE: Record<string, number> = { 'C-02': 20, 'C-03': 30, 'C-04': 6, 'C-05': 48, 'C-07': 40, 'C-08': 55, 'C-10': 70, 'C-11': 5, 'C-12': 9 }

interface Store { paused: string[]; quarantine: QuarantineData[]; replayed: string[] }
const KEY = 'proto.standalone.v1'
const seedQuarantine = (): QuarantineData[] => [
  { id: 'Q-1041', sourceId: 'credibl-C-03', sourceName: 'Credibl C-03 Trade flows', runId: 'run-2041', receivedAt: ago(30), reason: 'Quantity is not a number', sourceRow: 'DEU,CHN,284180,"n/a",2026-09', objectKey: 'credibl/trade-flows/2026-09.json', field: 'qty_kg', badValue: 'n/a', status: 'quarantined' },
  { id: 'Q-1042', sourceId: 'credibl-C-05', sourceName: 'Credibl C-05 Producer and asset registry', runId: 'run-2038', receivedAt: ago(48), reason: 'Country code not recognised', sourceRow: 'P-0412,Site 3,VN,4800', objectKey: 'credibl/registry/2026-11-28.json', field: 'country', badValue: 'VN', status: 'quarantined' },
  { id: 'Q-1043', sourceId: 'credibl-C-05', sourceName: 'Credibl C-05 Producer and asset registry', runId: 'run-2030', receivedAt: ago(70), reason: 'Capacity is not a number', sourceRow: 'P-0377,Site 1,CN,"n/a"', objectKey: 'credibl/registry/2026-11-27.json', field: 'capacity_t', badValue: 'n/a', status: 'quarantined' },
]
const load = (): Store => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (v?.quarantine) return v } catch { /* seed */ } return { paused: [], quarantine: seedQuarantine(), replayed: [] } }
let store = load()
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)) } catch { /* ignore */ } }

function sources(): SourceHealth[] {
  const lost = new Set(lostCodes())
  const feeds = FEEDS.map((f): SourceHealth => {
    const id = `credibl-${f.code}`
    const paused = store.paused.includes(id)
    const down = lost.has(f.code)
    const hours = FEED_AGE[f.code] + (down ? 50 : 0)
    const policy = FEED_POLICY[f.code]
    const state = paused ? 'paused' : down ? 'failing' : hours > policy ? 'stale' : 'fresh'
    return { id, name: `Credibl ${f.code} ${f.label}`, mode: 'simulated', enabled: !paused, commodities: ['tungsten'], lastAttempt: ago(down ? 0.5 : FEED_AGE[f.code] % 7 + 0.2), lastUsable: ago(hours), policyHours: policy, lastError: down ? 'No response from the feed; last-known values are in use' : null, state, hoursSinceUsable: hours }
  })
  const qPaused = store.paused.includes('client-quotes')
  const quote: SourceHealth = { id: 'client-quotes', name: 'Client quote files', mode: 'live', enabled: !qPaused, commodities: ['tungsten'], lastAttempt: ago(3), lastUsable: ago(3), policyHours: 720, lastError: null, state: qPaused ? 'paused' : 'fresh', hoursSinceUsable: 3 }
  return [quote, ...feeds]
}
// a feed that was never delivered has no runs
const runs = (): RunData[] => FEEDS.flatMap((f, i) => !f.delivered ? [] : [0, 1].map((k): RunData => {
  const quarantined = f.code === 'C-03' && k === 0 ? 12 : f.code === 'C-05' && k === 0 ? 4 : 0
  return { id: `run-${2050 - i * 2 - k}`, sourceId: `credibl-${f.code}`, startedAt: ago(FEED_AGE[f.code] + k * 24), status: quarantined ? 'partial' : 'ok', accepted: 40 + i * 9, duplicate: k * 2, quarantined, note: quarantined ? `${quarantined} records sent to the quarantine` : 'Collected and validated' }
})).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
const dead = (): DeadData[] => [{ id: 'D-9001', sourceId: 'credibl-C-03', sourceName: 'Credibl C-03 Trade flows', receivedAt: ago(90), reason: 'Payload could not be parsed after 5 attempts', objectKey: 'credibl/trade-flows/2026-11-26.json', attempts: 5 }]
const queue = (): QueueData => ({ workerBacklog: 0, deadMessages: 1, oldestPendingSeconds: null, kafka: 'not_connected', nifi: 'not_connected' })

const EXTERNAL: { code: string; indicator: string; country: string; value: number; headline: string; conf: number; staleness: 'fresh' | 'stale'; completeness: 'complete' | 'partial' | 'estimated'; origin: string }[] = [
  { code: 'C-02', indicator: 'mine_output_t', country: 'China', value: 67000, headline: 'Mine output 67,000 t (2025)', conf: 82, staleness: 'fresh', completeness: 'complete', origin: 'National statistics' },
  { code: 'C-02', indicator: 'reserves_t', country: 'Vietnam', value: 100000, headline: 'Reserves 100,000 t', conf: 70, staleness: 'fresh', completeness: 'estimated', origin: 'Geological survey' },
  { code: 'C-04', indicator: 'eu_import_uv_ferro_tungsten', country: 'EU', value: 41200, headline: 'EU ferro-tungsten import unit value (proxy, trend only)', conf: 90, staleness: 'fresh', completeness: 'complete', origin: 'Eurostat via Credibl' },
  { code: 'C-07', indicator: 'country_risk', country: 'Russia', value: 4.2, headline: 'Geopolitical risk 4.2 of 5', conf: 75, staleness: 'fresh', completeness: 'complete', origin: 'Country risk model' },
  { code: 'C-08', indicator: 'export_control', country: 'China', value: 1, headline: 'Export licence required', conf: 95, staleness: 'stale', completeness: 'partial', origin: 'Government notice' },
  { code: 'C-10', indicator: 'tariff_rate_pct', country: 'United States', value: 25, headline: 'Duty 25%', conf: 88, staleness: 'stale', completeness: 'complete', origin: 'Customs tariff schedule' },
  { code: 'C-11', indicator: 'route_delay_days', country: 'Suez Canal', value: 6, headline: 'Delay 6 days', conf: 65, staleness: 'fresh', completeness: 'partial', origin: 'Vessel tracking' },
  { code: 'C-12', indicator: 'site_hazard', country: 'Vietnam', value: 2, headline: 'Flood hazard moderate', conf: 72, staleness: 'fresh', completeness: 'estimated', origin: 'Hazard model' },
]
const payloadOf = (id: string) => {
  const v = EXTERNAL.find((_, i) => `ev-${i}` === id)
  return JSON.stringify(v
    ? { product: v.code, indicator: v.indicator, country: v.country, value: v.value, as_of: ago(FEED_AGE[v.code]).slice(0, 10), note: 'Sample payload for the demonstration, not Credibl data' }
    : { id, note: 'Sample payload for the demonstration, not Credibl data' })
}
// values for a product that was never delivered are not served: nothing in the sample data runs for a stand-in
const external = (): ExternalValue[] => EXTERNAL.flatMap((v, i) => !isDelivered(v.code) ? [] : [(() => {
  const body = payloadOf(`ev-${i}`)
  return {
    id: `ev-${i}`, indicator: v.indicator, country: v.country, value: v.value, headline: v.headline, confidencePct: v.conf, mode: 'simulated',
    asOf: ago(FEED_AGE[v.code]), lastRefreshed: ago(FEED_AGE[v.code] % 7 + 0.2), originSource: v.origin, licenceClass: 'attribution_required', attribution: `${v.origin}, via Credibl (sample)`, staleness: v.staleness, completeness: v.completeness,
    evidence: { id: `ev-${i}`, source: `credibl-${v.code}`, objectKey: `credibl/${v.code.toLowerCase()}/sample-${i}.json`, sha256: sha256(body), publishedAt: ago(FEED_AGE[v.code] + 2), ingestedAt: ago(FEED_AGE[v.code]) },
  }})()])

type Handler<T = unknown> = (path: string, body?: unknown) => T
const routes: [RegExp, string, Handler][] = [
  [/^\/sources$/, 'GET', () => sources()],
  [/^\/runs$/, 'GET', () => runs()],
  [/^\/quarantine$/, 'GET', () => store.quarantine],
  [/^\/dead-letter$/, 'GET', () => dead()],
  [/^\/external-data$/, 'GET', () => external()],
  [/^\/pipeline\/queue$/, 'GET', () => queue()],
  [/^\/alerts/, 'GET', () => []],
  [/^\/sources\/([^/]+)\/enabled$/, 'POST', (p, b) => {
    const id = decodeURIComponent(p.split('/')[2]); const on = (b as { enabled: boolean }).enabled
    store = { ...store, paused: on ? store.paused.filter((x) => x !== id) : [...new Set([...store.paused, id])] }; save(); return { ok: true }
  }],
  [/^\/quarantine\/([^/]+)\/replay$/, 'POST', (p, b) => {
    const id = decodeURIComponent(p.split('/')[2]); const fix = (b as { correction?: string }).correction ?? ''
    store = { ...store, quarantine: store.quarantine.map((q) => (q.id === id ? { ...q, status: 'resolved', correction: fix } : q)) }; save(); return { ok: true }
  }],
]

export function standaloneRequest<T>(method: string, path: string, body?: unknown): T {
  const clean = path.split('?')[0]
  for (const [re, m, h] of routes) if (m === method && re.test(clean)) return h(clean, body) as T
  throw new Error(`Not available in the standalone demo (${method} ${clean})`)
}
export function standaloneRaw(path: string): { body: string; sha256: string } {
  const m = path.match(/^\/evidence\/([^/]+)\/raw$/)
  if (!m) throw new Error('Not available in the standalone demo')
  const body = payloadOf(decodeURIComponent(m[1]))
  return { body, sha256: sha256(body) }
}

/** Start the demonstration again: forget everything kept in this browser (settings, quotes, packs, saved comparisons, the chosen persona) and return to the first screen. */
// the theme is a browser preference, not demo data: resetting the demo keeps it
export function resetDemoData() {
  for (const area of [localStorage, sessionStorage]) {
    try { Object.keys(area).filter((k) => k.startsWith('proto.') && k !== THEME_KEY).forEach((k) => area.removeItem(k)) } catch { /* storage unavailable */ }
  }
  window.location.assign('/')
}
