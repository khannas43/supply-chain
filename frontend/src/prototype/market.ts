// Market Overview (S11) sources and supply. Supply, trade, price and country risk are the data supplier's sample answers (src/data/credibl/);
// the one thing still invented here is the spare capacity on the Stress test (SPARE).
import { reserveYears } from '../data/credibl/supply'

export interface Src { source: string; asOf: string; refreshed: string; licence: string; product: string }

export const SRC: Record<'supply' | 'trade' | 'price' | 'risk', Src> = {
  supply: { source: 'USGS Mineral Commodity Summaries 2026, served by the data supplier (C-02)', asOf: '2026-02-06', refreshed: '2026-12-09', licence: 'Public domain: U.S. Geological Survey', product: 'C-02' },
  trade: { source: 'UN Comtrade, worked out by the data supplier (C-03)', asOf: '2026-12-08', refreshed: '2026-12-08', licence: 'Derived only: Source: UN Comtrade. No Comtrade weights or values are shown', product: 'C-03' },
  price: { source: 'Eurostat EU import unit values (DS-045409), calculated by the data supplier (C-04)', asOf: '2026-11-13', refreshed: '2026-12-09', licence: 'Source: Eurostat (DS-045409). Unit values calculated by Credibl; Eurostat is not responsible for them. Fit for trend and volatility only', product: 'C-04' },
  risk: { source: 'Country risk scores, November 2026 sample answer (C-07; built from USGS, UN Comtrade and UCDP data)', asOf: '2026-11-01', refreshed: '2026-11-30', licence: 'Credibl-derived scores; UCDP attribution required; UN Comtrade-derived scores are derived only', product: 'C-07' },
}

// Supply by country: the data supplier's real USGS figures (C-02 sample, 2025), in kilotonnes. A missing reserves figure stays null: it is never 0.
const kt = (f: { value: string | null }) => (f.value == null ? null : Number(f.value) / 1000)
export const supplyRows = () => reserveYears().rows.map((r) => ({ country: r.name, code: r.code, productionKt: kt(r.production), reservesKt: kt(r.reserves) }))
export const totalProduction = () => supplyRows().reduce((a, s) => a + (s.productionKt ?? 0), 0)
export const shares = () => { const rows = supplyRows(); const total = totalProduction(); return rows.map((s) => ({ ...s, share: (s.productionKt ?? 0) / total })) }
type SupplyRow = ReturnType<typeof supplyRows>[0]
/** Lazy view of the stored C-02 rows, so import-time reads wait until CrediblGate has hydrated. */
export const SUPPLY = {
  get length() { return supplyRows().length },
  filter: (fn: (s: SupplyRow) => boolean) => supplyRows().filter(fn),
  map: <T,>(fn: (s: SupplyRow) => T) => supplyRows().map(fn),
  find: (fn: (s: SupplyRow) => boolean) => supplyRows().find(fn),
}

export const PRICE_UNIT = 'EUR per tonne of product'

// Alternative origins and spare capacity for the stress test (representative; Credibl scenario template output)
export const SPARE: { country: string; kt: number; note: string }[] = [
  { country: 'Vietnam', kt: 0.4, note: 'Part of its refining feed is Chinese concentrate' },
  { country: 'Bolivia', kt: 0.2, note: 'Small scale; qualification of suppliers unknown' },
  { country: 'Portugal', kt: 0.1, note: 'Mine-life limited' },
  { country: 'Rwanda', kt: 0.1, note: 'Conflict risk elevated in producing regions' },
  { country: 'Austria', kt: 0.05, note: 'Refining depends partly on imported concentrate' },
  { country: 'Russia', kt: 0.2, note: 'Sanctions screening applies; not a practical alternative for this buyer' },
]
