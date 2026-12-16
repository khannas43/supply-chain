// C-04 price references: EU import unit-value proxies (Eurostat), calculated by the supplier. REAL figures, but the samples hold only three months per
// series. A proxy is fit for trend and volatility only; it is not an APT benchmark and is never compared with one.
import { type CFigure, type Envelope, type Meta, sample } from './envelope'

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
