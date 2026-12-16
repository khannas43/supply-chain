// C-03 trade flows: who a country imports from, and how dependent it is. REAL 2025 figures worked out by the supplier from UN Comtrade.
// Every C-03 figure has the display class derived_only: only the supplier's derived tonnes and shares are shown, never a Comtrade weight or value.
import { type CFigure, type Envelope, type Meta, sample } from './envelope'

export const COMTRADE_NOTE = 'C-03 figures are derived from UN Comtrade: the data supplier works out tonnes of tungsten contained, shares and dependency measures. The Comtrade weights and values are not shown. Source: UN Comtrade.'

interface PartnerRow { commodity: string; partner: string | null; name: string; rank?: number | null; withheld?: boolean; tungsten_t: CFigure; share: CFigure; value_share: CFigure; unit_value: CFigure; other_side: CFigure | null }
interface PartnersMeta extends Meta { country: string; direction: string; product: string; codes: string[]; year: number; total: { tungsten_t: CFigure; unit_value: CFigure }; basis: string; value_basis: string }
interface DependencyRow { commodity: string; country: string; imports_t: CFigure; top_source: string | null; top_share: CFigure; source_share: CFigure; source_hhi: CFigure; withheld_share: CFigure }
interface DependencyMeta extends Meta { product: string; codes: string[]; year: number; source: string }

export interface Partners { country: string; direction: string; product: string; year: number; total: CFigure; meta: Meta; rows: PartnerRow[]; basis: string }
export interface Dependency { product: string; year: number; meta: Meta; rows: DependencyRow[] }

const PRODUCT_LABEL: Record<string, string> = { apt: 'APT (HS 2841.80)', concentrate: 'concentrate (HS 2611.00)' }
export const productLabel = (p: string) => PRODUCT_LABEL[p] ?? p

let partners: Partners[] | null = null
/** The partner lists the samples hold: the US imports of APT, and China's imports of concentrate. */
export function allPartners(): Partners[] {
  return (partners ??= [sample('c03-01-partners-US-imports-apt-2025'), sample('c03-01b-partners-CN-imports-concentrate-2025')].map((s) => {
    const e = s as Envelope<PartnerRow[]> & { meta: PartnersMeta }
    return { country: e.meta.country, direction: e.meta.direction, product: e.meta.product, year: e.meta.year, total: e.meta.total.tungsten_t, meta: e.meta, rows: e.data, basis: e.meta.basis }
  }))
}
export const partnersFor = (country: string) => allPartners().filter((p) => p.country === country)

let dependency: Dependency | null = null
/** Import dependency for APT, 2025: one row per importing country the supplier covers. */
export function importDependency(): Dependency {
  if (!dependency) {
    const e = sample('c03-03-dependency-apt-2025-source-CN') as Envelope<DependencyRow[]> & { meta: DependencyMeta }
    dependency = { product: e.meta.product, year: e.meta.year, meta: e.meta, rows: e.data }
  }
  return dependency
}
export const dependencyFor = (country: string) => importDependency().rows.find((r) => r.country === country) ?? null

const names = new Intl.DisplayNames(['en'], { type: 'region' })
/** A country's name from its ISO code, for a country the supplier's own lists do not name. */
export const countryName = (code: string) => { try { return names.of(code) ?? code } catch { return code } }
