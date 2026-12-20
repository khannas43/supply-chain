// C-03 trade flows: who a country imports from, and how dependent it is. REAL 2025 figures worked out by the supplier from UN Comtrade.
// Every C-03 figure has the display class derived_only: only the supplier's derived tonnes and shares are shown, never a Comtrade weight or value.
import { type CFigure, type Envelope, type Meta } from './envelope'
import { C, answer } from './store'

export const COMTRADE_NOTE = 'C-03 figures are derived from UN Comtrade: the data supplier works out tonnes of tungsten contained, shares and dependency measures. The Comtrade weights and values are not shown. Source: UN Comtrade.'

interface PartnerRow { commodity: string; partner: string | null; name: string; rank?: number | null; withheld?: boolean; tungsten_t: CFigure; share: CFigure; value_share: CFigure; unit_value: CFigure; other_side: CFigure | null }
interface PartnersMeta extends Meta { country: string; direction: string; product: string; codes: string[]; year: number; total: { tungsten_t: CFigure; unit_value: CFigure }; basis: string; value_basis: string }
interface DependencyRow { commodity: string; country: string; imports_t: CFigure; top_source: string | null; top_share: CFigure; source_share: CFigure; source_hhi: CFigure; withheld_share: CFigure }
interface DependencyMeta extends Meta { product: string; codes: string[]; year: number; source: string }

export interface Partners { country: string; direction: string; product: string; year: number; total: CFigure; meta: Meta; rows: PartnerRow[]; basis: string }
export interface Dependency { product: string; year: number; meta: Meta; rows: DependencyRow[] }

const PRODUCT_LABEL: Record<string, string> = { apt: 'APT (HS 2841.80)', concentrate: 'concentrate (HS 2611.00)' }
export const productLabel = (p: string) => PRODUCT_LABEL[p] ?? p

const PARTNER_Q: [string, string][] = [
  [`${C}/trade/countries/US/partners`, 'direction=imports&product=apt&year=2025'],
  [`${C}/trade/countries/CN/partners`, 'direction=imports&product=concentrate&year=2025'],
]

/** The partner lists: the US imports of APT, and China's imports of concentrate. Derived tonnes only. */
export function allPartners(): Partners[] {
  return PARTNER_Q.map(([path, key]) => {
    const e = answer(path, key) as unknown as Envelope<PartnerRow[]> & { meta: PartnersMeta }
    return { country: e.meta.country, direction: e.meta.direction, product: e.meta.product, year: e.meta.year, total: e.meta.total.tungsten_t, meta: e.meta, rows: e.data, basis: e.meta.basis }
  })
}
export const partnersFor = (country: string) => allPartners().filter((p) => p.country === country)

/** Import dependency for APT, 2025: one row per importing country the supplier covers. */
export function importDependency(): Dependency {
  const e = answer(`${C}/trade/dependency`, 'product=apt&source=CN&year=2025') as unknown as Envelope<DependencyRow[]> & { meta: DependencyMeta }
  return { product: e.meta.product, year: e.meta.year, meta: e.meta, rows: e.data }
}
export const dependencyFor = (country: string) => importDependency().rows.find((r) => r.country === country) ?? null

interface CoverageRow { country: string; latest_year: { year: number; published: string } | null; latest_month: { month: string; published: string } | null; usual_delay_months: CFigure; stale: boolean }
export interface TradeCoverage { country: string; latestYear: number | null; latestMonth: string | null; usualDelay: CFigure; stale: boolean; meta: Meta }
const emptyDelay = (): CFigure => ({ value: null, method: null, confidence: null, source: null, stale: false, missing_reason: 'not_available' })
export function tradeCoverages(): TradeCoverage[] {
  const e = answer(`${C}/trade/coverage`, 'country=CN') as Envelope<CoverageRow[]>
  return e.data.map((r) => ({
    country: r.country, latestYear: r.latest_year?.year ?? null, latestMonth: r.latest_month?.month ?? null,
    usualDelay: r.usual_delay_months ?? emptyDelay(), stale: r.stale, meta: e.meta,
  }))
}
export function tradeCoverage(): TradeCoverage {
  return tradeCoverages()[0] ?? { country: 'CN', latestYear: null, latestMonth: null, usualDelay: emptyDelay(), stale: false, meta: (answer(`${C}/trade/coverage`, 'country=CN') as Envelope<CoverageRow[]>).meta }
}

const names = new Intl.DisplayNames(['en'], { type: 'region' })
/** A country's name from its ISO code, for a country the supplier's own lists do not name. */
export const countryName = (code: string) => { try { return names.of(code) ?? code } catch { return code } }
