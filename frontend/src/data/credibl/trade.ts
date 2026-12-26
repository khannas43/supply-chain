// C-03 trade flows: who a country imports from, and how dependent it is. Figures worked out by the supplier from UN Comtrade.
// Every C-03 figure has the display class derived_only: only the supplier's derived tonnes and shares are shown, never a Comtrade weight or value.
// The year is always the one Credibl answered (meta.year): none is written here. Partner lists are large, so the first screen carries only their
// names; a list is fetched when a screen asks for that country.
import { useEffect, useState } from 'react'
import { type CFigure, type Envelope, type Meta } from './envelope'
import { C, answer, answersAt, answersWhere, loadAnswers, type StoredAnswer } from './store'

export const COMTRADE_NOTE = 'C-03 figures are derived from UN Comtrade: the data supplier works out tonnes of tungsten contained, shares and dependency measures. The Comtrade weights and values are not shown. Source: UN Comtrade.'

interface PartnerRow { commodity: string; partner: string | null; name: string; rank?: number | null; withheld?: boolean; tungsten_t: CFigure; share: CFigure; value_share: CFigure; unit_value: CFigure; other_side: CFigure | null }
interface PartnersMeta extends Meta { country: string; direction: string; product: string; codes: string[]; year: number; total: { tungsten_t: CFigure; unit_value: CFigure }; basis: string; value_basis: string }
interface DependencyRow { commodity: string; /** ISO code; for a group Credibl has no code for ("Other Asia"), its own key. */ country: string; country_key?: string; name?: string; label: string; imports_t: CFigure; top_source: string | null; top_share: CFigure; source_share: CFigure; source_hhi: CFigure; withheld_share: CFigure }
export const isCountryCode = (c: string) => /^[A-Z]{2}$/.test(c)
// The API gives the largest source as {name, partner, partner_key}; the draft sample gave the country code alone.
const sourceCode = (s: unknown): string | null => (s && typeof s === 'object' ? ((s as { partner?: string | null }).partner ?? (s as { name?: string }).name ?? null) : ((s as string | null) ?? null))
interface DependencyMeta extends Meta { product: string; codes: string[]; year: number; source: string }

export interface Partners { country: string; direction: string; product: string; year: number; total: CFigure; meta: Meta; rows: PartnerRow[]; basis: string }
export interface Dependency { product: string; year: number; meta: Meta; rows: DependencyRow[]; reason: string | null }
/** A partner list Credibl holds, whether or not this browser has fetched it yet. */
export interface PartnerRef { country: string; product: string; year: number }

/** The order the pickers offer products in. */
const ORDER = ['apt', 'concentrate', 'ferro_tungsten', 'metal']
const PRODUCT_LABEL: Record<string, string> = { apt: 'APT (HS 2841.80)', concentrate: 'concentrate (HS 2611.00)', ferro_tungsten: 'ferro-tungsten', metal: 'tungsten metal' }
export const productLabel = (p: string) => PRODUCT_LABEL[p] ?? p

const param = (a: StoredAnswer, name: string) => new URLSearchParams(a.params_key).get(name)
const rank = (p: string) => { const i = ORDER.indexOf(p); return i < 0 ? ORDER.length : i }

/** One dependency answer per product: a live answer before a sample one, one with rows before an empty one, then the newest year. */
function dependencyAnswers(): Map<string, StoredAnswer> {
  const score = (a: StoredAnswer) => (a.mode === 'live' ? 4 : 0) + ((a.lazy ? a.rows : (a.data as unknown[]).length) ? 2 : 0)
  const year = (a: StoredAnswer) => (a.meta as DependencyMeta).year ?? 0
  const out = new Map<string, StoredAnswer>()
  for (const a of answersAt(`${C}/trade/dependency`)) {
    const product = (a.meta as DependencyMeta).product ?? param(a, 'product')
    if (!product) continue
    const have = out.get(product)
    if (!have || score(a) > score(have) || (score(a) === score(have) && year(a) > year(have))) out.set(product, a)
  }
  return out
}

/** The products Credibl answered a dependency question for. */
export const dependencyProducts = () => [...dependencyAnswers().keys()].sort((a, b) => rank(a) - rank(b))

export function importDependency(product?: string): Dependency {
  const all = dependencyAnswers()
  const a = all.get(product ?? '') ?? all.get(dependencyProducts()[0] ?? '') ?? answer(`${C}/trade/dependency`)
  const e = a as unknown as Envelope<DependencyRow[]> & { meta: DependencyMeta }
  return { product: e.meta.product, year: e.meta.year, meta: e.meta, rows: (e.data ?? []).map((r) => { const country = r.country ?? r.country_key ?? r.name ?? ''; return { ...r, country, label: isCountryCode(country) ? countryName(country) : r.name ?? country, top_source: sourceCode(r.top_source) } }), reason: e.data?.length || a.lazy ? null : (e.meta.unavailable_reason ?? null) }
}
/** Fetch the dependency rows of the products only named so far, when a screen needs them (the number changes when they arrive). */
export function useDependencies(needed = true): number {
  const [loaded, setLoaded] = useState(0)
  const waiting = needed && [...dependencyAnswers().values()].some((a) => a.lazy)
  useEffect(() => {
    if (!waiting) return
    let live = true
    void loadAnswers('c03', `${C}/trade/dependency`).then((got) => { if (live && got) setLoaded((n) => n + 1) })
    return () => { live = false }
  }, [waiting])
  return loaded
}
/** True while a product's rows are on their way. */
export const dependencyWaiting = (product: string) => !!dependencyAnswers().get(product)?.lazy
/** A country's dependency row for one product, or null when the supplier gives none. */
export const dependencyFor = (country: string, product = 'apt') => (dependencyProducts().includes(product) ? importDependency(product).rows.find((r) => r.country === country) ?? null : null)
/** The products a country has a dependency row for, in picker order. */
export const dependencyProductsFor = (country: string) => dependencyProducts().filter((p) => dependencyFor(country, p))

const PARTNERS_PATH = /\/trade\/countries\/([A-Z]{2})\/partners$/
const partnerAnswers = () => answersWhere((p) => PARTNERS_PATH.test(p))

/** Every partner list with rows, for the year the dependency answer of its product gives (any year when the product has no dependency answer). */
function currentLists(): { ref: PartnerRef; a: StoredAnswer }[] {
  const years = new Map([...dependencyAnswers()].map(([p, a]) => [p, (a.meta as DependencyMeta).year]))
  return partnerAnswers().flatMap((a) => {
    const country = PARTNERS_PATH.exec(a.path)![1], product = param(a, 'product')!, year = Number(param(a, 'year') ?? (a.meta as PartnersMeta).year)
    const rows = a.lazy ? a.rows ?? 0 : (a.data as unknown[]).length
    if (!rows || (years.has(product) && years.get(product) !== year)) return []
    return [{ ref: { country, product, year }, a }]
  })
}
export const partnerIndex = (): PartnerRef[] => currentLists().map((x) => x.ref).sort((a, b) => rank(a.product) - rank(b.product) || a.country.localeCompare(b.country))

/** The partner lists this browser holds. Derived tonnes only. */
export function allPartners(): Partners[] {
  return currentLists().filter((x) => !x.a.lazy).sort((x, y) => rank(x.ref.product) - rank(y.ref.product) || x.ref.country.localeCompare(y.ref.country)).map(({ a }) => {
    const e = a as unknown as Envelope<PartnerRow[]> & { meta: PartnersMeta }
    return { country: e.meta.country, direction: e.meta.direction, product: e.meta.product, year: e.meta.year, total: e.meta.total.tungsten_t, meta: e.meta, rows: e.data, basis: e.meta.basis }
  })
}
export const partnersFor = (country: string) => allPartners().filter((p) => p.country === country)

/** Fetch the lists of these countries that are only named so far, and say when they have arrived (the number changes). */
export function usePartners(countries: string[]): number {
  const [loaded, setLoaded] = useState(0)
  const waiting = [...new Set(currentLists().filter((x) => x.a.lazy && countries.includes(x.ref.country)).map((x) => x.ref.country))].sort().join(',')
  useEffect(() => {
    if (!waiting) return
    let live = true
    void Promise.all(waiting.split(',').map((c) => loadAnswers('c03', `${C}/trade/countries/${c}/partners`))).then((got) => { if (live && got.some(Boolean)) setLoaded((n) => n + 1) })
    return () => { live = false }
  }, [waiting])
  return loaded
}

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
