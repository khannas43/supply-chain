// C-04 price references: EU import unit-value proxies (Eurostat), calculated by the supplier. REAL figures, but the samples hold only three months per
// series. A proxy is fit for trend and volatility only; it is not an APT benchmark and is never compared with one.
import { type CFigure, type Envelope, type Meta, type SourceBlock, sample } from './envelope'

interface MonthRow { month: string; price: CFigure; change: CFigure; traded_tonnes: CFigure; series: string }
export interface PriceSeries { id: string; label: string; form: string; meta: Meta & { series?: string }; months: MonthRow[] }

const SERIES: [string, string, string][] = [
  ['c04-02b-months-tungstates-thin-trade', 'Tungstates, mostly APT (HS 2841.80)', 'apt'],
  ['c04-02-months-ferro-tungsten', 'Ferro-tungsten (HS 7202.80)', 'ferro_tungsten'],
]
let cached: PriceSeries[] | null = null
export function priceSeries(): PriceSeries[] {
  return (cached ??= [sample('c04-02b-months-tungstates-thin-trade'), sample('c04-02-months-ferro-tungsten')].map((s, i) => {
    const e = s as Envelope<MonthRow[]>
    return { id: SERIES[i][0], label: SERIES[i][1], form: SERIES[i][2], meta: e.meta, months: e.data }
  }))
}
export const PRICE_BENCHMARK_NOTE = 'No licensed APT benchmark: the data supplier lists benchmark series as not covered. The proxy is therefore not compared with one.'

// ---- the series catalogue: every series the supplier lists, including the benchmarks it does not cover ----
interface SeriesRecord { series: string; kind: 'proxy' | 'benchmark'; status: string; display: SourceBlock['display']; licence: string; attribution: string | null; form: string; basis: string; fit_for: string[]; currency: string; per: string; coverage: { from: string; to: string } | null }
export interface CatalogueRow {
  id: string; kind: 'proxy' | 'benchmark'; status: string; basis: string; fitFor: string[]; coverage: { from: string; to: string } | null
  /** The price a reader would see for the series: a figure object, so the one display rule decides what is shown. A series the supplier does not cover has none. */
  latest: CFigure
}
let catalogue: CatalogueRow[] | null = null
export function seriesCatalogue(): CatalogueRow[] {
  if (catalogue) return catalogue
  const e = sample('c04-01-list-series') as Envelope<SeriesRecord[]>
  return (catalogue = e.data.map((r): CatalogueRow => {
    const src: SourceBlock = { id: r.series, name: r.series.replace(/_/g, ' '), refresh: null, licence: r.licence, display: r.display, attribution: r.attribution }
    const live = priceSeries().flatMap((x) => x.months).filter((m) => m.series === r.series && m.price.value != null).sort((a, b) => a.month.localeCompare(b.month)).pop()
    const latest: CFigure = live ? live.price : { value: null, unit: undefined, method: null, confidence: null, source: src, stale: false, missing_reason: r.status === 'available' ? 'not_requested' : r.status }
    return { id: r.series, kind: r.kind, status: r.status, basis: r.basis, fitFor: r.fit_for, coverage: r.coverage, latest }
  }))
}
