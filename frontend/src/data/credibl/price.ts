// C-04 price references: EU import unit-value proxies (Eurostat), calculated by the supplier. REAL figures, but the samples hold only three months per
// series. A proxy is fit for trend and volatility only; it is not an APT benchmark and is never compared with one.
import { type CFigure, type Envelope, type Meta, type SourceBlock } from './envelope'
import { C, answer, answerOrNull } from './store'

interface MonthRow { month: string; price: CFigure; change: CFigure; traded_tonnes: CFigure; series: string }
export interface PriceSeries { id: string; label: string; form: string; meta: Meta & { series?: string }; months: MonthRow[] }

const SERIES: [string, string, string, string][] = [
  [`${C}/prices/eu_import_uv_tungstates`, 'from=2025-10&to=2025-12', 'Tungstates, mostly APT (HS 2841.80)', 'apt'],
  [`${C}/prices/eu_import_uv_ferro_tungsten`, 'from=2026-07&to=2026-09', 'Ferro-tungsten (HS 7202.80)', 'ferro_tungsten'],
]
export function priceSeries(): PriceSeries[] {
  return SERIES.map(([path, key, label, form]) => {
    const e = answer(path, key) as Envelope<MonthRow[]>
    return { id: path.split('/').pop()!, label, form, meta: e.meta, months: e.data }
  })
}
export const PRICE_BENCHMARK_NOTE = 'No licensed APT benchmark: the data supplier lists benchmark series as not covered. The proxy is therefore not compared with one.'
export const BENCHMARK_VOLATILITY_NOTE = 'Not covered (no APT benchmark licensed)'

interface VolData { series: string; volatility: CFigure; change: CFigure; window: { from: string; to: string; months_with_price: number } }
export interface VolatilityWindow { series: string; volatility: CFigure; change: CFigure; from: string; to: string; months: number; meta: Meta }
const missingVol = (reason: string | null): CFigure => ({ value: null, method: null, confidence: null, source: null, stale: false, missing_reason: reason ?? 'not_available' })

export function ferroVolatility(): VolatilityWindow {
  const e = answer(`${C}/prices/eu_import_uv_ferro_tungsten/volatility`, 'to=2026-09') as Envelope<VolData | null>
  if (!e.data) {
    const miss = missingVol(e.meta.unavailable_reason)
    return { series: 'eu_import_uv_ferro_tungsten', volatility: miss, change: miss, from: '', to: '', months: 0, meta: e.meta }
  }
  return { series: e.data.series, volatility: e.data.volatility, change: e.data.change, from: e.data.window.from, to: e.data.window.to, months: e.data.window.months_with_price, meta: e.meta }
}
export function benchmarkVolatilityCovered(): boolean {
  const e = answerOrNull(`${C}/prices/apt_cif_rotterdam_baltimore/volatility`)
  return !!(e && e.data != null)
}

// ---- the series catalogue: every series the supplier lists, including the benchmarks it does not cover ----
interface SeriesRecord { series: string; kind: 'proxy' | 'benchmark'; status: string; display: SourceBlock['display']; licence: string | null; attribution: string | null; form: string; basis: string; fit_for: string[]; currency: string; per: string; coverage: { from: string; to: string } | null }
export interface CatalogueRow {
  id: string; kind: 'proxy' | 'benchmark'; status: string; basis: string; fitFor: string[]; coverage: { from: string; to: string } | null
  /** The price a reader would see for the series: a figure object, so the one display rule decides what is shown. A series the supplier does not cover has none. */
  latest: CFigure
}
export function seriesCatalogue(): CatalogueRow[] {
  const e = answer(`${C}/prices`) as Envelope<SeriesRecord[]>
  return e.data.map((r): CatalogueRow => {
    const src: SourceBlock = { id: r.series, name: r.series.replace(/_/g, ' '), refresh: null, licence: r.licence, display: r.display, attribution: r.attribution }
    const live = priceSeries().flatMap((x) => x.months).filter((m) => m.series === r.series && m.price.value != null).sort((a, b) => a.month.localeCompare(b.month)).pop()
    const latest: CFigure = live ? live.price : { value: null, unit: undefined, method: null, confidence: null, source: src, stale: false, missing_reason: r.status === 'available' ? 'not_requested' : r.status }
    return { id: r.series, kind: r.kind, status: r.status, basis: r.basis, fitFor: r.fit_for, coverage: r.coverage, latest }
  })
}
