// Prototype data and scoring for the supplier dashboard (S12) and comparison (S03).
// Everything here is REPRESENTATIVE: invented suppliers and numbers shaped like the Credibl
// products (C-02, C-05, C-07, C-08, C-10, C-11, C-12) and client quotes. The scoring follows
// Scope of Work v0.7 (1 = most favourable, green < 2.5, red > 3.5, ranking needs 70% of
// applicable metrics and at least one per dimension). Replace with API data in the build.

import type { Figure } from '../data/figure'
import { isEmergingStage, type Stage } from '../data/stage'
import { joinParts } from '../data/text'
import { formShare } from './reference'
import { SANCTIONS_PRODUCT, isStandIn, notAvailableLabel, undeliveredIn } from '../data/products'
import { ANNUAL_BASELINE, freshnessOf, freshnessRuleFor, type Freshness, type FreshnessRule } from '../data/freshness'

export type Dim = 'price' | 'security' | 'logistics' | 'geo'
// 'unknown' is no score at all. 'insufficient' is a supplier or country with some data but under the coverage line (CONFIG.minCoverage),
// so no rating is given. Both are grey and neither is ever treated as good.
export type Rating = 'green' | 'amber' | 'red' | 'unknown' | 'insufficient'

export const DIMS: { id: Dim; label: string; short: string }[] = [
  { id: 'price', label: 'Price and total cost', short: 'Price' },
  { id: 'security', label: 'Supply security', short: 'Security' },
  { id: 'logistics', label: 'Logistics', short: 'Logistics' },
  { id: 'geo', label: 'Geopolitical and regulatory risk', short: 'Geo & reg.' },
]

export const DEFAULT_WEIGHTS: Record<Dim, number> = { price: 30, security: 30, logistics: 15, geo: 25 }

// Settings the delivery team maintains (Configuration screen, later); not hard-coded in the build.
export const CONFIG = {
  comparisonLimit: null as number | null,
  greenBelow: 2.5,
  redAbove: 3.5,
  minCoverage: 0.7,
  indicativeFreightPct: 0.03,
  priceGoodPct: 0.95, // landed cost per tonne at or below this share of the reference price scores 1
  priceBadPct: 1.15, // at or above this share scores 5
  unknownCostFloor: 3, // price score never better than this while freight or tariff is unknown (neutral midpoint of 1 to 5)
  weightMin: 0, // least a buyer may give one dimension (percent)
  weightMax: 100, // most a buyer may give one dimension (percent)
}

export interface Requirement {
  commodity: 'Tungsten'
  form: string
  grade: string
  volumeT: number
  timeframe: string
  delivery: string
  decision: 'new' | 'renewal' // a new sourcing decision, or a like-for-like contract renewal
  /** The WO3 content (a share between 0 and 1) of the product, from the contract or certificate. Optional: without one, and without a quote assay, the C-01 minimum specification is used. */
  assay?: number | null
  referencePrice?: ClientReference // the client's own price for APT, if it gave one: the first thing the price score is measured against
}
/** A price the client supplied, with the day it applies to and where it came from. usdPerT null means none is entered. */
export interface ClientReference { usdPerT: number | null; asOf: string; source: string }
export const SAMPLE_CLIENT_REFERENCE: ClientReference = { usdPerT: 41000, asOf: '2026-11-15', source: 'Representative sample client reference' }
export const DECISION_LABEL = { new: 'New sourcing decision', renewal: 'Like-for-like contract renewal' } as const

// What stops a comparison from running: an incomplete requirement is never shown as a complete comparison (SC-01).
export function requirementIssues(r: Requirement): string[] {
  const out: string[] = []
  if (!r.form?.trim()) out.push('Product form is missing.')
  if (!r.grade?.trim()) out.push('Grade is missing.')
  if (!Number.isFinite(r.volumeT) || r.volumeT <= 0) out.push('Volume must be above zero.')
  if (!r.timeframe?.trim()) out.push('Timeframe is missing.')
  if (!r.delivery?.trim()) out.push('Delivery point is missing.')
  if (r.assay != null && !(Number.isFinite(r.assay) && r.assay > 0 && r.assay <= 1)) out.push('Assay must be a WO3 content above 0% and up to 100%. Leave it empty to use the minimum specification.')
  const ref = r.referencePrice
  if (ref && ref.usdPerT != null) {
    if (!Number.isFinite(ref.usdPerT) || ref.usdPerT <= 0) out.push('Reference price must be above zero. Leave it empty if the client gave none.')
    else if (!ref.asOf?.trim()) out.push('Reference price needs the date it applies to.')
  }
  return out
}

export const DEFAULT_REQUIREMENT: Requirement = {
  commodity: 'Tungsten',
  form: 'APT',
  grade: 'Standard',
  volumeT: 50,
  timeframe: '12 months',
  delivery: 'Rotterdam (representative)',
  decision: 'new',
  referencePrice: SAMPLE_CLIENT_REFERENCE,
}
export const FORMS = ['APT', 'WO3', 'FeW']
export const GRADES = ['Standard', 'High purity']
export const TIMEFRAMES = ['6 months', '12 months', '24 months']

export type MetricId = 'sec_conc' | 'sec_cap' | 'log_route' | 'log_lead' | 'geo_conflict' | 'geo_export' | 'geo_tariff' | 'geo_hazard'

export interface MetricDef {
  id: MetricId
  dim: Exclude<Dim, 'price'>
  label: string
  product: string
  source: string
  asOf: string
  refreshed: string
  /** The metric's own rule when it differs from its product's (an annual baseline inside a monthly product). */
  freshness?: FreshnessRule
  licence: string
  note: string
}

export const METRICS: MetricDef[] = [
  { id: 'sec_conc', dim: 'security', label: 'Origin concentration (country share of world supply)', product: 'C-02 / C-07', source: 'USGS Mineral Commodity Summaries', asOf: '2026-10-27', refreshed: '2026-11-25', licence: 'Public domain. Source: U.S. Geological Survey', note: 'Higher share in one country scores worse.' },
  { id: 'sec_cap', dim: 'security', label: 'Producer capacity and mine life', product: 'C-05', source: 'Company filings and technical reports (listed producers only)', asOf: '2026-07-28', refreshed: '2026-11-20', licence: 'Public filings. Compiled by Credibl', note: 'Refreshed annually. Not disclosed by most Chinese producers.' },
  { id: 'log_route', dim: 'logistics', label: 'Route and chokepoint risk', product: 'C-11 / C-07', source: 'IMF PortWatch', asOf: '2026-11-24', refreshed: '2026-11-25', licence: 'Public domain', note: 'Malacca and Red Sea transit exposure for the origin route.' },
  { id: 'log_lead', dim: 'logistics', label: 'Quoted lead time', product: 'Client quote', source: 'Client quote (Excel upload)', asOf: '2026-11-20', refreshed: '2026-11-20', licence: 'Client data', note: 'Only available once a quote is loaded.' },
  { id: 'geo_conflict', dim: 'geo', label: 'Conflict intensity at origin', product: 'C-07', source: 'UCDP georeferenced events (annual baseline)', asOf: '2026-04-30', refreshed: '2026-11-10', freshness: ANNUAL_BASELINE, licence: 'Attribution required. Source: UCDP, Uppsala University', note: 'Baseline only; stale between annual releases.' },
  { id: 'geo_export', dim: 'geo', label: 'Export-control exposure', product: 'C-08', source: 'MOFCOM and GACC notices (translated, reviewed)', asOf: '2026-11-20', refreshed: '2026-11-25', licence: 'Public notice. Translation by Credibl', note: 'AI-extracted and human-reviewed before it affects a score.' },
  { id: 'geo_tariff', dim: 'geo', label: 'Tariff exposure', product: 'C-10', source: 'WTO / USITC tariff schedules', asOf: '2026-09-30', refreshed: '2026-11-18', licence: 'Public domain', note: 'Tariff on the origin and destination pair.' },
  { id: 'geo_hazard', dim: 'geo', label: 'Site hazard exposure', product: 'C-12', source: 'Prepared physical-hazard layers', asOf: '2026-06-30', refreshed: '2026-11-18', licence: 'Attribution required; rights to be confirmed', note: 'Consumed only with approved rights.' },
]
// Freshness comes from the source's own rule (annual, monthly or lagged), not from a flag set by hand. Null for a source with no rule (a client quote).
export const metricFreshness = (m: MetricDef): Freshness | null => { const r = m.freshness ?? freshnessRuleFor(m.product); return r ? freshnessOf(r, m.asOf) : null }
export const metricStale = (m: MetricDef) => metricFreshness(m)?.stale ?? false
export const METRIC_BY_ID = Object.fromEntries(METRICS.map((m) => [m.id, m])) as Record<MetricId, MetricDef>
// applicable metrics = the eight above plus the landed-cost metric under Price
export const APPLICABLE_METRICS = METRICS.length + 1

// ---- data basis: which values may enter a score ----
// 'demonstration' (the default) scores every metric, including the invented stand-in values for products the firm has not delivered, as before.
// 'delivered_only' leaves out any metric that rests on a product that is not delivered: it is not scored and not counted as missing, it is
// "not available". The basis is set once, from the selection, so the profile, the dashboard, the portfolio and the comparison all agree.
export type DataBasis = 'demonstration' | 'delivered_only'
export const DATA_BASIS_LABEL: Record<DataBasis, string> = { demonstration: 'Demonstration (stand-ins included)', delivered_only: 'Delivered Credibl data only' }
export const STAND_IN_NOTE = 'Stand-in values are invented and shown for layout only.'
/** For packs and saved comparisons made before the basis was kept. */
export const DATA_BASIS_UNRECORDED = 'Data basis not recorded; stand-ins were included.'
/** Said wherever the screening status is shown as not available: no flag can be shown, and that is not "clear". */
export const SANCTIONS_KNOCKOUT_NOTE = 'No sanctions flag can be shown on this basis, and this is not "clear". A match, when screened, is a flag only: the supplier stays in the ranking.'
/** What the screens say on the delivered-data basis. */
export const SANCTIONS_UNAVAILABLE_NOTE = `Sanctions screening (${SANCTIONS_PRODUCT}) is not used on this basis, so its status shows as Screening not available on this basis. ${SANCTIONS_KNOCKOUT_NOTE}`
/** The whole statement for the delivered-data basis, as issued packs record it (unchanged here: no pack changes in this slice). */
export const SANCTIONS_STAND_IN_NOTE = `Sanctions screening (${SANCTIONS_PRODUCT}) is not delivered, so its status shows as Screening not available on this basis. ${SANCTIONS_KNOCKOUT_NOTE}`
let dataBasis: DataBasis = 'demonstration'
export const setDataBasis = (b: DataBasis) => { dataBasis = b }
export const activeDataBasis = (): DataBasis => dataBasis
/** Runs work on a given basis and puts the previous one back, for a saved comparison or a pack that must be computed on the basis it records. */
export function withDataBasis<T>(b: DataBasis | undefined, work: () => T): T {
  const before = dataBasis
  dataBasis = b ?? 'demonstration'
  try { return work() } finally { dataBasis = before }
}
/** A metric the active basis leaves out because its product is not delivered. */
export const excludedByBasis = (m: MetricDef) => dataBasis === 'delivered_only' && isStandIn(m.product)
/** The metrics that can have data on the active basis. */
export const usableMetrics = () => METRICS.filter((m) => !excludedByBasis(m))
/** Applicable metrics on the active basis: the usable ones plus landed cost. Completeness counts only these. */
export const applicableCount = () => usableMetrics().length + 1
/** On the delivered-data basis the screening status is shown as not available (it is a stand-in). A sanctions flag never removes a supplier, on any basis. */
export const sanctionsShownAsUnavailable = () => dataBasis === 'delivered_only'
/** What the sanctions flag says for a supplier. 'unavailable' on the delivered-data basis (a stand-in product), 'not_screened' for a supplier added in the Supplier Master. A flag never removes a supplier from the ranking. */
export type SanctionsFlag = 'match' | 'possible' | 'not_screened' | 'clear' | 'unavailable'
export const SANCTIONS_FLAG_LABEL: Record<SanctionsFlag, string> = { match: 'Sanctions match', possible: 'Possible sanctions match', not_screened: 'Not yet screened', clear: 'No sanctions flag', unavailable: 'Screening not available' }
/** What Credibl's C-09 screening said for a supplier that was checked with Credibl. It replaces the stand-in value for that supplier, on every basis. */
export type C09Flag = 'clear' | 'needs_check' | 'listed' | 'not_screened' | 'cleared'
const C09_TO_FLAG: Record<C09Flag, SanctionsFlag> = { clear: 'clear', needs_check: 'possible', listed: 'match', not_screened: 'not_screened', cleared: 'clear' }
export function sanctionsFlagOf(s: { sanctions: Sanctions; note?: string; c09Flag?: C09Flag }): SanctionsFlag {
  if (s.c09Flag) return C09_TO_FLAG[s.c09Flag]
  if (sanctionsShownAsUnavailable()) return 'unavailable'
  if (s.sanctions === 'match') return 'match'
  if (s.sanctions === 'review') return s.note?.startsWith('Added in the Supplier Master') ? 'not_screened' : 'possible'
  return 'clear'
}
/** A flag that needs the reader's attention (a match or a possible match). */
export const isSanctionsFlagged = (s: { sanctions: Sanctions; note?: string; c09Flag?: C09Flag }) => { const f = sanctionsFlagOf(s); return f === 'match' || f === 'possible' }
export { undeliveredIn, notAvailableLabel, isStandIn }

export type { Stage }
export type AssetType = 'Mine' | 'Refinery' | 'Project'
export type Qualification = 'qualified' | 'pending' | 'not_qualified' | 'unknown'
export type Sanctions = 'clear' | 'review' | 'match'
export type Rmi = 'conformant' | 'not_conformant' | 'unknown' | 'na'

export type CostInput = 'freight' | 'insurance' | 'handling' | 'tariff'
// freightUsd is the total of freight, insurance and handling that the quote supplied. The split fields are present when the
// quote gave them separately; a combined (older template) quote has only freightUsd and 'freight' then stands for all three.
export interface Quote {
  priceUsdPerT: number; freightUsd: number; tariffPct: number; leadWeeks: number; quotedOn: string
  insuranceUsd?: number; handlingUsd?: number; split?: { freightUsd: number; insuranceUsd: number; handlingUsd: number }
  paymentTerms?: string
  fx?: { currency: string; rate: number; date: string } // price converted at a client-supplied rate
  /** The supplier's own assay for this quote: WO3 content as a share between 0 and 1. Optional. */
  assay?: number
  missing?: CostInput[]
}

// Quotes loaded through Data & Quotes override the preloaded sample; null means the quote was removed.
let quoteOverrides: Record<string, Quote | null> = {}
export const setQuoteOverrides = (o: Record<string, Quote | null>) => { quoteOverrides = o }


/** One product form a supplier offers: the grades, the capacity for that form and the client's qualification of that form. All invented (Representative). */
export type Grade = 'Standard' | 'High purity'
export interface Offer {
  grades: Grade[]
  capacityT: number | null // tonnes APT-equivalent per year for this form (the same unit as the requirement volume); null = not disclosed
  qualification: Qualification
}

export interface Supplier {
  id: string
  name: string
  country: string
  assetType: AssetType
  stage: Stage
  capacityT: number | null // tonnes APT-equivalent per year
  forms: string[]
  offers?: Record<string, Offer> // per form: grades, capacity, qualification. A supplier added in the Supplier Master has none ("Grade not recorded").
  qualification: Qualification // for APT (the headline); the same value as offers.APT.qualification
  sanctions: Sanctions
  /** Set by the C-09 screening once the supplier has been checked with Credibl. */
  c09Flag?: C09Flag
  rmi: Rmi
  quote: Quote | null
  scores: Partial<Record<Exclude<MetricId, 'log_lead'>, number>>
  note?: string
  /** A real tungsten producer from Credibl's registry (C-05), listed with Credibl data only. It has no quote, no qualification and no scores of its own: nothing is invented for it. */
  fromCredibl?: boolean
}

// Supplier Master overrides: qualification per product form, extra aliases and site details.
let qualOverrides: Record<string, Record<string, Qualification>> = {}
export const setQualOverrides = (o: Record<string, Record<string, Qualification>>) => { qualOverrides = o }
// A form with no Supplier Master record falls back to the registry status for APT and is unknown otherwise.
export const qualFor = (s: Supplier, form: string): Qualification => qualOverrides[s.id]?.[form] ?? s.offers?.[form]?.qualification ?? (form === 'APT' ? s.qualification : 'unknown')

// ---- what a supplier offers for the chosen form and grade, and whether its capacity covers the requirement ----
/** yes: offers this form and grade. no: does not (see notOfferedReason). not_recorded: offers the form but no grade is recorded (a supplier added in the Supplier Master): the grade check is skipped. */
export type OfferCheck = 'yes' | 'no' | 'not_recorded'
export function offerCheck(s: Supplier, form: string, grade: string): OfferCheck {
  if (s.fromCredibl) return 'not_recorded' // the registry does not say which forms a producer sells: neither yes nor no is guessed
  if (!s.forms.includes(form)) return 'no'
  const o = s.offers?.[form]
  if (!o) return 'not_recorded'
  return o.grades.includes(grade as Grade) ? 'yes' : 'no'
}
export const notOfferedReason = (s: Supplier, form: string, grade: string) => (s.forms.includes(form) ? `Does not offer ${form} ${grade.toLowerCase()}` : `Does not offer ${form}`)
/** Capacity for the chosen form only, tonnes APT-equivalent a year. null = not disclosed. 'not_offered' = the supplier does not offer this form, so no figure applies (another form's capacity never stands in). Only a supplier added in the Supplier Master, which has no per-form record, falls back to its one headline figure, and only for a form it lists. A supplier that offers the form but not the chosen grade keeps the form's capacity. */
export const capacityFor = (s: Supplier, form: string): number | null | 'not_offered' => (!s.forms.includes(form) ? 'not_offered' : s.offers?.[form] ? s.offers[form].capacityT : s.offers ? 'not_offered' : s.capacityT)

/** The entered volume is the total over the timeframe, so a year's requirement is the volume scaled to twelve months. */
export const monthsOf = (timeframe: string) => { const m = Number(timeframe.match(/\d+/)?.[0]); return Number.isFinite(m) && m > 0 ? m : 12 }
export const requiredPerYear = (volumeT: number, timeframe: string) => volumeT / (monthsOf(timeframe) / 12)
/** Tight: the capacity covers the requirement, but the requirement takes more than this share of it (under 25% headroom). A constant, not a setting. */
export const TIGHT_SHARE = 0.8
export type CapacityVerdict = 'enough' | 'tight' | 'short' | 'not_disclosed' | 'no_volume' | 'not_offered'
/** Enough: capacity is at least the requirement per year. Tight: it covers it but the requirement is above TIGHT_SHARE of it. Short: below the requirement (the existing "below volume" test, per year). Capacity never excludes a supplier. */
export function capacityVerdict(capacityT: number | null | 'not_offered', volumeT: number, timeframe: string): CapacityVerdict {
  if (capacityT === 'not_offered') return 'not_offered' // before the volume: a supplier that does not offer the form is not compared, whatever the volume
  if (!Number.isFinite(volumeT) || volumeT <= 0) return 'no_volume'
  if (capacityT == null) return 'not_disclosed'
  const need = requiredPerYear(volumeT, timeframe)
  return capacityT < need ? 'short' : need > TIGHT_SHARE * capacityT ? 'tight' : 'enough'
}
let siteOverrides: Record<string, Partial<SiteProfile>> = {}
export const setSiteOverrides = (o: Record<string, Partial<SiteProfile>>) => { siteOverrides = o }
const NO_SITE: SiteProfile = { site: 'Not recorded', lat: NaN, lon: NaN, owner: 'Not recorded', timeline: 'Not recorded' }
export const siteOf = (s: Supplier): SiteProfile => Object.assign({}, NO_SITE, SITE[s.id], siteOverrides[s.id])
// which site fields the delivery team has entered by hand in the Supplier Master (they override the registry)
export const siteEditedFields = (s: Supplier): string[] => Object.keys(siteOverrides[s.id] ?? {})
export const qualEdited = (s: Supplier, form: string) => qualOverrides[s.id]?.[form] != null
export const hasCoords = (s: Supplier) => Number.isFinite(siteOf(s).lat) && Number.isFinite(siteOf(s).lon)

export const quoteOf = (s: Supplier): Quote | null => (s.id in quoteOverrides ? quoteOverrides[s.id] : s.quote)
export const isEmerging = (s: Supplier) => isEmergingStage(s.stage)

const q = (priceUsdPerT: number, freightUsd: number, tariffPct: number, leadWeeks: number): Quote => ({ priceUsdPerT, freightUsd, tariffPct, leadWeeks, quotedOn: '2026-11-20' })

export const SUPPLIERS: Supplier[] = [
  { id: 'A', name: 'Ardenne Tungsten Refining', country: 'Austria', assetType: 'Refinery', stage: 'Producing', capacityT: 1200, forms: ['APT', 'WO3'], qualification: 'qualified', sanctions: 'clear', rmi: 'conformant',
    quote: q(40000, 60000, 0, 8), scores: { sec_conc: 2.0, sec_cap: 1.8, log_route: 1.8, geo_conflict: 1.2, geo_export: 1.5, geo_tariff: 1.5, geo_hazard: 1.6 } },
  { id: 'B', name: 'Bao Viet Tungsten', country: 'Vietnam', assetType: 'Refinery', stage: 'Producing', capacityT: 2800, forms: ['APT', 'WO3', 'FeW'], qualification: 'qualified', sanctions: 'clear', rmi: 'conformant',
    quote: q(38000, 120000, 5, 10), scores: { sec_conc: 4.0, sec_cap: 2.6, log_route: 3.2, geo_conflict: 2.2, geo_export: 3.9, geo_tariff: 3.0, geo_hazard: 2.8 }, note: 'Lowest unit price, but feed is concentrated in one country with export controls.' },
  { id: 'C', name: 'Costa Alta Mining', country: 'Portugal', assetType: 'Mine', stage: 'Producing', capacityT: 700, forms: ['APT', 'WO3'], qualification: 'qualified', sanctions: 'clear', rmi: 'na',
    quote: q(41000, 45000, 0, 6), scores: { sec_conc: 1.8, sec_cap: 2.4, log_route: 1.9, geo_conflict: 1.3, geo_export: 1.4, geo_tariff: 1.4, geo_hazard: 1.9 } },
  { id: 'D', name: 'Dnepr Metallurgical', country: 'Russia', assetType: 'Refinery', stage: 'Producing', capacityT: 1500, forms: ['APT', 'WO3'], qualification: 'qualified', sanctions: 'match', rmi: 'unknown',
    quote: q(36500, 140000, 5, 14), scores: { sec_conc: 3.8, sec_cap: 3.0, log_route: 3.9, geo_conflict: 3.8, geo_export: 3.2, geo_tariff: 3.5, geo_hazard: 2.5 }, note: 'Named-entity sanctions match.' },
  { id: 'E', name: 'Eyre Basin Tungsten', country: 'Australia', assetType: 'Project', stage: 'Ramp-up', capacityT: 400, forms: ['APT'], qualification: 'pending', sanctions: 'clear', rmi: 'na',
    quote: null, scores: { sec_conc: 1.6, sec_cap: 3.4, log_route: 2.3, geo_conflict: 1.2, geo_export: 1.3, geo_tariff: 1.8, geo_hazard: 2.9 }, note: 'Emerging supplier; no quote received.' },
  { id: 'F', name: 'Fergana Minerals', country: 'Kazakhstan', assetType: 'Mine', stage: 'Producing', capacityT: null, forms: ['APT'], qualification: 'unknown', sanctions: 'clear', rmi: 'na',
    quote: null, scores: { sec_conc: 2.8, log_route: 3.0, geo_conflict: 2.0, geo_export: 2.5 }, note: 'Capacity, tariff and hazard data not available; no quote.' },
  { id: 'G', name: 'Gannan Smelting', country: 'China', assetType: 'Refinery', stage: 'Producing', capacityT: 25000, forms: ['APT', 'WO3', 'FeW'], qualification: 'qualified', sanctions: 'clear', rmi: 'not_conformant',
    quote: q(34500, 150000, 7.5, 9), scores: { sec_conc: 5.0, sec_cap: 1.5, log_route: 3.6, geo_conflict: 1.8, geo_export: 4.6, geo_tariff: 3.8, geo_hazard: 3.0 }, note: 'Smelter is not on the RMI conformant list.' },
  { id: 'H', name: 'Huye Highlands Mining', country: 'Rwanda', assetType: 'Mine', stage: 'Producing', capacityT: 600, forms: ['WO3'], qualification: 'pending', sanctions: 'clear', rmi: 'na',
    quote: q(39500, 95000, 0, 12), scores: { sec_conc: 2.5, sec_cap: 3.1, log_route: 3.4, geo_conflict: 4.3, geo_export: 2.2, geo_tariff: 2.4, geo_hazard: 3.2 } },
  { id: 'I', name: 'Illimani Resources', country: 'Bolivia', assetType: 'Mine', stage: 'Producing', capacityT: 40, forms: ['WO3'], qualification: 'unknown', sanctions: 'clear', rmi: 'na',
    quote: null, scores: { sec_conc: 2.4, sec_cap: 3.6, log_route: 3.3, geo_conflict: 2.6, geo_export: 2.0, geo_tariff: 2.2, geo_hazard: 3.1 } },
  { id: 'J', name: 'Jackson Ridge Project', country: 'United States', assetType: 'Project', stage: 'Development', capacityT: 900, forms: ['APT'], qualification: 'unknown', sanctions: 'clear', rmi: 'na',
    quote: null, scores: { sec_conc: 1.5, sec_cap: 3.8, log_route: 2.0, geo_conflict: 1.1, geo_export: 1.2, geo_tariff: 2.0, geo_hazard: 2.4 }, note: 'Emerging; development stage, timeline to be confirmed.' },
  { id: 'K', name: 'Kluane Exploration', country: 'Canada', assetType: 'Project', stage: 'Exploration', capacityT: null, forms: ['APT'], qualification: 'unknown', sanctions: 'clear', rmi: 'na',
    quote: null, scores: { sec_conc: 1.4, log_route: 2.1, geo_conflict: 1.0, geo_export: 1.1, geo_tariff: 1.6 }, note: 'Emerging; exploration stage, no capacity disclosed.' },
  { id: 'L', name: 'Lee & Han Materials', country: 'South Korea', assetType: 'Refinery', stage: 'Producing', capacityT: 2200, forms: ['APT', 'WO3'], qualification: 'qualified', sanctions: 'clear', rmi: 'conformant',
    quote: q(42500, 50000, 0, 7), scores: { sec_conc: 2.9, sec_cap: 2.0, log_route: 2.6, geo_conflict: 2.4, geo_export: 2.3, geo_tariff: 1.7, geo_hazard: 2.2 } },
  { id: 'M', name: 'Mantaro Metals', country: 'Brazil', assetType: 'Mine', stage: 'Producing', capacityT: 45, forms: ['WO3'], qualification: 'pending', sanctions: 'clear', rmi: 'na',
    quote: null, scores: { sec_conc: 2.2, sec_cap: 2.9, log_route: 2.8, geo_conflict: 2.1, geo_export: 1.9, geo_tariff: 2.6, geo_hazard: 2.7 } },
  { id: 'N', name: 'Nay Pyi Ore Traders', country: 'Myanmar', assetType: 'Mine', stage: 'Producing', capacityT: null, forms: ['WO3'], qualification: 'unknown', sanctions: 'review', rmi: 'na',
    quote: null, scores: { sec_conc: 3.0, log_route: 3.7, geo_conflict: 4.6, geo_export: 2.8, geo_tariff: 2.5 }, note: 'Possible sanctions match to be reviewed.' },
  // Six more invented candidates (Representative), so the Requirement filters have something to act on. None matches a registry site or owner by name and country.
  { id: 'O', name: 'Meseta Tungsten Works', country: 'Spain', assetType: 'Refinery', stage: 'Producing', capacityT: 650, forms: ['APT', 'WO3'], qualification: 'qualified', sanctions: 'clear', rmi: 'conformant',
    quote: q(39200, 82000, 2, 9), scores: { sec_conc: 2.5, sec_cap: 2.1, log_route: 2.3, geo_conflict: 1.6, geo_export: 1.8, geo_tariff: 1.9, geo_hazard: 1.7 } },
  { id: 'P', name: 'Gobi Steppe Minerals', country: 'Mongolia', assetType: 'Mine', stage: 'Ramp-up', capacityT: null, forms: ['WO3'], qualification: 'unknown', sanctions: 'clear', rmi: 'na',
    quote: q(37400, 168000, 3, 16), scores: { sec_conc: 2.6, geo_conflict: 2.0 }, note: 'Emerging; ramp-up. Most metrics are not available yet.' },
  { id: 'Q', name: 'Andean Peak Resources', country: 'Peru', assetType: 'Mine', stage: 'Producing', capacityT: 120, forms: ['APT', 'WO3'], qualification: 'not_qualified', sanctions: 'clear', rmi: 'na',
    quote: q(38300, 105000, 2.5, 13), scores: { sec_conc: 3.1, sec_cap: 3.2, log_route: 3.4, geo_conflict: 2.5, geo_export: 2.1, geo_tariff: 2.8, geo_hazard: 3.0 }, note: 'APT material was not qualified by the client.' },
  { id: 'R', name: 'Siam Carbide Powders', country: 'Thailand', assetType: 'Refinery', stage: 'Producing', capacityT: 1800, forms: ['APT', 'WO3', 'FeW'], qualification: 'qualified', sanctions: 'clear', rmi: 'conformant',
    quote: q(36200, 126000, 6, 11), scores: { sec_conc: 3.4, log_route: 3.0, geo_export: 3.3 }, note: 'Refinery data on capacity, conflict, tariff and site hazard is not yet available.' },
  { id: 'S', name: 'Rhein Specialty Metals', country: 'Germany', assetType: 'Refinery', stage: 'Producing', capacityT: null, forms: ['WO3', 'FeW'], qualification: 'unknown', sanctions: 'clear', rmi: 'conformant',
    quote: q(43800, 38000, 0, 5), scores: { sec_conc: 2.0, log_route: 1.9 }, note: 'Specialty FeW; most metrics not available.' },
  { id: 'T', name: 'Sakura Ridge Metals', country: 'Japan', assetType: 'Project', stage: 'Development', capacityT: null, forms: ['APT', 'FeW'], qualification: 'unknown', sanctions: 'clear', rmi: 'na',
    quote: q(42100, 47000, 1.5, 20), scores: { sec_conc: 1.7, log_route: 2.4, geo_conflict: 1.2, geo_export: 1.3, geo_tariff: 1.9 }, note: 'Emerging; development stage, timeline to be confirmed.' },
  // One invented candidate carrying a sanctions match (Representative; the name is fictional). It has a quote and scores, so it ranks and the flag is seen on a ranked supplier.
  { id: 'U', name: 'Orvane Quillon Refining', country: 'Russia', assetType: 'Refinery', stage: 'Producing', capacityT: 900, forms: ['APT', 'WO3'], qualification: 'qualified', sanctions: 'match', rmi: 'conformant',
    quote: q(37800, 70000, 1, 8), scores: { sec_conc: 2.1, sec_cap: 2.0, log_route: 2.0, geo_conflict: 1.5, geo_export: 1.6, geo_tariff: 1.6, geo_hazard: 1.7 }, note: 'Invented supplier with a named-entity sanctions match, so the flag can be seen on a ranked supplier.' },
]

// Per form: grades, capacity (tonnes APT-equivalent a year, the unit of the requirement volume) and the client's qualification. All invented (Representative).
// The existing 14 keep their forms, APT capacity and APT qualification exactly; A to F and L (the default shortlist and the saved example) keep APT Standard.
const O = (grades: Grade[], capacityT: number | null, qualification: Qualification): Offer => ({ grades, capacityT, qualification })
const STD: Grade[] = ['Standard']; const HP: Grade[] = ['High purity']; const BOTH: Grade[] = ['Standard', 'High purity']
const OFFERS: Record<string, Record<string, Offer>> = {
  A: { APT: O(BOTH, 1200, 'qualified'), WO3: O(STD, 800, 'qualified') },
  B: { APT: O(STD, 2800, 'qualified'), WO3: O(BOTH, 1900, 'pending'), FeW: O(STD, 600, 'unknown') },
  C: { APT: O(STD, 700, 'qualified'), WO3: O(STD, 450, 'qualified') },
  D: { APT: O(STD, 1500, 'qualified'), WO3: O(STD, 1100, 'qualified') },
  E: { APT: O(STD, 400, 'pending') },
  F: { APT: O(STD, null, 'unknown') },
  G: { APT: O(BOTH, 25000, 'qualified'), WO3: O(STD, 18000, 'qualified'), FeW: O(BOTH, 6000, 'qualified') },
  H: { WO3: O(STD, 600, 'pending') },
  I: { WO3: O(HP, 40, 'unknown') },
  J: { APT: O(HP, 900, 'unknown') },
  K: { APT: O(STD, null, 'unknown') },
  L: { APT: O(BOTH, 2200, 'qualified'), WO3: O(STD, 1500, 'pending') },
  M: { WO3: O(STD, 45, 'pending') },
  N: { WO3: O(STD, null, 'unknown') },
  O: { APT: O(BOTH, 650, 'qualified'), WO3: O(STD, 900, 'pending') },
  P: { WO3: O(STD, 350, 'unknown') },
  Q: { APT: O(HP, 120, 'not_qualified'), WO3: O(BOTH, 400, 'qualified') },
  R: { APT: O(STD, 1800, 'qualified'), WO3: O(HP, 5200, 'pending'), FeW: O(BOTH, 3200, 'qualified') },
  S: { FeW: O(HP, 60, 'qualified'), WO3: O(STD, null, 'unknown') },
  T: { APT: O(HP, null, 'unknown'), FeW: O(STD, 40, 'pending') },
  U: { APT: O(STD, 900, 'qualified'), WO3: O(STD, 500, 'qualified') },
}
for (const s of SUPPLIERS) s.offers = OFFERS[s.id]
export const SUPPLIER_BY_ID = Object.fromEntries(SUPPLIERS.map((s) => [s.id, s])) as Record<string, Supplier>

export const ratingOf = (score: number | null): Rating =>
  score == null ? 'unknown' : score < CONFIG.greenBelow ? 'green' : score > CONFIG.redAbove ? 'red' : 'amber'
const RANK: Record<Rating, number> = { unknown: -1, insufficient: -1, green: 0, amber: 1, red: 2 }
export const worst = (rs: Rating[]): Rating => rs.reduce<Rating>((a, b) => (RANK[b] > RANK[a] ? b : a), 'unknown')
export const RATING_LABEL: Record<Rating, string> = { green: 'Green', amber: 'Amber', red: 'Red', unknown: 'Unknown', insufficient: 'Insufficient data' }

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

export interface LandedCost {
  indicative: boolean
  unknown: CostInput[] // cost inputs the quote did not supply: excluded from the total, never counted as zero
  goods: number
  freight: number
  tariff: number
  total: number
  perTonneWo3: number | null
  /** The WO3 content the per-tonne figure was worked out with. Null when none is known. */
  assay?: AssayUsed | null // null when the C-01 reference layer holds no APT content
  note: string
}

// China export-licence tightening (Credibl scenario template C-13, simulated). Inputs: severity (share of licensed
// volume withdrawn), duration and destination. Effects are ranges; the mid-point is applied to re-score the suppliers.
export interface Scenario { severity: number; durationMonths: number; destination: string }
export const DEFAULT_SCENARIO: Scenario = { severity: 50, durationMonths: 6, destination: 'Netherlands' }
export const DESTINATIONS = ['Netherlands', 'Germany', 'United States', 'Japan', 'South Korea']
// share of each supplier's feed or processing that depends on China (representative; exposure, not predicted interruption)
export const CHINA_DEP: Record<string, number> = { A: 0.2, B: 0.7, C: 0, D: 0.3, E: 0, F: 0.1, G: 1, H: 0.1, I: 0.1, J: 0, K: 0, L: 0.6, M: 0, N: 0.2, O: 0.1, P: 0.4, Q: 0, R: 0.5, S: 0.3, T: 0.1, U: 0.1 }
export function scenarioEffects(sc: Scenario) {
  const sev = sc.severity / 100
  const dur = 0.5 + Math.min(sc.durationMonths, 12) / 12
  const e = { priceLow: sev * 0.1 * dur, priceHigh: sev * 0.3 * dur, leadLow: sev * 2 * dur, leadHigh: sev * 6 * dur }
  return { ...e, priceMid: (e.priceLow + e.priceHigh) / 2, leadMid: (e.leadLow + e.leadHigh) / 2, sev }
}

// ---- the price reference the price score is measured against ----
// There is no licensed APT benchmark. The order of use is: the client's own reference price, then the firm's benchmark once one is licensed,
// then the median of the quoted landed costs in the comparison, which is a labelled fallback. The 95% and 115% band that turns the ratio
// into a score is the same whichever reference is used.
//   'client'            the price the client entered with the requirement
//   'median_quoted'     the median landed cost per tonne of the suppliers with a complete quote
//   'credibl_benchmark' not licensed: it can be named but never used
//   'placeholder'       a fixed value that earlier versions used; kept so older packs and saves still read and recompute correctly
export type PriceBasis = 'client' | 'median_quoted' | 'credibl_benchmark' | 'placeholder'
/** What was actually used. 'none' means there was nothing to measure against. */
export type PriceUsed = 'client' | 'median_quoted' | 'placeholder' | 'none'
export const PRICE_BASIS_LABEL: Record<PriceBasis, string> = { client: 'Client reference', median_quoted: 'Median of quoted landed costs', credibl_benchmark: 'Credibl benchmark', placeholder: 'Placeholder reference' }
/** The bases a person can choose now; the placeholder is only for reading older records. */
export const PRICE_BASIS_CHOICES: PriceBasis[] = ['client', 'median_quoted', 'credibl_benchmark']
export const BENCHMARK_NOT_LICENSED = 'Not licensed'
const LEGACY_PLACEHOLDER_USD_PER_T = 41000 // the fixed value older packs and saves were scored against
const usdText = (n: number) => `USD ${Math.round(n).toLocaleString('en-GB')}`
export const clientNotice = (c: { usdPerT: number; asOf: string }) => `Reference price supplied by the client, ${fmtDate(c.asOf)}: ${usdText(c.usdPerT)} per tonne APT. Not a market benchmark.`
export const MEDIAN_NOTICE = 'Reference price is the median of quoted landed costs. Not a market benchmark.'
export const NO_REFERENCE_NOTICE = 'There is no price reference: enter the client’s reference price on the Requirement screen, or load at least two complete quotes.'
// the wording older records carry; they keep it
const LEGACY_PLACEHOLDER_NOTICE = 'Reference price is a placeholder, not a market benchmark. An APT benchmark is not licensed.'
const LEGACY_MEDIAN_NOTICE = 'Reference price is the median of quoted landed costs, not a market benchmark. An APT benchmark is not licensed.'
/** The statement for an older record that did not keep its own notice. */
export const legacyNotice = (used: PriceUsed) => (used === 'median_quoted' ? LEGACY_MEDIAN_NOTICE : LEGACY_PLACEHOLDER_NOTICE)
// shown for a pack or saved comparison made before the reference was recorded: the placeholder was the only one then
export const PRICE_UNRECORDED = joinParts(['Price reference not recorded: this was made before the reference was kept', `The placeholder reference (${usdText(LEGACY_PLACEHOLDER_USD_PER_T)} per tonne) was used`, LEGACY_PLACEHOLDER_NOTICE])
export const PRICE_UNITS_NOTE = 'Landed cost is in USD (per tonne of WO₃ in the build-up). The market price proxy is in EUR per tonne of product. They are different units and currencies, so they are not compared and no exchange rate is applied.'

export interface PriceReference {
  /** What the person chose. */
  basis: PriceBasis
  /** What was used. It differs from the choice when the chosen reference was not available. */
  used: PriceUsed
  /** False when there was nothing to measure against: no price score can be worked out. */
  available: boolean
  usdPerT: number
  label: string
  /** One sentence on how the number was got, including a fall back. */
  detail: string
  /** The plain statement that goes wherever the reference is shown. */
  notice: string
  /** Quotes the median was taken from; 0 otherwise. */
  quotes: number
  /** For a client reference: the day it applies to and the source note. */
  asOf?: string
  source?: string
}

const clientOf = (c?: ClientReference) => (c && c.usdPerT != null && Number.isFinite(c.usdPerT) && c.usdPerT > 0 && c.asOf?.trim() ? { usdPerT: c.usdPerT, asOf: c.asOf, source: c.source?.trim() ?? '' } : null)

/** Median landed cost per tonne of the suppliers in `ids` that have a complete quote. Null with fewer than two. */
function medianQuoted(ids: string[], volumeT: number): { usdPerT: number; quotes: number } | { quotes: number } {
  const perT = ids.map((id) => SUPPLIER_BY_ID[id]).filter(Boolean)
    .filter((s) => quoteOf(s) && !(quoteOf(s)!.missing?.length))
    .map((s) => landedCost(s, volumeT).total / volumeT)
    .sort((a, b) => a - b)
  if (perT.length < 2) return { quotes: perT.length }
  const mid = Math.floor(perT.length / 2)
  return { usdPerT: perT.length % 2 ? perT[mid] : (perT[mid - 1] + perT[mid]) / 2, quotes: perT.length }
}

/** The reference the price score is measured against, in the order: client reference, the firm's benchmark (not licensed), median of quotes. */
export function priceReference(ids: string[], volumeT: number, basis: PriceBasis = 'client', clientRef?: ClientReference): PriceReference {
  const base = { basis, quotes: 0 }
  if (basis === 'placeholder') {
    return { ...base, used: 'placeholder', available: true, usdPerT: LEGACY_PLACEHOLDER_USD_PER_T, label: PRICE_BASIS_LABEL.placeholder, detail: 'A fixed value, with no market data behind it.', notice: LEGACY_PLACEHOLDER_NOTICE }
  }
  const client = clientOf(clientRef)
  const asClient = (detail: string): PriceReference => ({ ...base, used: 'client', available: true, usdPerT: client!.usdPerT, label: PRICE_BASIS_LABEL.client, detail, notice: clientNotice(client!), asOf: client!.asOf, source: client!.source })
  const med = medianQuoted(ids, volumeT)
  const asMedian = (detail: string): PriceReference => ({ ...base, used: 'median_quoted', available: true, usdPerT: (med as { usdPerT: number }).usdPerT, label: PRICE_BASIS_LABEL.median_quoted, detail, notice: MEDIAN_NOTICE, quotes: med.quotes })
  const few = `Only ${med.quotes} complete ${med.quotes === 1 ? 'quote' : 'quotes'} in this comparison and two are needed for a median`
  const none = (detail: string): PriceReference => ({ ...base, used: 'none', available: false, usdPerT: 0, label: 'No price reference', detail, notice: NO_REFERENCE_NOTICE })
  const haveMedian = 'usdPerT' in med
  if (basis === 'median_quoted') {
    if (haveMedian) return asMedian(`Taken from the ${med.quotes} complete quotes in this comparison.`)
    return client ? asClient(`${few}, so the client reference is used.`) : none(`${few}, and no client reference is entered.`)
  }
  // 'client', and 'credibl_benchmark', which is not licensed and so never used: the client reference comes first
  const lead = basis === 'credibl_benchmark' ? `The Credibl benchmark is ${BENCHMARK_NOT_LICENSED.toLowerCase()}. ` : ''
  if (client) return asClient(`${lead}${client.source || 'Entered with the requirement'}.`)
  if (haveMedian) return asMedian(`${lead}No client reference is entered, so the median of the ${med.quotes} complete quotes in this comparison is used.`)
  return none(`${lead}No client reference is entered, and ${few.charAt(0).toLowerCase()}${few.slice(1)}.`)
}

/** Which WO3 content a supplier's conversions use, and where it came from. */
export interface AssayUsed { fraction: number; source: 'quote' | 'requirement' | 'minimum'; label: string }
const ASSAY_LABEL = { quote: 'supplier assay (from the quote)', requirement: 'assay entered with the requirement', minimum: 'minimum specification' } as const
/** The assay used for one supplier: its own quote's assay first, then the requirement's, otherwise the C-01 minimum specification (0.885 for APT). Null when none of the three is known. */
export function assayFor(s: Supplier, reqAssay?: number | null): AssayUsed | null {
  const q = quoteOf(s)?.assay
  const pick = (f: number, source: AssayUsed['source']): AssayUsed => ({ fraction: f, source, label: ASSAY_LABEL[source] })
  if (q != null && Number.isFinite(q) && q > 0 && q <= 1) return pick(q, 'quote')
  if (reqAssay != null && Number.isFinite(reqAssay) && reqAssay > 0 && reqAssay <= 1) return pick(reqAssay, 'requirement')
  const min = formShare('apt')?.fraction
  return min ? pick(min, 'minimum') : null
}
export const assayPct = (f: number) => `${Math.round(f * 10000) / 100}%`

export function landedCost(s: Supplier, volumeT: number, sc?: Scenario, ref?: PriceReference, reqAssay?: number | null): LandedCost {
  const assay = assayFor(s, reqAssay)
  const wo3 = assay ? volumeT * assay.fraction : null
  const quote = quoteOf(s)
  const uplift = sc ? 1 + (CHINA_DEP[s.id] ?? 0) * scenarioEffects(sc).priceMid : 1
  if (quote) {
    const goods = volumeT * quote.priceUsdPerT * uplift
    const unknown = quote.missing ?? []
    const tariff = unknown.includes('tariff') ? 0 : Math.round((goods * quote.tariffPct) / 100)
    const freight = quote.freightUsd // sum of the freight, insurance and handling values the quote supplied; unknown items are not included
    const total = goods + freight + tariff
    const gaps = unknown.length ? ` Not supplied in the quote: ${unknown.join(' and ')}. Treated as unknown, not zero: the total excludes it, confidence is lower and the price score cannot be better than ${CONFIG.unknownCostFloor}.` : ''
    return { indicative: false, unknown, goods, freight, tariff, total, perTonneWo3: wo3 ? total / wo3 : null, assay, note: `Quote of ${quote.quotedOn}: ${quote.priceUsdPerT.toLocaleString('en-GB')} USD/t.${gaps}` }
  }
  const refUsd = ref?.available ? ref.usdPerT : 0 // with no reference an unquoted supplier cannot be priced: the comparison says so and ranks no one
  const goods = volumeT * refUsd * uplift
  const freight = Math.round(goods * CONFIG.indicativeFreightPct)
  const total = goods + freight
  return { indicative: true, unknown: [], goods, freight, tariff: 0, total, perTonneWo3: wo3 ? total / wo3 : null, assay, note: joinParts(['No quote, so the price is indicative', ref?.available ? `Priced at ${Math.round(refUsd).toLocaleString('en-GB')} USD per tonne, the ${ref.label.toLowerCase()}` : 'There is no price reference, so no price is estimated', `Freight, insurance and handling are assumed at ${CONFIG.indicativeFreightPct * 100}% of goods value`, 'Duties are not estimated']) }
}

// Prototype price score: landed cost per tonne against the price reference, 1 at 95% or less, 5 at 115% or more.
export function priceScore(lc: LandedCost, volumeT: number, ref?: PriceReference): number | null {
  if (!ref?.available) return null // nothing to measure against
  const r = lc.total / volumeT / ref.usdPerT
  const score = clamp(1 + (4 * (r - CONFIG.priceGoodPct)) / (CONFIG.priceBadPct - CONFIG.priceGoodPct), 1, 5)
  // a total that leaves out an unknown cost looks cheaper than it is, so it must not score as favourable
  return lc.unknown.length ? Math.max(score, CONFIG.unknownCostFloor) : score
}

export function metricScore(s: Supplier, id: MetricId, sc?: Scenario): number | null {
  if (excludedByBasis(METRIC_BY_ID[id])) return null
  const dep = sc ? CHINA_DEP[s.id] ?? 0 : 0
  const fx = sc ? scenarioEffects(sc) : null
  if (id === 'log_lead') {
    const quote = quoteOf(s)
    if (!quote) return null
    return clamp(1 + (4 * (quote.leadWeeks + (fx ? dep * fx.leadMid : 0) - 4)) / 12, 1, 5)
  }
  const v = s.scores[id as Exclude<MetricId, 'log_lead'>]
  if (v == null) return null
  if (fx && id === 'sec_conc') return clamp(v + 1.5 * dep * fx.sev, 1, 5)
  if (fx && id === 'geo_export') return clamp(v + 2 * dep * fx.sev, 1, 5)
  return v
}

// The published taxonomy (Taxonomy and scoring rules) decides which dimension and which Level 2 risk each metric belongs to, so a
// published change to it changes the scores (PF-03). Set by the taxonomy store; without it the metrics keep their built-in dimension.
let taxMap: Record<string, { dim: Dim; l2: string }> | null = null
let taxVersion: number | null = null
export const setTaxonomyMap = (m: Record<string, { dim: Dim; l2: string }> | null, version: number | null) => { taxMap = m; taxVersion = version }
export const taxonomyVersionInForce = () => taxVersion
export const metricDim = (m: MetricDef): Dim => taxMap?.[m.id]?.dim ?? m.dim

export function dimensionScore(s: Supplier, dim: Dim, volumeT: number, sc?: Scenario, ref?: PriceReference): number | null {
  if (dim === 'price') return priceScore(landedCost(s, volumeT, sc, ref), volumeT, ref)
  const metrics = METRICS.filter((m) => metricDim(m) === dim)
  if (!taxMap) return mean(metrics.map((m) => metricScore(s, m.id, sc)).filter((x): x is number => x != null))
  // indicator, then Level 2 risk, then Level 1: each level is the average of the one beneath it
  const byL2 = new Map<string, number[]>()
  for (const m of metrics) {
    const v = metricScore(s, m.id, sc)
    if (v != null) { const k = taxMap[m.id]?.l2 ?? m.id; byL2.set(k, [...(byL2.get(k) ?? []), v]) }
  }
  return mean([...byL2.values()].map((xs) => mean(xs) as number))
}

export function dashboardRatings(s: Supplier): Record<Exclude<Dim, 'price'>, Rating> {
  return { security: ratingOf(dimensionScore(s, 'security', 0)), logistics: ratingOf(dimensionScore(s, 'logistics', 0)), geo: ratingOf(dimensionScore(s, 'geo', 0)) }
}
// Under the coverage line there is no headline: the supplier shows 'insufficient data' instead of a colour built on a few metrics.
export const headline = (s: Supplier): Rating => (completeness(s) < CONFIG.minCoverage ? 'insufficient' : worst(Object.values(dashboardRatings(s))))

// share of applicable metrics with data; price always has a cost, quoted or indicative (same basis as the 70% rule)
export const coverageOf = (s: Supplier) => { const applicable = applicableCount(); return { withData: applicable - usableMetrics().filter((m) => metricScore(s, m.id) == null).length, applicable } }
export const completeness = (s: Supplier) => { const c = coverageOf(s); return c.withData / c.applicable }

// Confidence in a supplier's result. Lower when the price is indicative, a cost input is unknown, the quote used a
// client-supplied exchange rate, or under 85% of metrics have data (85% is a placeholder until the client sets it).
export const CONFIDENCE_DATA_FLOOR = 0.85
export const confidenceOf = (landed: { indicative: boolean; unknown: unknown[] }, coverage: number, fxRate: boolean): 'Higher' | 'Lower' =>
  landed.indicative || landed.unknown.length > 0 || fxRate || coverage < CONFIDENCE_DATA_FLOOR ? 'Lower' : 'Higher'

export type Status = 'ranked' | 'excluded' | 'insufficient'
/** What a screen calls each status. No supplier is called excluded or withheld: the others are listed, not scored, with the reason. */
export const STATUS_LABEL: Record<Status, string> = { ranked: 'Ranked', excluded: 'Cannot supply this requirement', insufficient: 'Not scored: missing data' }

export interface Assessment {
  supplier: Supplier
  status: Status
  reasons: string[]
  missing: string[]
  coverage: number
  landed: LandedCost
  dims: Record<Dim, number | null>
  overall: number | null
}

/** The knock-out rule, in one place: why a supplier cannot be scored for this requirement and is listed unranked (empty = it can be scored). The Requirement screen uses it too, so the two never disagree. */
export function knockOutReasons(s: Supplier, req: Pick<Requirement, 'form' | 'grade'>): string[] {
  const reasons: string[] = []
  // A sanctions match is not a knock-out: it is a flag shown beside the supplier (sanctionsFlagOf). It never removes a supplier from the ranking.
  if (qualFor(s, req.form) === 'not_qualified') reasons.push(`Material not qualified for ${req.form}`)
  if (offerCheck(s, req.form, req.grade) === 'no') reasons.push(notOfferedReason(s, req.form, req.grade))
  if (s.rmi === 'not_conformant') reasons.push('Smelter is not on the RMI conformant list')
  return reasons
}

export function assess(s: Supplier, weights: Record<Dim, number>, req: Requirement, sc?: Scenario, ref?: PriceReference): Assessment {
  const landed = landedCost(s, req.volumeT, sc, ref, req.assay)
  const dims = Object.fromEntries(DIMS.map((d) => [d.id, dimensionScore(s, d.id, req.volumeT, sc, ref)])) as Record<Dim, number | null>
  const missing = usableMetrics().filter((m) => metricScore(s, m.id) == null).map((m) => m.label)
  const applicable = applicableCount()
  const coverage = (applicable - missing.length) / applicable
  const reasons: string[] = knockOutReasons(s, req)
  let status: Status = 'ranked'
  if (reasons.length) status = 'excluded'
  else {
    const dimMissing = DIMS.filter((d) => dims[d.id] == null).map((d) => d.short)
    if (coverage < CONFIG.minCoverage || dimMissing.length) {
      status = 'insufficient'
      reasons.push(`${Math.round(coverage * 100)}% of applicable metrics have data; at least ${Math.round(CONFIG.minCoverage * 100)}% and one per dimension are needed`)
      if (dimMissing.length) reasons.push(`No data for: ${dimMissing.join(', ')}`)
      if (ref && !ref.available) reasons.push(ref.notice)
      if (s.fromCredibl && !s.quote) reasons.unshift('No quote')
    }
  }
  const overall = status === 'ranked' ? DIMS.reduce((acc, d) => acc + (weights[d.id] / 100) * (dims[d.id] as number), 0) : null
  return { supplier: s, status, reasons, missing, coverage, landed, dims, overall }
}

export const weightsTotal = (w: Record<Dim, number>) => DIMS.reduce((a, d) => a + (Number.isFinite(w[d.id]) ? w[d.id] : 0), 0)

export function compare(ids: string[], weights: Record<Dim, number>, req: Requirement, sc?: Scenario, basis: PriceBasis = 'client') {
  // the reference comes from the baseline quotes, so a scenario moves costs against the same level and not against itself
  const reference = priceReference(ids, req.volumeT, basis, req.referencePrice)
  const all = ids.map((id) => SUPPLIER_BY_ID[id]).filter(Boolean).map((s) => assess(s, weights, req, sc, reference))
  const ranked = all.filter((a) => a.status === 'ranked').sort((a, b) => (a.overall! - b.overall!) || (a.landed.total - b.landed.total))
  return { reference, ranked, excluded: all.filter((a) => a.status === 'excluded'), insufficient: all.filter((a) => a.status === 'insufficient') }
}

export const usd = (n: number) => `USD ${Math.round(n).toLocaleString('en-GB')}`
export const fmtDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })

// Site, ownership and timeline from the registry (C-05). Representative; ownership exposure itself is not screened.
export interface SiteProfile { site: string; lat: number; lon: number; owner: string; timeline: string }
export const SITE: Record<string, SiteProfile> = {
  A: { site: 'Graz refinery', lat: 47.07, lon: 15.44, owner: 'Ardenne Holding (private)', timeline: 'In production; expansion study for 2027' },
  B: { site: 'Thai Nguyen complex', lat: 21.59, lon: 105.84, owner: 'Bao Viet Group (listed)', timeline: 'In production; second line commissioned 2025' },
  C: { site: 'Panasqueira district', lat: 40.15, lon: -7.75, owner: 'Costa Alta Resources (listed)', timeline: 'In production; reserve life to about 2036' },
  D: { site: 'Yekaterinburg works', lat: 56.84, lon: 60.61, owner: 'Dnepr Metallurgical (state-linked)', timeline: 'In production' },
  E: { site: 'Eyre Peninsula project', lat: -33.8, lon: 136.0, owner: 'Eyre Basin Ltd (listed)', timeline: 'Ramp-up to nameplate capacity expected 2027' },
  F: { site: 'Karaganda deposit', lat: NaN, lon: NaN, owner: 'Not disclosed', timeline: 'In production; no filings available' },
  G: { site: 'Ganzhou smelter', lat: 25.83, lon: 114.93, owner: 'Gannan Group (state-owned)', timeline: 'In production' },
  H: { site: 'Huye highlands', lat: -2.6, lon: 29.74, owner: 'Huye Mining (private)', timeline: 'In production' },
  I: { site: 'Potosí district', lat: -19.58, lon: -65.75, owner: 'Illimani Resources (private)', timeline: 'In production' },
  J: { site: 'Idaho deposit', lat: 44.4, lon: -114.2, owner: 'Jackson Ridge Inc. (listed)', timeline: 'Feasibility complete; construction decision pending' },
  K: { site: 'Kluane claims', lat: 61.5, lon: -138.0, owner: 'Kluane Exploration (listed)', timeline: 'Drilling; no resource estimate yet' },
  L: { site: 'Gyeonggi refinery', lat: 37.2, lon: 127.3, owner: 'Lee & Han Materials (listed)', timeline: 'In production' },
  M: { site: 'Seridó mine', lat: -6.0, lon: -36.5, owner: 'Mantaro Metals (private)', timeline: 'In production' },
  N: { site: 'Tanintharyi area', lat: NaN, lon: NaN, owner: 'Not disclosed', timeline: 'Unknown' },
  O: { site: 'Extremadura works', lat: 38.9, lon: -6.3, owner: 'Meseta Holdings (private)', timeline: 'In production' },
  P: { site: 'Eastern steppe deposit', lat: 47.0, lon: 113.0, owner: 'Not disclosed', timeline: 'Ramp-up; first shipments expected 2027' },
  Q: { site: 'Cordillera mine', lat: -13.5, lon: -71.5, owner: 'Andean Peak Ltd (private)', timeline: 'In production' },
  R: { site: 'Rayong works', lat: 12.7, lon: 101.3, owner: 'Siam Carbide Holding (private)', timeline: 'In production' },
  S: { site: 'Ruhr refinery', lat: 51.5, lon: 7.4, owner: 'Not disclosed', timeline: 'In production' },
  T: { site: 'Chubu prospect', lat: 36.2, lon: 137.6, owner: 'Not disclosed', timeline: 'Drilling and pilot study; timeline to be confirmed' },
  U: { site: 'Western works', lat: 56.3, lon: 44.0, owner: 'Not disclosed', timeline: 'In production' },
}

// Mine life in years, for mines and projects only (a refinery has none). null = the registry does not give it.
export const MINE_LIFE_YEARS: Record<string, number | null> = { C: 10, E: 12, F: null, H: 8, I: 6, J: 15, K: null, M: 7, N: null, P: 9, Q: 11, T: null }

// What the registry has for a supplier. These are the fields a buyer reads before trusting a row; a gap is listed, never filled with 0.
export interface RegistryCompleteness { status: 'complete' | 'partial'; missing: string[]; capacity: Figure; location: Figure; mineLife: Figure | null; owner: Figure }
const REGISTRY_UNKNOWN_OWNER = /^(not disclosed|not recorded|unknown)$/i
export function registryCompleteness(s: Supplier): RegistryCompleteness {
  const site = siteOf(s)
  const fig = (value: number | string | null, unit?: string): Figure => ({ value, unit, state: value == null ? 'missing' : 'current', displayClass: 'free' })
  const capacity = fig(s.capacityT, 't/yr')
  const location = fig(hasCoords(s) ? `${site.lat.toFixed(2)}, ${site.lon.toFixed(2)}` : null)
  const mineLife = s.assetType === 'Refinery' ? null : fig(MINE_LIFE_YEARS[s.id] ?? null, 'years')
  const owner = fig(REGISTRY_UNKNOWN_OWNER.test(site.owner.trim()) ? null : site.owner)
  const missing = [['capacity', capacity], ['location', location], ['mine life', mineLife], ['owner', owner]]
    .filter(([, f]) => f && (f as Figure).state === 'missing').map(([n]) => n as string)
  return { status: missing.length ? 'partial' : 'complete', missing, capacity, location, mineLife, owner }
}

// ---- weighting profiles (Could), robustness check (Should) and trade-off summary (Should) ----
export const PROFILES: { id: string; label: string; weights: Record<Dim, number> }[] = [
  { id: 'balanced', label: 'Balanced', weights: { price: 25, security: 25, logistics: 25, geo: 25 } },
  { id: 'cost', label: 'Cost-led', weights: { price: 50, security: 20, logistics: 10, geo: 20 } },
  { id: 'security', label: 'Security-led', weights: { price: 15, security: 45, logistics: 15, geo: 25 } },
]

export type Comparison = ReturnType<typeof compare>

export interface RobustnessRow { label: string; leader: string | null; same: boolean }
// Does the leading supplier change under the default weightings, each profile and the export-licence scenario?
export function robustness(ids: string[], req: Requirement, current: Record<Dim, number>, sc: Scenario, basis: PriceBasis = 'client'): { rows: RobustnessRow[]; currentLeader: string | null } {
  const lead = (w: Record<Dim, number>, scenario?: Scenario) => compare(ids, w, req, scenario, basis).ranked[0]?.supplier.name ?? null
  const currentLeader = lead(current)
  const mk = (label: string, leader: string | null): RobustnessRow => ({ label, leader, same: leader === currentLeader })
  return {
    currentLeader,
    rows: [
      mk('Default weightings', lead(DEFAULT_WEIGHTS)),
      ...PROFILES.map((p) => mk(`${p.label} profile`, lead(p.weights))),
      mk(`China export-licence scenario (${sc.severity}% withdrawn, ${sc.durationMonths} months)`, lead(current, sc)),
    ],
  }
}

export function tradeoffSummary(result: Comparison, req: Requirement): string[] {
  const { ranked } = result
  if (ranked.length === 0) return []
  const out: string[] = []
  const first = ranked[0]
  const best = (a: Assessment) => DIMS.filter((d) => d.id !== 'price').reduce((x, y) => ((a.dims[x.id] ?? 9) <= (a.dims[y.id] ?? 9) ? x : y))
  const worstDim = (a: Assessment) => DIMS.reduce((x, y) => ((a.dims[x.id] ?? 0) >= (a.dims[y.id] ?? 0) ? x : y))
  const cheapestLanded = [...ranked].sort((a, b) => a.landed.total - b.landed.total)[0]
  out.push(`${first.supplier.name} ranks first with an overall score of ${first.overall!.toFixed(1)}: ${first.landed.indicative ? 'its cost is indicative (no quote)' : `landed cost ${usd(first.landed.total)}`}, strongest on ${best(first).label.toLowerCase()} and weakest on ${worstDim(first).label.toLowerCase()} (${(first.dims[worstDim(first).id] ?? 0).toFixed(1)}).`)
  if (ranked[1]) {
    const second = ranked[1]
    const gap = second.overall! - first.overall!
    out.push(`${second.supplier.name} is second, ${gap.toFixed(1)} points behind${second.landed.total < first.landed.total ? ` although its landed cost is ${usd(first.landed.total - second.landed.total)} lower` : ` and ${usd(second.landed.total - first.landed.total)} more expensive`}.`)
  }
  const lowestUnit = ranked.filter((a) => !a.landed.indicative).map((a) => ({ a, unit: quoteOf(a.supplier)!.priceUsdPerT })).sort((x, y) => x.unit - y.unit)[0]
  if (lowestUnit && lowestUnit.a.supplier.id !== cheapestLanded.supplier.id) {
    out.push(`${lowestUnit.a.supplier.name} quotes the lowest unit price (${usd(lowestUnit.unit)} per tonne) but is not the cheapest delivered: freight${lowestUnit.a.landed.tariff ? ', insurance, handling and a tariff' : ' and handling'} bring landed cost to ${usd(lowestUnit.a.landed.total)}, against ${usd(cheapestLanded.landed.total)} for ${cheapestLanded.supplier.name}.`)
  }
  const incomplete = ranked.filter((a) => a.landed.unknown.length)
  if (incomplete.length) out.push(`${incomplete.map((a) => `${a.supplier.name} (${a.landed.unknown.join(' and ')} unknown)`).join(', ')} ${incomplete.length > 1 ? 'have' : 'has'} an incomplete landed cost: the missing items are excluded from the total, not counted as zero, and the price score is held at ${CONFIG.unknownCostFloor} or worse. Confidence is lower until the quote is completed.`)
  const emerging = ranked.filter((a) => isEmerging(a.supplier))
  if (emerging.length) out.push(`${emerging.map((a) => a.supplier.name).join(' and ')} ${emerging.length > 1 ? 'are emerging suppliers' : 'is an emerging supplier'}${emerging.some((a) => a.landed.indicative) ? ` and priced from the ${result.reference.used === 'median_quoted' ? 'median of quoted costs' : result.reference.used === 'client' ? 'client reference price' : 'placeholder reference'}, which is not a market benchmark, so confidence is lower` : ''}.`)
  const out2 = result.excluded.length + result.insufficient.length
  if (out2) out.push(`${out2} selected supplier${out2 > 1 ? 's are' : ' is'} listed but not scored (cannot supply this requirement, or missing data); the reasons are listed below the ranking.`)
  out.push(joinParts([`Price is scored against the ${result.reference.label.toLowerCase()} of ${usd(result.reference.usdPerT)} per tonne`, result.reference.notice, result.reference.basis !== result.reference.used && result.reference.detail]))
  out.push(`Based on ${req.volumeT} t of ${req.form} over ${req.timeframe}. Scores support the decision; they do not predict supply loss.`)
  return out
}
