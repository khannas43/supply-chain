// C-07 country risk scores, read from the supplier's sample answer (November 2026 results). SHAPE and sample only: C-07 is not in the sandbox yet,
// so these are a sample answer served in the real envelope, not a live feed. Scores run 1 (most favourable) to 5; the supplier gives each indicator a
// whole-number band and the country a mean of them as text ("raw"). Ratings (green, amber, red) are ours: the bands are applied to raw by the app.
import { type CFigure, type Envelope, type Meta, sample } from './envelope'

export type IndicatorId = 'mine_production_share' | 'reserve_years' | 'feedstock_import_reliance' | 'export_controls' | 'organised_violence'
/** The five indicators the sample scores for a country, in table order, with the product that supplies each. */
export const RISK_INDICATORS: { id: IndicatorId; label: string; product: string; note: string }[] = [
  { id: 'mine_production_share', label: 'Supply share', product: 'C-02', note: 'Share of world mine production' },
  { id: 'reserve_years', label: 'Reserve years', product: 'C-02', note: 'Years of reserves at current mine production' },
  { id: 'feedstock_import_reliance', label: 'Import reliance', product: 'C-03', note: 'Reliance on imported feedstock' },
  { id: 'export_controls', label: 'Export controls', product: 'C-08', note: 'Export controls on tungsten' },
  { id: 'organised_violence', label: 'Conflict', product: 'C-07', note: 'Organised violence (annual baseline)' },
]

interface Ingredient { indicator: IndicatorId; name: string; band: number | null; weight: string; value: CFigure | null }
interface ScoreRow {
  subject: { type: string; id: string; name: string }
  month: string; band: number | null; raw: string | null
  state: 'ok' | 'insufficient_data' | 'stale_input'
  confidence: string | null
  coverage: { with_data: number; applicable: number; missing: { indicator: string; reason: string }[] }
  trend: string | null
  methodology_version: string
  oldest_fact_as_of?: string
  licence?: { display: string; attributions: string[] }
  ingredients: Ingredient[]
}

export interface IndicatorCell { id: IndicatorId; band: number | null; missingReason: string | null }
export interface CountryRisk {
  code: string
  name: string
  state: ScoreRow['state']
  /** The mean of the indicator bands, as a number; null when the supplier says there is too little data. */
  raw: number | null
  withData: number
  applicable: number
  cells: IndicatorCell[]
  month: string
  methodologyVersion: string
  oldestFactAsOf: string | null
}
export interface RiskSet { meta: Meta; rows: CountryRisk[] }

let cached: RiskSet | null = null
export function countryRisks(): RiskSet {
  if (!cached) {
    const e = sample('c07-01-country-scores') as Envelope<ScoreRow[]>
    cached = {
      meta: e.meta,
      rows: e.data.map((r): CountryRisk => ({
        code: r.subject.id, name: r.subject.name, state: r.state, raw: r.raw == null ? null : Number(r.raw), withData: r.coverage.with_data, applicable: r.coverage.applicable,
        cells: RISK_INDICATORS.map((ind) => {
          const i = r.ingredients.find((x) => x.indicator === ind.id)
          return { id: ind.id, band: i?.band ?? null, missingReason: i && i.band == null ? i.value?.missing_reason ?? 'not_available' : null }
        }),
        month: r.month, methodologyVersion: r.methodology_version, oldestFactAsOf: r.oldest_fact_as_of ?? null,
      })),
    }
  }
  return cached
}
export const riskFor = (code: string | null) => (code ? countryRisks().rows.find((r) => r.code === code) ?? null : null)
