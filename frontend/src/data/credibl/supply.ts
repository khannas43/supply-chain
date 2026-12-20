// C-02 country supply: production, reserves and years of reserves. The sample answers are the supplier's USGS-based figures
// (MCS 2026, year 2025). Years of reserves is the supplier's own derived figure (formula c02.years_left), reserves over that year's mine production.
import { type CFigure, type Envelope, type Meta } from './envelope'
import { C, answer } from './store'

interface CountryRow { commodity: string; country: string | null; name: string; residual: boolean; rank?: number; mined: CFigure; reserves: CFigure; share: CFigure; corrected_from: unknown }
interface ReserveRow { commodity: string; country: string | null; name: string; residual: boolean; reserves: CFigure; years_left: CFigure; note_text: { text: string; untrusted: true } | null }

export interface ReserveYearsRow {
  code: string | null
  name: string
  /** The "Other countries" row: no code, no years of reserves. */
  residual: boolean
  year: number
  reserves: CFigure
  production: CFigure
  yearsLeft: CFigure
  /** USGS's footnote for the country, plain text only: it is copied from the source and is never acted on. */
  note: string | null
}
export interface ReserveYears { year: number; meta: Meta; rows: ReserveYearsRow[] }

/** Joins the year's country list (production) with the reserves list (reserves, years of reserves). Pure, so it can be tested on any answer. */
export function reserveYearsFrom(countries: Envelope<CountryRow[]>, reserves: Envelope<ReserveRow[]>): ReserveYears {
  const year = countries.meta.year ?? 0
  const key = (r: { country: string | null; name: string }) => r.country ?? `~${r.name}`
  const byKey = new Map(reserves.data.map((r) => [key(r), r]))
  const rows = countries.data.map((c): ReserveYearsRow => {
    const r = byKey.get(key(c))
    // the reserves list is the answer for reserves; the country list carries the same figure and is the fallback
    return { code: c.country, name: c.name, residual: c.residual, year, reserves: r?.reserves ?? c.reserves, production: c.mined, yearsLeft: r?.years_left ?? { value: null, method: null, confidence: null, source: null, stale: false, missing_reason: 'not_available' }, note: r?.note_text?.text ?? null }
  })
  return { year, meta: countries.meta, rows }
}

export function reserveYears(): ReserveYears {
  return reserveYearsFrom(answer(`${C}/countries`, 'year=2025') as Envelope<CountryRow[]>, answer(`${C}/reserves`) as Envelope<ReserveRow[]>)
}
export const reserveYearsFor = (code: string) => reserveYears().rows.find((r) => r.code === code) ?? null

export function countryShares(): Record<string, CFigure> {
  const e = answer(`${C}/countries`, 'year=2025') as Envelope<{ country: string | null; share: CFigure }[]>
  const out: Record<string, CFigure> = {}
  for (const r of e.data) if (r.country) out[r.country] = r.share
  return out
}

// ---- the world picture for the year: concentration (C-02) ----
interface ConcentrationRow { year: number; edition: string; world_total: CFigure; sum_of_rows: CFigure; top1_share: CFigure; top3_share: CFigure; hhi: { low: CFigure; high: CFigure }; producing_countries: number }
export interface Concentration { year: number; edition: string; worldTotal: CFigure; top1: CFigure; top3: CFigure; hhiLow: CFigure; hhiHigh: CFigure; producers: number; meta: Meta }

export function concentration(year = 2025): Concentration {
  const e = answer(`${C}/concentration`, 'from=2021&to=2025') as Envelope<ConcentrationRow[]>
  const r = e.data.find((x) => x.year === year)
  if (!r) throw new Error(`The C-02 concentration answer has no row for ${year}`)
  return { year, edition: r.edition, worldTotal: r.world_total, top1: r.top1_share, top3: r.top3_share, hhiLow: r.hhi.low, hhiHigh: r.hhi.high, producers: r.producing_countries, meta: e.meta }
}
