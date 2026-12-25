// C-07 country risk scores, read from the supplier's sample answer (November 2026 results). SHAPE and sample only: C-07 is not in the sandbox yet,
// so these are a sample answer served in the real envelope, not a live feed. Scores run 1 (most favourable) to 5; the supplier gives each indicator a
// whole-number band and the country a mean of them as text ("raw"). Ratings (green, amber, red) are ours: the bands are applied to raw by the app.
import { type CFigure, type Envelope, type Meta } from './envelope'
import { C, answer, answerOrNull } from './store'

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
  computed_at?: string
  revision?: number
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
  /** When the supplier worked the score out (ISO time). Credibl no longer sends it (23 Dec): null. Old saved packs may hold one. */
  computedAt: string | null
  /** The whole-number band, 1 to 5; null when there is no score (see state). */
  band: number | null
  confidence: string | null
  /** Indicators the score does not include yet, as Credibl's ids. */
  missing: string[]
  /** Goes up when Credibl scores a month again. */
  revision: number | null
}
export interface RiskSet { meta: Meta; rows: CountryRisk[] }

export function countryRisks(): RiskSet {
  const e = answer(`${C}/scores/countries`) as Envelope<ScoreRow[]>
  return {
    meta: e.meta,
    rows: e.data.map((r): CountryRisk => ({
      // raw is the number Credibl sends; the server withholds it (bands only, 23 Dec). The band then carries the rating, so a rating never reads "insufficient" just because the number is hidden.
      code: r.subject.id, name: r.subject.name, state: r.state, raw: r.raw != null ? Number(r.raw) : r.band, band: r.band, confidence: r.confidence ?? null, missing: (r.coverage.missing ?? []).map((m) => m.indicator), revision: r.revision ?? null, withData: r.coverage.with_data, applicable: r.coverage.applicable,
      cells: RISK_INDICATORS.map((ind) => {
        const i = r.ingredients.find((x) => x.indicator === ind.id)
        return { id: ind.id, band: i?.band ?? null, missingReason: i && i.band == null ? i.value?.missing_reason ?? 'not_available' : null }
      }),
      month: r.month, methodologyVersion: r.methodology_version, oldestFactAsOf: r.oldest_fact_as_of ?? null, computedAt: r.computed_at ?? null,
    })),
  }
}
export const riskFor = (code: string | null) => (code ? countryRisks().rows.find((r) => r.code === code) ?? null : null)

// ---- history (item 3) and the methodology record (item 4): the same C-07 source ----
interface HistMonth { month: string; band: number | null; raw: string | null; state: string; confidence: string | null; trend: string | null; method: string; revision: number }
interface HistRow { id: string; subject: { id: string; name: string }; methodology_version: string; months: HistMonth[] }
export interface HistoryMonth { month: string; raw: number | null; band: number | null; backfilled: boolean; revision: number; trend: string | null }
export interface RiskHistory { code: string; methodologyVersion: string; months: HistoryMonth[] /* oldest first */; trend: string | null; revisedFrom: { month: string; revision: number } | null }

// only the countries the supplier gave a history for in the sample: China and Russia. Every other country reads "No history sample".
const HISTORY = ['CN', 'RU'] as const
export const historyCountries = () => [...HISTORY]
export function riskHistory(code: string | null): RiskHistory | null {
  if (!code || !(HISTORY as readonly string[]).includes(code)) return null
  const stored = answerOrNull(`${C}/scores/history`, `subject=country:${code}`)
  if (!stored) return null
  const d = (stored as Envelope<HistRow>).data
  const months = [...d.months].reverse().map((m): HistoryMonth => ({ month: m.month, raw: m.raw != null ? Number(m.raw) : m.band, band: m.band, backfilled: m.method === 'backfilled', revision: m.revision, trend: m.trend }))
  // the month the method revision last changed, if it did within the twelve months
  let revisedFrom: RiskHistory['revisedFrom'] = null
  for (let i = 1; i < months.length; i++) if (months[i].revision !== months[i - 1].revision) revisedFrom = { month: months[i].month, revision: months[i].revision }
  return { code: code!, methodologyVersion: d.methodology_version, months, trend: months[months.length - 1]?.trend ?? null, revisedFrom }
}

interface MethodologyData { version: string; status: string }
export interface MethodologyRecord { version: string; status: string; release: string | null; datasetVersion: string; computedAt: string | null; revision: number | null; month: string }
export function methodologyRecord(): MethodologyRecord {
  const m = answer(`${C}/scores/methodology`) as Envelope<MethodologyData>
  const set = countryRisks()
  return { version: set.rows[0]?.methodologyVersion ?? m.data.version, status: m.data.status, release: set.meta.release ?? null, datasetVersion: set.meta.dataset_version, computedAt: set.rows[0]?.computedAt ?? null, revision: set.rows[0]?.revision ?? null, month: set.rows[0]?.month ?? '' }
}

/** What a saved comparison recorded of the risk scores it used, and whether they have been revised since. */
/** What a saved comparison keeps of the C-07 scores it used: the method, each score's revision and the data versions it was built from (meta.inputs). computedAt is only on older saves. */
export interface RiskStamp { methodologyVersion: string; release: string | null; month: string; computedAt?: string | null; revisions: Record<string, number>; inputs?: Record<string, string | null> }
export function riskStamp(): RiskStamp {
  const m = methodologyRecord()
  const revisions: Record<string, number> = {}
  for (const c of historyCountries()) { const h = riskHistory(c); const last = h?.months[h.months.length - 1]; if (last) revisions[c] = last.revision }
  const inputs = (countryRisks().meta as { inputs?: Record<string, string | null> | null }).inputs ?? {}
  return { methodologyVersion: m.version, release: m.release, month: m.month, revisions, inputs: { ...inputs } }
}
export function revisedSince(saved: RiskStamp | undefined): { recorded: boolean; revised: boolean; reasons: string[] } {
  if (!saved) return { recorded: false, revised: false, reasons: [] }
  const now = riskStamp()
  const reasons: string[] = []
  if (saved.methodologyVersion !== now.methodologyVersion) reasons.push(`the method changed from ${saved.methodologyVersion} to ${now.methodologyVersion}`)
  for (const [c, rev] of Object.entries(now.revisions)) if (saved.revisions[c] != null && saved.revisions[c] !== rev) reasons.push(`the ${c} score moved from revision ${saved.revisions[c]} to ${rev}`)
  if (!reasons.length && saved.release && now.release && saved.release !== now.release) reasons.push(`a newer release (${now.release}) replaced ${saved.release}`)
  return { recorded: true, revised: reasons.length > 0, reasons }
}

interface ProducerRow {
  subject: { type: string; id: string; name: string; country?: string }
  month: string
  band: number | null
  raw: string | null
  state: string
  confidence?: string | null
  trend: string | null
  methodology_version: string
  ingredients: { indicator: string; name: string; band: number | null; value: CFigure | null }[]
  reasons?: string[]
  coverage: { with_data: number; applicable: number; missing?: { indicator: string; reason: string }[] }
}
export interface ProducerScore {
  siteId: string
  name: string
  raw: number | null
  band: number | null
  state: string
  confidence: string | null
  missing: string[]
  trend: string | null
  reasons: string[]
  ingredients: { indicator: string; name: string; band: number | null; missingReason: string | null }[]
  month: string
  methodologyVersion: string
}

function fromProducer(r: ProducerRow): ProducerScore {
  return {
    siteId: r.subject.id, name: r.subject.name, raw: r.raw != null ? Number(r.raw) : r.band, band: r.band, state: r.state, trend: r.trend, confidence: r.confidence ?? null, missing: (r.coverage.missing ?? []).map((m) => m.indicator),
    reasons: r.reasons ?? [], month: r.month, methodologyVersion: r.methodology_version,
    ingredients: (r.ingredients ?? []).map((i) => ({ indicator: i.indicator, name: i.name, band: i.band, missingReason: i.band == null ? i.value?.missing_reason ?? 'not_available' : null })),
  }
}

/** True once C-07's producer scores are stored (the list, or one site's answer). */
export const producerScoresStored = (siteIds: string[]) => !!answerOrNull(`${C}/scores/producers`) || siteIds.some((id) => !!answerOrNull(`${C}/scores/producers/${id}`))

/** Producer score for a registry site. Shown only after a genuine C-05 match; never invented for an unmatched supplier. */
export function producerScore(siteId: string): ProducerScore | null {
  const detail = answerOrNull(`${C}/scores/producers/${siteId}`)
  if (detail) return fromProducer(detail.data as ProducerRow)
  const list = answerOrNull(`${C}/scores/producers`)
  const row = list ? (list.data as ProducerRow[]).find((r) => r.subject.id === siteId) : undefined
  return row ? fromProducer(row) : null
}

// ---- bands, confidence and "no score" reasons (Credibl, 23 Dec): the app shows the band and how sure Credibl is, never a bare number ----
const CONF_WORD: Record<string, string> = { high: 'High', medium: 'Medium', low: 'Low' }
const indicatorWords = (id: string) => RISK_INDICATORS.find((i) => i.id === id)?.label.toLowerCase() ?? id.replace(/_/g, ' ')
const joinWords = (w: string[]) => (w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}`)
/** Why a score is missing, in words; never 0. */
export function noScoreReason(state: string): string {
  if (state === 'insufficient_data') return 'Not enough data to score yet'
  if (state === 'stale_input') return 'An input is out of date, so there is no band'
  return 'No score'
}
/** One plain line: "Medium confidence: export controls and site hazard not yet included". A score with no band gives its reason instead. */
export function confidenceLine(r: { band: number | null; state: string; confidence: string | null; missing: string[] }, words: (id: string) => string = indicatorWords): string {
  if (r.band == null) return noScoreReason(r.state)
  const c = r.confidence ? CONF_WORD[r.confidence] ?? r.confidence : null
  if (!c) return ''
  return r.missing.length ? `${c} confidence: ${joinWords(r.missing.map(words))} not yet included` : `${c} confidence`
}
