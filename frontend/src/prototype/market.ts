// Representative market data for the Market Overview (S11). Shaped like Credibl C-01 to C-04 and C-07
// country scores; the figures are invented for the prototype and are not USGS or Comtrade values.
import { type Rating, ratingOf } from './data'

export interface Src { source: string; asOf: string; refreshed: string; licence: string; product: string }

export const SRC: Record<'supply' | 'trade' | 'price' | 'risk', Src> = {
  supply: { source: 'USGS Mineral Commodity Summaries and BGS World Mineral Production', asOf: '2026-10-27', refreshed: '2026-11-25', licence: 'Attribution required. Source: U.S. Geological Survey; British Geological Survey', product: 'C-02' },
  trade: { source: 'UN Comtrade (HS 2611, 2841.80, 8101)', asOf: '2026-09-30', refreshed: '2026-11-18', licence: 'Shown aggregated; bulk redistribution is restricted. Source: UN Comtrade', product: 'C-03' },
  price: { source: 'EU import unit values for tungsten products (proxy series; no APT benchmark)', asOf: '2026-09-30', refreshed: '2026-11-25', licence: 'Derived by the firm from public import statistics. Fit for trend and volatility only; a benchmark price is not licensed', product: 'C-04' },
  risk: { source: 'Credibl country indicators (USGS, MOFCOM/GACC, UCDP, WTO/USITC, IMF PortWatch)', asOf: '2026-11-20', refreshed: '2026-11-25', licence: 'Credibl-derived scores; UCDP attribution required', product: 'C-07' },
}

export const SUPPLY: { country: string; productionKt: number; reservesKt: number }[] = [
  { country: 'China', productionKt: 68.0, reservesKt: 2400 },
  { country: 'Vietnam', productionKt: 4.0, reservesKt: 100 },
  { country: 'Russia', productionKt: 2.0, reservesKt: 400 },
  { country: 'Bolivia', productionKt: 1.4, reservesKt: 53 },
  { country: 'Rwanda', productionKt: 1.3, reservesKt: 98 },
  { country: 'Austria', productionKt: 0.9, reservesKt: 10 },
  { country: 'Portugal', productionKt: 0.7, reservesKt: 3 },
  { country: 'Other countries', productionKt: 4.7, reservesKt: 1236 },
]
export const TOTAL_PRODUCTION = SUPPLY.reduce((a, s) => a + s.productionKt, 0)
export const TOTAL_RESERVES = SUPPLY.reduce((a, s) => a + s.reservesKt, 0)
const named = SUPPLY.filter((s) => s.country !== 'Other countries')
export const SHARES = SUPPLY.map((s) => ({ ...s, share: s.productionKt / TOTAL_PRODUCTION }))
export const TOP3_SHARE = [...named].sort((a, b) => b.productionKt - a.productionKt).slice(0, 3).reduce((a, s) => a + s.productionKt, 0) / TOTAL_PRODUCTION
// lower bound: "other countries" is treated as many small producers and adds nothing
export const HHI = Math.round(named.reduce((a, s) => a + (s.productionKt / TOTAL_PRODUCTION) ** 2, 0) * 10000)

export const FLOWS: { from: string; to: string; kt: number }[] = [
  { from: 'China', to: 'Japan', kt: 6.1 }, { from: 'China', to: 'United States', kt: 4.8 }, { from: 'China', to: 'South Korea', kt: 3.9 },
  { from: 'China', to: 'Germany', kt: 3.2 }, { from: 'Vietnam', to: 'South Korea', kt: 1.8 }, { from: 'Vietnam', to: 'Japan', kt: 1.2 },
  { from: 'Russia', to: 'China', kt: 0.8 }, { from: 'Rwanda', to: 'Belgium', kt: 0.7 }, { from: 'Bolivia', to: 'United States', kt: 0.6 },
]

// 24 monthly price proxies, EUR per tonne of product (EU import unit values), October 2024 to September 2026.
// A proxy is fit for trend and volatility only. It is not an APT benchmark and is never compared with one.
export const PRICE_UNIT = 'EUR per tonne of product'
export const PRICES: { month: string; eurPerT: number }[] = Array.from({ length: 24 }, (_, i) => {
  const d = new Date(Date.UTC(2024, 9 + i, 1))
  const month = d.toISOString().slice(0, 7)
  const v = Math.round((21000 + 9000 * (i / 23) ** 1.4 + 450 * Math.sin(i * 1.3)) / 50) * 50
  return { month, eurPerT: v }
})

export const RISK_COLS = ['Supply share', 'Export', 'Conflict', 'Tariff', 'Route'] as const
export type RiskCol = (typeof RISK_COLS)[number]

// Which data product supplies each column. A column whose product is not delivered yet is "not available": it is never shown as 0 or left blank,
// and it is left out of the country's overall score (the stand-in numbers stay in COUNTRY_RISK for when the product arrives).
export const RISK_COLUMN: Record<RiskCol, { product: string; available: boolean; note: string }> = {
  'Supply share': { product: 'C-02', available: true, note: 'Country share of world supply' },
  Export: { product: 'C-08', available: false, note: 'Export-control exposure' },
  Conflict: { product: 'C-07', available: true, note: 'Organised violence (annual baseline)' },
  Tariff: { product: 'C-10', available: false, note: 'Tariff exposure' },
  Route: { product: 'C-11', available: false, note: 'Route and chokepoint risk' },
}

// null = the product is delivered but has no figure for this country ("not reported")
export const COUNTRY_RISK: { country: string; scores: (number | null)[] }[] = [
  { country: 'China', scores: [5.0, 4.6, 1.8, 3.8, 3.6] },
  { country: 'Russia', scores: [3.8, 3.2, 3.8, 3.5, 3.9] },
  { country: 'Rwanda', scores: [2.5, 2.2, 4.3, 2.4, 3.4] },
  { country: 'Vietnam', scores: [2.4, 2.0, 2.0, 3.0, 3.2] },
  { country: 'Bolivia', scores: [2.4, 2.0, 2.6, 2.2, 3.3] },
  { country: 'Austria', scores: [2.0, 1.5, 1.2, 1.5, 1.8] },
  { country: 'Portugal', scores: [1.8, 1.4, 1.3, 1.4, 1.9] },
  // a country the source scores but has no usable indicator for: grey, no rating, never a good one
  { country: 'South Korea', scores: [null, null, null, null, null] },
]

export interface CountryOverall {
  /** Average of the indicators that have data; null when none do. Same 1 to 5 scale and bands as everywhere else. */
  score: number | null
  rating: Rating
  /** Indicators with data of the indicators this table covers. */
  withData: number
  applicable: number
  /** Some of the table's indicators are not delivered yet, so the score rests on fewer than all of them. */
  partial: boolean
}
export const countryOverall = (scores: (number | null)[]): CountryOverall => {
  const used = scores.filter((v, i): v is number => v != null && RISK_COLUMN[RISK_COLS[i]].available)
  const applicable = RISK_COLS.length
  const partial = RISK_COLS.some((c) => !RISK_COLUMN[c].available)
  if (!used.length) return { score: null, rating: 'insufficient', withData: 0, applicable, partial }
  const score = used.reduce((a, b) => a + b, 0) / used.length
  return { score, rating: ratingOf(score), withData: used.length, applicable, partial }
}

// Alternative origins and spare capacity for the stress test (representative; Credibl scenario template output)
export const SPARE: { country: string; kt: number; note: string }[] = [
  { country: 'Vietnam', kt: 0.4, note: 'Part of its refining feed is Chinese concentrate' },
  { country: 'Bolivia', kt: 0.2, note: 'Small scale; qualification of suppliers unknown' },
  { country: 'Portugal', kt: 0.1, note: 'Mine-life limited' },
  { country: 'Rwanda', kt: 0.1, note: 'Conflict risk elevated in producing regions' },
  { country: 'Austria', kt: 0.05, note: 'Refining depends partly on imported concentrate' },
  { country: 'Russia', kt: 0.2, note: 'Sanctions screening applies; not a practical alternative for this buyer' },
]
